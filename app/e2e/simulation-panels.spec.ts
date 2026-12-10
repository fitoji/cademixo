import { expect, test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Registro de simulación (011, slice 1): la vista existe sólo cuando el usuario
 * la marca en Ver → Paneles, y anota lo que la corrida realmente observó.
 *
 * El fixture es un arranque/paro con Q1 como protección: cerrarla y volver a
 * abrirla la deja disparada, que es una transición observada sin pedirle al
 * solver nada nuevo.
 *
 * Controles fijados (011, slice 2) usa el mismo fixture con dos registros
 * derivados: el pulsador 46 pasa a ser un interruptor mantenido con designador
 * propio y el 8018 44 deja de ser el auxiliar de -F para quedar suelto. Así se
 * prueba lo que el archivo original no trae sin tocar el archivo.
 */
const fixture = fileURLToPath(new URL('../test/fixtures/ej0def.cad', import.meta.url));
const inversion = fileURLToPath(new URL('../test/fixtures/motor_con_inversion_giro.cad', import.meta.url));
const dosHojas = fileURLToPath(new URL('../test/fixtures/inversion-giro-cej.cade', import.meta.url));

const PANEL = 'Registro de simulación';
const FIJADOS = 'Controles fijados';

/** Pulsador momentáneo «-S», cuyo designador se repite en el dibujo. */
const PULSADOR = '-S · hoja 1 · registro 45';
/** Interruptor mantenido derivado del registro 46. */
const MANTENIDO = 'S-MANT';
/** Selector suelto derivado del 8018 del registro 44. */
const SELECTOR = 'S3';

const registro = (page: Page): Locator => page.getByRole('region', { name: PANEL });
const fijados = (page: Page): Locator => page.getByRole('region', { name: FIJADOS });

/** Ver → Paneles → devuelve la casilla de visibilidad de un panel del borde. */
async function casillaDePanel(page: Page, nombre: string): Promise<Locator> {
  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Paneles' }).click();
  return page.getByRole('menuitemcheckbox', { name: nombre });
}

/** Ver → Paneles → devuelve la casilla de visibilidad del registro. */
async function abrirPaneles(page: Page): Promise<Locator> {
  return casillaDePanel(page, PANEL);
}

/** Cierra el menú sin cambiar nada (Escape devuelve el foco a la barra). */
async function cerrarMenu(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
}

/** Arranca con el menú Simulación: el foco no queda en el lienzo tras un menú. */
async function arrancar(page: Page): Promise<void> {
  await page.getByRole('menuitem', { name: 'Simulación' }).click();
  await page.getByRole('menuitem', { name: 'Simular documento' }).click();
}

async function detener(page: Page): Promise<void> {
  await page.getByRole('menuitem', { name: 'Simulación' }).click();
  await page.getByRole('menuitem', { name: 'Detener simulación' }).click();
}

/**
 * Grupo del registro en el lienzo, con la guarda de punto realmente alcanzable.
 * Prueba una grilla corta dentro de la caja del grupo: el centro de la caja
 * incluye los rótulos, que no atrapan el puntero, así que un rótulo largo corre
 * el centro fuera del cuerpo dibujado.
 */
async function componente(page: Page, id: string): Promise<{ locator: Locator; x: number; y: number }> {
  const groups = page.getByRole('application', { name: /Lienzo del esquema/ }).locator(`g[data-id="${id}"]`);
  const count = await groups.count();
  const fracciones = [0.5, 0.35, 0.65, 0.2, 0.8];
  for (let i = 0; i < count; i += 1) {
    const locator = groups.nth(i);
    const bounds = await locator.boundingBox();
    if (!bounds || bounds.width < 2 || bounds.height < 2) continue;
    for (const fx of fracciones) {
      for (const fy of fracciones) {
        const x = bounds.x + bounds.width * fx;
        const y = bounds.y + bounds.height * fy;
        const reached = await page.evaluate(
          ({ pointX, pointY, recordId }) =>
            document.elementFromPoint(pointX, pointY)?.closest('g[data-id]')?.getAttribute('data-id') === recordId,
          { pointX: x, pointY: y, recordId: id },
        );
        if (reached) return { locator, x, y };
      }
    }
  }
  throw new Error(`El registro ${id} no es alcanzable en el lienzo`);
}

/** Ver → Encuadrar (no la hoja): el dibujo entra entero en el lienzo visible. */
async function encuadrar(page: Page): Promise<void> {
  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitem', { name: /^Encuadrar(?! hoja)/ }).click();
}

// --- Controles fijados (011, slice 2) -------------------------------------

/**
 * El fixture con dos registros derivados: el pulsador 46 pasa a interruptor
 * mantenido con designador propio y el 8018 del 44 deja de ser el auxiliar de
 * -F para quedar suelto. Sólo cambian código y designador de esos dos.
 */
function conControles(): string {
  return readFileSync(fixture, 'latin1')
    .replace('*46*8000#-S#', '*46*8010#S-MANT#')
    .replace('*44*8018#-F#', '*44*8018#S3#');
}

/** Abre el fixture derivado como si fuera un archivo elegido por el usuario. */
async function cargarControles(page: Page): Promise<string> {
  const texto = conControles();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'controles.cad',
    mimeType: 'text/plain',
    buffer: Buffer.from(texto, 'latin1'),
  });
  await expect(page.locator('footer').getByText('controles.cad')).toBeVisible();
  return texto;
}

/** Cierra el Inspector (Drawer de Propiedades). */
async function cerrarPropiedades(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(page.locator('button[data-slot="pin-control"]')).toBeHidden();
}

/** Toca el registro en el lienzo y lo fija desde Propiedades. */
async function fijar(page: Page, id: string): Promise<void> {
  const rec = await componente(page, id);
  await page.mouse.click(rec.x, rec.y);
  const boton = page.locator('button[data-slot="pin-control"]');
  await expect(boton).toBeVisible();
  await boton.click();
  await cerrarPropiedades(page);
}

const accionar = (page: Page, label: string): Locator =>
  fijados(page).getByRole('button', { name: `Accionar ${label}` });

const soltar = (page: Page, label: string): Locator =>
  fijados(page).getByRole('button', { name: `Soltar ${label}` });

