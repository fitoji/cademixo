import { expect, test, type Locator, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

/**
 * Registro de simulación (011, slice 1): la vista existe sólo cuando el usuario
 * la marca en Ver → Paneles, y anota lo que la corrida realmente observó.
 *
 * El fixture es un arranque/paro con Q1 como protección: cerrarla y volver a
 * abrirla la deja disparada, que es una transición observada sin pedirle al
 * solver nada nuevo.
 */
const fixture = fileURLToPath(new URL('../test/fixtures/ej0def.cad', import.meta.url));

const PANEL = 'Registro de simulación';

const registro = (page: Page): Locator => page.getByRole('region', { name: PANEL });

/** Ver → Paneles → devuelve la casilla de visibilidad del registro. */
async function abrirPaneles(page: Page): Promise<Locator> {
  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Paneles' }).click();
  return page.getByRole('menuitemcheckbox', { name: PANEL });
}

/** Cierra el menú sin cambiar nada (Escape devuelve el foco a la barra). */
async function cerrarMenu(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
}

/** Arranca con el menú Simulación: el foco no queda en el lienzo tras un menú. */
async function arrancar(page: Page): Promise<void> {
  await page.getByRole('menuitem', { name: 'Simulación' }).click();
  await page.getByRole('menuitem', { name: 'Simular' }).click();
}

async function detener(page: Page): Promise<void> {
  await page.getByRole('menuitem', { name: 'Simulación' }).click();
  await page.getByRole('menuitem', { name: 'Detener simulación' }).click();
}

/** Grupo del registro en el lienzo, con la guarda de punto realmente alcanzable. */
async function componente(page: Page, id: string): Promise<{ locator: Locator; x: number; y: number }> {
  const groups = page.getByRole('application', { name: /Lienzo del esquema/ }).locator(`g[data-id="${id}"]`);
  const count = await groups.count();
  for (let i = 0; i < count; i += 1) {
    const locator = groups.nth(i);
    const bounds = await locator.boundingBox();
    if (!bounds || bounds.width < 2 || bounds.height < 2) continue;
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    const reached = await page.evaluate(
      ({ pointX, pointY, recordId }) =>
        document.elementFromPoint(pointX, pointY)?.closest('g[data-id]')?.getAttribute('data-id') === recordId,
      { pointX: x, pointY: y, recordId: id },
    );
    if (reached) return { locator, x, y };
  }
  throw new Error(`El registro ${id} no es alcanzable en el lienzo`);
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
