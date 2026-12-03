import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { parse } from '../src/format/cade.ts';
import { buildProject, drawablesOf } from '../src/model/project.ts';
import { parseMixo, serializeMixo } from '../src/format/mixo.ts';

const FIXTURES = new URL('../test/fixtures/', import.meta.url);
const ARRANQUE = fileURLToPath(new URL('arranque-paro-motor-3f.cad', FIXTURES));
const SUFFIX = fileURLToPath(new URL('ej0def.cad', FIXTURES));
const MOTOR = fileURLToPath(new URL('marcha_motor.cad', FIXTURES));
const CEJ = fileURLToPath(new URL('inversion-giro-cej.cade', FIXTURES));
const CEJ_BYTES = readFileSync(CEJ);
const ARRANQUE_BYTES = readFileSync(ARRANQUE);

const footer = (page: Page) => page.locator('footer');
const canvas = (page: Page) => page.getByRole('application', { name: /Lienzo del esquema/ });
const nuevaHoja = (page: Page) => page.getByRole('button', { name: 'Nueva hoja' });
const hoja = (page: Page, index: number) => page.getByTitle(`Hoja ${index}`);
const sucio = (page: Page) => footer(page).locator('span.bg-warn');

test.beforeEach(async ({ page }) => {
  // Sin selectores nativos: en Chrome existe `showSaveFilePicker`, que no emite
  // descarga. El camino observable en el navegador de prueba es la descarga.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showOpenFilePicker', { configurable: true, value: undefined });
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: undefined });
  });
});

async function abrir(page: Page, path: string): Promise<void> {
  await page.locator('input[type="file"]').setInputFiles(path);
}