/** Captura la tecla Enter como atajo del componente seleccionado. */
async function atajoEnter(page: Page, designador: string): Promise<void> {
  await page.locator('button[data-slot="component-shortcut"]').click();
  await page.keyboard.press('Enter');
  await expect(page.locator('button[data-slot="component-shortcut"]')).toHaveAttribute(
    'aria-label',
    new RegExp(`Cambiar atajo de ${designador}`),
  );
}

test.describe('registro de simulación', () => {
  test('no existe hasta marcarlo en Ver → Paneles, y cerrarlo destilda la casilla', async ({ page }) => {
    await page.goto('/');
    await expect(registro(page)).toHaveCount(0);

    const casilla = await abrirPaneles(page);
    await expect(casilla).not.toBeChecked();
    await casilla.click();

    await expect(registro(page)).toBeVisible();
    await expect(registro(page).getByText(/Sin eventos de simulación/)).toBeVisible();

    // El botón de cerrar del panel apaga la misma preferencia que la casilla.
    await registro(page).getByRole('button', { name: 'Cerrar registro de simulación' }).click();
    await expect(registro(page)).toHaveCount(0);

    await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Paneles' }).click();
    const destildada = page.getByRole('menuitemcheckbox', { name: PANEL });
    await expect(destildada).not.toBeChecked();

    // Y la casilla vuelve a mostrarlo: las dos entradas convergen.
    await destildada.click();
    await expect(registro(page)).toBeVisible();
    await cerrarMenu(page);
    await expect(registro(page)).toBeVisible();
  });

  test('la casilla se opera con el teclado y no toca la corrida', async ({ page }) => {
    await page.goto('/');
    const casilla = await abrirPaneles(page);
    await casilla.focus();
    await page.keyboard.press('Space');
    await expect(registro(page)).toBeVisible();

    // El menú se cerró al elegir: se vuelve a abrir para leer el estado real.
    await expect(await abrirPaneles(page)).toBeChecked();

    // Ocultarlo no arranca ni detiene nada: el pie sigue sin simulación.
    await cerrarMenu(page);
    await registro(page).getByRole('button', { name: 'Cerrar registro de simulación' }).click();
    await expect(registro(page)).toHaveCount(0);
    await expect(page.locator('footer').getByText(/simulación estable/)).toHaveCount(0);
  });

  test('anota inicio y protección, y Stop conserva el registro con su fila de fin', async ({ page }) => {
    await page.goto('/');
    await page.locator('input[type="file"]').setInputFiles(fixture);
    await expect(page.locator('footer').getByText('ej0def.cad')).toBeVisible();

    const casilla = await abrirPaneles(page);
    await casilla.click();
    await cerrarMenu(page);
    const panel = registro(page);
    await expect(panel).toBeVisible();

    // Arranca desde el menú Simulación (el lienzo no tiene el foco tras el menú).
    await arrancar(page);
    const filas = panel.getByRole('list', { name: 'Eventos' }).getByRole('listitem');
    await expect(filas.first()).toContainText('Inicio');
    await expect(filas.first()).toContainText('Simulación iniciada');
    await expect(page.locator('footer').getByText(/simulación estable/)).toBeVisible();

    // Q1 arranca abierta: el primer clic la cierra y el segundo la deja
    // disparada. Eso es la transición que el registro observa.
    const q1 = await componente(page, '26');
    await page.mouse.click(q1.x, q1.y);
    await expect(q1.locator).toHaveAttribute('data-state', 'closed');
    await page.mouse.click(q1.x, q1.y);
    await expect(q1.locator).toHaveAttribute('data-state', 'tripped');
    await expect(panel.getByText('Protección', { exact: true })).toBeVisible();

    // Stop: el registro queda para inspección y suma una única fila de fin.
    await detener(page);
    await expect(page.locator('footer').getByText(/simulación estable/)).toHaveCount(0);
    await expect(panel.getByText('Fin', { exact: true })).toBeVisible();
    await expect(panel.getByText('Simulación detenida')).toBeVisible();
    await expect(filas.first()).toContainText('Simulación iniciada');
    await expect(panel.getByText('Fin', { exact: true })).toHaveCount(1);
  });

  test('la preferencia sobrevive al recargar y arranca destildada por defecto', async ({ page }) => {
    await page.goto('/');
    await expect(registro(page)).toHaveCount(0);

    const casilla = await abrirPaneles(page);
    await casilla.click();
    await expect(registro(page)).toBeVisible();

    await page.reload();
    await expect(registro(page)).toBeVisible();
    const trasRecarga = await abrirPaneles(page);
    await expect(trasRecarga).toBeChecked();

    // Cerrar desde el panel se persiste igual que la casilla.
    await cerrarMenu(page);
    await registro(page).getByRole('button', { name: 'Cerrar registro de simulación' }).click();
    await expect(registro(page)).toHaveCount(0);

    await page.reload();
    await expect(registro(page)).toHaveCount(0);
  });

  test('Ir a un evento lleva a la hoja del aparato sin accionarlo', async ({ page }) => {
    await page.goto('/');
    await page.locator('input[type="file"]').setInputFiles(fixture);
    await expect(page.locator('footer').getByText('ej0def.cad')).toBeVisible();

    const casilla = await abrirPaneles(page);
    await casilla.click();
    await cerrarMenu(page);

    await arrancar(page);
    const panel = registro(page);
    await expect(page.locator('footer').getByText(/simulación estable/)).toBeVisible();
    const q1 = await componente(page, '26');
    await page.mouse.click(q1.x, q1.y);
    await page.mouse.click(q1.x, q1.y);
    await expect(q1.locator).toHaveAttribute('data-state', 'tripped');

    const ir = panel.getByRole('button', { name: 'Ir a Q1, hoja 1' });
    await ir.click();

    // Marca neutra, no interactiva: el anillo usa el token de selección y no
    // atrapa el puntero. El aparato no se acciona con la marca.
    const anillo = q1.locator.locator('rect[stroke="var(--select)"]');
    await expect(anillo).toHaveCount(1);
    await expect(anillo).toHaveCSS('pointer-events', 'none');
    await expect(q1.locator).toHaveAttribute('data-state', 'tripped');
    await expect(page.locator('footer').getByText(/simulación estable/)).toBeVisible();
  });
});

