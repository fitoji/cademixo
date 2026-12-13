import assert from 'node:assert/strict';
import test from 'node:test';
import { routeLattice } from '../src/editor/wiring/lattice-router.ts';

const base = { grid: 3, boxes: [], blockPoints: [], avoid: [] };

test('ruta recta sin obstáculos: un tramo y sin codos', () => {
  const r = routeLattice({ ...base, from: { x: 0, y: 0 }, to: { x: 30, y: 0 } });
  assert.ok(r.found);
  assert.equal(r.bends, 0);
  assert.equal(r.length, 30);
});

test('rodea una caja y todos los vértices quedan en rejilla', () => {
  const r = routeLattice({
    ...base,
    from: { x: 0, y: 0 },
    to: { x: 30, y: 0 },
    boxes: [{ minX: 10, minY: -6, maxX: 20, maxY: 6 }],
  });
  assert.ok(r.found);
  for (const p of r.waypoints) {
    assert.ok(Math.abs(p.x / 3 - Math.round(p.x / 3)) < 1e-9 && Math.abs(p.y / 3 - Math.round(p.y / 3)) < 1e-9);
    assert.ok(!(p.x >= 10 && p.x <= 20 && p.y >= -6 && p.y <= 6), 'ningún vértice toca la caja');
  }
});

test('no pasa por un borne ajeno', () => {
  const r = routeLattice({ ...base, from: { x: 0, y: 0 }, to: { x: 12, y: 0 }, blockPoints: [{ x: 6, y: 0 }] });
  assert.ok(r.found);
  assert.ok(r.waypoints.length > 2, 'rodea el borne');
});

test('un cable ajeno colineal no se comparte, pero sí se cruza en perpendicular', () => {
  const cross = routeLattice({ ...base, from: { x: 0, y: 0 }, to: { x: 12, y: 0 }, avoid: [{ x1: 6, y1: -9, x2: 6, y2: 9 }] });
  assert.ok(cross.found);
  assert.equal(cross.bends, 0, 'cruza recto');
  const along = routeLattice({ ...base, from: { x: 0, y: 0 }, to: { x: 12, y: 0 }, avoid: [{ x1: 0, y1: 0, x2: 12, y2: 0 }] });
  assert.ok(along.found);
  assert.ok(along.bends > 0, 'no recorre el cable ajeno');
});

test('extremos fuera de rejilla: lo señala para usar el router continuo', () => {
  const r = routeLattice({ ...base, from: { x: 0.4, y: 0 }, to: { x: 12, y: 0 } });
  assert.equal(r.found, false);
  assert.equal(r.offLattice, true);
});

test('sin ruta posible: found=false y termina', () => {
  const r = routeLattice({
    ...base,
    from: { x: 0, y: 0 },
    to: { x: 30, y: 0 },
    maxMargin: 30,
    boxes: [{ minX: 12, minY: -1000, maxX: 18, maxY: 1000 }],
  });
  assert.equal(r.found, false);
});
