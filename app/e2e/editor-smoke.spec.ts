import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const fixture = fileURLToPath(new URL('../test/fixtures/ej0def.cad', import.meta.url));
const noExtensionFile = fileURLToPath(new URL('../samples/bornesocultos/tresbornesoculto', import.meta.url));
const pickerTarget = fileURLToPath(new URL('../test/fixtures/luz-con-interruptor.cade', import.meta.url));
const pickerFiles = {
  'current.cad': Array.from(readFileSync(fixture)),
  'next.cade': Array.from(readFileSync(pickerTarget)),
};

type OpenGuardState = { calls: number; messages: string[]; answer: boolean };
type PickerState = {
  openCalls: number;
  saveCalls: number;
  writeHandles: string[];
  failWrites: boolean;
  deferWrites: boolean;
  /** Últimos bytes escritos por nombre de archivo. */
  written: Record<string, number[]>;
  /** Cierre de escritura detenido: lo suelta el test para observar el orden. */
  releaseClose: (() => void) | null;
};
type TestWindow = Window & { __openGuardState: OpenGuardState; __pickerState?: PickerState };

async function getOpenGuardState(page: import('@playwright/test').Page): Promise<OpenGuardState> {
  return page.evaluate(() => ({ ...(window as TestWindow).__openGuardState }));
}

/** Suelta la escritura detenida: la finalización sigue con su destino capturado. */
async function releaseWrites(page: import('@playwright/test').Page): Promise<void> {
  await page.evaluate(() => {
    const state = (window as TestWindow).__pickerState;
    const release = state?.releaseClose ?? null;
    if (state) state.releaseClose = null;
    release?.();
  });
}

async function getDocumentSnapshot(page: import('@playwright/test').Page) {
  const canvas = page.getByRole('application', { name: /Lienzo del esquema/ });
  return {
    fileName: await page.locator('footer').getByText(/\.(?:cad|cade)$/).first().innerText(),
    components: await canvas.locator('g[data-id]').evaluateAll((nodes) =>
      nodes.map((node) => `${node.getAttribute('data-id')}:${node.getAttribute('transform')}:${node.innerHTML}`),
    ),
  };
}

type DragTarget = { component: import('@playwright/test').Locator; x: number; y: number };

/**
 * Finds a component whose bounding-box centre actually hit-tests to itself and lies
 * inside the viewport. Loaded fixtures place their first component under the palette or
 * outside the visible area, so the first `g[data-id]` is not a safe drag target.
 */
async function findDraggableComponent(page: import('@playwright/test').Page): Promise<DragTarget> {
  const canvas = page.getByRole('application', { name: /Lienzo del esquema/ });
  const components = canvas.locator('g[data-id]');
  // El dibujo llega del archivo de muestra por `fetch`: sin registros no hay
  // nada que arrastrar y la búsqueda terminaría antes de tiempo.
  await expect.poll(async () => components.count()).toBeGreaterThan(0);
  const total = await components.count();
  const viewport = page.viewportSize();

  for (let index = 0; index < total; index += 1) {
    const component = components.nth(index);
    const bounds = await component.boundingBox();
    if (!bounds || bounds.width < 2 || bounds.height < 2) continue;

    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    if (viewport && (x < 0 || y < 0 || x > viewport.width || y > viewport.height)) continue;

    const dataId = await component.getAttribute('data-id');
    const reached = await page.evaluate(
      ({ pointX, pointY, id }) =>
        document.elementFromPoint(pointX, pointY)?.closest('g[data-id]')?.getAttribute('data-id') === id,
      { pointX: x, pointY: y, id: dataId },
    );
    if (reached) return { component, x, y };
  }

  throw new Error('No canvas component is reachable for a drag');
}

async function makeDocumentDirty(page: import('@playwright/test').Page): Promise<void> {
  const target = await findDraggableComponent(page);

  const originalTransform = await target.component.getAttribute('transform');
  await page.mouse.move(target.x, target.y);
  await page.mouse.down();
  await page.mouse.move(target.x + 24, target.y + 18, { steps: 4 });
  await page.mouse.up();

  await expect(target.component).not.toHaveAttribute('transform', originalTransform ?? '');
  await expect(page.locator('footer span.bg-warn')).toBeVisible();
}

/**
 * The Archivo menu renders the platform shortcut inside each item's accessible name
 * ("Guardar ⌘S", "Guardar como… ⇧⌘S"), so an exact match on "Guardar" never resolves
 * and a plain substring match also reaches "Guardar como…".
 */
function saveMenuItem(page: import('@playwright/test').Page) {
  return page.getByRole('menuitem', { name: /^Guardar(?! como)/ });
}