const ESTABLE = /simulación estable/;

test.describe('controles fijados', () => {
  test('no existe hasta marcarlo en Ver → Paneles, y cerrarlo destilda sólo su casilla', async ({ page }) => {
    await page.goto('/');
    await expect(fijados(page)).toHaveCount(0);

    const casilla = await casillaDePanel(page, FIJADOS);
    await expect(casilla).not.toBeChecked();
    await casilla.click();
    await expect(fijados(page)).toBeVisible();

    // El estado vacío explica qué se fija y cuánto dura: es la vida del fijado.
    await expect(fijados(page)).toContainText('Sin controles fijados');
    await expect(fijados(page)).toContainText('Los fijados se vacían cuando el dibujo cambia');

    // Cerrar el panel apaga la misma preferencia que la casilla, y el otro
    // panel del borde no se toca.
    await fijados(page).getByRole('button', { name: 'Cerrar controles fijados' }).click();
    await expect(fijados(page)).toHaveCount(0);
    await expect(registro(page)).toHaveCount(0);

    const destildada = await casillaDePanel(page, FIJADOS);
    await expect(destildada).not.toBeChecked();
    await destildada.click();
    await expect(fijados(page)).toBeVisible();
    await cerrarMenu(page);
    await expect(fijados(page)).toBeVisible();
  });

  test('fijar desde Propiedades acciona el pulsador igual que el lienzo', async ({ page }) => {
    await page.goto('/');
    await cargarControles(page);

    await fijar(page, '45');
    await fijar(page, '46');
    await fijar(page, '44');

    const casilla = await casillaDePanel(page, FIJADOS);
    await casilla.click();
    await expect(fijados(page).getByRole('listitem')).toHaveCount(3);
    await expect(fijados(page)).toContainText(PULSADOR);
    await expect(fijados(page)).toContainText(MANTENIDO);
    await expect(fijados(page)).toContainText(SELECTOR);
    // Sin corrida los botones no accionan nada, y el panel lo dice con palabras.
    await expect(accionar(page, PULSADOR)).toBeDisabled();
    await expect(fijados(page)).toContainText('sin corrida');

    // El borde le quitó alto al lienzo: se reencuadra el dibujo entero.
    await encuadrar(page);

    await arrancar(page);
    await expect(page.locator('footer').getByText(ESTABLE)).toBeVisible();
    await expect(accionar(page, PULSADOR)).toBeEnabled();

    // Pulsador momentáneo: el clic en el lienzo y el botón del borde dejan el
    // mismo estado, y el pulso expira solo en los dos casos.
    const pulsador = await componente(page, '45');
    await page.mouse.click(pulsador.x, pulsador.y);
    await expect(pulsador.locator).toHaveAttribute('data-state', 'pressed');
    await expect(fijados(page)).toContainText('accionado');
    await expect(pulsador.locator).toHaveAttribute('data-state', 'open');

    await accionar(page, PULSADOR).click();
    await expect(pulsador.locator).toHaveAttribute('data-state', 'pressed');
    await expect(pulsador.locator).toHaveAttribute('data-state', 'open');

    // Un segundo toque durante el pulso lo reinicia: no queda soltado.
    await accionar(page, PULSADOR).click();
    await expect(pulsador.locator).toHaveAttribute('data-state', 'pressed');
    await accionar(page, PULSADOR).click();
    await expect(pulsador.locator).toHaveAttribute('data-state', 'pressed');
    await expect(pulsador.locator).toHaveAttribute('data-state', 'open');

    // Interruptor mantenido: se queda donde el usuario lo deja, desde el
    // lienzo y desde el borde con el mismo resultado.
    const mantenido = await componente(page, '46');
    await page.mouse.click(mantenido.x, mantenido.y);
    await expect(mantenido.locator).toHaveAttribute('data-state', 'pressed');
    await accionar(page, MANTENIDO).click();
    await expect(mantenido.locator).toHaveAttribute('data-state', 'open');
    await expect(fijados(page)).toContainText('en reposo');

    // Selector suelto: el borde mueve la misma posición que el clic.
    await accionar(page, SELECTOR).click();
    await expect(fijados(page).getByRole('listitem').filter({ hasText: SELECTOR })).toContainText('posición 2');
    await accionar(page, SELECTOR).click();
    await expect(fijados(page).getByRole('listitem').filter({ hasText: SELECTOR })).toContainText('posición 1');

    // Accionar desde el borde no toca el documento.
    await expect(page.locator('footer span.bg-warn')).toHaveCount(0);
    await expect(page.locator('footer').getByText(ESTABLE)).toBeVisible();
  });

  test('Espacio y Enter accionan una sola vez aunque el control tenga atajo', async ({ page }) => {
    await page.goto('/');
    await cargarControles(page);

    // El mantenido lleva Enter como atajo: si la tecla del botón enfocado
    // siguiera de largo, el atajo lo accionaría por segunda vez.
    const mantenido = await componente(page, '46');
    await page.mouse.click(mantenido.x, mantenido.y);
    await page.locator('button[data-slot="pin-control"]').click();
    await atajoEnter(page, MANTENIDO);
    await cerrarPropiedades(page);
    await fijar(page, '45');

    const casilla = await casillaDePanel(page, FIJADOS);
    await casilla.click();
    await arrancar(page);
    await expect(page.locator('footer').getByText(ESTABLE)).toBeVisible();

    // Espacio en el pulsador momentáneo: el control lo resuelve y la corrida
    // sigue viva (el atajo global de Simular no llegó a dispararse).
    const pulsador = await componente(page, '45');
    await accionar(page, PULSADOR).focus();
    await page.keyboard.press('Space');
    await expect(pulsador.locator).toHaveAttribute('data-state', 'pressed');
    await expect(page.locator('footer').getByText(ESTABLE)).toBeVisible();
    await expect(pulsador.locator).toHaveAttribute('data-state', 'open');

    // Enter en el mantenido: una sola vez. Dos accionamientos lo habrían
    // devuelto a su reposo.
    await accionar(page, MANTENIDO).focus();
    await page.keyboard.press('Enter');
    await expect(mantenido.locator).toHaveAttribute('data-state', 'pressed');
    await expect(fijados(page)).toContainText('accionado');
  });

  test('los fijados sobreviven al paro y al cambio de estilo, y los botones no accionan detenidos', async ({ page }) => {
    await page.goto('/');
    await cargarControles(page);
    await fijar(page, '45');

    const casilla = await casillaDePanel(page, FIJADOS);
    await casilla.click();
    await expect(fijados(page).getByRole('listitem')).toHaveCount(1);

    await arrancar(page);
    await expect(accionar(page, PULSADOR)).toBeEnabled();

    await detener(page);
    await expect(page.locator('footer').getByText(ESTABLE)).toHaveCount(0);
    await expect(accionar(page, PULSADOR)).toBeDisabled();
    await expect(fijados(page)).toContainText(PULSADOR);
    await expect(fijados(page)).toContainText('sin corrida');
    await expect(fijados(page)).toContainText('Iniciá la simulación');

    await arrancar(page);
    await expect(accionar(page, PULSADOR)).toBeEnabled();

    // Cambiar de estilo es apariencia, no documento: los fijados siguen.
    await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
    await page.getByRole('menuitemradio', { name: 'Moderno' }).click();
    await expect(fijados(page)).toContainText(PULSADOR);
    await expect(accionar(page, PULSADOR)).toBeEnabled();

    // Ocultar y volver a mostrar no pierde los fijados.
    await fijados(page).getByRole('button', { name: 'Cerrar controles fijados' }).click();
    await expect(fijados(page)).toHaveCount(0);
    const reabrir = await casillaDePanel(page, FIJADOS);
    await reabrir.click();
    await expect(fijados(page)).toContainText(PULSADOR);
    await expect(accionar(page, PULSADOR)).toBeEnabled();

    // Los dos paneles del borde comparten un solo host: cerrar uno no cierra
    // el otro, y cada uno conserva su casilla.
    const registroCasilla = await casillaDePanel(page, PANEL);
    await registroCasilla.click();
    await expect(registro(page)).toBeVisible();
    await expect(fijados(page)).toBeVisible();
    await registro(page).getByRole('button', { name: 'Cerrar registro de simulación' }).click();
    await expect(registro(page)).toHaveCount(0);
    await expect(fijados(page)).toBeVisible();
    await expect(fijados(page)).toContainText(PULSADOR);
  });

  test('un cambio comprometido del dibujo vacía los fijados, también al deshacer', async ({ page }) => {
    await page.goto('/');
    await cargarControles(page);
    await fijar(page, '45');

    const casilla = await casillaDePanel(page, FIJADOS);
    await casilla.click();
    await expect(fijados(page).getByRole('listitem')).toHaveCount(1);

    // Editar el designador de otro pulsador es una edición comprometida.
    const otro = await componente(page, '47');
    await page.mouse.click(otro.x, otro.y);
    const designador = page.locator('#designator');
    await expect(designador).toBeVisible();
    await designador.fill('S2');
    await designador.press('Enter');
    await cerrarPropiedades(page);

    await expect(fijados(page).getByRole('listitem')).toHaveCount(0);
    await expect(fijados(page)).toContainText('Sin controles fijados');
    await expect(page.locator('footer span.bg-warn')).toHaveCount(1);

    // Volver a fijar y deshacer el cambio también los vacía: la lista vale
    // para una sola revisión del dibujo, no se rearma sola.
    await fijar(page, '45');
    await expect(fijados(page).getByRole('listitem')).toHaveCount(1);
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
    await expect(fijados(page).getByRole('listitem')).toHaveCount(0);
    await expect(fijados(page)).toContainText('Sin controles fijados');
  });

  test('fijar, accionar y soltar no ensucian el dibujo ni cambian sus bytes', async ({ page }) => {
    await page.addInitScript(() => {
      const state = { calls: 0, writes: [] as { name: string; data: number[] }[] };
      (window as unknown as { __fijados: typeof state }).__fijados = state;
      const handle = (name: string) => {
        let current = new Uint8Array(0);
        let pending = current;
        return {
          name,
          async getFile() {
            return new File([current], name);
          },
          async createWritable() {
            return {
              async write(chunk: Uint8Array | string) {
                const bytes = typeof chunk === 'string' ? Array.from(new TextEncoder().encode(chunk)) : Array.from(chunk);
                pending = Uint8Array.from(bytes);
                state.writes.push({ name, data: bytes });
              },
              async close() {
                current = pending;
              },
              async abort() {},
            };
          },
        };
      };
      Object.defineProperty(window, 'showSaveFilePicker', {
        configurable: true,
        value: async () => handle(state.calls++ === 0 ? 'plano.cad' : 'plano.cad.keys.json'),
      });
    });

    await page.goto('/');
    const cargado = await cargarControles(page);
    await fijar(page, '45');

    const casilla = await casillaDePanel(page, FIJADOS);
    await casilla.click();
    await arrancar(page);
    await accionar(page, PULSADOR).click();
    await detener(page);
    await soltar(page, PULSADOR).click();
    await expect(fijados(page)).toContainText('Sin controles fijados');

    // Ninguna de las tres acciones editó el documento.
    await expect(page.locator('footer span.bg-warn')).toHaveCount(0);

    await page.getByRole('menuitem', { name: 'Archivo' }).click();
    await page.getByRole('menuitem', { name: /^Guardar(?! como)/ }).click();
    await expect
      .poll(async () =>
        page.evaluate(() => (window as unknown as { __fijados: { writes: unknown[] } }).__fijados.writes.length),
      )
      .toBeGreaterThan(0);

    const writes = await page.evaluate(
      () => (window as unknown as { __fijados: { writes: { name: string; data: number[] }[] } }).__fijados.writes,
    );
    assert.equal(writes[0]!.name, 'plano.cad');
    assert.deepEqual(Buffer.from(writes[0]!.data), Buffer.from(cargado, 'latin1'));
  });

  test('los fijados sobreviven al cambio de hoja y el rótulo dice de qué hoja es', async ({ page }) => {
    await page.goto('/');
    await page.locator('input[type="file"]').setInputFiles(dosHojas);
    await expect(page.locator('footer').getByText('inversion-giro-cej.cade')).toBeVisible();

    const casilla = await casillaDePanel(page, FIJADOS);
    await casilla.click();

    // Hoja 1: el pulsador -S0, cuyo designador no se repite.
    await fijar(page, '47');
    await expect(fijados(page)).toContainText('-S0');

    // Hoja 2: el selector -S3, que comparte designador con piezas de la hoja 1,
    // así que el rótulo necesita decir la hoja y el registro.
    await page.getByTitle('Hoja 2').click();
    await encuadrar(page);
    await fijar(page, '181');
    await expect(fijados(page)).toContainText('-S3 · hoja 2 · registro 181');

    // Volver a la hoja 1 no pierde ninguno de los dos.
    await page.getByTitle('Hoja 1').click();
    await expect(fijados(page).getByRole('listitem')).toHaveCount(2);
    await expect(fijados(page)).toContainText('-S0');
    await expect(fijados(page)).toContainText('-S3 · hoja 2 · registro 181');

    // Accionar el control de la otra hoja no cambia de hoja ni edita el dibujo.
    await arrancar(page);
    await expect(page.locator('footer').getByText(ESTABLE)).toBeVisible();
    await accionar(page, '-S3 · hoja 2 · registro 181').click();
    await expect(fijados(page).getByRole('listitem').filter({ hasText: '-S3' })).toContainText('accionado');
    await expect(page.getByTitle('Hoja 1')).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('footer span.bg-warn')).toHaveCount(0);
  });

  test('sólo se ofrece fijar los mandos que se accionan solos', async ({ page }) => {
    await page.goto('/');
    await page.locator('input[type="file"]').setInputFiles(inversion);
    await expect(page.locator('footer').getByText('motor_con_inversion_giro.cad')).toBeVisible();

    const fijable = page.locator('button[data-slot="pin-control"]');

    // Q1 es una protección: se acciona en el esquema, no desde el borde.
    const disyuntor = await componente(page, '23');
    await page.mouse.click(disyuntor.x, disyuntor.y);
    await expect(page.locator('button[data-slot="component-shortcut"]')).toBeVisible();
    await expect(fijable).toBeHidden();
    await cerrarPropiedades(page);

    // El 8018 que comparte designador con Q1 es su contacto auxiliar.
    const auxiliar = await componente(page, '2');
    await page.mouse.click(auxiliar.x, auxiliar.y);
    await expect(fijable).toBeHidden();
    await cerrarPropiedades(page);

    // Un pulsador suelto sí: el botón aparece en Propiedades.
    const pulsador = await componente(page, '3');
    await page.mouse.click(pulsador.x, pulsador.y);
    await expect(fijable).toBeVisible();
    await expect(fijable).toHaveAttribute('aria-pressed', 'false');
    await fijable.click();
    await expect(fijable).toHaveAttribute('aria-pressed', 'true');
    await cerrarPropiedades(page);

    const casilla = await casillaDePanel(page, FIJADOS);
    await casilla.click();
    await expect(fijados(page)).toContainText('S1');
  });
});

