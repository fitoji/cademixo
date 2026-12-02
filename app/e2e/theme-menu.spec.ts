import { expect, test } from '@playwright/test';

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
