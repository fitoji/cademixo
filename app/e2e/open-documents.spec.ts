import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CEJ = fileURLToPath(new URL('../test/fixtures/inversion-giro-cej.cade', import.meta.url));
const MOTOR = fileURLToPath(new URL('../test/fixtures/marcha_motor.cad', import.meta.url));
/** Pulsador NC que cierra L con N al arrancar: la falla no necesita interacción. */
const CORTE = fileURLToPath(new URL('../test/fixtures/short-nc-test.cad', import.meta.url));
const CEJ_BYTES = readFileSync(CEJ);
const MOTOR_BYTES = readFileSync(MOTOR);

const MUESTRA = 'motor_con_inversion_giro.cad';

const footer = (page: import('@playwright/test').Page) => page.locator('footer');
const canvas = (page: import('@playwright/test').Page) =>
  page.getByRole('application', { name: /Lienzo del esquema/ });
const zoomLabel = (page: import('@playwright/test').Page) => footer(page).locator('span').filter({ hasText: /^\d+%$/ });

function pestana(page: import('@playwright/test').Page, name: RegExp) {
  return page.getByRole('tab', { name });
}

async function abrirArchivo(page: import('@playwright/test').Page, path: string): Promise<void> {
  await page.locator('input[type="file"]').setInputFiles(path);
}

async function abrirDesdeMenu(page: import('@playwright/test').Page): Promise<void> {
  await page.getByRole('menuitem', { name: 'Archivo', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Abrir…', exact: true }).click();
}

async function nuevo(page: import('@playwright/test').Page): Promise<void> {
  await page.getByRole('menuitem', { name: 'Archivo', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Nuevo', exact: true }).click();
}

/** «Guardar» reescribe el archivo abierto; sin selector, descarga. */
async function guardar(page: import('@playwright/test').Page): Promise<void> {
  await page.getByRole('menuitem', { name: 'Archivo', exact: true }).click();
  await page.getByRole('menuitem', { name: /^Guardar(?! como)/ }).click();
}

async function deshacer(page: import('@playwright/test').Page): Promise<void> {
  await page.getByRole('menuitem', { name: 'Editar', exact: true }).click();
  await page.getByRole('menuitem', { name: /^Deshacer/ }).click();
}

/**
 * Arrastra un componente visible para ensuciar el documento. Los fixtures
 * colocan el primer `g[data-id]` debajo de la paleta, así que se busca uno cuyo
 * centro realmente reciba el puntero.
 */
async function ensuciar(
  page: import('@playwright/test').Page,
): Promise<{ id: string; transform: string | null }> {
  const lienzo = canvas(page);
  const items = lienzo.locator('g[data-id]');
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
    const dataId = await component.getAttribute('data-id');
    const reached = await page.evaluate(
      ({ pointX, pointY, id }) =>
        document.elementFromPoint(pointX, pointY)?.closest('g[data-id]')?.getAttribute('data-id') === id,
      { pointX: x, pointY: y, id: dataId },
    );
    if (!reached) continue;
    const transform = await component.getAttribute('transform');
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 24, y + 18, { steps: 4 });
    await page.mouse.up();
    await expect(footer(page).locator('span.bg-warn')).toBeVisible();
    await expect(component).not.toHaveAttribute('transform', transform ?? '');
    return { id: dataId ?? '', transform };
  }
  throw new Error('ningún componente del lienzo recibió el arrastre');
}

test.beforeEach(async ({ page }) => {
  // Sin selectores nativos: los caminos de input y descarga son los que se
  // pueden observar en el navegador de prueba.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showOpenFilePicker', { configurable: true, value: undefined });
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: undefined });
  });
});

test('abrir dos archivos agrega una pestaña por documento y no reemplaza la muestra', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('tab')).toHaveCount(1);

  await abrirArchivo(page, CEJ);
  await expect(footer(page).getByText('inversion-giro-cej.cade')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(2);

  await abrirArchivo(page, MOTOR);
  await expect(footer(page).getByText('marcha_motor.cad')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(3);
  await expect(pestana(page, /inversion-giro-cej\.cade/)).toBeVisible();
  await expect(pestana(page, /marcha_motor\.cad/)).toBeVisible();
  await expect(pestana(page, new RegExp(MUESTRA))).toBeVisible();
  await expect(pestana(page, /marcha_motor\.cad/)).toHaveAttribute('aria-selected', 'true');

  // Recorrido por teclado: la flecha izquierda selecciona la pestaña anterior.
  await pestana(page, /marcha_motor\.cad/).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(pestana(page, /inversion-giro-cej\.cade/)).toHaveAttribute('aria-selected', 'true');
  await expect(footer(page).getByText('inversion-giro-cej.cade')).toBeVisible();
});

