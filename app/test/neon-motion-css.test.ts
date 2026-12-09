/**
 * Contrato de movimiento.
 *
 * Dos invariantes que se verifican leyendo el CSS fuente, sin navegador:
 * toda animación nace con su par `prefers-reduced-motion` en el mismo cambio, y
 * sólo se animan propiedades baratas. El primero ya estaba roto: `.mark` pulsaba
 * para siempre y no tenía salida con movimiento reducido.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

/** Los comentarios no son CSS: si quedan, se pegan al selector que sigue. */
const strip = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');

const SHEETS = [
  { file: 'index.css', css: strip(readFileSync(join(HERE, '..', 'src', 'index.css'), 'utf8')) },
  { file: 'diagram.css', css: strip(readFileSync(join(HERE, '..', 'src', 'ui', 'diagram.css'), 'utf8')) },
] as const;

type Rule = { selector: string; body: string };

/** Reglas planas: alcanza porque el CSS del proyecto no anida reglas. */
function rules(css: string): Rule[] {
  const out: Rule[] = [];
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    out.push({ selector: match[1]!.trim().replace(/\s+/g, ' '), body: match[2]! });
  }
  return out;
}

/** Contenido interno de un bloque, contando llaves anidadas. */
function block(css: string, open: number): string {
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  throw new Error('bloque sin cerrar');
}

/** Concatenación del contenido de todas las media queries con esa condición. */
function media(css: string, query: string): string {
  const needle = `@media ${query}`;
  let text = '';
  let at = css.indexOf(needle);
  while (at !== -1) {
    const open = css.indexOf('{', at);
    text += block(css, open) + '\n';
    at = css.indexOf(needle, open);
  }
  return text;
}

/** Animaciones declaradas, con el selector que las dispara. */
function animated(css: string): Rule[] {
  return rules(css).filter((rule) => {
    const value = /\banimation\s*:\s*([^;]+)/.exec(rule.body);
    return value !== null && value[1]!.trim() !== 'none';
  });
}

/** La animación se apaga con `animation: none` o quitando el elemento. */
function neutralized(reduced: string, selector: string): boolean {
  return rules(reduced).some((rule) => {
    const selectors = rule.selector.split(',').map((part) => part.trim().replace(/\s+/g, ' '));
    if (!selectors.includes(selector)) return false;
    return /\banimation\s*:\s*none\b/.test(rule.body) || /\bdisplay\s*:\s*none\b/.test(rule.body);
  });
}

/** Animables sin repintar el layout ni rasterizar el lienzo. */
const CHEAP = new Set(['opacity', 'transform', 'stroke-dashoffset']);

/** Cada `@keyframes` con las propiedades que anima. */
function keyframes(css: string): Array<{ name: string; properties: string[] }> {
  const out: Array<{ name: string; properties: string[] }> = [];
  for (const match of css.matchAll(/@keyframes\s+([\w-]+)/g)) {
    const body = block(css, css.indexOf('{', match.index));
    const properties: string[] = [];
    for (const decl of body.matchAll(/([a-z-]+)\s*:/g)) {
      if (!properties.includes(decl[1]!)) properties.push(decl[1]!);
    }
    out.push({ name: match[1]!, properties });
  }
  return out;
}

for (const sheet of SHEETS) {
  test(`${sheet.file}: cada animación se apaga con movimiento reducido`, () => {
    const reduced = media(sheet.css, '(prefers-reduced-motion: reduce)');
    const animations = animated(sheet.css);
    assert.ok(animations.length > 0, `${sheet.file} declara animaciones`);
    for (const rule of animations) {
      assert.ok(
        neutralized(reduced, rule.selector),
        `${sheet.file}: «${rule.selector}» anima y no tiene par reduced-motion`,
      );
    }
  });

  test(`${sheet.file}: sólo se animan propiedades baratas`, () => {
    for (const frame of keyframes(sheet.css)) {
      for (const property of frame.properties) {
        assert.ok(
          CHEAP.has(property),
          `${sheet.file}: @keyframes ${frame.name} anima «${property}»; sólo opacity, transform y stroke-dashoffset`,
        );
      }
    }
  });
}

test('el halo de búsqueda dejó de pulsar con movimiento reducido', () => {
  const css = SHEETS.find((sheet) => sheet.file === 'diagram.css')!.css;
  const reduced = media(css, '(prefers-reduced-motion: reduce)');
  assert.ok(/\.mark\s*\{[^}]*animation:\s*none/.test(reduced), 'falta el apagado de .mark');
});
