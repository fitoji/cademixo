import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

/**
 * Prueba de la App real contra un ejecutor que SÓLO implementa `execute`.
 *
 * El resultado del fake es deliberadamente distinto del que produciría el motor
 * TypeScript (3 aparatos energizados con ids que no existen en el dibujo): si la
 * App cayera a un cálculo síncrono, el badge no podría mostrar 3.
 *
 * Las respuestas se retienen a propósito: con la cola de la sesión y el orden de
 * las promesas se prueba, sin esperas arbitrarias, que una respuesta vieja
 * —exitosa o fallida— no publica nada ni detiene una corrida más nueva.
 */
const fixture = fileURLToPath(new URL('../test/fixtures/ej0def.cad', import.meta.url));
const dosHojas = fileURLToPath(new URL('../test/fixtures/inversion-giro-cej.cade', import.meta.url));

const snapshot = { devices: [], supply: [0, 1] };

/** Resultado del fake: `count` aparatos con ids que no existen en ningún dibujo. */
const resultWith = (count: number) => ({
  energized: Array.from({ length: count }, (_, index) => `${999 - index}:0`),
  closed: [],
  loads: [],
  iterations: 1,
  stable: true,
  oscillating: null,
  fault: null,
  motorDirections: [],
  flow: { carrying: [], reversed: [] },
});

const cannedResult = resultWith(3);

/** Paso con cortocircuito: el motor lo entrega y la App lo detiene y lo muestra. */
const faultResult = {
  ...resultWith(0),
  fault: { kind: 'short', nets: [0, 1], recordIds: [12], culprit: null, tags: ['+', 'N'], shortNode: null },
};

/**
 * Paso con un corte cuyo nodo de cableado es explícito: la marca del lienzo cae
 * exactamente en ese punto, así que el caso puede comprobar DÓNDE se dibuja y
 * no sólo que se dibuja.
 */
const shortNode = { key: 'cruce-12', sheet: 0, x: 120, y: 80, kind: 'corner', records: [12] };
const crossResult = {
  ...resultWith(0),
  fault: { kind: 'short', nets: [0, 1], recordIds: [12], culprit: null, tags: ['+', 'N'], shortNode },
};

interface FakeCall {
  op: string;
  requestId: string;
  projectRevision: number;
}

interface FakeEntry {
  req: unknown;
  resolve: (response: unknown) => void;
  reject: (reason: unknown) => void;
}

type TestWindow = Window & {
  __fakeEngine: {
    calls: FakeCall[];
    loads: FakeEntry[];
    sims: FakeEntry[];
    resolveNextLoad: (data: unknown) => void;
    resolveNextSim: (data: unknown) => void;
    failNextSim: () => void;
    rejectNextSim: () => void;
  };
  __engineExecutor?: { execute: (request: unknown) => Promise<unknown> };
};

/** Instala el ejecutor falso con respuestas retenidas y sus tres desenlaces. */
async function instalarFake(page: Page): Promise<void> {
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
      failNextSim() {
        const entry = state.sims.shift();
        if (!entry) throw new Error('no hay simulate pendiente');
        entry.resolve({
          ...(entry.req as object),
          ok: false,
          error: { code: 'engine_not_loaded', message: 'no hay revisión cargada' },
        });
      },
      rejectNextSim() {
        const entry = state.sims.shift();
        if (!entry) throw new Error('no hay simulate pendiente');
        entry.reject(new Error('el ejecutor dejó de responder'));
      },
    };
    (window as unknown as TestWindow).__fakeEngine = state;
    (window as unknown as TestWindow).__engineExecutor = {
      execute(request: unknown) {
        const req = request as { command: { op: 'load' | 'simulate' }; requestId: string; projectRevision: number };
        state.calls.push({ op: req.command.op, requestId: req.requestId, projectRevision: req.projectRevision });
        return new Promise((resolve, reject) => {
          if (req.command.op === 'load') state.loads.push({ req, resolve, reject });
          else state.sims.push({ req, resolve, reject });
        });
      },
    };
  });
}

const ops = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as TestWindow).__fakeEngine.calls.map((call) => call.op));
const pendingLoads = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as TestWindow).__fakeEngine.loads.length);
const pendingSims = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as TestWindow).__fakeEngine.sims.length);
const resolveLoad = (page: Page): Promise<void> =>
  page.evaluate((data) => (window as unknown as TestWindow).__fakeEngine.resolveNextLoad(data), snapshot);
const resolveSim = (page: Page, count = 3): Promise<void> =>
  page.evaluate((data) => (window as unknown as TestWindow).__fakeEngine.resolveNextSim(data), resultWith(count));
