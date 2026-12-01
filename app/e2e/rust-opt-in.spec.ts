/**
 * Opt-in exclusivo de Playwright para el motor Rust (Plan 009, corte 3).
 *
 * El runner de Node lee `ENGINE_HEADLESS_BIN`, lanza el binario fijado y expone
 * un binding al frame principal de la App de prueba. El navegador nunca recibe
 * la ruta del binario ni puede lanzar procesos: el handle del host habla por el
 * binding y la sesión de la App aplica deadline, retiro y terminación.
 */
import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import { createRustProcessFactory } from '../src/engine/host/rust-process.ts';
import type { EngineRequest, ManagedHandle } from '../src/engine/index.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PR1 = fileURLToPath(new URL('../test_simu/PR1_Rodolfo_Giusti_03.cad', import.meta.url));
const EJ0DEF = fileURLToPath(new URL('../test/fixtures/ej0def.cad', import.meta.url));
const FAKE_ENGINE = fileURLToPath(new URL('../test-support/fake-engine-host.mjs', import.meta.url));

const binary = process.env.ENGINE_HEADLESS_BIN;
const hasBinary = typeof binary === 'string' && binary.length > 0 && existsSync(binary);

interface BridgeTarget {
  binary: string;
  args?: string[];
}

interface BridgeState {
  /** `handleId:op` por cada comando que llegó al ejecutor real. */
  calls: string[];
  /** Handles del host creados (uno por proceso). */
  instances: string[];
  /** Handles cuyo proceso terminó. */
  exits: string[];
}

async function installRustBridge(page: Page, target: BridgeTarget, timeoutMs: number): Promise<BridgeState> {
  const factory = createRustProcessFactory({ binary: target.binary, args: target.args });
  const handles = new Map<string, ManagedHandle>();
  const state: BridgeState = { calls: [], instances: [], exits: [] };

  const handleFor = (id: string): ManagedHandle => {
    const existing = handles.get(id);
    if (existing !== undefined) return existing;
    const handle = factory.create();
    handles.set(id, handle);
    state.instances.push(id);
    void handle.exit?.then(() => {
      state.exits.push(id);
      void page
        .evaluate(
          (exitId) => (window as unknown as { __resolveRustExit?: (id: string) => void }).__resolveRustExit?.(exitId),
          id,
        )
        .catch(() => undefined);
    });
    return handle;
  };

  await page.exposeBinding(
    '__gentleRustBridge',
    async (source, action: string, id: string, payload?: EngineRequest) => {
      // El puente sólo atiende al frame principal de la App de prueba.
      if (source.frame !== page.mainFrame()) throw new Error('puente restringido al frame principal');
      if (action === 'execute' && payload !== undefined) {
        state.calls.push(`${id}:${payload.command.op}`);
        return handleFor(id).execute(payload);
      }
      if (action === 'terminate') return handles.get(id)?.terminate() ?? true;
      throw new Error(`acción desconocida: ${action}`);
    },
  );

  await page.addInitScript(
    ({ timeoutMs: timeout }) => {
      if (window.top !== window) return;
      const exits = new Map<string, () => void>();
      const bridgeWindow = window as unknown as {
        __resolveRustExit?: (id: string) => void;
        __engineManaged?: unknown;
        __gentleRustBridge: (action: string, id: string, payload?: unknown) => Promise<unknown>;
      };
      bridgeWindow.__resolveRustExit = (id: string) => {
        const resolve = exits.get(id);
        if (resolve !== undefined) {
          exits.delete(id);
          resolve();
        }
      };
      let sequence = 0;
      bridgeWindow.__engineManaged = {
        timeoutMs: timeout,
        factory: {
          create() {
            const id = `bridge-${++sequence}`;
            const exit = new Promise<void>((resolve) => exits.set(id, resolve));
            return {
              id,
              exit,
              execute: (request: unknown) => bridgeWindow.__gentleRustBridge('execute', id, request),
              terminate: () => bridgeWindow.__gentleRustBridge('terminate', id),
            };
          },
        },
      };
    },
    { timeoutMs },
  );

  return state;
}

test('con el binario Rust real: arranca, muestra un paso y para', async ({ page }) => {
  test.skip(!hasBinary, 'ENGINE_HEADLESS_BIN no configurado');
  const bridge = await installRustBridge(page, { binary: binary as string }, 10_000);

  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles(PR1);
  await expect(page.locator('footer').getByText(/PR1_Rodolfo_Giusti/)).toBeVisible();

  await page.keyboard.press('Space');
  const badge = page.locator('footer').getByText(/simulación estable/);
  await expect(badge).toBeVisible({ timeout: 15_000 });

  await page.keyboard.press('Space');
  await expect(badge).toHaveCount(0);

  expect(bridge.calls.some((call) => call.endsWith(':load'))).toBe(true);
  expect(bridge.calls.some((call) => call.endsWith(':simulate'))).toBe(true);
});

test('sin opt-in, TypeScript sigue siendo el default', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles(EJ0DEF);
  await page.keyboard.press('Space');
  await expect(page.locator('footer').getByText(/simulación estable/)).toBeVisible();
});

test('si Rust fue elegido y falla, no hay fallback silencioso', async ({ page }) => {
  const bridge = await installRustBridge(page, { binary: join(HERE, 'no-existe-engine-headless') }, 5_000);

  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles(EJ0DEF);
  await page.keyboard.press('Space');
  await page.waitForTimeout(800);

  await expect(page.locator('footer').getByText(/simulación estable/)).toHaveCount(0);
  expect(bridge.calls.length).toBeGreaterThan(0);
});

test('un timeout no reanuda y el próximo arranque carga antes de simular', async ({ page }) => {
  const bridge = await installRustBridge(
    page,
    { binary: process.execPath, args: [FAKE_ENGINE, '--stall-simulate'] },
    600,
  );

  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles(EJ0DEF);
  await page.keyboard.press('Space');

  // load responde; simulate se cuelga y vence el deadline.
  await expect.poll(() => bridge.calls.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  const badge = page.locator('footer').getByText(/simulación estable/);
  await page.waitForTimeout(1_200);
  await expect(badge).toHaveCount(0, { timeout: 5_000 });

  const instancesBefore = bridge.instances.length;
  const callsBefore = bridge.calls.length;
  expect(bridge.exits.length).toBeGreaterThanOrEqual(1);

  // Próximo arranque explícito: proceso nuevo y load antes de simular.
  await page.keyboard.press('Space');
  await expect.poll(() => bridge.instances.length, { timeout: 10_000 }).toBe(instancesBefore + 1);
  await expect
    .poll(() => bridge.calls.slice(callsBefore).some((call) => call.endsWith(':simulate')), { timeout: 10_000 })
    .toBe(true);
  const nextCalls = bridge.calls.slice(callsBefore);
  expect(nextCalls[0]!.endsWith(':load')).toBe(true);
});
