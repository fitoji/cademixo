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

test('la tabla se mueve sin bloquear el lienzo ni cerrarse al interactuar con él', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Tabla de conexiones', exact: true }).click();

  const dialog = page.getByRole('dialog', { name: 'Tabla de conexiones' });
  const grip = dialog.getByRole('button', { name: /Mover tabla de conexiones/ });
  await expect(grip).toBeVisible();
  const initial = (await dialog.boundingBox())!;
  const handle = (await grip.boundingBox())!;
  const x = handle.x + handle.width / 2;
  const y = handle.y + handle.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 160, y + 20, { steps: 6 });
  await page.mouse.up();
  const moved = (await dialog.boundingBox())!;
  expect(moved.x).toBeCloseTo(initial.x - 160, 0);

  // El zoom del esquema debe cambiar aunque la tabla siga abierta.
  const canvas = page.getByRole('application', { name: /Lienzo del esquema/ });
  const viewport = canvas.locator(':scope > g[transform]').first();
  const transform = await viewport.getAttribute('transform');
  const bounds = (await canvas.boundingBox())!;
  await page.mouse.move(bounds.x + 36, bounds.y + bounds.height / 2);
  await page.mouse.wheel(0, -160);
  await expect(viewport).not.toHaveAttribute('transform', transform!);
  await expect(dialog).toBeVisible();

  await grip.focus();
  await grip.press('ArrowLeft');
  expect((await dialog.boundingBox())!.x).toBeLessThan(moved.x);
  await grip.press('Escape');
  await expect(dialog).toBeHidden();
});

test('el tirador cambia la tabla de lado con un clic y permite cerrarla', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Tabla de conexiones', exact: true }).click();

  const dialog = page.getByRole('dialog', { name: 'Tabla de conexiones' });
  const grip = dialog.getByRole('button', { name: /Mover tabla de conexiones/ });
  const initial = (await dialog.boundingBox())!;
  await grip.click();
  expect((await dialog.boundingBox())!.x).toBeLessThan(initial.x);
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(dialog).toBeHidden();
});
