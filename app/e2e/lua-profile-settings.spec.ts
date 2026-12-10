import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type { LuaConfigRuntimeResult } from '../src/config/lua-profile-workflow.ts';

test.use({
  launchOptions: { executablePath: process.env.CHROME_PATH, chromiumSandbox: true },
});

interface LuaTestState {
  calls: string[];
  created: number;
  disposed: number;
  finish: (() => void) | null;
}

declare global {
  interface Window {
    __luaTest: LuaTestState;
    __finishLuaImport?: () => void;
  }
}

async function injectRuntime(page: Page, legacy = false): Promise<void> {
  await page.addInitScript((legacy) => {
    if (legacy) localStorage.setItem('simuelectro:ajustes', '{"pinSize":"chico"}');
    const state: LuaTestState = { calls: [], created: 0, disposed: 0, finish: null };
    window.__luaTest = state;
    window.__luaConfigRuntimeFactory = () => {
      state.created++;
      return {
        async evaluate(source) {
          state.calls.push(source);
          const valid = { ok: true, config: { version: 1, settings: { pinSize: 'grande' } } } as const;
          if (source === '-- hold') {
            return new Promise<LuaConfigRuntimeResult>((resolve) => {
              state.finish = () => { state.finish = null; resolve(valid); };
            });
          }
          if (source === '-- invalid') {
            return { ok: false, diagnostics: [{ code: 'syntax_error', message: 'Expresión incompleta.', line: 2 }] };
          }
          if (source === '-- provenance') {
            return { ok: true, config: { ...valid.config, shortcuts: { save: 'q' } } };
          }
          return valid;
        },
        dispose() { state.disposed++; },
      };
    };
  }, legacy);
}

async function openSettings(page: Page) {
  await page.getByRole('menuitem', { name: 'Ver', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Configuración…', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Configuración' });
  await expect(drawer).toBeVisible();
  return drawer;
}

const luaTitle = 'Configuración avanzada de Lua';
const chosen = '-- explicit draft';
const calls = (page: Page) => page.evaluate(() => window.__luaTest.calls);

test('ordinary settings do not expose the Lua editor by default', async ({ page }) => {
  await page.goto('/');
  const drawer = await openSettings(page);
  await expect(drawer.getByText(luaTitle, { exact: true })).toHaveCount(0);
});

test('validate previews, apply updates a real setting, and disable/restore never re-evaluate', async ({ page }) => {
  await injectRuntime(page, true);
  await page.goto('/');
  let drawer = await openSettings(page);
  await expect(drawer.getByRole('textbox', { name: 'Código Lua' })).toBeHidden();
  await drawer.getByText(luaTitle, { exact: true }).press('Enter');
  const draft = drawer.getByRole('textbox', { name: 'Código Lua' });
  await draft.fill(chosen);
  expect(await page.evaluate(() => window.__luaTest.created)).toBe(0);
  expect(await calls(page)).toEqual([]);
  await drawer.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await expect(drawer.getByRole('status')).toContainText('Elige cómo tratar');
  expect(await calls(page)).toEqual([]);

  await drawer.getByRole('radio', { name: 'Usar el perfil Lua' }).check();
  await drawer.getByRole('button', { name: 'Validar', exact: true }).click();
  await expect(drawer.getByRole('status')).toContainText('Perfil válido. No se aplicaron cambios.');
  await expect(drawer.getByRole('radio', { name: 'Bornes chicos' })).toBeChecked();
  expect(await calls(page)).toEqual([chosen]);

  await drawer.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await expect(drawer.getByRole('status')).toContainText('Perfil aplicado.');
  await expect(drawer.getByRole('radio', { name: 'Bornes grandes' })).toBeChecked();
  await draft.fill('-- unapplied');
  await drawer.getByRole('button', { name: 'Desactivar', exact: true }).click();
  await expect(drawer.getByRole('radio', { name: 'Bornes chicos' })).toBeChecked();
  await expect(draft).toHaveValue('-- unapplied');
  await drawer.getByRole('button', { name: 'Restaurar última válida' }).click();
  await expect(drawer.getByRole('radio', { name: 'Bornes grandes' })).toBeChecked();
  await expect(draft).toHaveValue('-- unapplied');
  expect(await calls(page)).toEqual([chosen, chosen]);

  await page.reload();
  drawer = await openSettings(page);
  await drawer.getByText(luaTitle, { exact: true }).click();
  await expect(drawer.getByRole('textbox', { name: 'Código Lua' })).toHaveValue(chosen);
  await expect(drawer.getByRole('radio', { name: 'Bornes grandes' })).toBeChecked();
  expect(await calls(page)).toEqual([]);
});