// --- Conexiones en el Inspector (011, slice 3) ----------------------------

const CONEXIONES = 'Conexiones en el Inspector';

/** Sección del Inspector con las conexiones del componente seleccionado. */
const conexiones = (page: Page): Locator => page.getByRole('region', { name: CONEXIONES });
/** El Drawer de Propiedades, que es donde vive la sección. */
const inspector = (page: Page): Locator => page.getByRole('dialog', { name: 'Propiedades' });
const ocultarConexiones = (page: Page): Locator =>
  conexiones(page).getByRole('button', { name: 'Ocultar conexiones del Inspector' });

/** Cierra el Inspector desde su equis, como el usuario. */
async function cerrarInspector(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(inspector(page)).toBeHidden();
}

/**
 * Un cable recto cuyo punto medio está realmente bajo el cursor. Se elige por
 * geometría del propio SVG, sin selectores de producción nuevos: el lienzo
 * prioriza el componente cuando el cable toca su tinta, así que el clic tiene
 * que caer sobre el trazo.
 */
async function cableSuelto(page: Page): Promise<{ x: number; y: number }> {
  const punto = await page.evaluate(() => {
    const svg = document.querySelector('svg[role="application"]')!.getBoundingClientRect();
    for (const el of document.querySelectorAll('path[data-wire]')) {
      const d = el.getAttribute('d') ?? '';
      if (/[AQC]/.test(d) || (d.match(/L/g) ?? []).length !== 1) continue;
      const r = (el as SVGGraphicsElement).getBoundingClientRect();
      const cx = r.x + r.width / 2;
      const cy = r.y + r.height / 2;
      if (cx < svg.left + 40 || cx > svg.right - 40 || cy < svg.top + 40 || cy > svg.bottom - 40) continue;
      if (document.elementFromPoint(cx, cy) !== el) continue;
      return { x: cx, y: cy };
    }
    return null;
  });
  if (!punto) throw new Error('El fixture no tiene un cable recto alcanzable');
  return punto;
}