async function installPickerStubs(
  page: import('@playwright/test').Page,
  openFiles: Array<keyof typeof pickerFiles | null>,
  failWrites = false,
  deferWrites = false,
): Promise<void> {
  await page.evaluate(({ files, queuedFiles, shouldFailWrites, shouldDeferWrites }) => {
    const state: PickerState = {
      openCalls: 0,
      saveCalls: 0,
      writeHandles: [],
      failWrites: shouldFailWrites,
      deferWrites: shouldDeferWrites,
      written: {},
      releaseClose: null,
    };
    (window as TestWindow).__pickerState = state;
    const createHandle = (name: keyof typeof files) => {
      let current = Uint8Array.from(files[name]);
      let pending = current;
      return {
        name,
        // Un handle real sabe comparar entradas: así la app puede probar si un
        // destino ya pertenece a otra pestaña antes de sobrescribirlo.
        async isSameEntry(other: { name?: string }) {
          return other?.name === name;
        },
        async getFile() {
          return new File([current], name, { type: 'application/octet-stream' });
        },
        async createWritable() {
          return {
            async write(chunk: Uint8Array | string) {
              state.writeHandles.push(name);
              if (state.failWrites) throw new Error('test write failed');
              pending = typeof chunk === 'string' ? new TextEncoder().encode(chunk) : new Uint8Array(chunk);
            },
            async close() {
              // Con la escritura detenida, el test decide cuándo termina.
              if (state.deferWrites) {
                await new Promise<void>((resolve) => {
                  state.releaseClose = resolve;
                });
              }
              current = pending;
              state.written[name] = Array.from(pending);
            },
            async abort() {},
          };
        },
      };
    };

    Object.defineProperty(window, 'showOpenFilePicker', {
      configurable: true,
      value: async () => {
        const name = queuedFiles[state.openCalls++];
        if (name === null || name === undefined) throw new DOMException('Picker cancelled', 'AbortError');
        return [createHandle(name)];
      },
    });
    Object.defineProperty(window, 'showSaveFilePicker', {
      configurable: true,
      value: async () => {
        state.saveCalls += 1;
        return createHandle('current.cad');
      },
    });
  }, { files: pickerFiles, queuedFiles: openFiles, shouldFailWrites: failWrites, shouldDeferWrites: deferWrites });
}

async function openFromMenu(page: import('@playwright/test').Page): Promise<void> {
  await page.getByRole('menuitem', { name: 'Archivo', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Abrir…', exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  // Exercise the supported fallback picker/download paths instead of native OS dialogs.
  await page.addInitScript(() => {
    const state: OpenGuardState = { calls: 0, messages: [], answer: false };
    (window as TestWindow).__openGuardState = state;
    Object.defineProperty(window, 'confirm', {
      configurable: true,
      value: (message: string) => {
        state.calls += 1;
        state.messages.push(message);
        return state.answer;
      },
    });
    Object.defineProperty(window, 'showOpenFilePicker', { configurable: true, value: undefined });
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: undefined });
  });
});

test('starts with the first sample loaded', async ({ page }) => {
  await page.goto('/');

  await expect(page.locator('footer').getByText('motor_con_inversion_giro.cad')).toBeVisible();
  await expect(page.getByRole('application', { name: /Lienzo del esquema/ })).toBeVisible();
});

test('opens a local .cad file through the file input', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles(fixture);

  await expect(page.locator('footer').getByText('ej0def.cad')).toBeVisible();
  expect((await getOpenGuardState(page)).calls).toBe(0);
});

test('abre un archivo CADe aunque no tenga extensión .cad', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles(noExtensionFile);

  await expect(page.locator('footer').getByText('tresbornesoculto')).toBeVisible();
});

