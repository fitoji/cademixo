import { defineConfig, devices } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 5173;
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: './e2e',
  outputDir: join(tmpdir(), 'cademixo-playwright-results'),
  fullyParallel: false,
  reporter: 'list',
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    // `CHROME_PATH` permite correr contra un Chrome del sistema cuando el
    // Chromium empaquetado de Playwright no arranca en esta máquina.
    ...(process.env.CHROME_PATH
      ? { launchOptions: { executablePath: process.env.CHROME_PATH } }
      : {}),
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: `pnpm exec vite --host 127.0.0.1 --port ${PORT} --strictPort`,
    cwd: import.meta.dirname,
    // En Windows el prefijo `VAR=valor` del command no es un comando válido.
    env: { ...process.env, VITE_CACHE_DIR: join(tmpdir(), 'cademixo-vite-cache') },
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
