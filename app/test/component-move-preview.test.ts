/**
 * Cálculo del preview de mover, aislado del lienzo.
 *
 * El módulo debe decidir lo mismo que el commit y no tocar el documento: el
 * lienzo sólo dibuja y App sigue siendo el único que valida y aplica la
 * edición. Los deltas aceptados y rechazados salen del fixture de K2M que ya
 * usa `cable-move-preview-commit.test.ts`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { wirePoints } from '../src/model/project.ts';
import { applyDragResult, createEditor, moveDelta, projectOf, select } from '../src/editor/state.ts';
import { attachPoints } from '../src/editor/pins.ts';
import { buildNetwork } from '../src/editor/network.ts';
import { prepareCableMove, planCableMove, cablePlanToDelta } from '../src/editor/wiring/cable-move.ts';
import {
  prepareComponentMovePreview,
  projectComponentMovePreview,
} from '../src/editor/wiring/component-move-preview.ts';

const FIXTURE = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'motor_con_inversion_giro.cad'),
  'latin1',
);
const K2M = 55;

function scene(ids: number[] = [K2M]) {
  const records = projectOf(createEditor(FIXTURE)).records;
  const pins = attachPoints(records);
  const network = buildNetwork(records);
  const selection = new Set(ids);
  return { records, pins, network, selection };
}

test('sin desplazamiento el preview está en reposo en los dos modos', () => {
  const { records, pins, network, selection } = scene();

  for (const mode of ['actual', 'ortogonal'] as const) {
    const context = prepareComponentMovePreview(records, selection, pins, network, mode);
    assert.deepEqual(projectComponentMovePreview(context, null), { kind: 'idle' });
  }
});

test('el modo actual proyecta el mismo delta que moveDelta', () => {
  const { records, pins, network, selection } = scene();
  const context = prepareComponentMovePreview(records, selection, pins, network, 'actual');

  for (const motion of [{ dx: 12, dy: -6 }, { dx: 0, dy: 0 }, { dx: -18, dy: 24 }]) {
    const preview = projectComponentMovePreview(context, motion);
    assert.equal(preview.kind, 'accepted');
    if (preview.kind !== 'accepted') return;
    assert.deepEqual(preview.delta, moveDelta(records, pins, selection, motion.dx, motion.dy));
  }
});

test('el modo actual no necesita el contexto del router', () => {
  const { records, pins, network, selection } = scene();
  const context = prepareComponentMovePreview(records, selection, pins, network, 'actual');

  assert.equal(context.cable, null, 'no prepara red ni trazado que no usa');
  assert.equal(context.mode, 'actual');
});

test('en ortogonal un desplazamiento válido proyecta la geometría que confirma el commit', () => {
  const { records, pins, network, selection } = scene();
  const context = prepareComponentMovePreview(records, selection, pins, network, 'ortogonal');
  const preview = projectComponentMovePreview(context, { dx: 12, dy: 0 });
  assert.equal(preview.kind, 'accepted');
  if (preview.kind !== 'accepted') return;

  const commit = applyDragResult(select(createEditor(FIXTURE), [K2M]), { kind: 'move', dx: 12, dy: 0 }, 'ortogonal');
  assert.ok(commit.ok);
  const byId = new Map(projectOf(commit.state).records.map((r) => [r.id, r] as const));
  for (const [id, pts] of preview.delta.wires) {
    assert.deepEqual(wirePoints(byId.get(id)!), pts, `el cable ${id} coincide con la edición confirmada`);
  }
});

test('en ortogonal un desplazamiento que cambia identidades de borne se rechaza con su motivo', () => {
  const { records, pins, network, selection } = scene();
  const context = prepareComponentMovePreview(records, selection, pins, network, 'ortogonal');
  const preview = projectComponentMovePreview(context, { dx: -60, dy: -12 });

  assert.equal(preview.kind, 'rejected');
  if (preview.kind !== 'rejected') return;
  assert.match(preview.reason, /identidades de borne/);
  assert.equal('delta' in preview, false, 'un rechazo no se convierte en delta nulo');
});

test('la preparación usa el mismo contexto del router que el lienzo', () => {
  const { records, pins, network, selection } = scene();
  const context = prepareComponentMovePreview(records, selection, pins, network, 'ortogonal');
  assert.ok(context.cable !== null);

  for (const motion of [{ dx: 12, dy: 0 }, { dx: -60, dy: -12 }]) {
    const expected = planCableMove(
      prepareCableMove(records, selection, pins, network, { groups: false }),
      motion.dx,
      motion.dy,
      { validate: false },
    );
    const preview = projectComponentMovePreview(context, motion);
    assert.equal(preview.kind, expected.ok ? 'accepted' : 'rejected', `(${motion.dx},${motion.dy}) decide igual`);
    if (expected.ok && preview.kind === 'accepted') {
      assert.deepEqual(preview.delta, cablePlanToDelta(expected.proposal));
    }
  }
});

test('reutilizar el contexto con deltas sucesivos no reconstruye ni muta las entradas', () => {
  const { records, pins, network, selection } = scene();
  const context = prepareComponentMovePreview(records, selection, pins, network, 'ortogonal');
  const cableBefore = context.cable;
  const recordsBefore = records.map((r) => JSON.stringify(r));
  const pinsBefore = [...pins.entries()].map(([id, list]) => `${id}:${JSON.stringify(list)}`);

  const first = projectComponentMovePreview(context, { dx: 12, dy: 0 });
  const second = projectComponentMovePreview(context, { dx: 0, dy: 0 });
  const third = projectComponentMovePreview(context, { dx: -60, dy: -12 });

  assert.equal(first.kind, 'accepted');
  assert.equal(second.kind, 'accepted');
  assert.equal(third.kind, 'rejected');
  assert.equal(context.cable, cableBefore, 'el contexto del router se reutiliza entre eventos');
  assert.deepEqual(records.map((r) => JSON.stringify(r)), recordsBefore, 'los registros no cambian');
  assert.deepEqual(
    [...pins.entries()].map(([id, list]) => `${id}:${JSON.stringify(list)}`),
    pinsBefore,
    'los bornes no cambian',
  );
  assert.deepEqual([...selection], [K2M], 'la selección no cambia');
});
