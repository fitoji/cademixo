import { expect, test } from '@playwright/test';

test('no gira un componente con cables y explica el motivo', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('footer')).toContainText('motor_con_inversion_giro.cad');

  const canvas = page.getByRole('application', { name: /Lienzo del esquema/ });
  const component = canvas.locator('g[data-id="22"]');
  const bounds = await component.boundingBox();
  if (!bounds) throw new Error('el contactor K1M no tiene caja');
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.keyboard.press('r');

  await expect(page.getByText(/No se puede girar .*cables conectados/)).toBeVisible();
  // El guardia corre antes de escribir: el símbolo sigue en su orientación.
  await expect(component.locator('[data-orientation]')).toHaveCount(0);
});
