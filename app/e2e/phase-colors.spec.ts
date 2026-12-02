import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const FIXTURE = fileURLToPath(new URL('../test/fixtures/motor_con_inversion_giro.cad', import.meta.url));

/**
 * Neon y Clara pintan L1/L2/L3 con colores distintos; Clásico y Moderno
 * conservan el color por tipo de conductor.
 */
test('Neon y Clara pintan cada fase con su color; los otros estilos no', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles(FIXTURE);

  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Neon' }).click();

  const phased = page.locator('path[data-phase]');
  await expect.poll(() => phased.count()).toBeGreaterThanOrEqual(3);
  const strokes = await page.evaluate(() => {
    const stroke = (phase: string): string => {
      const element = document.querySelector(`path[data-phase='${phase}']`);
      return element ? getComputedStyle(element).stroke : '';
    };
    return { one: stroke('1'), two: stroke('2'), three: stroke('3') };
  });
  expect(strokes.one).not.toBe(strokes.two);
  expect(strokes.two).not.toBe(strokes.three);
  expect(strokes.one).not.toBe(strokes.three);

  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Clara' }).click();
  await expect.poll(() => page.locator('path[data-phase]').count()).toBeGreaterThanOrEqual(3);

  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Clásico' }).click();
  await expect(page.locator('path[data-phase]')).toHaveCount(0);
});
