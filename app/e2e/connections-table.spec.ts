import { expect, test } from '@playwright/test';

test('Ver → Tabla de conexiones muestra el mando y la fuerza por separado', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('footer')).toContainText('motor_con_inversion_giro.cad');

  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Tabla de conexiones', exact: true }).click();

  const dialog = page.getByRole('dialog', { name: 'Tabla de conexiones' });
  await expect(dialog).toBeVisible();

  // Cada circuito tiene su tabla y su encabezado.
  await expect(dialog.getByRole('heading', { name: /Circuito de mando/ })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: /Circuito de fuerza/ })).toBeVisible();

  const mando = dialog.getByRole('table', { name: /Circuito de mando/ });
  const thermal = mando.getByRole('row').filter({ hasText: '95Q1' });
  await expect(thermal).toContainText('97Q1');
  await expect(thermal).toContainText('4F1');
  await expect(mando.getByRole('row').filter({ hasText: '96Q1' })).toContainText('X1H2');
  await expect(mando.getByRole('row').filter({ hasText: '98Q1' })).toContainText('11S0');
  // El riel de retorno va al final de la tabla de mando.
  await expect(mando.getByRole('row').last()).toContainText('X2H1');

  // La fuerza no repite los bornes del mando.
  const fuerza = dialog.getByRole('table', { name: /Circuito de fuerza/ });
  await expect(fuerza).toContainText('U1M1');
  await expect(fuerza).not.toContainText('11S0');
});