const failSim = (page: Page): Promise<void> =>
  page.evaluate(() => (window as unknown as TestWindow).__fakeEngine.failNextSim());
/** Libera el simulate pendiente con el corte de nodo conocido. */
const resolveCorte = (page: Page): Promise<void> =>
  page.evaluate(
    (data) => (window as unknown as TestWindow).__fakeEngine.resolveNextSim(data),
    crossResult,
  );
const rejectSim = (page: Page): Promise<void> =>
  page.evaluate(() => (window as unknown as TestWindow).__fakeEngine.rejectNextSim());

const badge = (page: Page) => page.locator('footer').getByText(/simulación estable/);
const detener = (page: Page) => page.getByRole('button', { name: 'Detener simulación' });
const simular = (page: Page) => page.getByRole('button', { name: 'Simular' });
const marca = (page: Page) => page.locator('[data-run-document]');
const lienzo = (page: Page) => page.getByRole('application', { name: /Lienzo del esquema/ });

/**
 * Edita el documento visible moviendo un componente: es la edición más barata
 * que cambia el texto y por lo tanto la revisión del dibujo. Los fixtures dejan
 * algunos componentes debajo de la paleta, así que se prueba cuál recibe el
 * puntero antes de arrastrarlo.
 */
async function moverComponente(page: Page): Promise<void> {
  const items = lienzo(page).locator('g[data-id]');
  await expect.poll(async () => items.count()).toBeGreaterThan(0);
  const total = await items.count();
  const viewport = page.viewportSize();
  for (let index = 0; index < total; index += 1) {
    const component = items.nth(index);
    const bounds = await component.boundingBox();
    if (!bounds || bounds.width < 2 || bounds.height < 2) continue;
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    if (viewport && (x < 0 || y < 0 || x > viewport.width || y > viewport.height)) continue;
    try {
      await component.click({ trial: true });
    } catch {
      continue;
    }
    const transform = await component.getAttribute('transform');
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 24, y + 18, { steps: 4 });
    await page.mouse.up();
    await expect(component).not.toHaveAttribute('transform', transform ?? '');
    return;
  }
  throw new Error('ningún componente del lienzo recibió el arrastre');
}

/** Abre el documento de dos hojas y espera a que sea el visible. */
async function abrirDosHojas(page: Page): Promise<void> {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles(dosHojas);
  await expect(page.locator('footer').getByText('inversion-giro-cej.cade')).toBeVisible();
}

test('la App arranca, muestra un paso y frena con un ejecutor que sólo implementa execute', async ({ page }) => {
  await instalarFake(page);
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles(fixture);
  await expect(page.locator('footer').getByText('ej0def.cad')).toBeVisible();

  const estable = badge(page);
  await expect(estable).toHaveCount(0);

  // Arranca: el load queda retenido y todavía no hay paso.
  await page.keyboard.press('Space');
  await expect.poll(() => ops(page)).toEqual(['load']);
  await expect(estable).toHaveCount(0);

  // Sin resolver el load no se despacha ningún simulate.
  await expect.poll(() => pendingSims(page)).toBe(0);
  expect(await ops(page)).toEqual(['load']);

  // Recién al resolver el load se despacha el simulate, también retenido.
  await resolveLoad(page);
  await expect.poll(() => ops(page)).toEqual(['load', 'simulate']);
  await expect(estable).toHaveCount(0);

  // Paro con el simulate pendiente: la respuesta tardía no reactiva nada.
  await page.keyboard.press('Space');
  await resolveSim(page, 3);
  await page.waitForTimeout(300);
  await expect(estable).toHaveCount(0);

  // Segundo arranque: con load y simulate resueltos aparece el paso del fake.
  await page.keyboard.press('Space');
  await expect.poll(() => pendingLoads(page)).toBe(1);
  await resolveLoad(page);
  await expect.poll(() => pendingSims(page)).toBe(1);
  await resolveSim(page, 3);
  await expect(estable).toHaveText(/simulación estable · 3/);

  // El paro vuelve a dejar la simulación sin paso.
  await page.keyboard.press('Space');
  await expect(estable).toHaveCount(0);

  // Sólo el fake habló con la App: el motor TS por defecto nunca corrió.
  expect(await ops(page)).toEqual(['load', 'simulate', 'load', 'simulate']);
});