test('a late apply cannot erase a newer diagnostic or write after the drawer closes', async ({ page }) => {
  await injectRuntime(page);
  await page.goto('/');
  let drawer = await openSettings(page);
  await drawer.getByText(luaTitle, { exact: true }).click();
  const draft = drawer.getByRole('textbox', { name: 'Código Lua' });
  const finish = () => page.evaluate(() => window.__luaTest.finish!());
  await draft.fill('-- hold');
  await drawer.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await expect(drawer.getByRole('status')).toContainText('Aplicando');
  await draft.fill('-- invalid');
  await drawer.getByRole('button', { name: 'Validar', exact: true }).click();
  await expect(drawer.getByRole('status')).toContainText('Expresión incompleta.');
  await expect(draft).toHaveAttribute('aria-invalid', 'true');
  await finish();
  await expect(drawer.getByRole('status')).toContainText('Expresión incompleta.');
  await expect(drawer.getByRole('radio', { name: 'Bornes normales' })).toBeChecked();

  await draft.fill('-- hold');
  await drawer.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await expect(drawer.getByRole('status')).toContainText('Aplicando');
  await drawer.getByRole('button', { name: 'Listo' }).click();
  await expect(drawer).toBeHidden();
  expect(await page.evaluate(() => window.__luaTest.disposed)).toBe(1);
  await finish();

  drawer = await openSettings(page);
  await drawer.getByText(luaTitle, { exact: true }).click();
  await expect(drawer.getByRole('radio', { name: 'Bornes normales' })).toBeChecked();
  await expect(drawer.getByRole('status')).toBeEmpty();
  expect(await calls(page)).toEqual(['-- hold', '-- invalid', '-- hold']);
});

test('a storage failure is visible without reverting an accepted in-memory profile', async ({ page }) => {
  await injectRuntime(page);
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'simuelectro:config') throw new DOMException('Test quota', 'QuotaExceededError');
      write.call(this, key, value);
    };
  });
  await page.goto('/');
  const drawer = await openSettings(page);
  await drawer.getByText(luaTitle, { exact: true }).click();
  await drawer.getByRole('textbox', { name: 'Código Lua' }).fill(chosen);
  await drawer.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await expect(drawer.getByRole('status')).toContainText('solo se conserva en esta sesión');
  await expect(drawer.getByRole('radio', { name: 'Bornes grandes' })).toBeChecked();
});

test('local Lua transfer changes only the draft and exports its exact bytes', async ({ page }) => {
  await injectRuntime(page);
  await page.goto('/');
  let drawer = await openSettings(page);
  await drawer.getByText(luaTitle, { exact: true }).click();
  const draft = drawer.getByRole('textbox', { name: 'Código Lua' });
  const picker = drawer.getByLabel('Importar archivo Lua');
  const source = '\uFEFF-- Borrador con tildes\r\nreturn { version = 1 }\r\n';
  const file = { name: 'draft.LUA', mimeType: 'application/octet-stream', buffer: Buffer.from(source) };
  await picker.setInputFiles(file);
  await expect(drawer.getByRole('status')).toContainText('Borrador importado');
  expect(await page.evaluate(() => window.__luaTest.created)).toBe(0);
  expect(await calls(page)).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('simuelectro:config'))).toBeNull();

  await draft.fill('-- accepted source');
  await drawer.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await expect(drawer.getByRole('status')).toContainText('Perfil aplicado.');
  const accepted = await page.evaluate(() => localStorage.getItem('simuelectro:config'));
  expect(accepted).not.toBeNull();
  await picker.setInputFiles(file); // The same file can be selected again.
  await expect(drawer.getByRole('status')).toContainText('Borrador importado');
  await picker.setInputFiles({ ...file, name: 'draft.lua.txt' });
  await expect(drawer.getByRole('status')).toContainText('archivo .lua');
  await expect(picker).toHaveAttribute('aria-invalid', 'true');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    drawer.getByRole('button', { name: 'Exportar borrador' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('cademixo-profile.lua');
  expect(await readFile(await download.path())).toEqual(Buffer.from(source));
  expect(await calls(page)).toEqual(['-- accepted source']);
  expect(await page.evaluate(() => localStorage.getItem('simuelectro:config'))).toBe(accepted);

  await page.reload();
  drawer = await openSettings(page);
  await drawer.getByText(luaTitle, { exact: true }).click();
  await expect(drawer.getByRole('textbox', { name: 'Código Lua' })).toHaveValue('-- accepted source');
  expect(await calls(page)).toEqual([]);
});