test('cada documento conserva su hoja activa y su vista, sin heredarlas', async ({ page }) => {
  await page.goto('/');
  await abrirArchivo(page, CEJ);
  await expect(footer(page).getByText('inversion-giro-cej.cade')).toBeVisible();

  await page.getByTitle('Hoja 2').click();
  await expect(page.getByTitle('Hoja 2')).toHaveAttribute('aria-current', 'true');

  // Encuadre propio: zoom con la rueda sobre el lienzo.
  const caja = await canvas(page).boundingBox();
  expect(caja).not.toBeNull();
  await page.mouse.move(caja!.x + caja!.width / 2, caja!.y + caja!.height / 2);
  const zoomInicial = await zoomLabel(page).innerText();
  for (let step = 0; step < 5; step += 1) await page.mouse.wheel(0, -320);
  await expect(zoomLabel(page)).not.toHaveText(zoomInicial);
  const zoomCej = await zoomLabel(page).innerText();

  await abrirArchivo(page, MOTOR);
  await expect(footer(page).getByText('marcha_motor.cad')).toBeVisible();
  await expect(page.getByTitle('Hoja 1')).toHaveAttribute('aria-current', 'true');
  await expect(page.getByTitle('Hoja 2')).toHaveCount(0);
  await expect(zoomLabel(page)).not.toHaveText(zoomCej);

  await pestana(page, /inversion-giro-cej\.cade/).click();
  await expect(page.getByTitle('Hoja 2')).toHaveAttribute('aria-current', 'true');
  await expect(zoomLabel(page)).toHaveText(zoomCej);
});

test('el historial de deshacer pertenece a cada documento', async ({ page }) => {
  await page.goto('/');
  await abrirArchivo(page, MOTOR);
  await expect(footer(page).getByText('marcha_motor.cad')).toBeVisible();
  const movido = await ensuciar(page);

  // La muestra no tiene historial: el arrastre del motor no llegó a su pestaña.
  await pestana(page, new RegExp(MUESTRA)).click();
  await expect(footer(page).locator('span.bg-warn')).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Editar', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: /^Deshacer/ })).toBeDisabled();
  await page.keyboard.press('Escape');

  // Volver al motor conserva su marca y su propio deshacer.
  await pestana(page, /marcha_motor\.cad/).click();
  await expect(footer(page).locator('span.bg-warn')).toBeVisible();
  await deshacer(page);
  await expect(canvas(page).locator(`g[data-id="${movido.id}"]`)).toHaveAttribute(
    'transform',
    movido.transform ?? '',
  );
});

test('navegar hojas y pestañas no edita el dibujo ni cambia sus bytes', async ({ page }) => {
  await page.goto('/');
  await abrirArchivo(page, CEJ);
  await expect(footer(page).getByText('inversion-giro-cej.cade')).toBeVisible();

  await page.getByTitle('Hoja 2').click();
  await page.getByTitle('Hoja 1').click();
  await abrirArchivo(page, MOTOR);
  await pestana(page, /inversion-giro-cej\.cade/).click();
  await expect(footer(page).getByText('inversion-giro-cej.cade')).toBeVisible();

  // Navegar no fue una edición: sin marca de sucio y sin historial.
  await expect(footer(page).locator('span.bg-warn')).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Editar', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: /^Deshacer/ })).toBeDisabled();
  await page.keyboard.press('Escape');

  // Los bytes escritos son los del archivo que se abrió.
  const descarga = page.waitForEvent('download');
  await guardar(page);
  const download = await descarga;
  expect(download.suggestedFilename()).toBe('inversion-giro-cej.cad');
  const ruta = await download.path();
  expect(ruta).not.toBeNull();
  expect(readFileSync(ruta!)).toEqual(CEJ_BYTES);
});

test('dos archivos con el mismo nombre y registros distintos siguen separados', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'compartido.cad',
    mimeType: 'application/octet-stream',
    buffer: CEJ_BYTES,
  });
  await page.locator('input[type="file"]').setInputFiles({
    name: 'compartido.cad',
    mimeType: 'application/octet-stream',
    buffer: MOTOR_BYTES,
  });

  const pestañas = page.getByRole('tab', { name: /^compartido\.cad/ });
  await expect(pestañas).toHaveCount(2);

  // La primera pestaña es CEJ (dos hojas); la segunda es el motor (una hoja).
  await pestañas.first().click();
  await expect(footer(page).getByText('2 hojas')).toBeVisible();
  await pestañas.nth(1).click();
  await expect(footer(page).getByText('1 hoja')).toBeVisible();
});

test('«Nuevo» crea un dibujo en blanco independiente cada vez', async ({ page }) => {
  await page.goto('/');
  await nuevo(page);
  await expect(footer(page).getByText('sin título.cad')).toBeVisible();
  await nuevo(page);

  await expect(page.getByRole('tab', { name: /^sin título\.cad/ })).toHaveCount(2);
  await expect(footer(page).getByText('0 componentes')).toBeVisible();
  await expect(canvas(page)).toBeVisible();
});