test('simular A y mirar B: A sigue viva, B no se simula y cambiar de hoja no recarga', async ({ page }) => {
  await instalarFake(page);
  await abrirDosHojas(page);

  await page.keyboard.press('Space');
  await expect.poll(() => pendingLoads(page)).toBe(1);
  await resolveLoad(page);
  await expect.poll(() => pendingSims(page)).toBe(1);

  // Navegar las hojas del dueño no recarga ni reinicia su circuito.
  await page.getByTitle('Hoja 2').click();
  await page.getByTitle('Hoja 1').click();
  expect(await ops(page)).toEqual(['load', 'simulate']);

  // Mirar otra pestaña: la corrida sigue siendo de A y B no muestra su paso.
  await page.getByRole('tab', { name: /motor_con_inversion_giro\.cad/ }).click();
  await expect(marca(page)).toContainText('inversion-giro-cej.cade');
  await expect(badge(page)).toHaveCount(0);
  await expect(detener(page)).toHaveAttribute('aria-pressed', 'true');

  // La respuesta retenida de A se libera mientras se mira B: se aplica a A.
  await resolveSim(page, 3);
  await page.getByRole('tab', { name: /inversion-giro-cej\.cade/ }).click();
  await expect(badge(page)).toHaveText(/simulación estable · 3/);
  expect(await ops(page)).toEqual(['load', 'simulate']);
});