test('abrir con cambios sin guardar anexa una pestaña y conserva la sucia', async ({ page }) => {
  await page.goto('/');
  await makeDocumentDirty(page);
  // Huella estructural: ids y posiciones, sin estilos en línea transitorios de
  // la animación del arrastre.
  const huella = async (): Promise<string[]> =>
    page
      .getByRole('application', { name: /Lienzo del esquema/ })
      .locator('g[data-id]')
      .evaluateAll((nodes) => nodes.map((node) => `${node.getAttribute('data-id')}@${node.getAttribute('transform')}`));
  const before = await huella();
  const descargas: string[] = [];
  page.on('download', (download) => descargas.push(download.suggestedFilename()));

  await page.locator('input[type="file"]').setInputFiles(fixture);

  // Abrir no pregunta ni guarda: anexa y deja la anterior con sus cambios.
  await expect(page.locator('footer').getByText('ej0def.cad')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(2);
  expect((await getOpenGuardState(page)).calls).toBe(0);
  expect(descargas).toEqual([]);

  // La pestaña anterior conserva sus cambios y su dibujo intacto.
  const muestra = page.getByRole('tab', { name: /motor_con_inversion_giro\.cad/ });
  await expect(muestra.getByText('sin guardar')).toBeVisible();
  await muestra.click();
  expect(await huella()).toEqual(before);
  await expect(page.locator('footer span.bg-warn')).toBeVisible();
});

test('un guardado diferido limpia su pestaña aunque otra esté visible al terminar', async ({ page }) => {
  await page.goto('/');
  await installPickerStubs(page, ['current.cad', 'next.cade'], false, true);
  await openFromMenu(page);
  await expect(page.locator('footer').getByText('current.cad')).toBeVisible();
  await makeDocumentDirty(page);

  await page.getByRole('menuitem', { name: 'Archivo', exact: true }).click();
  await saveMenuItem(page).click();
  await expect.poll(async () => page.evaluate(() => (window as TestWindow).__pickerState?.writeHandles.length)).toBe(1);

  // Cambiar de pestaña ya no espera al guardado: la finalización es de A.
  await openFromMenu(page);
  await expect(page.locator('footer').getByText('next.cade')).toBeVisible();
  await makeDocumentDirty(page);
  const pestanaA = page.getByRole('tab', { name: /^current\.cad/ });
  const pestanaB = page.getByRole('tab', { name: /^next\.cade/ });
  await expect(pestanaB.getByText('sin guardar')).toBeVisible();

  await releaseWrites(page);

  // Sólo A queda limpia; la pestaña visible conserva su marca.
  await expect(pestanaA.getByText('sin guardar')).toHaveCount(0);
  await expect(pestanaB.getByText('sin guardar')).toBeVisible();
  await expect(pestanaB).toHaveAttribute('aria-selected', 'true');

  // Los bytes fueron al destino capturado y son la revisión editada de A.
  const escrito = await page.evaluate(() => (window as TestWindow).__pickerState?.written ?? {});
  expect(Object.keys(escrito)).toEqual(['current.cad']);
  const bytes = escrito['current.cad'] ?? [];
  expect(bytes.length).toBeGreaterThan(0);
  expect(bytes.slice(0, 9)).toEqual(pickerFiles['current.cad'].slice(0, 9));
  expect(bytes).not.toEqual(pickerFiles['current.cad']);
});

test('editar mientras un guardado está pendiente deja la pestaña sucia', async ({ page }) => {
  await page.goto('/');
  await installPickerStubs(page, ['current.cad'], false, true);
  await openFromMenu(page);
  await expect(page.locator('footer').getByText('current.cad')).toBeVisible();
  await makeDocumentDirty(page);

  await page.getByRole('menuitem', { name: 'Archivo', exact: true }).click();
  await saveMenuItem(page).click();
  await expect.poll(async () => page.evaluate(() => (window as TestWindow).__pickerState?.writeHandles.length)).toBe(1);

  // Otra edición con la escritura en vuelo no está en el archivo.
  await makeDocumentDirty(page);
  await releaseWrites(page);

  await expect(page.getByRole('tab', { name: /^current\.cad/ }).getByText('sin guardar')).toBeVisible();
  await expect(page.locator('footer span.bg-warn')).toBeVisible();
});

test('Guardar como… no escribe sobre el archivo de otra pestaña abierta', async ({ page }) => {
  await page.goto('/');
  await installPickerStubs(page, ['current.cad', 'next.cade']);
  await openFromMenu(page);
  await openFromMenu(page);
  await expect(page.locator('footer').getByText('next.cade')).toBeVisible();
  await makeDocumentDirty(page);

  // El selector de destino devuelve current.cad, que ya tiene dueño abierto.
  await page.getByRole('menuitem', { name: 'Archivo', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Guardar como' }).click();
  await page.getByRole('menuitem', { name: 'Esquema CADe (.cad)' }).click();

  await expect(page.getByText(/no se guardó: «current\.cad» pertenece a otro documento abierto/)).toBeVisible();
  expect(await page.evaluate(() => (window as TestWindow).__pickerState?.writeHandles)).toEqual([]);
  await expect(page.getByRole('tab')).toHaveCount(3);
  await expect(page.getByRole('tab', { name: /^next\.cade/ }).getByText('sin guardar')).toBeVisible();
  await expect(page.locator('footer span.bg-warn')).toBeVisible();
});

test('a clean File System Access open does not prompt and adopts the selected handle', async ({ page }) => {
  await page.goto('/');
  await installPickerStubs(page, ['current.cad']);

  await openFromMenu(page);

  await expect(page.locator('footer').getByText('current.cad')).toBeVisible();
  expect((await getOpenGuardState(page)).calls).toBe(0);
  expect((await page.evaluate(() => (window as TestWindow).__pickerState?.openCalls))).toBe(1);
});

test('cancelling a File System Access picker does not prompt or alter a dirty document', async ({ page }) => {
  await page.goto('/');
  await installPickerStubs(page, ['current.cad', null]);
  await openFromMenu(page);
  await expect(page.locator('footer').getByText('current.cad')).toBeVisible();
  await makeDocumentDirty(page);
  const before = await getDocumentSnapshot(page);

  await openFromMenu(page);

  await expect.poll(async () => page.evaluate(() => (window as TestWindow).__pickerState?.openCalls)).toBe(2);
  expect((await getOpenGuardState(page)).calls).toBe(0);
  expect(await getDocumentSnapshot(page)).toEqual(before);

  await page.getByRole('menuitem', { name: 'Archivo', exact: true }).click();
  await saveMenuItem(page).click();
  await expect.poll(async () => page.evaluate(() => (window as TestWindow).__pickerState?.writeHandles.length)).toBe(1);
  expect(await page.evaluate(() => (window as TestWindow).__pickerState?.writeHandles)).toEqual(['current.cad']);
});

test('un guardado fallido al cerrar deja la pestaña abierta y sucia', async ({ page }) => {
  await page.goto('/');
  await installPickerStubs(page, ['current.cad'], true);
  await openFromMenu(page);
  await expect(page.locator('footer').getByText('current.cad')).toBeVisible();
  await makeDocumentDirty(page);
  const before = await getDocumentSnapshot(page);

  await page.getByRole('button', { name: 'Cerrar current.cad' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Cerrar con cambios sin guardar' });
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole('button', { name: 'Guardar' }).click();

  await expect(page.getByText(/no se guardó: test write failed/)).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(2);
  expect(await getDocumentSnapshot(page)).toEqual(before);
  await expect(page.locator('footer span.bg-warn')).toBeVisible();

  // Con la escritura sana, el mismo cierre confirma el guardado y quita la pestaña.
  await page.evaluate(() => {
    const state = (window as TestWindow).__pickerState;
    if (state) state.failWrites = false;
  });
  await page.getByRole('button', { name: 'Cerrar current.cad' }).click();
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(page.getByRole('tab', { name: /motor_con_inversion_giro\.cad/ })).toHaveAttribute('aria-selected', 'true');
});

test('saves through Guardar como… and downloads a .cad file', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('menuitem', { name: 'Archivo', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Guardar como' }).click();
  await page.getByRole('menuitem', { name: 'Esquema CADe (.cad)' }).click();

  const dialog = page.getByRole('dialog', { name: 'Guardar como esquema CADe' });
  await dialog.getByLabel('Nombre del archivo').fill('browser-smoke');

  const downloadPromise = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  const download = await downloadPromise;

  expect(download.suggestedFilename()).toBe('browser-smoke.cad');
});

test('a canvas drag can be undone back to the original component position', async ({ page }) => {
  await page.goto('/');

  const canvas = page.getByRole('application', { name: /Lienzo del esquema/ });
  const component = canvas.locator('g[data-id]').first();
  await expect(component).toBeVisible();
  const originalTransform = await component.getAttribute('transform');
  const bounds = await component.boundingBox();
  expect(bounds).not.toBeNull();
  if (!bounds) throw new Error('The first canvas component has no bounding box');

  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2 + 24, bounds.y + bounds.height / 2 + 18, { steps: 4 });
  await page.mouse.up();

  await expect(component).not.toHaveAttribute('transform', originalTransform ?? '');
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(component).toHaveAttribute('transform', originalTransform ?? '');
});

test('un arrastre previsualiza antes de soltar y confirma una sola edición', async ({ page }) => {
  await page.goto('/');

  const target = await findDraggableComponent(page);
  const originalTransform = await target.component.getAttribute('transform');
  const undo = page.getByRole('button', { name: 'Deshacer' });
  await expect(undo).toBeDisabled();

  await page.mouse.move(target.x, target.y);
  await page.mouse.down();
  await page.mouse.move(target.x + 24, target.y + 18, { steps: 4 });

  // El preview se ve antes de soltar y el documento sigue sin editar.
  await expect(target.component).not.toHaveAttribute('transform', originalTransform ?? '');
  await expect(undo).toBeDisabled();

  await page.mouse.up();

  // Soltar crea una sola edición: un deshacer vuelve al original y deja el
  // historial vacío otra vez.
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(target.component).toHaveAttribute('transform', originalTransform ?? '');
  await expect(undo).toBeDisabled();
});

test('Escape y pointercancel limpian el preview sin editar el documento', async ({ page }) => {
  await page.goto('/');

  const canvas = page.getByRole('application', { name: /Lienzo del esquema/ });
  const target = await findDraggableComponent(page);
  const originalTransform = await target.component.getAttribute('transform');
  const undo = page.getByRole('button', { name: 'Deshacer' });

  // Escape a mitad del gesto: el preview desaparece y no hay edición.
  await page.mouse.move(target.x, target.y);
  await page.mouse.down();
  await page.mouse.move(target.x + 24, target.y + 18, { steps: 4 });
  await expect(target.component).not.toHaveAttribute('transform', originalTransform ?? '');
  await page.keyboard.press('Escape');
  await expect(target.component).toHaveAttribute('transform', originalTransform ?? '');
  await expect(undo).toBeDisabled();
  await page.mouse.up();

  // pointercancel: el navegador interrumpe el gesto antes de soltar.
  await page.mouse.move(target.x, target.y);
  await page.mouse.down();
  await page.mouse.move(target.x + 24, target.y + 18, { steps: 4 });
  await expect(target.component).not.toHaveAttribute('transform', originalTransform ?? '');
  await canvas.dispatchEvent('pointercancel', { pointerId: 1, bubbles: true });
  await expect(target.component).toHaveAttribute('transform', originalTransform ?? '');
  await expect(undo).toBeDisabled();
  await page.mouse.up();
});

test('deshacer por teclado pasa por el registro de atajos', async ({ page }) => {
  await page.goto('/');

  const canvas = page.getByRole('application', { name: /Lienzo del esquema/ });
  const component = canvas.locator('g[data-id]').first();
  await expect(component).toBeVisible();
  const originalTransform = await component.getAttribute('transform');
  const bounds = await component.boundingBox();
  if (!bounds) throw new Error('The first canvas component has no bounding box');

  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2 + 24, bounds.y + bounds.height / 2 + 18, { steps: 4 });
  await page.mouse.up();
  await expect(component).not.toHaveAttribute('transform', originalTransform ?? '');

  // `mod` es ⌘ en Apple y Ctrl en el resto, igual que en el registro.
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  await page.keyboard.press(`${mod}+z`);
  await expect(component).toHaveAttribute('transform', originalTransform ?? '');
});

test('the simulate control keeps its label only in the modern style', async ({ page }) => {
  await page.goto('/');

  // Clásico es el estilo por defecto: el control es sólo icono y el nombre
  // accesible lo aporta el aria-label.
  const simulate = page.getByRole('button', { name: 'Simular' });
  await expect(simulate).toBeVisible();
  await expect(simulate).toHaveText('');

  await page.getByLabel('Tema visual').selectOption('moderno');
  await expect(simulate).toHaveText('Simular');
});

test('la barra espaciadora arranca y detiene la simulación', async ({ page }) => {
  await page.goto('/');

  const simulate = page.getByRole('button', { name: 'Simular' });
  await expect(simulate).toHaveAttribute('aria-pressed', 'false');

  // Con el foco fuera de los controles, la tecla llega al atajo global.
  await page.keyboard.press('Space');
  const stop = page.getByRole('button', { name: 'Detener simulación' });
  await expect(stop).toHaveAttribute('aria-pressed', 'true');

  await page.keyboard.press('Space');
  await expect(simulate).toHaveAttribute('aria-pressed', 'false');

  // Con el foco en el propio botón, la tecla es del botón: el navegador lo
  // activa una vez y el atajo global no se suma, así que la simulación alterna
  // una sola vez y no vuelve a arrancar.
  await simulate.click();
  const running = page.getByRole('button', { name: 'Detener simulación' });
  await expect(running).toHaveAttribute('aria-pressed', 'true');
  await running.focus();
  await page.keyboard.press('Space');
  await expect(simulate).toHaveAttribute('aria-pressed', 'false');
});

test('las pistas del lienzo muestran las teclas de la plataforma, no glyphs de Apple', async ({ page }) => {
  // ui-sdk decide Apple desde navigator.platform. Forzar Win32 hace que el test
  // sea igual en macOS y comprueba que los hints vienen del registro, no escritos a mano.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'platform', { configurable: true, value: 'Win32' });
  });
  await page.goto('/');

  const hints = page.getByText(/borra el vértice enfocado/);
  await expect(hints).toContainText('Backspace');
  await expect(hints).not.toContainText('⌫');

  await page.getByLabel('Tema visual').selectOption('moderno');
  await page.getByRole('button', { name: 'Ajustar a la ventana' }).hover();
  await expect(page.getByRole('tooltip')).toContainText('Ctrl+0');
  await expect(page.getByRole('tooltip')).not.toContainText('⌘0');
});

async function openShortcuts(page: import('@playwright/test').Page) {
  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Atajos', exact: true }).click();
  return page.getByRole('dialog', { name: 'Atajos de teclado' });
}

test('Ver → Atajos permite editar, persiste y detecta conflictos', async ({ page }) => {
  await page.goto('/');
  let dialog = await openShortcuts(page);
  await dialog.getByRole('button', { name: 'Personalizar' }).click();

  const saveRow = dialog.locator('[data-shortcut-id="save"]');
  await saveRow.getByRole('button').click();
  await page.keyboard.press('t');
  await expect(saveRow.locator('kbd')).toContainText('T');
  await expect(dialog.getByRole('status')).toContainText('Atajo actualizado');

  const undoRow = dialog.locator('[data-shortcut-id="undo"]');
  await undoRow.getByRole('button').click();
  await page.keyboard.press('t');
  await expect(dialog.getByRole('status')).toContainText('Guardar');
  await page.keyboard.press('Escape');
  await expect(undoRow.locator('kbd')).toContainText(process.platform === 'darwin' ? '⌘Z' : 'Ctrl+Z');

  await page.keyboard.press('Escape');
  await page.reload();
  dialog = await openShortcuts(page);
  await expect(dialog.locator('[data-shortcut-id="save"]').locator('kbd')).toContainText('T');

  await dialog.getByRole('button', { name: 'Restablecer' }).click();
  await expect(dialog.locator('[data-shortcut-id="save"]').locator('kbd')).toContainText(
    process.platform === 'darwin' ? '⌘S' : 'Ctrl+S',
  );
});

test('el atajo rebindeado ejecuta la acción', async ({ page }) => {
  await page.goto('/');
  const dialog = await openShortcuts(page);
  await dialog.getByRole('button', { name: 'Personalizar' }).click();
  await dialog.locator('[data-shortcut-id="delete"]').getByRole('button').click();
  await page.keyboard.press('y');
  await page.keyboard.press('Escape');

  const canvas = page.getByRole('application', { name: /Lienzo del esquema/ });
  const component = canvas.locator('g[data-id]').first();
  await expect(component).toBeVisible();
  const bounds = await component.boundingBox();
  if (!bounds) throw new Error('The first canvas component has no bounding box');
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2 + 24, bounds.y + bounds.height / 2 + 18, { steps: 4 });
  await page.mouse.up();

  const before = await getDocumentSnapshot(page);
  await page.keyboard.press('y');
  await expect.poll(async () => (await getDocumentSnapshot(page)).components).not.toEqual(before.components);
});

test('Ver → Atajos muestra los atajos agrupados por categoría', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'platform', { configurable: true, value: 'Win32' });
  });
  await page.goto('/');

  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Atajos', exact: true }).click();

  const dialog = page.getByRole('dialog', { name: 'Atajos de teclado' });
  await expect(dialog).toBeVisible();
  for (const category of ['Archivo', 'Edición', 'Ver', 'Simulación', 'Lienzo']) {
    await expect(dialog.getByRole('heading', { name: category, exact: true })).toBeVisible();
  }
  await expect(dialog).toContainText('Guardar como…');
  await expect(dialog).toContainText('Simular o detener');
  await expect(dialog).toContainText('Tab + flechas cablean');
  // Los hints vienen del registro: en Win32 se ve Ctrl+S, nunca el glyph de Apple.
  await expect(dialog).toContainText('Ctrl+S');
  await expect(dialog).not.toContainText('⌘S');
});

