import { expect, test, type Page } from '@playwright/test';

const canvasBox = async (page: Page) => {
  const box = await page
    .getByRole('application', { name: /Lienzo del esquema/ })
    .boundingBox();
  if (!box) throw new Error('el lienzo no tiene caja visible');
  return box;
};

/** Arma «Cable fase» desde la paleta: la herramienta vive en el panel lateral. */
async function armWire(page: Page): Promise<void> {
  await page.getByRole('button', { name: /líneas y cables/i }).click();
  await page.getByRole('button', { name: 'Cable fase' }).click();
}

test('con el trazado por arrastre, apretar, dibujar y soltar crea el cable', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  // La preferencia se lee al arrancar la aplicación; se deja armada antes.
  await page.addInitScript(() => {
    localStorage.setItem('simuelectro:ajustes', JSON.stringify({ wireDraw: 'arrastre' }));
  });
  await page.goto('/');
  await page.waitForSelector('svg[role="application"]');

  const before = await page.locator('path[data-wire]').count();
  await armWire(page);

  const box = await canvasBox(page);
  const x1 = box.x + box.width * 0.6;
  const y1 = box.y + box.height * 0.68;
  const x2 = x1 + 150;
  const y2 = y1 - 90;

  await page.mouse.move(x1, y1);
  await page.mouse.down();
  await page.mouse.move(x2, y2, { steps: 10 });

  // Mientras se sostiene el botón hay fantasma y todavía no hay cable nuevo.
  await expect(page.locator('.ghost')).toHaveCount(1);
  expect(await page.locator('path[data-wire]').count()).toBe(before);

  await page.mouse.up();

  await expect.poll(() => page.locator('path[data-wire]').count()).toBeGreaterThan(before);
  await expect(page.locator('.ghost')).toHaveCount(0);
});

test('con dos clics, el arrastre no cierra el tramo: el segundo clic sí', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.waitForSelector('svg[role="application"]');

  const before = await page.locator('path[data-wire]').count();
  await armWire(page);

  const box = await canvasBox(page);
  const x1 = box.x + box.width * 0.6;
  const y1 = box.y + box.height * 0.68;
  const x2 = x1 + 150;
  const y2 = y1 - 90;

  // Arrastrar en modo dos clics sólo marca el origen.
  await page.mouse.move(x1, y1);
  await page.mouse.down();
  await page.mouse.move(x2, y2, { steps: 10 });
  await page.mouse.up();
  expect(await page.locator('path[data-wire]').count()).toBe(before);

  // El segundo clic cierra el tramo.
  await page.mouse.click(x2, y2);
  await expect.poll(() => page.locator('path[data-wire]').count()).toBeGreaterThan(before);
});
