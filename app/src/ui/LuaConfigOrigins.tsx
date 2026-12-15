import { useId, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';
import type { ConfigLayers, ConfigOrigin, EffectiveSettings } from '../config/resolve.ts';
import { BINDING_IDS } from '../config/shortcut-policy.ts';
import type { createConfigStore } from '../config/store.ts';
import { EDITABLE_LABELS as shortcutLabels } from './ShortcutsDialog.tsx';

const settingLabels: Readonly<Record<keyof EffectiveSettings, string>> = {
  pinSize: 'Tamaño de bornes',
  wireWidth: 'Grosor de cables',
  wireDraw: 'Trazado de cables',
  gridShape: 'Grilla',
  paneles: 'Paneles de componentes',
  cableHandling: 'Manejo de cables',
  autoCierre: 'Auto cierre',
  registroSimulacion: 'Registro de simulación',
  controlesFijados: 'Controles fijados',
  controlesDetectados: 'Mandos del circuito',
  conexionesInspector: 'Conexiones en el Inspector',
  sonidosInterfaz: 'Sonidos de interfaz',
  sonidosSimulacion: 'Sonidos de simulación',
  silenciado: 'Silenciar',
  sonidoMotor: 'Sonido del motor',
};

const originLabels: Readonly<Record<ConfigOrigin, string>> = {
  default: 'Predeterminado',
  'style-default': 'Predeterminado del estilo',
  profile: 'Perfil de datos',
  lua: 'Perfil Lua',
  legacy: 'Preferencias anteriores',
  ui: 'Ajuste manual',
  session: 'Sesión',
};

export type ManualOrigin = Extract<ConfigOrigin, 'ui' | 'legacy'>;
type ClearOverride = (group: keyof ConfigLayers, key: string, origin: ManualOrigin) => boolean;

interface OriginRow {
  label: string;
  value: string;
  origin: ConfigOrigin;
  remove(origin: ManualOrigin): boolean;
}

function formatted(value: boolean | string): string {
  return typeof value === 'boolean' ? (value ? 'Sí' : 'No') : value;
}

function OriginTable({ title, rows, hint }: { title: string; rows: OriginRow[]; hint: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-start text-sm">
        <caption className="pb-2 text-start font-semibold">{title}</caption>
        <thead className="border-b text-muted-foreground">
          <tr>
            <th scope="col" className="p-1 text-start">Campo</th>
            <th scope="col" className="p-1 text-start">Valor</th>
            <th scope="col" className="p-1 text-start">Origen</th>
            <th scope="col" className="p-1 text-start">Acción</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ label, value, origin, remove }) => (
            <tr key={label} tabIndex={-1} className="border-b last:border-b-0 focus-visible:outline-ring">
              <th scope="row" className="p-1 text-start font-medium">{label}</th>
              <td className="p-1 font-mono wrap-anywhere">{value}</td>
              <td className="p-1">{originLabels[origin]}</td>
              <td className="p-1">
                {(origin === 'ui' || origin === 'legacy') && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-auto min-h-8 whitespace-normal"
                    aria-describedby={hint}
                    onClick={(event) => {
                      const row = event.currentTarget.closest('tr');
                      if (remove(origin)) row?.focus({ preventScroll: true });
                    }}
                  >
                    {origin === 'ui' ? 'Quitar ajuste manual' : 'Quitar preferencia anterior'}
                    <span className="sr-only"> de {label}</span>
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function LuaConfigOrigins({ store, clear }: {
  store: ReturnType<typeof createConfigStore>;
  clear: ClearOverride;
}) {
  const hint = useId();
  const values = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const origins = useSyncExternalStore(store.subscribeProvenance, store.getProvenance, store.getProvenance);
  const settings = (Object.keys(settingLabels) as Array<keyof EffectiveSettings>).map((key): OriginRow => ({
    label: settingLabels[key], value: formatted(values.settings[key]), origin: origins.settings[key],
    remove: (origin) => clear('settings', key, origin),
  }));
  const shortcuts = BINDING_IDS.map((key): OriginRow => ({
    label: shortcutLabels[key], value: values.shortcuts[key], origin: origins.shortcuts[key],
    remove: (origin) => clear('shortcuts', key, origin),
  }));
  return (
    <details className="border-t pt-2">
      <summary className="min-h-8 cursor-pointer rounded-sm py-1 text-sm font-medium">Origen de los valores</summary>
      <div className="flex flex-col gap-3">
        <p id={hint} className="text-sm text-muted-foreground">
          Quitar el origen manual deja visible la siguiente capa sin editar el código Lua ni otras preferencias.
        </p>
        <OriginTable title="Preferencias" rows={settings} hint={hint} />
        <OriginTable title="Atajos" rows={shortcuts} hint={hint} />
      </div>
    </details>
  );
}
