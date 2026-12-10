import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { applyAppearance, readMode, readStyle } from './appearance.ts';
import { getBrowserConfig } from '../config/browser.ts';
import type { LuaConfigRuntimeFactory } from '../config/lua-profile-workflow.ts';
import type { Engine, ManagedExecutorFactory } from '../engine/index.ts';
import '../index.css';
import './diagram.css';

declare global {
  interface Window {
    /**
     * Inyección del motor para pruebas de e2e (sólo dev). En producción queda
     * inerte: el valor se lee únicamente con `import.meta.env.DEV`.
     */
    __engineExecutor?: Pick<Engine, 'execute'>;
    /**
     * Inyección gestionada del host de prueba (sólo dev): la sesión usa
     * deadline, retiro y terminación confirmada. El navegador no recibe la ruta
     * del binario ni lanza procesos: cada handle habla por un binding del host.
     */
    __engineManaged?: { factory: ManagedExecutorFactory; timeoutMs: number };
    /** Dev/test-only host control; there is no bundled Lua runtime. */
    __luaConfigRuntimeFactory?: LuaConfigRuntimeFactory;
  }
}

// Antes del primer render: sin esto el arranque pinta el tema de día y salta.
applyAppearance(readMode(), readStyle());

// Hydrate/migrate before React reads the external store.
getBrowserConfig();

const executor = import.meta.env.DEV ? window.__engineExecutor : undefined;
const managed = import.meta.env.DEV ? window.__engineManaged : undefined;
const createLuaRuntime = import.meta.env.DEV ? window.__luaConfigRuntimeFactory : undefined;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App executor={executor} managed={managed} createLuaRuntime={createLuaRuntime} />
  </StrictMode>,
);
