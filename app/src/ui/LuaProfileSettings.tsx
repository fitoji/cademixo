import { useId, useLayoutEffect, useState, type RefObject } from 'react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field';
import { getBrowserConfig } from '../config/browser.ts';
import { encodeLuaDraft, readLuaDraftFile, type LuaDraftFileIssue } from '../config/lua-profile-file.ts';
import { createLazyLuaProfileWorkflow, type LuaConfigRuntimeFactory } from '../config/lua-profile-workflow.ts';
import type { LegacyChoice } from '../config/preference-storage.ts';
import type { ConfigLayers } from '../config/resolve.ts';
import { LuaConfigOrigins, type ManualOrigin } from './LuaConfigOrigins.tsx';
import { EDITABLE_LABELS as shortcutLabels } from './ShortcutsDialog.tsx';

type Workflow = ReturnType<typeof createLazyLuaProfileWorkflow>;
type Result = Awaited<ReturnType<Workflow['apply']>>;
type Action = 'validate' | 'apply' | 'disable' | 'restoreLastValid';
type Feedback = { message: string; error?: boolean; invalidDraft?: boolean; invalidFile?: boolean; pending?: Action };

export interface LuaEditorSession {
  workflow: Workflow | null;
  revision: number;
  draft?: string;
}

export function closeLuaEditor(session: LuaEditorSession): void {
  session.revision++;
  const { workflow } = session;
  session.workflow = null;
  workflow?.dispose();
}

const legacyOptions = [
  { value: 'keep', label: 'Conservar las preferencias anteriores' },
  { value: 'adopt', label: 'Usar el perfil Lua' },
] as const;

const successMessages: Record<Action, string> = {
  validate: 'Perfil válido. No se aplicaron cambios.',
  apply: 'Perfil aplicado.',
  disable: 'Perfil desactivado.',
  restoreLastValid: 'Último perfil restaurado.',
};

const fileIssues: Record<LuaDraftFileIssue, string> = {
  extension: 'Selecciona un archivo .lua.',
  'too-large': 'El límite para el borrador es de 64 KiB.',
  'invalid-utf8': 'El texto no se puede conservar como UTF-8 válido.',
  'read-failed': 'No se pudo leer el archivo.',
};

function downloadLuaDraft(bytes: Uint8Array<ArrayBuffer>): void {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([bytes], { type: 'text/plain;charset=utf-8' }));
  try {
    link.href = url;
    link.download = 'cademixo-profile.lua';
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    // Let the browser consume the URL before releasing it.
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }
}

function describe(result: Result, action: Action): Feedback {
  if (result.ok) {
    const warning = result.persistence === 'memory-only' ? ' El cambio solo se conserva en esta sesión.' : '';
    return { message: successMessages[action] + warning };
  }
  const failure = (message: string, invalidDraft = false): Feedback => ({ message, error: true, invalidDraft });
  if ('diagnostics' in result) {
    const issue = result.diagnostics[0];
    const location = issue && ('line' in issue && issue.line !== undefined ? `Línea ${issue.line}` : issue.path);
    return failure(['Perfil no válido.', location, issue?.message].filter(Boolean).join(' '), true);
  }
  switch (result.reason) {
    case 'legacy-choice-required': return failure('Elige cómo tratar las preferencias anteriores.');
    case 'no-accepted-profile': return failure('No hay un perfil válido para restaurar.');
    case 'no-draft': return failure('Escribe código Lua antes de continuar.', true);
    case 'invalid-source': return failure('El código supera el límite de 64 KiB.', true);
    case 'shortcuts': return failure(`Revisa el atajo «${result.issue.id}»: no es válido en la configuración resultante.`);
    default: return failure('No se pudo completar la operación de Lua.');
  }
}

