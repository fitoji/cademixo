import schema from '../../../contracts/config-v1.schema.json' with { type: 'json' };

const fields = schema.properties;
type SettingEnums = {
  pinSize: 'chico' | 'normal' | 'grande';
  wireWidth: 'fino' | 'normal' | 'grueso';
  paneles: 'horizontal' | 'vertical';
  cableHandling: 'actual' | 'ortogonal' | 'rejilla';
  wireDraw: 'clics' | 'arrastre';
  gridShape: 'lineas' | 'puntos';
};
type SettingsPatch = Readonly<Partial<{
  [K in keyof typeof fields.settings.properties]: K extends keyof SettingEnums ? SettingEnums[K] : boolean;
}>>;
type ShortcutsPatch = Readonly<Partial<Record<keyof typeof fields.shortcuts.properties, string>>>;

export type ConfigPatch = Readonly<{ version: 1; settings?: SettingsPatch; shortcuts?: ShortcutsPatch }>;
const messages = {
  invalid_type: 'Expected plain configuration data of the advertised type.',
  invalid_value: 'Value is outside the Config v1 contract.',
  unknown_key: 'Key is not defined by Config v1.',
  missing_version: 'The configuration version is required.',
  unsupported_version: 'The configuration version is not supported.',
};
export type ConfigDiagnostic = { code: keyof typeof messages; path: string; message: string };
type Failure = { ok: false; diagnostics: [ConfigDiagnostic] };
export type ConfigResult = { ok: true; config: ConfigPatch } | Failure;

function fail(code: ConfigDiagnostic['code'], path: string): Failure {
  return { ok: false, diagnostics: [{ code, path, message: messages[code] }] };
}

function readMap(input: unknown, keys: object, path: string):
  { ok: true; value: Record<string, unknown> } | Failure {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return fail('invalid_type', path);
  const proto = Object.getPrototypeOf(input);
  if (proto !== null && proto !== Object.prototype) return fail('invalid_type', path);
  if (Object.getOwnPropertySymbols(input).length) return fail('invalid_type', path);

  const value: Record<string, unknown> = {};
  for (const key of Object.getOwnPropertyNames(input).sort()) {
    const pointer = `${path}/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`;
    if (!Object.hasOwn(keys, key)) return fail('unknown_key', pointer);
    const property = Object.getOwnPropertyDescriptor(input, key);
    if (!property?.enumerable || !Object.hasOwn(property, 'value')) return fail('invalid_type', pointer);
    value[key] = property.value;
  }
  return { ok: true, value };
}

// JSON Schema bounds Unicode code points, not UTF-16 code units. Stop as soon
// as a decoded value exceeds the limit rather than allocating another string.
function shortcutLengthInRange(value: string): boolean {
  let length = 0;
  for (const _ of value) if (++length > schema.$defs.shortcut.maxLength) return false;
  return length >= schema.$defs.shortcut.minLength;
}

/** Validates a decoded DTO; this does not evaluate Lua or inspect raw VM objects. */
export function validateConfigV1(input: unknown): ConfigResult {
  const root = readMap(input, fields, '');
  if (!root.ok) return root;
  const { version } = root.value;
  if (!Object.hasOwn(root.value, 'version')) return fail('missing_version', '/version');
  if (typeof version !== 'number' || !Number.isInteger(version)) return fail('invalid_type', '/version');
  if (version !== fields.version.const) return fail('unsupported_version', '/version');

  const config: { version: 1; settings?: SettingsPatch; shortcuts?: ShortcutsPatch } = { version: 1 };
  if (Object.hasOwn(root.value, 'settings')) {
    const settings = readMap(root.value.settings, fields.settings.properties, '/settings');
    if (!settings.ok) return settings;
    for (const [key, value] of Object.entries(settings.value)) {
      const rule = fields.settings.properties[key as keyof typeof fields.settings.properties];
      const path = `/settings/${key}`;
      if ('enum' in rule && rule.enum) {
        if (typeof value !== 'string') return fail('invalid_type', path);
        if (!rule.enum.includes(value)) return fail('invalid_value', path);
      } else if (typeof value !== 'boolean') {
        return fail('invalid_type', path);
      }
    }
    config.settings = settings.value as SettingsPatch;
  }

  if (Object.hasOwn(root.value, 'shortcuts')) {
    const shortcuts = readMap(root.value.shortcuts, fields.shortcuts.properties, '/shortcuts');
    if (!shortcuts.ok) return shortcuts;
    for (const [key, value] of Object.entries(shortcuts.value)) {
      if (typeof value !== 'string') return fail('invalid_type', `/shortcuts/${key}`);
      if (!shortcutLengthInRange(value)) return fail('invalid_value', `/shortcuts/${key}`);
    }
    config.shortcuts = shortcuts.value as ShortcutsPatch;
  }
  return { ok: true, config };
}
