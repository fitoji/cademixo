import { isLuaProfileSource, type LegacyChoice } from './preference-storage.ts';
import type { createConfigStore } from './store.ts';

export type LuaConfigContext = Readonly<{ platform: 'web' | 'native'; apiVersion: 1 }>;
type LuaDiagnostic = Readonly<{ code: string; message: string; path?: string; line?: number }>;
export type LuaConfigRuntimeResult =
  | { ok: true; config: unknown }
  | { ok: false; diagnostics: readonly LuaDiagnostic[] };

export interface LuaConfigRuntime {
  evaluate(source: string, context: LuaConfigContext): Promise<LuaConfigRuntimeResult>;
  dispose(): void;
}
export type LuaConfigRuntimeFactory = () => LuaConfigRuntime;

type LuaTransition = 'disableLuaProfile' | 'restoreLastValidLuaProfile';
type Store = Pick<ReturnType<typeof createConfigStore>, 'applyLuaProfile' | 'previewLuaProfile' | LuaTransition>;
type Result = ReturnType<Store['applyLuaProfile']>
  | { ok: false; reason: 'disposed' | 'no-draft' | 'runtime-unavailable' | 'superseded' }
  | { ok: false; reason: 'runtime'; diagnostics: readonly LuaDiagnostic[] };

/** A host can supply a factory without constructing a runtime on open, edit or restore. */
export function createLazyLuaProfileWorkflow(store: Store, createRuntime: LuaConfigRuntimeFactory, platform: LuaConfigContext['platform']) {
  let runtime: LuaConfigRuntime | undefined;
  return createLuaProfileWorkflow(store, {
    evaluate: (source, context) => (runtime ??= createRuntime()).evaluate(source, context),
    dispose: () => runtime?.dispose(),
  }, platform);
}

/** Source is inert until the caller explicitly requests validation or application. */
export function createLuaProfileWorkflow(store: Store, runtime: LuaConfigRuntime, platform: LuaConfigContext['platform']) {
  const context = Object.freeze({ platform, apiVersion: 1 as const });
  let draft: string | null = null;
  let generation = 0;
  let disposed = false;

  async function evaluate(mode: 'validate' | 'apply', choice?: LegacyChoice): Promise<Result> {
    if (disposed) return { ok: false, reason: 'disposed' };
    const current = ++generation;
    const source = draft;
    if (source === null) return { ok: false, reason: 'no-draft' };
    if (!isLuaProfileSource(source)) return { ok: false, reason: 'invalid-source' };

    let response: LuaConfigRuntimeResult;
    try {
      response = await runtime.evaluate(source, context);
    } catch {
      return { ok: false, reason: current === generation ? 'runtime-unavailable' : 'superseded' };
    }
    if (current !== generation) return { ok: false, reason: 'superseded' };
    if (!response.ok) return { ok: false, reason: 'runtime', diagnostics: response.diagnostics };
    return mode === 'apply'
      ? store.applyLuaProfile(source, response.config, choice)
      : store.previewLuaProfile(source, response.config, choice);
  }

  function transition(action: LuaTransition): Result {
    if (disposed) return { ok: false, reason: 'disposed' };
    generation++;
    return store[action]();
  }

  return {
    getDraft: () => draft,
    setDraft(source: string | null): void {
      if (disposed) return;
      draft = source;
      generation++;
    },
    validate: (choice?: LegacyChoice) => evaluate('validate', choice),
    apply: (choice?: LegacyChoice) => evaluate('apply', choice),
    disable: () => transition('disableLuaProfile'),
    restoreLastValid: () => transition('restoreLastValidLuaProfile'),
    dispose(): void {
      if (disposed) return;
      disposed = true;
      draft = null;
      generation++;
      runtime.dispose();
    },
  };
}