export function LuaProfileSettings({ createRuntime, session }: {
  createRuntime: LuaConfigRuntimeFactory;
  session: RefObject<LuaEditorSession>;
}) {
  const store = getBrowserConfig();
  const id = useId();
  const legacy = store.getLegacyProfileChoice();
  const active = store.getActiveLuaSource() !== null;
  const lastAccepted = store.getLastAcceptedLuaSource();
  const [draft, setDraft] = useState(() => session.current.draft ?? lastAccepted ?? '');
  const [choice, setChoice] = useState<LegacyChoice | undefined>(() => legacy === 'required' ? undefined : legacy ?? undefined);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  // Closing via the drawer also calls this before its state update can be batched.
  useLayoutEffect(() => () => closeLuaEditor(session.current), [session]);

  function invalidate(): number {
    const editor = session.current;
    editor.workflow?.setDraft(null);
    setFeedback(null);
    return ++editor.revision;
  }

  function replaceDraft(source: string): void {
    session.current.draft = source;
    setDraft(source);
  }

  async function importDraft(file: File): Promise<void> {
    const editor = session.current;
    const revision = invalidate();
    setFeedback({ message: 'Leyendo el archivo…' });
    const result = await readLuaDraftFile(file);
    if (editor.revision !== revision) return;
    if (!result.ok) {
      setFeedback({ message: fileIssues[result.reason], error: true, invalidFile: true });
      return;
    }
    replaceDraft(result.source);
    setFeedback({ message: 'Borrador importado. No se ejecutó el código.' });
  }

  function exportDraft(): void {
    invalidate();
    const result = encodeLuaDraft(draft);
    if (!result.ok) {
      setFeedback({ message: fileIssues[result.reason], error: true, invalidDraft: true });
      return;
    }
    try {
      downloadLuaDraft(result.bytes);
      setFeedback({ message: 'Descarga del borrador iniciada.' });
    } catch {
      setFeedback({ message: 'No se pudo iniciar la descarga.', error: true });
    }
  }

  function clearOverride(group: keyof ConfigLayers, key: string, origin: ManualOrigin): boolean {
    invalidate();
    const result = store.clearUiOverride(group, key, origin);
    if (!result.ok) {
      let message = 'No se pudo quitar el ajuste.';
      if ('reason' in result && result.reason === 'shortcuts') {
        const { issue } = result;
        const label = shortcutLabels[issue.id];
        message = issue.reason === 'conflict'
          ? `No se quitó el ajuste: «${label}» y «${shortcutLabels[issue.conflictWith]}» quedarían con el mismo atajo.`
          : `No se quitó el ajuste: el atajo de «${label}» no sería válido.`;
      }
      setFeedback({ message, error: true });
      return false;
    }
    const message = origin === 'legacy' ? 'Se quitó la preferencia anterior.' : 'Se quitó el ajuste manual.';
    const warning = result.persistence === 'memory-only' ? ' El cambio solo se conserva en esta sesión.' : '';
    setFeedback({ message: message + warning });
    return true;
  }

  async function run(action: Action): Promise<void> {
    const editor = session.current;
    const revision = ++editor.revision;
    const workflow = editor.workflow ??= createLazyLuaProfileWorkflow(store, createRuntime, 'web');
    let result: Result;
    if (action === 'validate' || action === 'apply') {
      workflow.setDraft(draft.trim() ? draft : null);
      if (legacy === 'required' && !choice) {
        setFeedback({ message: 'Elige cómo tratar las preferencias anteriores.', error: true });
        return;
      }
      setFeedback({ message: action === 'apply' ? 'Aplicando…' : 'Validando…', pending: action });
      result = await workflow[action](choice);
    } else {
      result = workflow[action]();
    }
    if (editor.workflow !== workflow || editor.revision !== revision) return;
    setFeedback(describe(result, action));
  }

  return (
    <details className="mt-4 border-t pt-3">
      <summary id={id} className="min-h-8 cursor-pointer rounded-sm py-1 text-sm font-medium">
        Configuración avanzada de Lua
      </summary>
      <form className="pt-2" aria-labelledby={id} onSubmit={(event) => {
        event.preventDefault();
        void run('apply');
      }}>
        <FieldGroup className="gap-3">
          <p className="text-sm text-muted-foreground">
            {active ? 'Perfil Lua activo.' : lastAccepted === null ? 'Sin perfil Lua.' : 'Perfil Lua desactivado.'}
            {store.getPersistence() === 'memory-only'
              ? ' Hay cambios no guardados en esta sesión.'
              : lastAccepted === null ? null : ' Último perfil guardado.'}
          </p>
          <Field data-invalid={feedback?.invalidDraft || undefined}>
            <FieldLabel htmlFor={`${id}-source`}>Código Lua</FieldLabel>
            <FieldDescription id={`${id}-help`}>Editar no ejecuta el código. Valida solo perfiles en los que confías.</FieldDescription>
            <textarea
              id={`${id}-source`}
              name="lua-source"
              rows={5}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              aria-describedby={feedback?.invalidDraft ? `${id}-help ${id}-status` : `${id}-help`}
              aria-invalid={feedback?.invalidDraft || undefined}
              className="w-full min-w-0 resize-y rounded-md border border-input bg-background px-2 py-1.5 font-mono text-base focus-visible:outline-ring"
              value={draft}
              onChange={(event) => {
                invalidate();
                replaceDraft(event.target.value);
              }}
            />
          </Field>
          <Field data-invalid={feedback?.invalidFile || undefined}>
            <FieldLabel htmlFor={`${id}-file`}>Importar archivo Lua</FieldLabel>
            <FieldDescription id={`${id}-file-help`}>
              Archivo .lua en UTF-8 (hasta 64 KiB). Solo reemplaza el borrador.
            </FieldDescription>
            <input
              id={`${id}-file`}
              type="file"
              name="lua-file"
              accept=".lua"
              aria-describedby={feedback?.invalidFile ? `${id}-file-help ${id}-status` : `${id}-file-help`}
              aria-invalid={feedback?.invalidFile || undefined}
              className="min-w-0 max-w-full rounded-md text-sm focus-visible:outline-ring file:me-2 file:min-h-8 file:rounded-md file:border file:border-input file:bg-background file:px-2 file:text-sm file:text-foreground"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void importDraft(file);
              }}
            />
            <Button type="button" size="sm" variant="outline" className="self-start" onClick={exportDraft}>
              Exportar borrador
            </Button>
          </Field>
          {legacy !== null && (
            <FieldSet className="gap-0">
              <FieldLegend variant="label" className="mb-1">Preferencias anteriores</FieldLegend>
              {legacyOptions.map(({ value, label }) => (
                <label key={value} className="flex min-h-8 items-center gap-2 text-sm">
                  <input type="radio" name={`${id}-legacy`} value={value} checked={choice === value} className="accent-primary"
                    onChange={() => { invalidate(); setChoice(value); }} />
                  {label}
                </label>
              ))}
            </FieldSet>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" disabled={feedback?.pending === 'validate'} onClick={() => void run('validate')}>
              Validar
            </Button>
            <Button type="submit" size="sm" disabled={feedback?.pending === 'apply'}>Aplicar</Button>
            <Button type="button" size="sm" variant="outline" disabled={!active} onClick={() => void run('disable')}>Desactivar</Button>
            <Button type="button" size="sm" variant="outline" disabled={active || lastAccepted === null} onClick={() => void run('restoreLastValid')}>
              Restaurar última válida
            </Button>
          </div>
          <p id={`${id}-status`} role="status" className={cn('min-h-5 text-sm wrap-break-word', feedback?.error ? 'text-destructive' : 'text-muted-foreground')}>
            {feedback?.message}
          </p>
          <LuaConfigOrigins store={store} clear={clearOverride} />
        </FieldGroup>
      </form>
    </details>
  );
}
