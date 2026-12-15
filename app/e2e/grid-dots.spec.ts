import { expect, test, type Page } from '@playwright/test';

/** El clásico imita el punto de CADe_SIMU; los demás estilos conservan los trazos. */
async function openWithStyle(page: Page, style: string): Promise<void> {
  await page.goto('/');
  await page.locator('select#ui-theme').selectOption(style);
}

test('Clásico: la grilla se dibuja con puntos y sigue alineada al zoom', async ({ page }) => {
  await openWithStyle(page, 'clasico');

  await expect(page.locator('svg circle.grid-dot-minor')).toHaveCount(1);
  await expect(page.locator('svg circle.grid-dot-major')).toHaveCount(1);
  await expect(page.locator('svg path.grid-minor')).toHaveCount(0);
  await expect(page.locator('svg path.grid-major')).toHaveCount(0);

  const read = () =>
    page.evaluate(() => {
      const dot = document.querySelector('svg.canvas circle.grid-dot-minor')!;
      const camera = document.querySelector('svg.canvas > g[transform]')!;
      const scale = Number(/scale\(([^)]+)\)/.exec(camera.getAttribute('transform')!)![1]);
      return {
        r: Number(dot.getAttribute('r')),
        scale,
        fill: getComputedStyle(dot).fill,
        token: getComputedStyle(document.documentElement).getPropertyValue('--grid-minor').trim(),
      };
    });

  const before = await read();
  expect(before.fill).not.toBe('none');
  expect(before.token).not.toBe('');

  // El radio se compensa con la escala: el punto no crece al acercar el plano.
  await page.evaluate(() => {
    const svg = document.querySelector('svg.canvas')!;
    const box = svg.getBoundingClientRect();
    svg.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: -600,
        clientX: box.left + box.width / 2,
        clientY: box.top + box.height / 2,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  const after = await read();
  expect(after.scale).toBeGreaterThan(before.scale);
  expect(before.r * before.scale).toBeCloseTo(after.r * after.scale, 3);
});

test('Configuración: la grilla se elige entre puntos y líneas y persiste', async ({ page }) => {
  await openWithStyle(page, 'clasico');
  await page.getByRole('menuitem', { name: 'Ver' }).click();
  await page.getByRole('menuitem', { name: 'Configuración…' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('radio', { name: 'Grilla de puntos' })).toBeChecked();

  await sheet.getByRole('radio', { name: 'Grilla de líneas' }).click();
  await expect(sheet.getByRole('radio', { name: 'Grilla de líneas' })).toBeChecked();
  await sheet.getByRole('button', { name: 'Listo' }).click();

  await expect(page.locator('svg path.grid-minor')).toHaveCount(1);
  await expect(page.locator('svg circle.grid-dot-minor')).toHaveCount(0);

  await page.reload();
  await expect(page.locator('svg path.grid-minor')).toHaveCount(1);
});

test('Moderno: la grilla vuelve a ser de trazos', async ({ page }) => {
  await openWithStyle(page, 'moderno');

  await expect(page.locator('svg path.grid-minor')).toHaveCount(1);
  await expect(page.locator('svg path.grid-major')).toHaveCount(1);
  await expect(page.locator('svg circle.grid-dot-minor')).toHaveCount(0);
});