async function menu(page: Page, top: string, item: RegExp | string): Promise<void> {
  await page.getByRole('menuitem', { name: top, exact: true }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

async function guardar(page: Page): Promise<Buffer> {
  const descarga = page.waitForEvent('download');
  await menu(page, 'Archivo', /^Guardar(?! como)/);
  const download = await descarga;
  const ruta = await download.path();
  expect(ruta).not.toBeNull();
  return readFileSync(ruta!);
}

/** Cantidad de hojas y registros que ve el parser real sobre los bytes escritos. */
function pages(bytes: Buffer): { sheets: number; records: number } {
  const project = buildProject(parse(bytes.toString('latin1')));
  return { sheets: project.sheets.length, records: project.records.length };
}

/** Un componente que de verdad recibe el puntero: los fixtures dejan el primero bajo la paleta. */
async function componenteVisible(page: Page) {
  const items = canvas(page).locator('g[data-id]');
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
    const id = await component.getAttribute('data-id');
    const reached = await page.evaluate(
      ({ px, py, expected }) =>
        document.elementFromPoint(px, py)?.closest('g[data-id]')?.getAttribute('data-id') === expected,
      { px: x, py: y, expected: id },
    );
    if (reached) return { component, x, y };
  }
  throw new Error('el fixture no tiene un componente alcanzable');
}

test('agregar una hoja, guardarla, deshacerla y rehacerla', async ({ page }) => {
  await page.goto('/');
  await abrir(page, ARRANQUE);
  await expect(footer(page).getByText('arranque-paro-motor-3f.cad')).toBeVisible();
  await expect(footer(page).getByText('1 hoja', { exact: true })).toBeVisible();
  await expect(footer(page).getByText('43 registros', { exact: true })).toBeVisible();
  await expect(hoja(page, 1)).toHaveAttribute('aria-current', 'true');
  await expect(sucio(page)).toHaveCount(0);
  await expect(nuevaHoja(page)).toBeEnabled();

  await nuevaHoja(page).click();
  await expect(footer(page).getByText('2 hojas', { exact: true })).toBeVisible();
  await expect(hoja(page, 2)).toHaveAttribute('aria-current', 'true');
  await expect(sucio(page)).toBeVisible();
  // La página nueva está vacía: ni un dibujo heredado de la anterior.
  await expect(canvas(page).locator('g[data-id]')).toHaveCount(0);
  await expect(page.locator('.title-block')).toHaveCount(1);

  // Guardar sin handle confirmado: descarga. Los bytes escritos son el original
  // sin tocar más un bloque de título nuevo.
  const bytes = await guardar(page);
  const escrito = bytes.toString('latin1');
  expect(escrito.startsWith(ARRANQUE_BYTES.toString('latin1'))).toBe(true);
  expect(escrito.slice(0, ARRANQUE_BYTES.length)).toBe(ARRANQUE_BYTES.toString('latin1'));
  expect(pages(bytes)).toEqual({ sheets: 2, records: 44 });
  // La descarga no confirma la escritura física: el documento sigue sucio y el
  // aviso lo dice (S9). Sin handle elegido no hay guardado confirmado.
  await expect(page.getByText(/descarga iniciada: .*; el archivo aún no está confirmado/)).toBeVisible();
  await expect(sucio(page)).toBeVisible();

  // Undo quita la hoja en una sola acción; redo la devuelve igual.
  await menu(page, 'Editar', /^Deshacer/);
  await expect(footer(page).getByText('1 hoja', { exact: true })).toBeVisible();
  await expect(hoja(page, 1)).toHaveAttribute('aria-current', 'true');
  await expect(hoja(page, 2)).toHaveCount(0);
  await expect(sucio(page)).toBeVisible();
  await menu(page, 'Editar', /^Rehacer/);
  await expect(footer(page).getByText('2 hojas', { exact: true })).toBeVisible();
  // La hoja seleccionada se clampea al deshacer y no se reescribe: al rehacer
  // el índice guardado vuelve a valer y la página restaurada queda activa.
  await expect(hoja(page, 2)).toHaveAttribute('aria-current', 'true');
  await hoja(page, 1).click();
  await expect(hoja(page, 1)).toHaveAttribute('aria-current', 'true');
  await expect(canvas(page).locator('g[data-id]')).not.toHaveCount(0);
  await hoja(page, 2).click();
  await expect(hoja(page, 2)).toHaveAttribute('aria-current', 'true');
  await expect(canvas(page).locator('g[data-id]')).toHaveCount(0);
});

test('los bytes guardados se reabren con las dos páginas y sus registros', async ({ page }, testInfo) => {
  await page.goto('/');
  await abrir(page, ARRANQUE);
  await expect(hoja(page, 1)).toHaveAttribute('aria-current', 'true');
  await nuevaHoja(page).click();
  await expect(footer(page).getByText('2 hojas', { exact: true })).toBeVisible();
  const bytes = await guardar(page);

  const copia = testInfo.outputPath('reabierto.cad');
  writeFileSync(copia, bytes);
  await abrir(page, copia);
  await expect(footer(page).getByText('reabierto.cad')).toBeVisible();
  await expect(footer(page).getByText('2 hojas', { exact: true })).toBeVisible();
  // 43 registros del original más el bloque de título de la hoja nueva.
  await expect(footer(page).getByText('44 registros', { exact: true })).toBeVisible();

  await hoja(page, 1).click();
  await expect(canvas(page).locator('g[data-id]')).not.toHaveCount(0);
  await hoja(page, 2).click();
  await expect(canvas(page).locator('g[data-id]')).toHaveCount(0);
  await expect(page.locator('.title-block')).toHaveCount(1);
});

test('lo que se dibuja en la página nueva queda ahí y sobrevive al guardado', async ({ page }) => {
  await page.goto('/');
  await abrir(page, ARRANQUE);
  await expect(hoja(page, 1)).toHaveAttribute('aria-current', 'true');
  const enHoja1 = await canvas(page).locator('g[data-id]').count();
  expect(enHoja1).toBeGreaterThan(0);

  const { x, y } = await componenteVisible(page);
  await page.mouse.click(x, y);
  // Seleccionar abre el Drawer de Propiedades, que tapa el extremo derecho de la
  // paleta donde vive «Nueva hoja»: se cierra antes de seguir.
  await page.keyboard.press('Escape');
  await menu(page, 'Editar', /^Copiar/);
  await nuevaHoja(page).click();
  await expect(hoja(page, 2)).toHaveAttribute('aria-current', 'true');
  await expect(canvas(page).locator('g[data-id]')).toHaveCount(0);

  await menu(page, 'Editar', /^Pegar/);
  await expect(canvas(page).locator('g[data-id]')).toHaveCount(1);
  const bytes = await guardar(page);
  const project = buildProject(parse(bytes.toString('latin1')));
  expect(project.sheets).toHaveLength(2);
  const nueva = project.sheets[1]!;
  const dibujos = project.records
    .slice(nueva.startRecord, nueva.endRecord)
    .filter((rec) => rec.kind === 'component' || rec.kind === 'connection');
  expect(dibujos).toHaveLength(1);
  // 43 registros del original, el bloque de título nuevo y el componente pegado.
  expect(project.records).toHaveLength(45);

  // Pegar deja el componente pegado seleccionado y su Drawer de Propiedades
  // abierto sobre el extremo derecho de la paleta: se cierra para navegar.
  await page.keyboard.press('Escape');
  await hoja(page, 1).click();
  await expect(canvas(page).locator('g[data-id]')).toHaveCount(enHoja1);
});

test('no se ofrece la acción cuando la hoja nueva se llevaría registros ajenos', async ({ page }) => {
  await page.goto('/');
  await abrir(page, SUFFIX);
  await expect(footer(page).getByText('ej0def.cad')).toBeVisible();
  await expect(footer(page).getByText('1 hoja', { exact: true })).toBeVisible();
  await expect(nuevaHoja(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(nuevaHoja(page)).toHaveAttribute('title', /después del último bloque de título/);
  // Sigue siendo alcanzable: al pedirla explica el motivo y no agrega nada.
  // `force` porque Playwright trata `aria-disabled` como no accionable (igual
  // que el AT); el navegador sí despacha el clic y la app responde con el aviso.
  await nuevaHoja(page).click({ force: true });
  await expect(
    page.getByText(/no se agregó la hoja: hay registros después del último bloque de título/),
  ).toBeVisible();
  await expect(footer(page).getByText('1 hoja', { exact: true })).toBeVisible();
  await expect(sucio(page)).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Editar', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: /^Deshacer/ })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(footer(page).getByText('31 registros', { exact: true })).toBeVisible();
});

test('agregar una hoja no toca la otra pestaña abierta', async ({ page }) => {
  await page.goto('/');
  await abrir(page, ARRANQUE);
  await expect(footer(page).getByText('arranque-paro-motor-3f.cad')).toBeVisible();
  await abrir(page, MOTOR);
  await expect(footer(page).getByText('marcha_motor.cad')).toBeVisible();
  await expect(footer(page).getByText('67 registros', { exact: true })).toBeVisible();
  // El motor termina en un cable: en SU pestaña la acción no está disponible.
  await expect(nuevaHoja(page)).toHaveAttribute('aria-disabled', 'true');

  await page.getByRole('tab', { name: /arranque-paro-motor-3f\.cad/ }).click();
  await expect(nuevaHoja(page)).toBeEnabled();
  await nuevaHoja(page).click();
  await expect(footer(page).getByText('2 hojas', { exact: true })).toBeVisible();

  await page.getByRole('tab', { name: /marcha_motor\.cad/ }).click();
  await expect(footer(page).getByText('1 hoja', { exact: true })).toBeVisible();
  await expect(footer(page).getByText('67 registros', { exact: true })).toBeVisible();
  await expect(canvas(page).locator('g[data-id]')).not.toHaveCount(0);
  await expect(sucio(page)).toHaveCount(0);

  await page.getByRole('tab', { name: /arranque-paro-motor-3f\.cad/ }).click();
  await expect(footer(page).getByText('2 hojas', { exact: true })).toBeVisible();
  await expect(hoja(page, 2)).toHaveAttribute('aria-current', 'true');
});

test('la acción existe también en la paleta vertical', async ({ page }) => {
  // La orientación vertical es la natural del estilo moderno: el ajuste manual
  // de «paneles» lo reescribe el efecto de estilo al entrar.
  await page.addInitScript(() => {
    window.localStorage.setItem('simuelectro:estilo', 'moderno');
  });
  await page.goto('/');
  await abrir(page, ARRANQUE);
  await expect(footer(page).getByText('arranque-paro-motor-3f.cad')).toBeVisible();

  const boton = page.getByRole('button', { name: 'Nueva hoja' });
  await expect(boton).toHaveCount(1);
  await expect(boton).toBeEnabled();
  await expect(boton).toHaveText(/Nueva hoja/);
  await boton.click();
  await expect(footer(page).getByText('2 hojas', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Hoja 2/ })).toHaveAttribute('aria-current', 'true');
});

test('un .mixo guardado después de agregar la hoja conserva las dos páginas', async ({ page }) => {
  const drawing = ARRANQUE_BYTES.toString('latin1');
  const mixo = serializeMixo({
    drawing,
    keys: JSON.stringify({ version: 2, bindings: {} }),
    manifest: { format: 'cademixo', version: 1, sourceName: 'arranque.mixo' },
  });
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'arranque.mixo',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(mixo, 'latin1'),
  });
  await expect(footer(page).getByText('arranque.mixo')).toBeVisible();
  await expect(footer(page).getByText('1 hoja', { exact: true })).toBeVisible();

  await expect(nuevaHoja(page)).toBeEnabled();
  await nuevaHoja(page).click();
  await expect(footer(page).getByText('2 hojas', { exact: true })).toBeVisible();
  const bytes = await guardar(page);
  const saved = parseMixo(bytes.toString('latin1'));
  expect(saved).not.toBeNull();
  expect(pages(Buffer.from(saved!.drawing, 'latin1'))).toEqual({ sheets: 2, records: 44 });

  // Reabrir el .mixo escrito: las dos páginas siguen ahí.
  await page.locator('input[type="file"]').setInputFiles({
    name: 'reabierto.mixo',
    mimeType: 'application/octet-stream',
    buffer: bytes,
  });
  await expect(footer(page).getByText('reabierto.mixo')).toBeVisible();
  await expect(footer(page).getByText('2 hojas', { exact: true })).toBeVisible();
  await hoja(page, 2).click();
  await expect(canvas(page).locator('g[data-id]')).toHaveCount(0);
});