test('el Stop actúa sobre la corrida aunque se esté mirando otro documento', async ({ page }) => {
  await instalarFake(page);
  await abrirDosHojas(page);

  await page.keyboard.press('Space');
  await expect.poll(() => pendingLoads(page)).toBe(1);
  await resolveLoad(page);
  await expect.poll(() => pendingSims(page)).toBe(1);
  await resolveSim(page, 3);
  await expect(badge(page)).toHaveText(/simulación estable · 3/);

  // Con B a la vista, el único Stop detiene a A y no cambia de pestaña.
  await page.getByRole('tab', { name: /motor_con_inversion_giro\.cad/ }).click();
  await expect(badge(page)).toHaveCount(0);
  await detener(page).click();
  await expect(simular(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(marca(page)).toHaveCount(0);
  await expect(page.getByRole('tab', { name: /motor_con_inversion_giro\.cad/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  // Y A quedó sin paso: volver a mirarlo no resucita la corrida detenida.
  await page.getByRole('tab', { name: /inversion-giro-cej\.cade/ }).click();
  await expect(badge(page)).toHaveCount(0);
  expect(await ops(page)).toEqual(['load', 'simulate']);
});

test('una respuesta exitosa y una caída de transporte viejas no tocan la corrida nueva', async ({ page }) => {
  await instalarFake(page);
  await abrirDosHojas(page);

  // Corrida 1: load aceptado y simulate RETENIDO.
  await page.keyboard.press('Space');
  await expect.poll(() => pendingLoads(page)).toBe(1);
  await resolveLoad(page);
  await expect.poll(() => pendingSims(page)).toBe(1);

  // Stop y arranque de la corrida 2: su load queda detrás del simulate retenido.
  await detener(page).click();
  await page.keyboard.press('Space');

  // La respuesta EXITOSA de la corrida 1 llega ahora: no publica nada y la
  // corrida 2 sigue viva con su propio load pendiente.
  await resolveSim(page, 7);
  await expect.poll(() => pendingLoads(page)).toBe(1);
  await expect(badge(page)).toHaveCount(0);
  await expect(detener(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(marca(page)).toContainText('inversion-giro-cej.cade');

  await resolveLoad(page);
  await expect.poll(() => pendingSims(page)).toBe(1);
  await resolveSim(page, 3);
  await expect(badge(page)).toHaveText(/simulación estable · 3/);

  // Corrida 3 con su simulate retenido: ahora llega una CAÍDA DE TRANSPORTE de la
  // corrida anterior. No puede detener la nueva.
  await page.keyboard.press('Space');
  await expect(badge(page)).toHaveCount(0);
  await page.keyboard.press('Space');
  await expect.poll(() => pendingLoads(page)).toBe(1);
  await resolveLoad(page);
  await expect.poll(() => pendingSims(page)).toBe(1);
  await detener(page).click();
  await page.keyboard.press('Space');

  await rejectSim(page);
  await expect.poll(() => pendingLoads(page)).toBe(1);
  await expect(detener(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(marca(page)).toContainText('inversion-giro-cej.cade');
  await expect(badge(page)).toHaveCount(0);

  await resolveLoad(page);
  await expect.poll(() => pendingSims(page)).toBe(1);
  await resolveSim(page, 3);
  await expect(badge(page)).toHaveText(/simulación estable · 3/);
});

test('un corte detectado en segundo plano se atribuye a su dueño y no toca la pestaña visible', async ({
  page,
}) => {
  await instalarFake(page);
  await abrirDosHojas(page);

  // A simula; con el paso retenido, se pasa a mirar el otro documento.
  await page.keyboard.press('Space');
  await expect.poll(() => pendingLoads(page)).toBe(1);
  await resolveLoad(page);
  await expect.poll(() => pendingSims(page)).toBe(1);
  await page.getByRole('tab', { name: /motor_con_inversion_giro\.cad/ }).click();
  await expect(marca(page)).toContainText('inversion-giro-cej.cade');

  // La respuesta con cortocircuito llega mientras se mira B.
  await page.evaluate((data) => (window as unknown as TestWindow).__fakeEngine.resolveNextSim(data), faultResult);

  // El aviso nombra al dueño: no aparenta que sea del documento visible.
  const dialogo = page.getByRole('dialog').filter({ hasText: 'Se ha producido un cortocircuito' });
  await expect(dialogo).toBeVisible();
  await expect(dialogo).toContainText('en «inversion-giro-cej.cade», que sigue abierto en otra pestaña');

  // La corrida de A está detenida y B sigue siendo la pestaña visible, sin paso.
  await expect(marca(page)).toHaveCount(0);
  await dialogo.getByRole('button', { name: 'Aceptar' }).click();
  await expect(dialogo).toBeHidden();
  await expect(simular(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('tab', { name: /motor_con_inversion_giro\.cad/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(badge(page)).toHaveCount(0);
  expect(await ops(page)).toEqual(['load', 'simulate']);
});

test('la marca del corte pertenece a su documento, no a la pestaña visible', async ({ page }) => {
  await instalarFake(page);
  await abrirDosHojas(page);

  // A (el .cade de dos hojas) simula y su simulate queda retenido.
  await page.keyboard.press('Space');
  await expect.poll(() => pendingLoads(page)).toBe(1);
  await resolveLoad(page);
  await expect.poll(() => pendingSims(page)).toBe(1);

  // Se pasa a mirar B y el corte de A llega en ese momento.
  await page.getByRole('tab', { name: /motor_con_inversion_giro\.cad/ }).click();
  await expect(marca(page)).toContainText('inversion-giro-cej.cade');
  await resolveCorte(page);

  const dialogo = page.getByRole('dialog').filter({ hasText: 'Se ha producido un cortocircuito' });
  await expect(dialogo).toBeVisible();
  await expect(dialogo).toContainText('en «inversion-giro-cej.cade», que sigue abierto en otra pestaña');
  await dialogo.getByRole('button', { name: 'Aceptar' }).click();
  await expect(dialogo).toBeHidden();

  // El corte es de A: la hoja que se mira (B) no marca nada.
  await expect(page.locator('circle.mark')).toHaveCount(0);

  // Volver a A encuentra la marca en el nodo del corte, y la fila de avisos.
  await page.getByRole('tab', { name: /inversion-giro-cej\.cade/ }).click();
  const marcaCorte = page.locator('circle.mark');
  await expect(marcaCorte).toHaveCount(1);
  await expect(marcaCorte).toHaveAttribute('cx', '120');
  await expect(marcaCorte).toHaveAttribute('cy', '80');
  await page.locator('footer').getByRole('button', { name: /aviso/ }).click();
  await expect(page.getByText(/Cortocircuito detectado al simular en el cruce de conductores/)).toBeVisible();

  // Editar A es una revisión nueva: el aviso y su marca se retiran.
  await moverComponente(page);
  await expect(page.locator('circle.mark')).toHaveCount(0);
  await expect(page.getByText(/Cortocircuito detectado al simular/)).toHaveCount(0);
});

test('un rechazo del motor de una corrida detenida no borra el paso de la nueva', async ({ page }) => {
  await instalarFake(page);
  await abrirDosHojas(page);

  // Corrida 1 con su simulate retenido.
  await page.keyboard.press('Space');
  await expect.poll(() => pendingLoads(page)).toBe(1);
  await resolveLoad(page);
  await expect.poll(() => pendingSims(page)).toBe(1);

  // Se detiene la 1 y se arranca de nuevo mientras la respuesta vieja sigue retenida.
  await detener(page).click();
  await page.keyboard.press('Space');

  // El motor rechaza el paso de la corrida 1 (sin caída de transporte).
  await failSim(page);
  await expect.poll(() => pendingLoads(page)).toBe(1);
  await expect(detener(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(badge(page)).toHaveCount(0);

  // La corrida nueva publica SU paso: el rechazo viejo no se lo llevó puesto.
  await resolveLoad(page);
  await expect.poll(() => pendingSims(page)).toBe(1);
  await resolveSim(page, 3);
  await expect(badge(page)).toHaveText(/simulación estable · 3/);

  // Detenerla deja todo apagado y sin corrida marcada.
  await page.keyboard.press('Space');
  await expect(badge(page)).toHaveCount(0);
  await expect(marca(page)).toHaveCount(0);
});