/** Abre la sección desde Ver → Paneles y espera el Inspector con la sección. */
async function abrirConexiones(page: Page): Promise<void> {
  const casilla = await casillaDePanel(page, CONEXIONES);
  await casilla.click();
  await expect(conexiones(page)).toBeVisible();
}

test.describe('conexiones en el inspector', () => {
  test('arranca apagada y marcarla abre el Inspector sin cerrarlo al ocultarla', async ({ page }) => {
    await page.goto('/');
    await expect(conexiones(page)).toBeHidden();

    const casilla = await casillaDePanel(page, CONEXIONES);
    await expect(casilla).not.toBeChecked();
    await casilla.click();

    // Marcarla abre el Inspector en su vista de siempre: la sección vive ahí.
    await expect(inspector(page)).toBeVisible();
    await expect(conexiones(page)).toBeVisible();
    // Sin selección pide un componente, con esas palabras.
    await expect(conexiones(page)).toContainText('Selecciona un componente para ver sus conexiones');

    // Ocultar la sección no cierra el Inspector.
    await ocultarConexiones(page).click();
    await expect(conexiones(page)).toBeHidden();
    await expect(inspector(page)).toBeVisible();

    // Y la casilla converge con el botón de ocultar.
    await expect(await casillaDePanel(page, CONEXIONES)).not.toBeChecked();
    await cerrarMenu(page);
  });

  test('cerrar el Inspector conserva la preferencia y reabrirlo devuelve la sección', async ({ page }) => {
    await page.goto('/');
    await page.locator('input[type="file"]').setInputFiles(fixture);
    await expect(page.locator('footer').getByText('ej0def.cad')).toBeVisible();

    await abrirConexiones(page);
    await cerrarInspector(page);

    // Cerrar el Inspector entero no apaga la sección: la casilla sigue marcada.
    await expect(await casillaDePanel(page, CONEXIONES)).toBeChecked();
    await cerrarMenu(page);

    // Volver a elegir un aparato en el lienzo reabre el Inspector con la sección.
    const pulsador = await componente(page, '47');
    await page.mouse.click(pulsador.x, pulsador.y);
    await expect(inspector(page)).toBeVisible();
    await expect(conexiones(page)).toBeVisible();
    await expect(conexiones(page)).toContainText('-S · hoja 1');
  });

  test('con un cable o con varias piezas también pide un componente', async ({ page }) => {
    await page.goto('/');
    await page.locator('input[type="file"]').setInputFiles(fixture);
    await expect(page.locator('footer').getByText('ej0def.cad')).toBeVisible();
    await abrirConexiones(page);

    // Un cable no es un aparato con bornes: la sección no inventa conexiones.
    const cable = await cableSuelto(page);
    await page.mouse.click(cable.x, cable.y);
    await expect(inspector(page)).toBeVisible();
    await expect(conexiones(page)).toContainText('Selecciona un componente para ver sus conexiones');
    await cerrarInspector(page);

    // Dos pulsadores tampoco: la sección es de un componente por vez.
    const uno = await componente(page, '45');
    await page.mouse.click(uno.x, uno.y);
    await expect(conexiones(page)).toContainText('13');
    const otro = await componente(page, '47');
    await page.keyboard.down('Shift');
    await page.mouse.click(otro.x, otro.y);
    await page.keyboard.up('Shift');
    await expect(inspector(page)).toBeVisible();
    await expect(conexiones(page)).toContainText('Selecciona un componente para ver sus conexiones');
    await expect(conexiones(page)).not.toContainText('13');
  });

  test('muestra los pares de la misma red y no los del mismo circuito', async ({ page }) => {
    await page.goto('/');
    await page.locator('input[type="file"]').setInputFiles(fixture);
    await expect(page.locator('footer').getByText('ej0def.cad')).toBeVisible();
    await abrirConexiones(page);

    // El pulsador -S de 11/12: sus dos bornes caen en redes distintas.
    const pulsador = await componente(page, '47');
    await page.mouse.click(pulsador.x, pulsador.y);
    await expect(conexiones(page)).toContainText('-S · hoja 1');
    await expect(conexiones(page)).toContainText('3-F');
    await expect(conexiones(page)).toContainText('2-F');
    await expect(conexiones(page)).toContainText('11-S');
    // El otro pulsador -S de la misma escalera no comparte ninguna red.
    await expect(conexiones(page)).not.toContainText('13-S');
  });

  test('la preferencia sobrevive a la recarga y sigue apagada por defecto', async ({ page }) => {
    await page.goto('/');
    await expect(conexiones(page)).toBeHidden();

    await abrirConexiones(page);
    await page.reload();

    // Tras recargar el Inspector está cerrado, pero la sección sigue elegida.
    await expect(conexiones(page)).toBeHidden();
    await expect(await casillaDePanel(page, CONEXIONES)).toBeChecked();
    await cerrarMenu(page);

    await page.locator('input[type="file"]').setInputFiles(fixture);
    await expect(page.locator('footer').getByText('ej0def.cad')).toBeVisible();
    const pulsador = await componente(page, '47');
    await page.mouse.click(pulsador.x, pulsador.y);
    await expect(conexiones(page)).toBeVisible();
  });

  test('la tabla flotante conserva su alcance, su orden y su lugar', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Tabla de conexiones', exact: true }).click();

    const tabla = page.getByRole('dialog', { name: 'Tabla de conexiones' });
    await expect(tabla).toBeVisible();
    const contenido = await tabla.innerText();
    const caja = (await tabla.boundingBox())!;

    await abrirConexiones(page);
    await expect(conexiones(page)).toBeVisible();

    // La sección es del documento comprometido: no cambia la hoja de la tabla,
    // ni su orden de filas, ni dónde está la ventana.
    expect(await tabla.innerText()).toBe(contenido);
    expect((await tabla.boundingBox())!.x).toBeCloseTo(caja.x, 0);
    expect((await tabla.boundingBox())!.y).toBeCloseTo(caja.y, 0);
  });

  test('ubicar un par lleva el lienzo al borne sin accionar ni ensuciar el archivo', async ({ page }) => {
    await page.addInitScript(() => {
      const estado = { calls: 0, writes: [] as { name: string; data: number[] }[] };
      (window as unknown as { __conexiones: typeof estado }).__conexiones = estado;
      const handle = (name: string) => {
        let actual = new Uint8Array(0);
        let pendiente = actual;
        return {
          name,
          async getFile() {
            return new File([actual], name);
          },
          async createWritable() {
            return {
              async write(chunk: Uint8Array | string) {
                const bytes = typeof chunk === 'string' ? Array.from(new TextEncoder().encode(chunk)) : Array.from(chunk);
                pendiente = Uint8Array.from(bytes);
                estado.writes.push({ name, data: bytes });
              },
              async close() {
                actual = pendiente;
              },
              async abort() {},
            };
          },
        };
      };
      Object.defineProperty(window, 'showSaveFilePicker', {
        configurable: true,
        value: async () => handle(estado.calls++ === 0 ? 'plano.cad' : 'plano.cad.keys.json'),
      });
    });

    await page.goto('/');
    const cargado = readFileSync(fixture, 'latin1');
    await page.locator('input[type="file"]').setInputFiles(fixture);
    await expect(page.locator('footer').getByText('ej0def.cad')).toBeVisible();
    await abrirConexiones(page);

    const pulsador = await componente(page, '47');
    await page.mouse.click(pulsador.x, pulsador.y);
    // El par 11-S es el pulsador 48, dibujado abajo a la derecha en la escalera.
    await conexiones(page).getByRole('button', { name: 'Ir a 11-S, hoja 1' }).click();

    // Marca neutra, no interactiva, y el aparato no se acciona.
    const destino = page.getByRole('application', { name: /Lienzo del esquema/ }).locator('g[data-id="48"]');
    const anillo = destino.locator('rect[stroke="var(--select)"]');
    await expect(anillo).toHaveCount(1);
    await expect(anillo).toHaveCSS('pointer-events', 'none');
    await expect(page.locator('footer').getByText(/simulación estable/)).toHaveCount(0);

    // Ubicar es de sólo lectura: sin marca de cambios y con los bytes intactos.
    await expect(page.locator('footer span.bg-warn')).toHaveCount(0);

    await page.getByRole('menuitem', { name: 'Archivo' }).click();
    await page.getByRole('menuitem', { name: /^Guardar(?! como)/ }).click();
    await expect
      .poll(async () =>
        page.evaluate(() => (window as unknown as { __conexiones: { writes: unknown[] } }).__conexiones.writes.length),
      )
      .toBeGreaterThan(0);
    const writes = await page.evaluate(
      () => (window as unknown as { __conexiones: { writes: { name: string; data: number[] }[] } }).__conexiones.writes,
    );
    assert.equal(writes[0]!.name, 'plano.cad');
    assert.deepEqual(Buffer.from(writes[0]!.data), Buffer.from(cargado, 'latin1'));
  });
});

