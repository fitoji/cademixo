import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

/**
 * Prueba de la App real contra un ejecutor que SÓLO implementa `execute`.
 *
 * El resultado del fake es deliberadamente distinto del que produciría el motor
 * TypeScript (3 aparatos energizados con ids que no existen en el dibujo): si la
 * App cayera a un cálculo síncrono, el badge no podría mostrar 3.
 */
const fixture = fileURLToPath(new URL('../test/fixtures/ej0def.cad', import.meta.url));

const snapshot = { devices: [], supply: [0, 1] };

const cannedResult = {
  energized: ['999:0', '998:0', '997:0'],
  closed: [],
  loads: [],
  iterations: 1,
  stable: true,
  oscillating: null,
  fault: null,
  motorDirections: [],
  flow: { carrying: [], reversed: [] },
};

interface FakeCall {
  op: string;
  requestId: string;
  projectRevision: number;
}

interface FakeEntry {
  req: unknown;
  resolve: (response: unknown) => void;
}

type TestWindow = Window & {
  __fakeEngine: {
    calls: FakeCall[];
    loads: FakeEntry[];
    sims: FakeEntry[];
    resolveNextLoad: (data: unknown) => void;
    resolveNextSim: (data: unknown) => void;
  };
  __engineExecutor?: { execute: (request: unknown) => Promise<unknown> };
};

test('la App arranca, muestra un paso y frena con un ejecutor que sólo implementa execute', async ({ page }) => {
  await page.addInitScript(() => {
    const state = {
      calls: [] as FakeCall[],
      loads: [] as FakeEntry[],
      sims: [] as FakeEntry[],
      resolveNextLoad(data: unknown) {
        const entry = state.loads.shift();
        if (!entry) throw new Error('no hay load pendiente');
        entry.resolve({ ...(entry.req as object), ok: true, result: { op: 'load', data } });
      },
      resolveNextSim(data: unknown) {
        const entry = state.sims.shift();
        if (!entry) throw new Error('no hay simulate pendiente');
        entry.resolve({ ...(entry.req as object), ok: true, result: { op: 'simulate', data } });
      },
    };
    (window as unknown as TestWindow).__fakeEngine = state;
    (window as unknown as TestWindow).__engineExecutor = {
      execute(request: unknown) {
        const req = request as { command: { op: 'load' | 'simulate' }; requestId: string; projectRevision: number };
        state.calls.push({ op: req.command.op, requestId: req.requestId, projectRevision: req.projectRevision });
        return new Promise((resolve) => {
          if (req.command.op === 'load') state.loads.push({ req, resolve });
          else state.sims.push({ req, resolve });
        });
      },
    };
  });

  const ops = (): Promise<string[]> =>
    page.evaluate(() => (window as unknown as TestWindow).__fakeEngine.calls.map((call) => call.op));
  const pendingLoads = (): Promise<number> =>
    page.evaluate(() => (window as unknown as TestWindow).__fakeEngine.loads.length);
  const pendingSims = (): Promise<number> =>
    page.evaluate(() => (window as unknown as TestWindow).__fakeEngine.sims.length);

  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles(fixture);
  await expect(page.locator('footer').getByText('ej0def.cad')).toBeVisible();

  const badge = page.locator('footer').getByText(/simulación estable/);
  await expect(badge).toHaveCount(0);

  // Arranca: el load queda retenido y todavía no hay paso.
  await page.keyboard.press('Space');
  await expect.poll(ops).toEqual(['load']);
  await expect(badge).toHaveCount(0);

  // Sin resolver el load no se despacha ningún simulate.
  await expect.poll(pendingSims).toBe(0);
  expect(await ops()).toEqual(['load']);

  // Recién al resolver el load se despacha el simulate, también retenido.
  await page.evaluate((data) => (window as unknown as TestWindow).__fakeEngine.resolveNextLoad(data), snapshot);
  await expect.poll(ops).toEqual(['load', 'simulate']);
  await expect(badge).toHaveCount(0);

  // Paro con el simulate pendiente: la respuesta tardía no reactiva nada.
  await page.keyboard.press('Space');
  await page.evaluate((data) => (window as unknown as TestWindow).__fakeEngine.resolveNextSim(data), cannedResult);
  await page.waitForTimeout(300);
  await expect(badge).toHaveCount(0);

  // Segundo arranque: con load y simulate resueltos aparece el paso del fake.
  await page.keyboard.press('Space');
  await expect.poll(pendingLoads).toBe(1);
  await page.evaluate((data) => (window as unknown as TestWindow).__fakeEngine.resolveNextLoad(data), snapshot);
  await expect.poll(pendingSims).toBe(1);
  await page.evaluate((data) => (window as unknown as TestWindow).__fakeEngine.resolveNextSim(data), cannedResult);
  await expect(badge).toHaveText(/simulación estable · 3/);

  // El paro vuelve a dejar la simulación sin paso.
  await page.keyboard.press('Space');
  await expect(badge).toHaveCount(0);

  // Sólo el fake habló con la App: el motor TS por defecto nunca corrió.
  expect(await ops()).toEqual(['load', 'simulate', 'load', 'simulate']);
});