test('un .cade de dos hojas pasa a tres y las viejas quedan iguales', async ({ page }) => {
  await page.goto('/');
  await abrir(page, CEJ);
  await expect(footer(page).getByText('inversion-giro-cej.cade')).toBeVisible();
  await expect(footer(page).getByText('2 hojas', { exact: true })).toBeVisible();

  await nuevaHoja(page).click();
  await expect(footer(page).getByText('3 hojas', { exact: true })).toBeVisible();
  await expect(hoja(page, 3)).toHaveAttribute('aria-current', 'true');

  const bytes = await guardar(page);
  const escrito = bytes.toString('latin1');
  expect(escrito.startsWith(CEJ_BYTES.toString('latin1'))).toBe(true);
  expect(pages(bytes)).toEqual({ sheets: 3, records: 167 });

  // Contenido por hoja de los bytes escritos: las dos viejas conservan sus
  // dibujos y la nueva tiene sólo su bloque de título. El DOM no sirve para
  // medirlo en este fixture: sus registros repiten ids (50, 62, 88, 127, 154) y
  // `Canvas` los usa como `key`, así que React deja grupos viejos montados al
  // cambiar de hoja (defecto previo, ajeno a este cambio).
  const project = buildProject(parse(escrito));
  expect(project.sheets.map((sheet) => drawablesOf(project, sheet).length)).toEqual([118, 46, 0]);

  await hoja(page, 1).click();
  await expect(hoja(page, 1)).toHaveAttribute('aria-current', 'true');
  await hoja(page, 2).click();
  await expect(hoja(page, 2)).toHaveAttribute('aria-current', 'true');
  await hoja(page, 3).click();
  await expect(hoja(page, 3)).toHaveAttribute('aria-current', 'true');
  // La página nueva sí dibuja su cajetín: el bloque de título agregado trae
  // trailer propio, algo que los bloques escritos por CADe no traen (L3).
  await expect(page.locator('.title-block')).toHaveCount(1);
});