test('cancelar el selector o soltar un archivo inválido no toca las pestañas', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showOpenFilePicker', {
      configurable: true,
      value: async () => {
        throw new DOMException('cancelado', 'AbortError');
      },
    });
    Object.defineProperty(window, 'showSaveFilePicker', {
      configurable: true,
      value: async () => ({ name: 'sin-uso.cad' }),
    });
  });
  await page.goto('/');
  await expect(page.getByRole('tab')).toHaveCount(1);

  await abrirDesdeMenu(page);
  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(footer(page).getByText(MUESTRA)).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles({
    name: 'roto.cad',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('esto no es un esquema CADe_SIMU'),
  });
  await expect(page.getByText('no se cargó: el archivo no parece un esquema CADe_SIMU')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(footer(page).getByText(MUESTRA)).toBeVisible();
});

test('simular A y mirar B: la corrida sigue con su dueño y B no se simula', async ({ page }) => {
  await page.goto('/');
  await abrirArchivo(page, CEJ);
  await expect(footer(page).getByText('inversion-giro-cej.cade')).toBeVisible();
  await abrirArchivo(page, MOTOR);
  await expect(footer(page).getByText('marcha_motor.cad')).toBeVisible();

  // Simular arranca SÓLO el documento seleccionado.
  await page.keyboard.press('Space');
  const detener = page.getByRole('button', { name: 'Detener simulación' });
  await expect(detener).toHaveAttribute('aria-pressed', 'true');
  const marca = page.locator('[data-run-document]');
  await expect(marca).toContainText('marcha_motor.cad');

  // Mirar otra pestaña no está bloqueado y no detiene la corrida: la marca sigue
  // diciendo de qué documento es, y el único Stop sigue disponible.
  await pestana(page, /inversion-giro-cej\.cade/).click();
  await expect(pestana(page, /inversion-giro-cej\.cade/)).toHaveAttribute('aria-selected', 'true');
  await expect(footer(page).getByText('2 hojas')).toBeVisible();
  await expect(page.locator('[data-run-document]')).toContainText('marcha_motor.cad');
  await expect(detener).toHaveAttribute('aria-pressed', 'true');

  // B no hereda el paso de A: su pie no muestra simulación aunque A siga viva.
  await expect(footer(page).getByText(/simulación estable/)).toHaveCount(0);
  await page.getByTitle('Hoja 2').click();
  await expect(page.getByTitle('Hoja 2')).toHaveAttribute('aria-current', 'true');
  await expect(footer(page).getByText(/simulación estable/)).toHaveCount(0);

  // Abrir otro documento tampoco mueve la corrida: se agrega una pestaña y el
  // dueño sigue siendo el mismo documento.
  await nuevo(page);
  await expect(footer(page).getByText('sin título.cad')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(4);
  await expect(page.locator('[data-run-document]')).toContainText('marcha_motor.cad');
  await expect(detener).toHaveAttribute('aria-pressed', 'true');
  await expect(footer(page).getByText(/simulación estable/)).toHaveCount(0);

  // El único Stop actúa sobre la corrida, no sobre la pestaña visible.
  await detener.click();
  await expect(page.getByRole('button', { name: 'Simular' })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-run-document]')).toHaveCount(0);
  await expect(pestana(page, /^sin título\.cad/)).toHaveAttribute('aria-selected', 'true');

  // El dueño detenido tampoco conserva paso al volver a mirarlo.
  await pestana(page, /marcha_motor\.cad/).click();
  await expect(footer(page).getByText('marcha_motor.cad')).toBeVisible();
  await expect(footer(page).getByText(/simulación estable/)).toHaveCount(0);
  await expect(footer(page).locator('span.bg-warn')).toHaveCount(0);

  // Cerrar las pestañas abiertas durante la corrida no toca el archivo original.
  await page.getByRole('button', { name: 'Cerrar sin título.cad' }).click();
  await expect(page.getByRole('tab')).toHaveCount(3);
});

test('el documento en simulación no se cierra hasta detenerla', async ({ page }) => {
  await page.goto('/');
  await abrirArchivo(page, MOTOR);
  await expect(footer(page).getByText('marcha_motor.cad')).toBeVisible();

  await page.keyboard.press('Space');
  const detener = page.getByRole('button', { name: 'Detener simulación' });
  await expect(detener).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Cerrar marcha_motor.cad' }).click();
  const aviso = page.getByText('no se puede cerrar el documento en simulación: detené la simulación primero');
  await expect(aviso).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(footer(page).getByText('marcha_motor.cad')).toBeVisible();
  // El aviso es flotante y tapa la barra: con el puntero fuera se retira solo.
  await page.mouse.move(8, 700);
  await expect(aviso).toBeHidden({ timeout: 10000 });

  // Cerrar otra pestaña no está bloqueado: el cierre es de la corrida.
  await page.getByRole('button', { name: `Cerrar ${MUESTRA}` }).click();
  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(detener).toHaveAttribute('aria-pressed', 'true');

  // Con la corrida detenida, el cierre sigue su camino de siempre.
  await detener.click();
  await expect(page.getByRole('button', { name: 'Simular' })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Cerrar marcha_motor.cad' }).click();
  await expect(page.getByRole('tab', { name: /^sin título\.cad/ })).toHaveCount(1);
});

test('cerrar un documento sucio pide decisión: «Cancelar» lo deja abierto y sucio', async ({ page }) => {
  await page.goto('/');
  await abrirArchivo(page, MOTOR);
  await expect(footer(page).getByText('marcha_motor.cad')).toBeVisible();
  await ensuciar(page);

  await page.getByRole('button', { name: 'Cerrar marcha_motor.cad' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Cerrar con cambios sin guardar' });
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();

  await expect(dialogo).toBeHidden();
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(footer(page).getByText('marcha_motor.cad')).toBeVisible();
  await expect(footer(page).locator('span.bg-warn')).toBeVisible();
});

test('«Descartar» cierra sólo la pestaña nombrada y no cambia la activa', async ({ page }) => {
  await page.goto('/');
  await abrirArchivo(page, MOTOR);
  await expect(footer(page).getByText('marcha_motor.cad')).toBeVisible();
  await ensuciar(page);

  // La muestra queda visible y limpia mientras se descarta la de fondo.
  await pestana(page, new RegExp(MUESTRA)).click();
  await expect(footer(page).getByText(MUESTRA)).toBeVisible();

  await page.getByRole('button', { name: 'Cerrar marcha_motor.cad' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Cerrar con cambios sin guardar' });
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole('button', { name: 'Descartar' }).click();

  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(pestana(page, new RegExp(MUESTRA))).toHaveAttribute('aria-selected', 'true');
  await expect(footer(page).getByText(MUESTRA)).toBeVisible();
});

test('«Guardar» al cerrar descarga y exige un «sí» aparte: la descarga no confirma el archivo', async ({ page }) => {
  await page.goto('/');
  await abrirArchivo(page, MOTOR);
  await expect(footer(page).getByText('marcha_motor.cad')).toBeVisible();
  await ensuciar(page);

  await page.getByRole('button', { name: 'Cerrar marcha_motor.cad' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Cerrar con cambios sin guardar' });
  const descarga = page.waitForEvent('download');
  await dialogo.getByRole('button', { name: 'Guardar' }).click();
  expect((await descarga).suggestedFilename()).toBe('marcha_motor.cad');

  // El navegador sólo inició una descarga: la copia en memoria no se pierde aún.
  const confirmacion = page.getByRole('dialog', { name: 'La descarga no está confirmada' });
  await expect(confirmacion).toBeVisible();
  await confirmacion.getByRole('button', { name: 'Volver al documento' }).click();

  await expect(confirmacion).toBeHidden();
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(footer(page).locator('span.bg-warn')).toBeVisible();

  // Confirmación explícita: recién ahí se descarta el documento.
  await page.getByRole('button', { name: 'Cerrar marcha_motor.cad' }).click();
  await expect(dialogo).toBeVisible();
  const segunda = page.waitForEvent('download');
  await dialogo.getByRole('button', { name: 'Guardar' }).click();
  await segunda;
  await expect(confirmacion).toBeVisible();
  await confirmacion.getByRole('button', { name: 'Descartar de todos modos' }).click();

  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(pestana(page, new RegExp(MUESTRA))).toHaveAttribute('aria-selected', 'true');
});

test('cerrar el activo elige la derecha y, si no hay, la izquierda', async ({ page }) => {
  await page.goto('/');
  await abrirArchivo(page, CEJ);
  await abrirArchivo(page, MOTOR);
  await expect(page.getByRole('tab')).toHaveCount(3);

  // Cerrar una pestaña de fondo no cambia la activa.
  await page.getByRole('button', { name: `Cerrar ${MUESTRA}` }).click();
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(pestana(page, /marcha_motor\.cad/)).toHaveAttribute('aria-selected', 'true');

  // Con el activo cerrado manda la pestaña de la derecha.
  await pestana(page, /inversion-giro-cej\.cade/).click();
  await page.getByRole('button', { name: 'Cerrar inversion-giro-cej.cade' }).click();
  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(pestana(page, /marcha_motor\.cad/)).toHaveAttribute('aria-selected', 'true');

  // Sin derecha, toma el relevo la izquierda.
  await abrirArchivo(page, CEJ);
  await expect(page.getByRole('tab')).toHaveCount(2);
  await page.getByRole('button', { name: 'Cerrar inversion-giro-cej.cade' }).click();
  await expect(pestana(page, /marcha_motor\.cad/)).toHaveAttribute('aria-selected', 'true');
});

test('cerrar la última pestaña limpia deja una vista en blanco utilizable', async ({ page }) => {
  await page.goto('/');
  await abrirArchivo(page, MOTOR);
  await expect(page.getByRole('tab')).toHaveCount(2);

  await page.getByRole('button', { name: 'Cerrar marcha_motor.cad' }).click();
  await page.getByRole('button', { name: `Cerrar ${MUESTRA}` }).click();

  await expect(page.getByRole('tab', { name: /^sin título\.cad/ })).toHaveCount(1);
  await expect(footer(page).getByText('sin título.cad')).toBeVisible();
  await expect(canvas(page)).toBeVisible();
  await expect(footer(page).getByText('0 componentes')).toBeVisible();
});

test('Simular todos: arranca los documentos abiertos y un Stop detiene el conjunto', async ({ page }) => {
  await page.goto('/');
  await abrirArchivo(page, CEJ);
  await abrirArchivo(page, MOTOR);
  await page.getByRole('button', { name: `Cerrar ${MUESTRA}` }).click();
  await expect(page.getByRole('tab')).toHaveCount(2);

  await page.getByRole('menuitem', { name: 'Simulación' }).click();
  await page.getByRole('menuitem', { name: 'Simular todos los documentos' }).click();

  const badge = page.locator('[data-run-mode="all"]');
  await expect(badge).toBeVisible();
  await expect(badge).toContainText('2 documentos');
  await expect(badge).toContainText('simulando');

  // Detener desde el menú.
  await page.getByRole('menuitem', { name: 'Simulación' }).click();
  await page.getByRole('menuitem', { name: 'Detener simulación' }).click();
  await expect(badge).toHaveCount(0);
});

test('Simular todos: una pestaña abierta después no se une a la corrida', async ({ page }) => {
  await page.goto('/');
  await abrirArchivo(page, CEJ);
  await abrirArchivo(page, MOTOR);
  await page.getByRole('button', { name: `Cerrar ${MUESTRA}` }).click();
  await expect(page.getByRole('tab')).toHaveCount(2);

  await page.getByRole('menuitem', { name: 'Simulación' }).click();
  await page.getByRole('menuitem', { name: 'Simular todos los documentos' }).click();
  const badge = page.locator('[data-run-mode="all"]');
  await expect(badge).toContainText('simulando');

  // Abrir un tercer documento durante la corrida: no se une.
  await abrirArchivo(page, MOTOR);
  await expect(page.getByRole('tab')).toHaveCount(3);
  await expect(badge).toContainText('2 documentos');

  // La pestaña nueva no muestra estado de simulación propia.
  await expect(footer(page).getByText(/simulación estable/)).toHaveCount(0);

  await page.getByRole('menuitem', { name: 'Simulación' }).click();
  await page.getByRole('menuitem', { name: 'Detener simulación' }).click();
  await expect(badge).toHaveCount(0);
});

test('Simular todos: cambiar de pestaña conserva la corrida y el badge', async ({ page }) => {
  await page.goto('/');
  await abrirArchivo(page, CEJ);
  await abrirArchivo(page, MOTOR);
  await page.getByRole('button', { name: `Cerrar ${MUESTRA}` }).click();
  await expect(page.getByRole('tab')).toHaveCount(2);

  await page.getByRole('menuitem', { name: 'Simulación' }).click();
  await page.getByRole('menuitem', { name: 'Simular todos los documentos' }).click();
  const badge = page.locator('[data-run-mode="all"]');
  await expect(badge).toContainText('simulando');

  // Cambiar a la otra pestaña: la corrida sigue.
  await pestana(page, /inversion-giro-cej\.cade/).click();
  await expect(badge).toBeVisible();
  await expect(badge).toContainText('2 documentos');

  await pestana(page, /marcha_motor\.cad/).click();
  await expect(badge).toBeVisible();
  await expect(badge).toContainText('2 documentos');

  await page.getByRole('menuitem', { name: 'Simulación' }).click();
  await page.getByRole('menuitem', { name: 'Detener simulación' }).click();
  await expect(badge).toHaveCount(0);
});

/**
 * Arranca «Simular todos los documentos» desde el menú y devuelve la insignia
 * de la corrida del conjunto.
 */
async function simularTodos(page: import('@playwright/test').Page) {
  await page.getByRole('menuitem', { name: 'Simulación' }).click();
  await page.getByRole('menuitem', { name: 'Simular todos los documentos' }).click();
  return page.locator('[data-run-mode="all"]');
}

/** Abre CEJ y el motor, cierra la muestra y deja el motor a la vista. */
async function dosDocumentos(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/');
  await abrirArchivo(page, CEJ);
  await abrirArchivo(page, MOTOR);
  await page.getByRole('button', { name: `Cerrar ${MUESTRA}` }).click();
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(footer(page).getByText('marcha_motor.cad')).toBeVisible();
}

/**
 * El mismo motor abierto dos veces. El designador es la identidad, así que las
 * dos pestañas traen la bobina `K1M` (registro 7) con sus contactos `K1M`
 * (registros 12 y 31): eso es lo que el registro compartido puede acoplar.
 *
 * La pestaña 0 es el primer documento abierto y la 1 el segundo; al cerrar la
 * muestra queda a la vista el segundo.
 */
async function motorEnDosPestanas(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/');
  await abrirArchivo(page, MOTOR);
  await expect(footer(page).getByText('marcha_motor.cad')).toBeVisible();
  await abrirArchivo(page, MOTOR);
  await page.getByRole('button', { name: `Cerrar ${MUESTRA}` }).click();
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(pestana(page, /marcha_motor\.cad/)).toHaveCount(2);
}

/** Pestaña del motor por orden de apertura: 0 el primero, 1 el segundo. */
function pestanaMotor(page: import('@playwright/test').Page, indice: 0 | 1) {
  return pestana(page, /marcha_motor\.cad/).nth(indice);
}

/**
 * Grupo del registro alcanzable con el puntero en el documento visible. Es el
 * mismo recurso que `component-shortcut.spec.ts`: el centro de la caja tiene
 * que ser el propio grupo y no la paleta ni otro símbolo encima.
 */
async function componente(
  page: import('@playwright/test').Page,
  id: number,
): Promise<{ grupo: import('@playwright/test').Locator; x: number; y: number }> {
  const grupos = canvas(page).locator(`g[data-id="${id}"]`);
  await expect.poll(async () => grupos.count()).toBeGreaterThan(0);
  const total = await grupos.count();
  const viewport = page.viewportSize();
  for (let index = 0; index < total; index += 1) {
    const grupo = grupos.nth(index);
    const bounds = await grupo.boundingBox();
    if (!bounds || bounds.width < 2 || bounds.height < 2) continue;
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    if (viewport && (x < 0 || y < 0 || x > viewport.width || y > viewport.height)) continue;
    const reached = await page.evaluate(
      ({ pointX, pointY, recordId }) =>
        document.elementFromPoint(pointX, pointY)?.closest('g[data-id]')?.getAttribute('data-id') === recordId,
      { pointX: x, pointY: y, recordId: String(id) },
    );
    if (reached) return { grupo, x, y };
  }
  throw new Error(`el registro ${id} no es alcanzable en el lienzo`);
}

test('Simular todos: un documento que no puede simular no deja la corrida a medias', async ({ page }) => {
  await page.goto('/');
  await abrirArchivo(page, CEJ);
  await expect(footer(page).getByText('inversion-giro-cej.cade')).toBeVisible();
  // «Nuevo» crea un dibujo en blanco: sin símbolos de alimentación el motor no
  // arma circuito, así que es el participante que no puede simular.
  await nuevo(page);
  await expect(footer(page).getByText('sin título.cad')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(3);

  await page.getByRole('menuitem', { name: 'Simulación' }).click();
  await page.getByRole('menuitem', { name: 'Simular todos los documentos' }).click();

  // El rechazo nombra al documento que no cargó.
  await expect(
    page.getByText('no se pudo cargar «sin título.cad» para simular todos'),
  ).toBeVisible();

  // All-or-none: no se publica ninguna corrida y el único Play/Stop queda libre.
  await expect(page.locator('[data-run-mode="all"]')).toHaveCount(0);
  await expect(page.locator('[data-run-document]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Simular' })).toHaveAttribute('aria-pressed', 'false');

  // El documento sano tampoco quedó simulando por su cuenta.
  await pestana(page, /inversion-giro-cej\.cade/).click();
  await expect(footer(page).getByText('inversion-giro-cej.cade')).toBeVisible();
  await expect(footer(page).getByText(/simulación estable/)).toHaveCount(0);
  await expect(page.locator('[data-run-document]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Simular' })).toHaveAttribute('aria-pressed', 'false');
});

test('Simular todos: la corrida del conjunto bloquea deshacer, rehacer y la paleta', async ({ page }) => {
  await dosDocumentos(page);

  // Dos ediciones y un deshacer dejan historial en los dos sentidos: sin eso,
  // los botones estarían deshabilitados por falta de historial y no por la
  // corrida.
  await ensuciar(page);
  await ensuciar(page);
  const deshacerBtn = page.getByRole('button', { name: 'Deshacer' });
  const rehacerBtn = page.getByRole('button', { name: 'Rehacer' });
  await deshacerBtn.click();
  await expect(deshacerBtn).toBeEnabled();
  await expect(rehacerBtn).toBeEnabled();

  const badge = await simularTodos(page);
  await expect(badge).toContainText('2 documentos');
  await expect(badge).toContainText('simulando');

  // Los guardas de edición de la corrida del conjunto.
  await expect(deshacerBtn).toBeDisabled();
  await expect(rehacerBtn).toBeDisabled();

  // La paleta rechaza armar una inserción y no toca el dibujo.
  const componentes = canvas(page).locator('g[data-id]');
  const antes = await componentes.count();
  await page.getByLabel('Buscar componente por código o nombre').fill('8008');
  // La paleta se dibuja como panel o como barra según el ancho: el nombre
  // accesible de la teja es el mismo en las dos.
  const teja = page.getByRole('button', { name: /Contacto interruptor NA/ }).first();
  await expect(teja).toBeVisible();
  await teja.click();
  await expect(page.getByText('detené la simulación para editar el circuito')).toBeVisible();
  await expect(teja).toHaveAttribute('aria-pressed', 'false');
  await canvas(page).click({ position: { x: 40, y: 40 } });
  await expect(componentes).toHaveCount(antes);

  // Detener devuelve el historial: los guardas son de la corrida, no del dibujo.
  await page.getByRole('button', { name: 'Detener simulación' }).click();
  await expect(badge).toHaveCount(0);
  await expect(deshacerBtn).toBeEnabled();
  await expect(rehacerBtn).toBeEnabled();
});

test('Simular todos: el Stop tardío libera las pestañas participantes', async ({ page }) => {
  await dosDocumentos(page);

  const badge = await simularTodos(page);
  await expect(badge).toContainText('2 documentos');
  const detener = page.getByRole('button', { name: 'Detener simulación' });
  await expect(detener).toHaveAttribute('aria-pressed', 'true');

  // Cambiar de pestaña no suelta la membresía: el participante sigue sin poder
  // cerrarse aunque no sea el documento que se está mirando.
  await pestana(page, /inversion-giro-cej\.cade/).click();
  await expect(badge).toContainText('2 documentos');
  await page.getByRole('button', { name: 'Cerrar marcha_motor.cad' }).click();
  const aviso = page.getByText(
    'no se puede cerrar el documento en simulación: detené la simulación primero',
  );
  await expect(aviso).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(2);
  // El aviso es flotante y tapa la barra: con el puntero fuera se retira solo.
  await page.mouse.move(8, 700);
  await expect(aviso).toBeHidden({ timeout: 10000 });

  // Un solo Stop detiene el conjunto y suelta las pestañas.
  await detener.click();
  await expect(badge).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Simular' })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Cerrar marcha_motor.cad' }).click();
  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(pestana(page, /inversion-giro-cej\.cade/)).toHaveAttribute('aria-selected', 'true');
});

test('Simular todos: una falla en un documento de fondo detiene el conjunto y se etiqueta', async ({ page }) => {
  await page.goto('/');
  await abrirArchivo(page, CORTE);
  await abrirArchivo(page, MOTOR);
  await page.getByRole('button', { name: `Cerrar ${MUESTRA}` }).click();
  await expect(page.getByRole('tab')).toHaveCount(2);
  // El documento que va a fallar queda de fondo: el motor es el visible.
  await expect(footer(page).getByText('marcha_motor.cad')).toBeVisible();

  await page.getByRole('menuitem', { name: 'Simulación' }).click();
  await page.getByRole('menuitem', { name: 'Simular todos los documentos' }).click();

  // El corte es inmediato: la insignia de corrida puede no llegar a pintarse,
  // así que la evidencia se ancla en el aviso y en el rótulo de la parada.
  // El corte del documento de fondo se atribuye a su dueño.
  const dialogo = page.getByRole('dialog').filter({ hasText: 'Se ha producido un cortocircuito' });
  await expect(dialogo).toBeVisible();
  await expect(
    dialogo.getByText('en «short-nc-test.cad», que sigue abierto en otra pestaña'),
  ).toBeVisible();

  // La falla detuvo el conjunto y el rótulo dice quién lo detuvo.
  await expect(page.locator('[data-run-mode="all"]')).toHaveCount(0);
  const rotulo = page.locator('[data-run-stopped-by]');
  await expect(rotulo).toContainText('short-nc-test.cad');
  await expect(rotulo).toContainText('detuvo el conjunto');

  await dialogo.getByRole('button', { name: 'Aceptar' }).click();
  await expect(dialogo).toBeHidden();

  // La marca del corte es del documento que falló, y sigue ahí al mirarlo.
  await pestana(page, /short-nc-test\.cad/).click();
  await expect(footer(page).getByText('short-nc-test.cad')).toBeVisible();
  await expect(page.locator('circle.mark')).toHaveCount(1);

  // Descartar el aviso no borra la marca del documento: son cosas distintas.
  await page.getByRole('button', { name: 'Descartar el aviso de la falla' }).click();
  await expect(page.locator('[data-run-stopped-by]')).toHaveCount(0);
  await expect(page.locator('circle.mark')).toHaveCount(1);
});

// --- Acople por designador entre documentos (S3) y sus negativos (S5) ------
//
// Registros del fixture `marcha_motor.cad` que usan estas pruebas: bobina `K1M`
// (7), contactos `K1M` (12 de enclavamiento y 31 tripolar), pulsador de arranque
// `S1` (3), motor `M1` (30), disyuntor `6009 Q1` (32) y fusible `6002 F0` (63).
// Las protecciones (6000-6999) arrancan abiertas en simulación, así que el
// circuito de mando sólo recibe fase con F0 y Q1 cerrados.

test('Simular todos: la bobina K1M de un documento cierra los contactos K1M del otro', async ({ page }) => {
  await motorEnDosPestanas(page);
  const badge = await simularTodos(page);
  await expect(badge).toContainText('2 documentos');

  // El segundo documento —el que se mira— no tiene nada accionado: su bobina no
  // está energizada y su contacto de enclavamiento K1M está abierto.
  await expect((await componente(page, 12)).grupo).toHaveAttribute('data-state', 'open');
  await expect((await componente(page, 7)).grupo).toHaveAttribute('data-state', 'idle');

  // En el PRIMER documento se cierra el fusible F0 y el disyuntor Q1, y se
  // aprieta el pulsador de arranque S1.
  await pestanaMotor(page, 0).click();
  const f0 = await componente(page, 63);
  await page.mouse.click(f0.x, f0.y);
  await expect(f0.grupo).toHaveAttribute('data-state', 'closed');
  const q1 = await componente(page, 32);
  await page.mouse.click(q1.x, q1.y);
  await expect(q1.grupo).toHaveAttribute('data-state', 'closed');

  const s1 = await componente(page, 3);
  await page.mouse.click(s1.x, s1.y);

  // La bobina del primero se energiza y su propio contacto la enclava: el pulso
  // momentáneo ya terminó y la bobina sigue activa.
  await expect((await componente(page, 7)).grupo).toHaveAttribute('data-state', 'active');

  // El segundo responde al registro compartido sin que se haya accionado nada
  // en él: sus contactos K1M cierran. Su bobina no arranca, porque sus propias
  // protecciones siguen abiertas (quedan por instancia, S5).
  await pestanaMotor(page, 1).click();
  await expect((await componente(page, 12)).grupo).toHaveAttribute('data-state', 'closed');
  await expect((await componente(page, 31)).grupo).toHaveAttribute('data-state', 'closed');
  await expect((await componente(page, 7)).grupo).toHaveAttribute('data-state', 'idle');

  await page.getByRole('button', { name: 'Detener simulación' }).click();
  await expect(badge).toHaveCount(0);
});

test('Simular todos: el pulsador momentáneo S1 no cruza al otro documento', async ({ page }) => {
  await motorEnDosPestanas(page);
  await simularTodos(page);

  // La maniobra de arranque se hace en el primer documento: F0 y Q1 cerrados y
  // S1 apretado.
  await pestanaMotor(page, 0).click();
  const f0 = await componente(page, 63);
  await page.mouse.click(f0.x, f0.y);
  await expect(f0.grupo).toHaveAttribute('data-state', 'closed');
  const q1 = await componente(page, 32);
  await page.mouse.click(q1.x, q1.y);
  await expect(q1.grupo).toHaveAttribute('data-state', 'closed');

  const s1A = await componente(page, 3);
  await page.mouse.click(s1A.x, s1A.y);
  // El clic sí accionó el pulsador en SU documento: su bobina arrancó.
  await expect((await componente(page, 7)).grupo).toHaveAttribute('data-state', 'active');

  // El pulsador del segundo documento no se acciona: los 8000-8007 son
  // momentáneos y S4/S5 los deja fuera del conjunto. El lienzo publica el estado
  // del aparato en `data-state` (no hay `aria-pressed` por componente): en reposo
  // el pulsador dice `open` y accionado diría `pressed`. Se muestrea durante la
  // ventana del pulso (300 ms) para que un cruce no pase inadvertido.
  await pestanaMotor(page, 1).click();
  const s1B = await componente(page, 3);
  for (let sample = 0; sample < 6; sample += 1) {
    await expect(s1B.grupo).toHaveAttribute('data-state', 'open');
    await page.waitForTimeout(100);
  }

  // Sin pulsador accionado en el segundo y con sus propias protecciones
  // abiertas, su bobina no arranca: lo único que cruza es el acople.
  await expect((await componente(page, 7)).grupo).toHaveAttribute('data-state', 'idle');
});

test('Simular todos: el disyuntor Q1 de un documento no acciona el Q1 del otro', async ({ page }) => {
  await motorEnDosPestanas(page);
  await simularTodos(page);

  // Con la corrida en marcha, el 6009 Q1 de cada documento arranca abierto.
  const q1B = await componente(page, 32);
  await expect(q1B.grupo).toHaveAttribute('data-state', 'open');

  // Se actúa sobre el 6009 Q1 del PRIMER documento y queda cerrado.
  await pestanaMotor(page, 0).click();
  const q1A = await componente(page, 32);
  await page.mouse.click(q1A.x, q1A.y);
  await expect(q1A.grupo).toHaveAttribute('data-state', 'closed');

  // El Q1 homónimo del segundo no cambia: los 6009/8018 multipolares quedan por
  // instancia y no cruzan el registro de designadores (S5).
  await pestanaMotor(page, 1).click();
  await expect((await componente(page, 32)).grupo).toHaveAttribute('data-state', 'open');
});