test('imports retire pending applies and stale file reads cannot replace newer edits or write after close', async ({ page }) => {
  await injectRuntime(page);
  await page.addInitScript(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function () {
      if (this.name !== 'slow.lua') return read.call(this);
      return new Promise((resolve) => {
        window.__finishLuaImport = () => resolve(new TextEncoder().encode('-- too late').buffer);
      });
    };
  });
  await page.goto('/');
  let drawer = await openSettings(page);
  await drawer.getByText(luaTitle, { exact: true }).click();
  const draft = drawer.getByRole('textbox', { name: 'Código Lua' });
  const picker = drawer.getByLabel('Importar archivo Lua');
  const file = { name: 'slow.lua', mimeType: 'text/plain', buffer: Buffer.from('-- too late') };
  const finish = () => page.evaluate(() => window.__finishLuaImport!());

  await picker.setInputFiles(file);
  await expect(drawer.getByRole('status')).toContainText('Leyendo');
  await draft.fill('-- edit made after selecting file');
  await finish();
  await expect(draft).toHaveValue('-- edit made after selecting file');

  await picker.setInputFiles(file);
  await expect(drawer.getByRole('status')).toContainText('Leyendo');
  await picker.setInputFiles({ ...file, name: 'immediate.lua', buffer: Buffer.from('-- newer selection') });
  await expect(drawer.getByRole('status')).toContainText('Borrador importado');
  await finish();
  await expect(draft).toHaveValue('-- newer selection');

  await picker.setInputFiles(file);
  await expect(drawer.getByRole('status')).toContainText('Leyendo');
  await drawer.getByRole('button', { name: 'Listo' }).click();
  await expect(drawer).toBeHidden();
  await finish();
  drawer = await openSettings(page);
  await drawer.getByText(luaTitle, { exact: true }).click();
  await expect(draft).toHaveValue('-- newer selection');
  expect(await page.evaluate(() => window.__luaTest.created)).toBe(0);

  await draft.fill('-- hold');
  await drawer.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await expect(drawer.getByRole('status')).toContainText('Aplicando');
  await picker.setInputFiles({ ...file, name: 'new.lua', buffer: Buffer.from('-- newer local draft') });
  await expect(drawer.getByRole('status')).toContainText('Borrador importado');
  await page.evaluate(() => window.__luaTest.finish!());
  await expect(draft).toHaveValue('-- newer local draft');
  await expect(drawer.getByRole('radio', { name: 'Bornes normales' })).toBeChecked();
  expect(await calls(page)).toEqual(['-- hold']);
  expect(await page.evaluate(() => localStorage.getItem('simuelectro:config'))).toBeNull();
});

test('real settings overrides can be removed without editing or re-evaluating the Lua profile', async ({ page }) => {
  await injectRuntime(page);
  await page.goto('/');
  const drawer = await openSettings(page);
  await drawer.getByText(luaTitle, { exact: true }).click();
  const draft = drawer.getByRole('textbox', { name: 'Código Lua' });
  await draft.fill('-- provenance');
  await drawer.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await expect(drawer.getByRole('status')).toContainText('Perfil aplicado.');
  const accepted = await page.evaluate(() => localStorage.getItem('simuelectro:config'));
  expect(accepted).not.toBeNull();

  await drawer.getByText('Origen de los valores', { exact: true }).press('Enter');
  const pin = drawer.getByRole('table', { name: 'Preferencias' }).getByRole('row', { name: /^Tamaño de bornes/ });
  const save = drawer.getByRole('table', { name: 'Atajos' }).getByRole('row', { name: /^Guardar q / });
  await expect(pin).toContainText('Perfil Lua');
  await expect(save).toContainText('Perfil Lua');
  await drawer.getByRole('radio', { name: 'Bornes chicos', exact: true }).click();
  await expect(pin).toContainText('chico');
  await drawer.getByRole('radio', { name: 'Bornes grandes', exact: true }).click();
  await expect(pin).toContainText('Ajuste manual');
  await draft.fill('-- unsaved changes');

  await pin.getByRole('button', { name: 'Quitar ajuste manual de Tamaño de bornes' }).click();
  await expect(pin).toContainText('Perfil Lua');
  await expect(pin.getByRole('button')).toHaveCount(0);
  await expect(drawer.getByRole('status')).toContainText('Se quitó el ajuste manual.');
  await expect(drawer.getByRole('radio', { name: 'Bornes grandes', exact: true })).toBeChecked();
  await expect(draft).toHaveValue('-- unsaved changes');
  expect(await calls(page)).toEqual(['-- provenance']);
  const after = await page.evaluate(() => localStorage.getItem('simuelectro:config'));
  expect(JSON.parse(after!).profile).toEqual(JSON.parse(accepted!).profile);
  expect(JSON.parse(after!).ui.settings?.pinSize).toBeUndefined();
});