test('un guardado confirmado limpia la marca y deshacer la vuelve a poner', async ({ page }) => {
  // Selector doble: el archivo se abre con handle, así que «Guardar» escribe de
  // verdad en él (confirmado) en vez de descargar una copia.
  await page.addInitScript((raw: number[]) => {
    const state = { writes: 0 };
    (window as unknown as { __confirmado: typeof state }).__confirmado = state;
    let current = Uint8Array.from(raw);
    let pending = current;
    const handle = {
      name: 'confirmado.cad',
      async isSameEntry(other: { name?: string }) {
        return other?.name === 'confirmado.cad';
      },
      async getFile() {
        return new File([current], 'confirmado.cad');
      },
      async createWritable() {
        return {
          async write(chunk: Uint8Array | string) {
            pending = typeof chunk === 'string' ? new TextEncoder().encode(chunk) : new Uint8Array(chunk);
          },
          async close() {
            current = pending;
            state.writes += 1;
          },
          async abort() {},
        };
      },
    };
    Object.defineProperty(window, 'showOpenFilePicker', { configurable: true, value: async () => [handle] });
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: async () => handle });
  }, Array.from(ARRANQUE_BYTES));

  await page.goto('/');
  await menu(page, 'Archivo', 'Abrir…');
  await expect(footer(page).getByText('confirmado.cad')).toBeVisible();
  await expect(footer(page).getByText('1 hoja', { exact: true })).toBeVisible();

  await nuevaHoja(page).click();
  await expect(footer(page).getByText('2 hojas', { exact: true })).toBeVisible();
  await expect(sucio(page)).toBeVisible();

  await menu(page, 'Archivo', /^Guardar(?! como)/);
  await expect(sucio(page)).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __confirmado: { writes: number } }).__confirmado.writes))
    .toBe(1);

  // El contenido guardado cambió con el undo: la pestaña vuelve a estar sucia.
  await menu(page, 'Editar', /^Deshacer/);
  await expect(footer(page).getByText('1 hoja', { exact: true })).toBeVisible();
  await expect(sucio(page)).toBeVisible();
});
