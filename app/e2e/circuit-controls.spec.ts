import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

/**
 * Card de mandos detectados: el dibujo aporta los pulsadores y las lámparas,
 * sin lista guardada. Un mismo card vive en los cuatro estilos porque no pinta
 * con la tinta del dibujo: usa tokens y conserva el estado escrito con palabras.
 */
const LUZ = fileURLToPath(new URL('../test/fixtures/luz-con-interruptor.cade', import.meta.url));
const LAMPARA_CON_COLOR = fileURLToPath(new URL('../test/fixtures/test01-termomag-lampara.cad', import.meta.url));
const MANDOS = 'Mandos del circuito';
const panel = (page: import('@playwright/test').Page) => page.getByRole('region', { name: MANDOS });

test('detecta pulsadores y lámparas y los muestra en los cuatro estilos', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles(LUZ);
  await expect(
    page.getByRole('tablist', { name: 'Documentos abiertos' }).getByRole('tab', { name: /luz-con-interruptor/ }),
  ).toBeVisible();

  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Paneles' }).click();
  await page.getByRole('menuitemcheckbox', { name: MANDOS }).click();

  const card = panel(page);
  await expect(card).toBeVisible();
  const botones = card.getByRole('group', { name: 'Pulsadores e interruptores' }).getByRole('listitem');
  const luces = card.getByRole('group', { name: 'Lámparas' }).getByRole('listitem');
  await expect(botones).toHaveCount(1);
  await expect(luces).toHaveCount(1);
  await expect(botones.first()).toContainText('sin corrida');
  await expect(luces.first()).toContainText('apagada');
  await expect(botones.first().locator('.mando-lampara')).toHaveAttribute('data-lamp-on', 'false');
  await expect(card.getByRole('button', { name: /Accionar/ })).toBeDisabled();
  await expect(card).toContainText('Iniciá la simulación');

  // Los cuatro mundos comparten el card; el style no cambia la detección.
  for (const valor of ['moderno', 'neon', 'clara', 'clasico']) {
    await page.locator('select#ui-theme').selectOption(valor);
    await expect(card).toBeVisible();
    await expect(card.getByRole('group', { name: 'Lámparas' }).getByRole('listitem')).toHaveCount(1);
  }

  await page.getByRole('menuitem', { name: 'Simulación' }).click();
  await page.getByRole('menuitem', { name: 'Simular documento' }).click();
  const accionar = card.getByRole('button', { name: /Accionar/ });
  await expect(accionar).toBeEnabled();
  await accionar.click();
  await expect(botones.first()).toContainText('accionado');
  await expect
    .poll(() => botones.first().locator('.mando-lampara').getAttribute('data-lamp-on'), { interval: 25 })
    .toBe('true');
});
test('las lámparas toman el color asignado en el dibujo', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles(LAMPARA_CON_COLOR);
  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Paneles' }).click();
  await page.getByRole('menuitemcheckbox', { name: MANDOS }).click();

  const lampara = panel(page).getByRole('group', { name: 'Lámparas' }).locator('.mando-lampara');
  await expect(lampara).toHaveCount(1);
  const color = await lampara.getAttribute('data-lamp-color');
  expect(['verde', 'rojo', 'amarillo', 'azul', 'gris']).toContain(color);

  // Forzamos el estado encendido para comparar el CSS contra el token del tema.
  await lampara.evaluate((el) => el.setAttribute('data-lamp-on', 'true'));
  const esperado = await page.evaluate((nombre) => {
    const sonda = document.createElement('div');
    sonda.style.background = `var(--lamp-${nombre})`;
    document.body.append(sonda);
    const valor = getComputedStyle(sonda).backgroundColor;
    sonda.remove();
    return valor;
  }, color!);
  expect(await lampara.evaluate((el) => getComputedStyle(el, '::after').backgroundColor)).toBe(esperado);
});
test('toda la fila del mando es el botón: se acciona y responde al hover', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles(LUZ);
  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Paneles' }).click();
  await page.getByRole('menuitemcheckbox', { name: MANDOS }).click();

  const fila = panel(page).getByRole('group', { name: 'Pulsadores e interruptores' }).getByRole('listitem').first();
  const mando = fila.getByRole('button');
  const cajaFila = (await fila.boundingBox())!;
  const cajaMando = (await mando.boundingBox())!;
  expect(cajaMando.width).toBeGreaterThan(cajaFila.width * 0.8);

  await page.getByRole('menuitem', { name: 'Simulación' }).click();
  await page.getByRole('menuitem', { name: 'Simular documento' }).click();
  await expect(mando).toBeEnabled();

  const reposo = await mando.evaluate((el) => getComputedStyle(el).backgroundColor);
  await mando.hover();
  const hover = await mando.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(hover).not.toBe(reposo);
  // El clic va en la fila, no en un botoncito aparte: toca el texto del mando.
  await fila.getByText(/-S/).first().click();
  await expect(fila).toContainText('accionado');
});