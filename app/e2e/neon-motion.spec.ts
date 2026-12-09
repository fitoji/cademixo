import { expect, test } from '@playwright/test';

/**
 * El estilo Neon ilumina el chrome según el estado. Estas pruebas miden lo que
 * el usuario ve —halo, ausencia de movimiento, bordes en alto contraste—, no la
 * existencia de una clase en el HTML.
 */
async function neon(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/');
  await page.locator('select#ui-theme').selectOption('neon');
  await expect(page.locator('html')).toHaveClass(/\bneon\b/);
}

test('Neon: el botón primario enciende el halo al pasar el puntero', async ({ page }) => {
  await neon(page);
  const primary = page.getByRole('button', { name: 'Guardar', exact: true });
  await expect(primary).toHaveAttribute('data-variant', 'default');

  // La acción principal lleva luz permanente: no está apagada en reposo.
  const rest = await primary.evaluate((el) => getComputedStyle(el).boxShadow);
  expect(rest).not.toBe('none');

  // Al pasar el puntero sube un nivel, así que el valor cambia.
  await primary.hover();
  await expect
    .poll(() => primary.evaluate((el) => getComputedStyle(el).boxShadow))
    .not.toBe(rest);
});

test('Neon: el botón Simular ilumina mientras la corrida está activa', async ({ page }) => {
  await neon(page);

  // Con el foco fuera de los controles, el atajo global arranca la corrida.
  await page.keyboard.press('Space');
  const stop = page.getByRole('button', { name: 'Detener simulación' });
  await expect(stop).toHaveAttribute('aria-pressed', 'true');

  await expect
    .poll(() => stop.evaluate((el) => getComputedStyle(el).boxShadow))
    .not.toBe('none');

  await stop.click();
});

test('Neon: la marca de corrida entra una vez y no se mueve con movimiento reducido', async ({ page }) => {
  await neon(page);
  await page.keyboard.press('Space');

  const marker = page.locator('[role="status"][data-run-document]');
  await expect(marker).toBeVisible();
  await expect
    .poll(() => marker.evaluate((el) => getComputedStyle(el).animationName))
    .toBe('neon-arrive');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect
    .poll(() => marker.evaluate((el) => getComputedStyle(el).animationName))
    .toBe('none');

  await page.getByRole('button', { name: 'Detener simulación' }).click();
});

test('Neon: en alto contraste la pestaña activa conserva un borde', async ({ page }) => {
  await neon(page);
  await page.emulateMedia({ forcedColors: 'active' });

  const active = page.locator('.document-tab:has(> [aria-selected="true"])');
  await expect(active).toHaveCount(1);
  await expect(active).toHaveCSS('outline-style', 'solid');
  await expect(active).toHaveCSS('outline-width', '1px');
});

test('Neon: el movimiento reducido también apaga el halo de búsqueda', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await neon(page);

  const animation = await page.locator('.canvas').evaluate((canvas) => {
    const style = document.styleSheets;
    for (const sheet of style) {
      for (const rule of sheet.cssRules) {
        if (rule instanceof CSSMediaRule && rule.conditionText.includes('prefers-reduced-motion')) {
          for (const inner of rule.cssRules) {
            if (inner instanceof CSSStyleRule && inner.selectorText === '.mark') {
              return inner.style.animationName;
            }
          }
        }
      }
    }
    return null;
  });
  expect(animation).toBe('none');
});
