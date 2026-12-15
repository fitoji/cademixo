/**
 * Apariencia: los ejes de color y estilo se leen de claves
 * distintas y caen a noche + clásico cuando no hay storage o hay basura.
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';

import {
  MODE_KEY,
  STYLE_KEY,
  gridForStyle,
  gridShapeForStyle,
  panelesForStyle,
  wireWidthForStyle,
  parseMode,
  parseStyle,
  persistMode,
  persistStyle,
  readMode,
  readStyle,
} from '../src/ui/appearance.ts';

test('las claves de los dos ejes no colisionan', () => {
  assert.notEqual(MODE_KEY, STYLE_KEY);
  assert.equal(MODE_KEY, 'simuelectro:mode');
  assert.equal(STYLE_KEY, 'simuelectro:estilo');
});

test('sólo light enciende el día', () => {
  assert.equal(parseMode('light'), 'light');
  assert.equal(parseMode('dark'), 'dark');
  assert.equal(parseMode('moderno'), 'dark');
  assert.equal(parseMode('LIGHT'), 'dark');
  assert.equal(parseMode(null), 'dark');
});

test('el estilo conserva las opciones históricas y reconoce Neon y Clara', () => {
  assert.equal(parseStyle('moderno'), 'moderno');
  assert.equal(parseStyle('clasico'), 'clasico');
  assert.equal(parseStyle('neon'), 'neon');
  assert.equal(parseStyle('clara'), 'clara');
  assert.equal(parseStyle('light'), 'clasico');
  assert.equal(parseStyle('Moderno'), 'clasico');
  assert.equal(parseStyle(null), 'clasico');
});

test('sin localStorage valen noche y clásico', () => {
  assert.equal(readMode(), 'dark');
  assert.equal(readStyle(), 'clasico');
});

test('el modo y el estilo se interpretan por separado', () => {
  const modos = ['dark', 'light'] as const;
  const estilos = ['clasico', 'moderno', 'neon', 'clara'] as const;
  const looks = new Set<string>();
  for (const modo of modos) {
    for (const estilo of estilos) looks.add(`${parseMode(modo)}:${parseStyle(estilo)}`);
  }
  assert.deepEqual([...looks].sort(), [
    'dark:clara',
    'dark:clasico',
    'dark:moderno',
    'dark:neon',
    'light:clara',
    'light:clasico',
    'light:moderno',
    'light:neon',
  ]);
});

test('Neon se recupera del almacenamiento sin cambiar el modo guardado', (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
  persistMode('light');
  persistStyle('neon');
  assert.equal(readStyle(), 'neon');
  assert.equal(readMode(), 'light');
});

test('cada estilo entra con su grilla: sólo Clara la trae apagada', () => {
  assert.equal(gridForStyle('clara'), false);
  assert.equal(gridForStyle('clasico'), true);
  assert.equal(gridForStyle('moderno'), true);
  assert.equal(gridForStyle('neon'), true);
});

test('sólo el clásico dibuja la grilla con puntos, como CADe_SIMU', () => {
  assert.equal(gridShapeForStyle('clasico'), 'puntos');
  assert.equal(gridShapeForStyle('moderno'), 'lineas');
  assert.equal(gridShapeForStyle('neon'), 'lineas');
  assert.equal(gridShapeForStyle('clara'), 'lineas');
});

test('cada estilo carga la paleta en su orientación natural', () => {
  assert.equal(panelesForStyle('clasico'), 'horizontal');
  assert.equal(panelesForStyle('moderno'), 'vertical');
  assert.equal(panelesForStyle('neon'), 'vertical');
  assert.equal(panelesForStyle('clara'), 'vertical');
  assert.equal(wireWidthForStyle('clasico'), 'fino');
  assert.equal(wireWidthForStyle('moderno'), 'normal');
  assert.equal(wireWidthForStyle('neon'), 'grueso');
  assert.equal(wireWidthForStyle('clara'), 'normal');
});
