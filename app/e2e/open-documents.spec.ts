import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CEJ = fileURLToPath(new URL('../test/fixtures/inversion-giro-cej.cade', import.meta.url));
const MOTOR = fileURLToPath(new URL('../test/fixtures/marcha_motor.cad', import.meta.url));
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
