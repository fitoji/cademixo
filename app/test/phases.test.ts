/**
 * Propagación de fases para el lienzo: L1/L2/L3 salen de los símbolos de
 * alimentación y viajan por las uniones de cables. Sólo Neon y Clara las pintan.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from '../src/format/cade.ts';
import { buildProject } from '../src/model/project.ts';
import { buildNetwork } from '../src/editor/network.ts';
import { PHASE_TAGS } from '../src/sim/phase.ts';
import { buildNetlist } from '../src/sim/netlist.ts';
import { phasesByNet, phasesByWire } from '../src/sim/faults.ts';

const HERE = dirname(fileURLToPath(import.meta.url));

test('un trifásico propaga L1, L2 y L3 a sus cables', () => {
  const records = buildProject(
    parse(readFileSync(join(HERE, 'fixtures', 'motor_con_inversion_giro.cad'), 'latin1')),
  ).records;
  const phases = phasesByWire(records, buildNetwork(records, 'test:fases'));

  const tags = new Set(phases.values());
  assert.ok(phases.size > 0, 'hay cables con fase');
  assert.ok(tags.has('1') && tags.has('2') && tags.has('3'), 'las tres fases aparecen');
  for (const tag of tags) assert.ok((PHASE_TAGS as readonly string[]).includes(tag));
});

test('la salida de un contactor de potencia conserva la fase de su entrada', () => {
  const records = buildProject(
    parse(readFileSync(join(HERE, 'fixtures', 'motor_con_inversion_giro.cad'), 'latin1')),
  ).records;
  const network = buildNetwork(records, 'test:fases-contactores');
  const netlist = buildNetlist(records, network);
  const byNet = phasesByNet(netlist);
  const wires = phasesByWire(records, network);

  let checked = 0;
  for (const device of netlist.devices) {
    if (device.kind !== 'contact' || device.poles.length < 3) continue;
    for (const [input, output] of device.poles) {
      const tag = byNet.get(device.nets[input]!);
      if (tag !== '1' && tag !== '2' && tag !== '3') continue;
      const node = device.pinNodes?.[output];
      for (const [recordId, segment] of netlist.segments ?? []) {
        if (segment.a === node || segment.b === node) {
          assert.equal(wires.get(recordId), tag, `${device.designator} ${device.pinNames[output]} conserva la fase de ${device.pinNames[input]}`);
          checked += 1;
        }
      }
    }
  }
  assert.ok(checked > 0, 'se verificó al menos una salida de contactor');
});
