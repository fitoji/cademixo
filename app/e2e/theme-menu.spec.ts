import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

/**
 * El estilo también se elige desde Ver → Estilos, no sólo con el selector del
 * encabezado. Neon fuerza modo noche y deshabilita el interruptor día/noche.
 */
test('Ver → Estilos cambia el estilo y acompaña al selector del encabezado', async ({ page }) => {
  await page.goto('/');
  const theme = page.locator('select#ui-theme');
  await expect(theme).toHaveValue('clasico');

  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Neon' }).click();

  await expect(page.locator('html')).toHaveClass(/neon/);
  await expect(theme).toHaveValue('neon');
  await expect(page.getByRole('button', { name: 'Neon usa modo noche' })).toBeDisabled();

  // Neon usa Outfit para UI y Fira Code para datos.
  const fonts = await page.evaluate(() => {
    const styles = getComputedStyle(document.documentElement);
    return { ui: styles.getPropertyValue('--font-ui'), data: styles.getPropertyValue('--font-data') };
  });
  expect(fonts.ui).toContain('Outfit Variable');
  expect(fonts.data).toContain('Fira Code Variable');

  // Neon dibuja los cables gruesos (0,48).
  await expect
    .poll(() =>
      page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--wire-w').trim()),
    )
    .toBe('0.48');

  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Clásico' }).click();

  await expect(page.locator('html')).not.toHaveClass(/neon/);
  await expect(theme).toHaveValue('clasico');
});

test('Ver → Estilos ofrece Clara, que fuerza modo día', async ({ page }) => {
  await page.goto('/');
  const theme = page.locator('select#ui-theme');

  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Clara' }).click();

  await expect(page.locator('html')).toHaveClass(/clara/);
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await expect(theme).toHaveValue('clara');
  await expect(page.getByRole('button', { name: 'Clara usa modo día' })).toBeDisabled();

  const background = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--background').trim(),
  );
  expect(background).toBe('#fbfaf9');
});

test('Clara distingue el archivo activo y enmarca las dimensiones reales de cada hoja', async ({ page }) => {
  await page.goto('/');
  await page.locator('select#ui-theme').selectOption('clara');
  const tabs = page.getByRole('tablist', { name: 'Documentos abiertos' });
  await expect(tabs.getByRole('tab')).toHaveCount(1);
  const sample = tabs.getByRole('tab').first();
  const fixture = fileURLToPath(new URL('../test/fixtures/inversion-giro-cej.cade', import.meta.url));
  await page.locator('input[type="file"]').setInputFiles(fixture);

  const document = tabs.getByRole('tab', { name: 'inversion-giro-cej.cade' });
  await expect(document).toHaveAttribute('aria-selected', 'true');
  await expect(sample).toHaveAttribute('aria-selected', 'false');
  await expect(document.locator('span').first()).toHaveCSS('font-family', /ui-sans-serif, system-ui/);
  await expect(document.locator('..')).toHaveCSS('background-color', 'rgb(234, 4, 19)');
  await expect(document.locator('..')).toHaveCSS('border-top-left-radius', '8px');
  await expect(document.locator('..')).toHaveCSS('border-bottom-left-radius', '0px');
  await expect.poll(() => document.evaluate((tab) => getComputedStyle(tab, '::after').borderBottomStyle)).toBe('solid');

  const canvas = page.getByRole('application', { name: /Lienzo del esquema/ });
  const paper = canvas.locator('.schematic-paper');
  await expect(canvas).toHaveCSS('border-radius', '10px');
  await expect(paper).toBeVisible();
  await expect(paper).toHaveCSS('fill', 'rgb(251, 250, 249)');
  await expect(paper).toHaveCSS('pointer-events', 'none');
  await expect(paper).toHaveAttribute('width', '279');
  await expect(paper).toHaveAttribute('height', '210');

  await page.getByRole('button', { name: /Hoja 2/ }).click();
  await expect(paper).toHaveAttribute('width', '402');
  await expect(paper).toHaveAttribute('height', '297');
  await document.focus();
  await document.press('ArrowLeft');
  await expect(sample).toHaveAttribute('aria-selected', 'true');
  await document.click();
  await expect(paper).toHaveAttribute('width', '402');
  await page.emulateMedia({ media: 'print' });
  await expect(paper).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await page.locator('select#ui-theme').selectOption('moderno');
  await expect(paper).toBeHidden();
  await expect(document).toHaveAttribute('aria-selected', 'true');
});
