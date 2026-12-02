import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const fixture = fileURLToPath(new URL('../test/fixtures/inversion-giro-cej.cade', import.meta.url));

test('10501: los azules de los conductos y el sensor rojo no necesitan simulación', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles(fixture);
  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Clara' }).click();
  const scene = page.locator('.canvas g[data-id="3"] .sym');
  const pipe = scene.locator('path[d^="M33 12L33 33"]');
  await expect(pipe).toHaveCSS('stroke', 'rgb(0, 0, 255)');
  await expect(scene.locator('path[d^="M3 12L3 33"]')).toHaveCSS('stroke', 'rgb(150, 208, 255)');
  await expect(scene.locator('path[d^="M39 -3"]')).toHaveCSS('stroke', 'rgb(255, 0, 0)');
  await expect(scene.locator('path[d^="M6 0L6 12"]')).not.toHaveAttribute('stroke', /.+/);

  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Neon' }).click();
  await expect(pipe).toHaveCSS('stroke', 'rgb(96, 148, 255)');
});