// --- Superposiciones del borde (barrido visual de 011) --------------------

/**
 * El barrido visual de `docs/pruebas/paneles-011` midió dos superposiciones que
 * no deben volver: la barra flotante de inserción se dibujaba sobre las filas
 * del borde y el cajón del Inspector sobre el extremo derecho de la franja.
 *
 * Las dos se comprueban por geometría —cajas, `elementFromPoint` y la sombra
 * leída de su token—, sin capturas, sin esperas arbitrarias y sin ganchos de
 * producción. Se prueban los dos tamaños que el barrido midió.
 */
const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1024, height: 680 },
] as const;

type Caja = { x: number; y: number; width: number; height: number };

/** Dos cajas se pisan si comparten algún punto interior. */
function sePisan(a: Caja, b: Caja): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/**
 * Qué capa queda sobre el centro del control. Sólo sirve para explicar un
 * fallo: la alcanzabilidad la decide el clic de prueba de Playwright, que espera
 * a que la capa de arriba termine de moverse antes de golpear el punto.
 */
async function quienQuedaEncima(page: Page, control: Locator): Promise<string> {
  const caja = (await control.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  return page.evaluate(({ x, y }) => {
    const arriba = document.elementFromPoint(x, y);
    if (arriba === null) return 'fuera de la ventana';
    if (arriba.closest('[data-component-insertion-bar]') !== null) {
      return 'debajo de la barra de inserción';
    }
    if (arriba.closest('[data-slot="drawer-viewport"]') !== null) return 'debajo del Inspector';
    return `el centro lo recibe un ${arriba.tagName.toLowerCase()}`;
  }, { x: caja.x + caja.width / 2, y: caja.y + caja.height / 2 });
}

/**
 * El puntero llega al control: clic de prueba de Playwright —estabilidad e
 * impacto del punto— y, para el mensaje, la capa que quedó encima.
 */
async function punteroEnElCentro(page: Page, control: Locator, etiqueta: string): Promise<string> {
  await expect(control).toBeVisible();
  try {
    await control.click({ trial: true, timeout: 5_000 });
  } catch {
    return `no llega: ${await quienQuedaEncima(page, control)}`;
  }
  return 'alcanzable';
}

/** Filas y botones de una región del borde, con el rótulo para el mensaje. */
async function piezasDeLaFranja(region: Locator): Promise<{ caja: Caja; que: string }[]> {
  const piezas = region.locator('li, button');
  const total = await piezas.count();
  const salida: { caja: Caja; que: string }[] = [];
  for (let i = 0; i < total; i += 1) {
    const pieza = piezas.nth(i);
    const caja = await pieza.boundingBox();
    if (caja === null) continue;
    const rotulo =
      (await pieza.getAttribute('aria-label')) ??
      (await pieza.innerText()).replace(/\s+/g, ' ').trim().slice(0, 48);
    salida.push({ caja, que: rotulo });
  }
  return salida;
}

/**
 * Cuánto baja la sombra aplicada a la barra, derivada del token vigente: una
 * capa con desplazamiento, desenfoque y expansión negativa puede no llegar tan
 * abajo como su desenfoque nominal.
 */
async function sombraHaciaAbajo(page: Page): Promise<number> {
  return page.evaluate(() => {
    const barra = document.querySelector('[data-component-insertion-bar]');
    if (barra === null) return 0;
    const sombra = getComputedStyle(barra).boxShadow;
    if (sombra === '' || sombra === 'none') return 0;
    const capas: string[] = [];
    let profundidad = 0;
    let actual = '';
    for (const caracter of sombra) {
      if (caracter === '(') profundidad += 1;
      else if (caracter === ')') profundidad -= 1;
      if (caracter === ',' && profundidad === 0) {
        capas.push(actual);
        actual = '';
        continue;
      }
      actual += caracter;
    }
    capas.push(actual);
    let abajo = 0;
    for (const capa of capas) {
      const largos = (capa.match(/-?[\d.]+px/g) ?? []).map((valor) => Number.parseFloat(valor));
      if (largos.length < 2) continue;
      const desplazamientoY = largos[1] ?? 0;
      const desenfoque = largos[2] ?? 0;
      const expansion = largos[3] ?? 0;
      abajo = Math.max(abajo, desplazamientoY + Math.max(desenfoque + expansion, 0));
    }
    return Math.round(abajo);
  });
}

test.describe('superposiciones del borde', () => {
  for (const viewport of VIEWPORTS) {
    const tamano = `${viewport.width}×${viewport.height}`;

    test(`la barra de inserción no tapa filas ni acciones del borde a ${tamano}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto('/');
      await cargarControles(page);

      // Tres fijados dan a la franja filas reales de los dos paneles: la barra
      // flotante nunca puede quedar sobre ninguna de ellas.
      await fijar(page, '45');
      await fijar(page, '46');
      await fijar(page, '44');

      const casillaRegistro = await casillaDePanel(page, PANEL);
      await casillaRegistro.click();
      const casillaFijados = await casillaDePanel(page, FIJADOS);
      await casillaFijados.click();
      await cerrarMenu(page);
      await expect(registro(page)).toBeVisible();
      await expect(fijados(page).getByRole('listitem')).toHaveCount(3);

      // El borde se comió alto del lienzo: el esquema se reencuadra entero.
      await encuadrar(page);
      await arrancar(page);
      await expect(page.locator('footer').getByText(ESTABLE)).toBeVisible();

      // Una transición observada deja las dos filas típicas del registro y su
      // acción «Ir»: inicio y protección disparada.
      const q1 = await componente(page, '26');
      await page.mouse.click(q1.x, q1.y);
      await page.mouse.click(q1.x, q1.y);
      await expect(q1.locator).toHaveAttribute('data-state', 'tripped');
      const ir = registro(page).getByRole('button', { name: 'Ir a Q1, hoja 1' });
      await expect(ir).toBeVisible();

      const barra = (await page.locator('[data-component-insertion-bar]').boundingBox())!;
      const sombra = await sombraHaciaAbajo(page);
      // La barra flota y su sombra cae hacia abajo: lo que hay que medir es esa
      // caja extendida, no el borde nominal.
      const barraYSuSombra: Caja = { ...barra, height: barra.height + sombra };
      const piezas = [
        ...(await piezasDeLaFranja(registro(page))),
        ...(await piezasDeLaFranja(fijados(page))),
      ];
      expect(piezas.length).toBeGreaterThan(6);
      for (const { caja, que } of piezas) {
        expect(sePisan(barra, caja), `«${que}» queda debajo de la barra de inserción`).toBe(false);
        expect(sePisan(barraYSuSombra, caja), `la sombra de la barra toca «${que}»`).toBe(false);
      }

      // Y las acciones del borde reciben el puntero, no la barra.
      const acciones: [string, Locator][] = [
        ['Cerrar registro de simulación', registro(page).getByRole('button', { name: 'Cerrar registro de simulación' })],
        ['Ir a Q1, hoja 1', ir],
        ['Cerrar controles fijados', fijados(page).getByRole('button', { name: 'Cerrar controles fijados' })],
        [`Accionar ${PULSADOR}`, accionar(page, PULSADOR)],
        [`Soltar ${PULSADOR}`, soltar(page, PULSADOR)],
      ];
      for (const [etiqueta, control] of acciones) {
        expect(await punteroEnElCentro(page, control, etiqueta), etiqueta).toBe('alcanzable');
      }
    });

    test(`con el Inspector abierto los controles del borde siguen accionándose a ${tamano}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto('/');
      await cargarControles(page);

      // Un fijado y las dos franjas: lo que el cajón tapaba en el barrido.
      await fijar(page, '45');
      const casillaRegistro = await casillaDePanel(page, PANEL);
      await casillaRegistro.click();
      const casillaFijados = await casillaDePanel(page, FIJADOS);
      await casillaFijados.click();
      await cerrarMenu(page);
      await encuadrar(page);

      await arrancar(page);
      await expect(page.locator('footer').getByText(ESTABLE)).toBeVisible();

      // El disparo se hace con el cajón cerrado: el lienzo está entero.
      const q1 = await componente(page, '26');
      await page.mouse.click(q1.x, q1.y);
      await page.mouse.click(q1.x, q1.y);
      await expect(q1.locator).toHaveAttribute('data-state', 'tripped');
      await expect(registro(page).getByRole('button', { name: 'Ir a Q1, hoja 1' })).toBeVisible();

      // Abrir el Inspector sin accionar nada: un cable se selecciona.
      const cable = await cableSuelto(page);
      await page.mouse.click(cable.x, cable.y);
      await expect(inspector(page)).toBeVisible();

      const acciones: [string, Locator][] = [
        ['Cerrar registro de simulación', registro(page).getByRole('button', { name: 'Cerrar registro de simulación' })],
        ['Ir a Q1, hoja 1', registro(page).getByRole('button', { name: 'Ir a Q1, hoja 1' })],
        ['Cerrar controles fijados', fijados(page).getByRole('button', { name: 'Cerrar controles fijados' })],
        [`Accionar ${PULSADOR}`, accionar(page, PULSADOR)],
        [`Soltar ${PULSADOR}`, soltar(page, PULSADOR)],
      ];
      for (const [etiqueta, control] of acciones) {
        expect(await punteroEnElCentro(page, control, etiqueta), etiqueta).toBe('alcanzable');
      }

      // Y no sólo alcanzables: el clic real hace lo de siempre.
      await accionar(page, PULSADOR).click();
      await expect(fijados(page)).toContainText('accionado');
      await registro(page).getByRole('button', { name: 'Ir a Q1, hoja 1' }).click();
      await expect(q1.locator.locator('rect[stroke="var(--select)"]')).toHaveCount(1);

      // Cerrar un panel con su X sigue sin tocar el otro ni el cajón.
      await soltar(page, PULSADOR).click();
      await expect(fijados(page)).toContainText('Sin controles fijados');
      await fijados(page).getByRole('button', { name: 'Cerrar controles fijados' }).click();
      await expect(fijados(page)).toHaveCount(0);
      await expect(registro(page)).toBeVisible();
      await registro(page).getByRole('button', { name: 'Cerrar registro de simulación' }).click();
      await expect(registro(page)).toHaveCount(0);
      await expect(inspector(page)).toBeVisible();
    });
  }
});