test('the default wire thickness reaches the canvas', async ({ page }) => {
  await page.goto('/');

  // El grosor por defecto lo pone el estilo: clásico arranca en Fino (0,12) y
  // moderno en Normal (0,34), que desde el ajuste dejó de leerse como un pelo
  // al lado de la tinta del símbolo. El path de un cable vertical tiene bbox de
  // ancho 0, así que se espera adjunto y se lee el trazo computado.
  const wire = page.locator('.wire').first();
  await wire.waitFor({ state: 'attached' });
  const strokeWidth = () => wire.evaluate((node) => parseFloat(getComputedStyle(node).strokeWidth));

  await expect.poll(strokeWidth).toBeCloseTo(0.12, 3);

  await page.getByLabel('Tema visual').selectOption('moderno');
  await expect.poll(strokeWidth).toBeCloseTo(0.34, 3);
});

test('el chrome flotante y el inspector plegable son del estilo moderno', async ({ page }) => {
  await page.goto('/');

  // Clásico: sin dock flotante y sin secciones plegables. Es el panel de
  // CADe_SIMU, donde todo está a la vista: ni details ni summary, así que el
  // teclado tampoco puede plegar nada.
  await expect(page.getByRole('button', { name: 'Grilla' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Alejar' })).toHaveCount(0);
  const target = await findDraggableComponent(page);
  await page.mouse.click(target.x, target.y);
  await expect(page.locator('details')).toHaveCount(0);
  await expect(page.locator('summary')).toHaveCount(0);

  await page.getByLabel('Tema visual').selectOption('moderno');

  // Moderno: grilla e imán son estados, no acciones.
  const grid = page.getByRole('button', { name: 'Grilla' });
  await expect(grid).toHaveAttribute('aria-pressed', 'true');
  await grid.click();
  await expect(grid).toHaveAttribute('aria-pressed', 'false');

  await expect(page.getByRole('button', { name: 'Ajustar a la ventana' }).first()).toBeVisible();

  // Y el inspector sí pliega sus grupos secundarios, con mouse y con teclado.
  const section = page.locator('details').first();
  await expect(section).toBeVisible();
  await expect(section).toHaveAttribute('open', '');
  await section.locator('summary').click();
  await expect(section).not.toHaveAttribute('open', '');
  await section.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(section).toHaveAttribute('open', '');
});

test('Neon guarda el tema y reutiliza los comandos del lienzo en una rueda', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const theme = page.getByLabel('Tema visual');
  const root = page.locator('html');
  await expect(theme).toHaveValue('clasico');
  await page.getByRole('button', { name: 'Cambiar a modo día' }).click();
  await expect(root).not.toHaveClass(/\bdark\b/);

  await theme.selectOption('neon');
  await expect(root).toHaveClass(/\bneon\b/);
  await expect(root).toHaveCSS('color-scheme', 'dark');
  const wheel = page.getByRole('toolbar', { name: 'Comandos del lienzo' });
  await expect(wheel).toHaveCSS('border-radius', '50%');
  const grid = wheel.getByRole('button', { name: 'Grilla' });
  const snap = wheel.getByRole('button', { name: 'Imán a bornes' });
  await grid.focus();
  await page.keyboard.press('ArrowRight');
  await expect(snap).toBeFocused();
  await expect(snap).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Space');
  await expect(snap).toHaveAttribute('aria-pressed', 'false');
  await grid.click();
  await expect(grid).toHaveAttribute('aria-pressed', 'false');
  await wheel.getByRole('button', { name: 'Atajos y gestos' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();

  await page.reload();
  await expect(theme).toHaveValue('neon');
  await expect(wheel).toBeVisible();
  await theme.selectOption('moderno');
  await expect(root).toHaveClass(/\bmoderno\b/);
  await expect(root).not.toHaveClass(/\bdark\b/);
  await expect(wheel).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Grilla' })).toBeVisible();
  await theme.selectOption('clasico');
  await expect(page.getByRole('button', { name: 'Grilla' })).toHaveCount(0);
});

test('el zoom flotante del moderno mueve la escala del lienzo', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Tema visual').selectOption('moderno');

  // La píldora de zoom de la esquina inferior derecha ya no existe: el
  // porcentaje vive en el cluster flotante de abajo a la izquierda.
  await expect(page.locator('div.right-3.bottom-3')).toHaveCount(0);
  const zoom = page.locator('div.bottom-3.left-3 button').nth(1);
  const original = await zoom.innerText();
  await page.getByRole('button', { name: 'Acercar' }).click();
  await expect.poll(() => zoom.innerText()).not.toBe(original);
  await page.getByRole('button', { name: 'Alejar' }).click();
  await expect.poll(() => zoom.innerText()).toBe(original);

  // Las pistas dejaron de ser una barra fija: se piden desde el dock, que abre
  // el diálogo con los atajos y los gestos del lienzo.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Atajos y gestos' }).click();
  const atajos = page.getByRole('dialog');
  await expect(atajos).toBeVisible();
  await expect(atajos.getByRole('heading', { name: 'Atajos de teclado' })).toBeVisible();
  // Los gestos del lienzo siguen ahí, en su propia sección.
  await expect(atajos.getByText('Desplazar el plano')).toBeVisible();
});

test('el inspector recuerda qué secciones plegaste', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Tema visual').selectOption('moderno');

  const target = await findDraggableComponent(page);
  await page.mouse.click(target.x, target.y);

  const sheet = page.locator('[data-slot="drawer-content"]');
  const bornes = page.locator('details').filter({ hasText: 'Bornes' });
  await expect(bornes).toHaveAttribute('open', '');

  // Camino de siempre: plegar y cerrar el Drawer a mano. Al volver a
  // seleccionar el aparato la sección sigue plegada.
  await bornes.locator('summary').click();
  await expect(bornes).not.toHaveAttribute('open', '');
  await sheet.getByRole('button', { name: 'Cerrar' }).click();
  await expect(sheet).toHaveCount(0);

  // Cerrar el Drawer retira su margen y con él se mueve el lienzo, así que el
  // punto del primer clic ya no sirve: se vuelve a buscar el componente. Cerrar
  // no cambia la selección, así que el Drawer vuelve al volver a seleccionar.
  const target2 = await findDraggableComponent(page);
  await page.keyboard.down('Shift');
  await page.mouse.click(target2.x, target2.y);
  await page.keyboard.up('Shift');
  await page.mouse.click(target2.x, target2.y);
  await expect(sheet).toBeVisible();
  const again = page.locator('details').filter({ hasText: 'Bornes' });
  await expect(again).toHaveCount(1);
  await expect(again).not.toHaveAttribute('open', '');

  // El caso que se perdía: plegar y cambiar de estilo en el mismo cuadro. El
  // `toggle` del `<details>` lo emite el navegador de forma asíncrona, y el
  // estilo clásico desmonta la sección plegable antes de que llegue: al volver
  // al moderno la sección se remonta con el estado recordado, así que si el
  // plegado no se guarda en el clic, se pierde.
  await again.locator('summary').click();
  await expect(again).toHaveAttribute('open', '');
  const sameFrame = await page.evaluate(() => {
    const findBornes = () =>
      [...document.querySelectorAll('details')].find((node) => node.textContent?.includes('Bornes'));
    const details = findBornes();
    const summary = details?.querySelector('summary');
    const theme = document.querySelector<HTMLSelectElement>('#ui-theme');
    if (!details || !summary || !theme) throw new Error('faltan la sección plegable o el tema');
    const setStyle = (value: string) => {
      // `selectedIndex` cambia el valor sin pasar por el setter que React vigila
      // para descartar los `change` repetidos, así que el evento sintético
      // cuenta como un cambio real del usuario.
      theme.selectedIndex = [...theme.options].findIndex((option) => option.value === value);
      theme.dispatchEvent(new Event('change', { bubbles: true }));
    };
    // Todo en un solo cuadro, sin darle al navegador la oportunidad de emitir
    // el `toggle` pendiente entre medio: plegar, irse al clásico (que desmonta
    // la sección) y volver al moderno (que la remonta desde el estado
    // recordado).
    summary.click();
    setStyle('clasico');
    const unmounted = !details.isConnected;
    setStyle('moderno');
    return { unmounted, open: findBornes()?.open ?? null };
  });
  // El clásico no pliega secciones: la recién plegada se desmontó de verdad
  // antes de que el navegador emitiera su `toggle`.
  expect(sameFrame.unmounted).toBe(true);
  // Y al volver al moderno sigue plegada, que es lo que el usuario pidió.
  expect(sameFrame.open).toBe(false);

  const remounted = page.locator('details').filter({ hasText: 'Bornes' });
  await expect(remounted).toHaveCount(1);
  await expect(remounted).not.toHaveAttribute('open', '');
});

test('Propiedades es un Drawer lateral: se abre al seleccionar y al pulsar avisos', async ({ page }) => {
  await page.goto('/');

  const sheet = page.locator('[data-slot="drawer-content"]');
  await expect(sheet).toHaveCount(0);

  const target = await findDraggableComponent(page);
  await page.mouse.click(target.x, target.y);

  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveAttribute('data-side', 'right');
  await expect(sheet.getByRole('heading', { name: 'Propiedades' })).toBeVisible();
  // `exact` porque el interruptor de rótulos también nombra el designador.
  await expect(sheet.getByText('Designador', { exact: true })).toBeVisible();

  // Quitar la selección (Shift+clic alterna) esconde el Drawer.
  await page.keyboard.down('Shift');
  await page.mouse.click(target.x, target.y);
  await page.keyboard.up('Shift');
  await expect(sheet).toHaveCount(0);

  // El editor sigue vivo: el Drawer es no modal y tiene un cierre explícito.
  await page.mouse.click(target.x, target.y);
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Cerrar' }).click();
  await expect(sheet).toHaveCount(0);

  // Superponer dos símbolos genera un aviso de solapamiento.
  const canvas = page.getByRole('application', { name: /Lienzo del esquema/ });
  const components = canvas.locator('g[data-id]');
  const viewport = page.viewportSize();
  const reachable: { x: number; y: number }[] = [];
  for (let i = 0, total = await components.count(); i < total && reachable.length < 2; i += 1) {
    const bounds = await components.nth(i).boundingBox();
    if (!bounds || bounds.width < 2 || bounds.height < 2) continue;
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    if (viewport && (x < 0 || y < 0 || x > viewport.width || y > viewport.height)) continue;
    reachable.push({ x, y });
  }
  expect(reachable).toHaveLength(2);
  await page.mouse.move(reachable[0]!.x, reachable[0]!.y);
  await page.mouse.down();
  await page.mouse.move(reachable[1]!.x, reachable[1]!.y, { steps: 6 });
  await page.mouse.up();

  const avisos = page.locator('footer').getByRole('button', { name: /avisos?/ });
  await expect(avisos).toBeVisible();
  await avisos.click();
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('heading', { name: /Avisos/ })).toBeVisible();
  await expect(sheet.getByText(/Símbolos superpuestos/).first()).toBeVisible();
});

test('renombrar una conexión desde Propiedades cambia el rótulo del lienzo', async ({ page }) => {
  await page.goto('/');
  const sheet = page.locator('[data-slot="drawer-content"]');
  const canvas = page.getByRole('application', { name: /Lienzo del esquema/ });
  const components = canvas.locator('g[data-id]');
  const viewport = page.viewportSize();

  let first: import('@playwright/test').Locator | null = null;
  for (let i = 0, total = await components.count(); i < total; i += 1) {
    const bounds = await components.nth(i).boundingBox();
    if (!bounds || bounds.width < 2 || bounds.height < 2) continue;
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    if (viewport && (x < 0 || y < 0 || x > viewport.width || y > viewport.height)) continue;
    const id = await components.nth(i).getAttribute('data-id');
    const reached = await page.evaluate(
      ({ pointX, pointY, recordId }) =>
        document.elementFromPoint(pointX, pointY)?.closest('g[data-id]')?.getAttribute('data-id') === recordId,
      { pointX: x, pointY: y, recordId: id },
    );
    if (!reached) continue;

    await page.mouse.click(x, y);
    const candidate = sheet.getByRole('textbox', { name: 'Conexión 1' });
    if ((await candidate.count()) > 0) {
      first = candidate;
      break;
    }
    await page.keyboard.down('Shift');
    await page.mouse.click(x, y);
    await page.keyboard.up('Shift');
  }
  expect(first).not.toBeNull();

  const input = first!;
  const original = await input.inputValue();
  await input.fill('A1');
  await input.press('Enter');
  await expect(input).toHaveValue('A1');
  await expect(canvas.getByText('A1', { exact: true }).first()).toBeVisible();
  await expect(page.locator('footer span.bg-warn')).toBeVisible();

  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(input).toHaveValue(original);
});

test('ocultar un borne y los nombres se refleja en el lienzo', async ({ page }) => {
  await page.goto('/');
  const sheet = page.locator('[data-slot="drawer-content"]');
  const canvas = page.getByRole('application', { name: /Lienzo del esquema/ });
  const components = canvas.locator('g[data-id]');
  const viewport = page.viewportSize();

  for (let i = 0, total = await components.count(); i < total; i += 1) {
    const bounds = await components.nth(i).boundingBox();
    if (!bounds || bounds.width < 2 || bounds.height < 2) continue;
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    if (viewport && (x < 0 || y < 0 || x > viewport.width || y > viewport.height)) continue;
    const id = await components.nth(i).getAttribute('data-id');
    const reached = await page.evaluate(
      ({ pointX, pointY, recordId }) =>
        document.elementFromPoint(pointX, pointY)?.closest('g[data-id]')?.getAttribute('data-id') === recordId,
      { pointX: x, pointY: y, recordId: id },
    );
    if (!reached) continue;
    await page.mouse.click(x, y);
    if ((await sheet.getByRole('checkbox', { name: /Mostrar nombre de la conexión 1/ }).count()) > 0) break;
    await page.keyboard.down('Shift');
    await page.mouse.click(x, y);
    await page.keyboard.up('Shift');
  }

  const selected = canvas.locator('g[data-id][data-sel]');
  const labels = selected.locator('text.pinlabel');
  const firstName = (await sheet.getByRole('textbox', { name: 'Conexión 1' }).inputValue()).trim();
  const exact = new RegExp(`^${firstName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
  await expect(labels.filter({ hasText: exact })).toHaveCount(1);

  // El designador (K1, M1) va con este interruptor; los nombres de las
  // conexiones NO: esos se ocultan uno por uno con «Ocultar».
  const designator = selected.locator('text.designator.left');
  await expect(designator).toHaveCount(1);

  const nombres = sheet.getByRole('checkbox', { name: 'Mostrar designador' });
  await expect(nombres).toBeChecked();
  await nombres.click();
  await expect(nombres).not.toBeChecked();
  await expect(designator).toHaveCount(0);
  // La conexión sigue rotulada: el check no toca los nombres de los bornes.
  await expect(labels.filter({ hasText: exact })).toHaveCount(1);

  // Y vuelve.
  await nombres.click();
  await expect(designator).toHaveCount(1);

  // Misma convención en las dos filas: marcado = visible, destildar oculta.
  // El check de conexión apaga el nombre; el punto del borne queda siempre.
  const bornes = selected.locator('circle.pin');
  const bornesAntes = await bornes.count();
  expect(bornesAntes).toBeGreaterThan(0);

  const mostrarNombre = sheet.getByRole('checkbox', { name: /Mostrar nombre de la conexión 1/ });
  await expect(mostrarNombre).toBeChecked();
  await mostrarNombre.click();
  await expect(mostrarNombre).not.toBeChecked();
  await expect(labels.filter({ hasText: exact })).toHaveCount(0);
  await expect(bornes).toHaveCount(bornesAntes);
  await expect(page.locator('footer span.bg-warn')).toBeVisible();
});

test('la apertura de secciones se anima sólo en el moderno', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Tema visual').selectOption('moderno');

  const target = await findDraggableComponent(page);
  await page.mouse.click(target.x, target.y);

  // `::details-content` es lo único que se puede animar sin medir alturas a
  // mano: si el navegador no soporta `interpolate-size`, la duración vuelve a
  // 0s y el plegado abre de golpe, como antes.
  const duration = await page
    .locator('details')
    .first()
    .evaluate((el) => getComputedStyle(el, '::details-content').transitionDuration);
  expect(duration).toContain('0.18s');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  const reduced = await page
    .locator('details')
    .first()
    .evaluate((el) => getComputedStyle(el, '::details-content').transitionDuration);
  expect(reduced).toBe('0s');
});
