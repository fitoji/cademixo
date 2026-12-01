import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { applyAppearance, readMode, readStyle } from './appearance.ts';
import type { Engine } from '../engine/index.ts';
import '../index.css';
import './diagram.css';

declare global {
  interface Window {
    /**
     * Inyección del motor para pruebas de e2e (sólo dev). En producción queda
     * inerte: el valor se lee únicamente con `import.meta.env.DEV`.
     */
    __engineExecutor?: Pick<Engine, 'execute'>;
  }
}

// Antes del primer render: sin esto el arranque pinta el tema de día y salta.
applyAppearance(readMode(), readStyle());

const executor = import.meta.env.DEV ? window.__engineExecutor : undefined;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App executor={executor} />
  </StrictMode>,
);
