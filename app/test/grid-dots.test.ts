/**
 * La grilla de puntos del clásico usa la tinta del dibujo. El cambio es visual:
 * el test lee el CSS y el lienzo para que nadie vuelva a poner trazos en su lugar.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(join(HERE, '..', 'src', 'ui', 'diagram.css'), 'utf8');
const CANVAS = readFileSync(join(HERE, '..', 'src', 'ui', 'Canvas.tsx'), 'utf8');

test('los puntos de la malla toman la tinta de la grilla y no llevan trazo', () => {
  for (const [cls, token] of [
    ['grid-dot-minor', '--grid-minor'],
    ['grid-dot-major', '--grid-major'],
  ] as const) {
    const rule = new RegExp(`\\.${cls}\\s*\\{([^}]*)\\}`).exec(CSS);
    assert.ok(rule, `falta la regla .${cls} en diagram.css`);
    assert.match(rule[1]!, new RegExp(`fill:\\s*var\\(${token}\\)`));
    assert.doesNotMatch(rule[1]!, /stroke\s*:/, `.${cls} no debe dibujar trazo`);
  }
});

test('el lienzo dibuja puntos con radio compensado por el zoom', () => {
  assert.match(CANVAS, /gridShape === 'puntos'/, 'falta la variante de puntos');
  assert.match(CANVAS, /className="grid-dot-minor"/);
  assert.match(CANVAS, /className="grid-dot-major"/);
  assert.match(CANVAS, /r=\{0\.65 \/ view\.k\}/, 'el punto menor debe conservar su tamaño en pantalla');
  assert.match(CANVAS, /r=\{0\.9 \/ view\.k\}/, 'el punto mayor debe conservar su tamaño en pantalla');
  assert.match(CANVAS, /className="grid-dot-minor" cx=\{0\} cy=\{0\}/, 'los puntos deben caer en los vértices de la grilla');
  assert.match(CANVAS, /className="grid-dot-major" cx=\{0\} cy=\{0\}/, 'los puntos mayores deben caer en los vértices de la grilla');
});
