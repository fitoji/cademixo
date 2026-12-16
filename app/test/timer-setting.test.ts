/**
 * Temporización del relé 9004-9007 y contacto conmutado 7007 (CADESIMU3).
 *
 * Evidencia en CADe_SIMU V4: el diálogo «Temporizadores» de 9004#T1 muestra
 * los dos tokens de cabecera como valor (10) y escala (x 1 Seg). Al cambiar la
 * escala a x 10 Seg / x 60 Seg / x 0,1 Seg y guardar, el archivo pasó de
 * `#A1#A2#0#10##` a `#1#10##`, `#2#10##` y `#3#10##`. El campo Función
 * (`#T1#FUNC#...`) tampoco es un borne. El contacto 7007 T1 usa 55/56/58.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from '../src/format/cade.ts';
import {
  buildProject,
  componentsOf,
  serializeProject,
  timerDelayMs,
  TIMER_SCALES,
  withFunctionLabel,
  withFunctionVisible,
  withTimerSetting,
  type CadeRecordModel,
  type TimerSetting,
} from '../src/model/project.ts';
import { createEditor, setFunctionLabel, setTimerSetting, undo } from '../src/editor/state.ts';
import { templateForPlacement } from '../src/symbols/place.ts';
import { specOf } from '../src/model/component-spec.ts';
import { buildNetlist, isTwoThrow, polesOf } from '../src/sim/netlist.ts';
import { circuitFrom } from '../src/sim/circuit.ts';
import { simulate, type Circuit } from '../src/sim/solver.ts';
import {
  activeRun,
  advanceClock,
  beginRun,
  emptySimulation,
  frameAccepted,
  loadAccepted,
  timerPlanOf,
} from '../src/ui/document-simulation.ts';
import type { SimulationResult } from '../src/engine/index.ts';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const CAD = readFileSync(join(FIXTURES, 'CADESIMU3.cad'), 'latin1');
const project = buildProject(parse(CAD));

const timerRecord = (): CadeRecordModel => project.records.find((r) => r.code === 9004)!;
const contactRecord = (): CadeRecordModel => project.records.find((r) => r.code === 7007)!;

const timerRaw = (code: number, scale: number, value: number): string =>
  `*1*${code}#-K1##A1#A2#${scale}#${value}####*1*1*0*0*0*0*0*0*30*30*0*0*-30*-3*9*15*0*0*0*1*0*0*0#`;

test('CADESIMU3: 9004 guarda 0#10 como escala y valor, no como bornes', () => {
  const rec = timerRecord();
  assert.deepEqual(rec.pins, ['A1', 'A2']);
  assert.equal(rec.functionLabel, '');
  assert.deepEqual(rec.timerSetting, { scale: 0, value: 10 } satisfies TimerSetting);
  assert.equal(timerDelayMs(rec.timerSetting), 10000, 'escala 0 = x1 s, valor 10 = 10 s');
  assert.equal(serializeProject(project), CAD, 'el archivo sigue redondeando byte a byte');
});

test('escalas de temporización: los índices de CADe son 0=x1s, 1=x10s, 2=x60s, 3=x0,1s', () => {
  assert.deepEqual(
    TIMER_SCALES.map(({ scale, label }) => [scale, label]),
    [
      [3, 'x 0,1 Seg'],
      [0, 'x 1 Seg'],
      [1, 'x 10 Seg'],
      [2, 'x 60 Seg'],
    ],
  );
  assert.equal(timerDelayMs({ scale: 0, value: 1 }), 1000);
  assert.equal(timerDelayMs({ scale: 1, value: 1 }), 10000);
  assert.equal(timerDelayMs({ scale: 2, value: 1 }), 60000);
  assert.equal(timerDelayMs({ scale: 3, value: 1 }), 100);
});

test('setTimerSetting cambia sólo los tokens de temporización y se puede deshacer', () => {
  const rec = timerRecord();
  let state = createEditor(CAD);
  state = setTimerSetting(state, rec.id, { scale: 1, value: 10 });
  const edited = buildProject(parse(state.text)).records.find((r) => r.id === rec.id)!;
  assert.deepEqual(edited.pins, ['A1', 'A2']);
  assert.deepEqual(edited.timerSetting, { scale: 1, value: 10 });
  assert.equal(timerDelayMs(edited.timerSetting), 100000);
  assert.equal(edited.raw.replace('#A1#A2#1#10####', '#A1#A2#0#10####'), rec.raw, 'sólo cambió el token de escala');

  const reverted = undo(state);
  assert.deepEqual(buildProject(parse(reverted.text)).records.find((r) => r.id === rec.id)!.timerSetting, {
    scale: 0,
    value: 10,
  });
  assert.equal(setTimerSetting(state, rec.id, { scale: 1, value: 10 }), state, 'mismo valor no genera edición');
});

test('9005, 9006 y 9007 usan la misma cabecera escala#valor que 9004', () => {
  for (const code of [9005, 9006, 9007]) {
    const rec = buildProject(parse(timerRaw(code, 2, 7))).records[0]!;
    assert.deepEqual(rec.pins, ['A1', 'A2'], `${code}: la temporización no es un borne`);
    assert.deepEqual(rec.timerSetting, { scale: 2, value: 7 }, `${code}`);
    assert.equal(timerDelayMs(rec.timerSetting), 7 * 60000, `${code}: 7 × x60 s`);
  }
});

test('7020/7021 son contactos con temporización propia en la cabecera (ON/OFF Delay)', () => {
  assert.equal(specOf(7020).timer, 'on');
  assert.equal(specOf(7021).timer, 'off');
  const empty = '*5*7021#-KM2##13#14######*1*1*0*0*0*0*0*0*30*30*0*0*-12*-3*6*15*0*0*0*1*0*15*16#';
  const blank = buildProject(parse(empty)).records[0]!;
  assert.deepEqual(blank.pins, ['13', '14']);
  assert.equal(blank.timerSetting, null, 'el diálogo de CADe admite el valor vacío');

  for (const code of [7020, 7021]) {
    const raw = templateForPlacement(code)!;
    const rec = componentsOf(buildProject(parse(raw)))[0]!;
    assert.deepEqual(rec.pins, ['13', '14']);
    assert.deepEqual(rec.timerSetting, { scale: 0, value: 10 }, `${code}: default de la paleta`);

    let state = createEditor(raw);
    state = setTimerSetting(state, rec.id, { scale: 1, value: 7 });
    const edited = buildProject(parse(state.text)).records.find((r) => r.code === code)!;
    assert.deepEqual(edited.pins, ['13', '14']);
    assert.deepEqual(edited.timerSetting, { scale: 1, value: 7 }, `${code}: 7 × x10 s = 70 s`);
    assert.equal(timerDelayMs(edited.timerSetting), 70000);
    assert.ok(edited.raw.includes('#13#14#1#7'), `${code}: los tokens van tras los bornes`);
  }
});

test('timerPlanOf toma la temporización del contacto 7020 por su designador de aparato', () => {
  const coildRaw = '*1*9000#-KM1##A1#A2######*1*1*0*0*0*0*0*0*30*30*0*0*-15*-3*9*15*0*0*0*1*0*0*0#';
  const contactRaw = '*2*7020#-KM1##13#14#1#7####*1*1*0*0*0*0*0*0*30*60*0*0*-12*-3*6*15*0*0*0*1*0*15*16#';
  const records = buildProject(parse(`CADe_SIMU${coildRaw}${contactRaw}`)).records;
  const snapshot = {
    devices: [{ id: '2:0-1', kind: 'contactNO' as const, a: 0, b: 1, part: '-KM1', timer: 'on' as const }],
    supply: [0, 1] as [number, number],
  };
  const result: SimulationResult = {
    energized: ['-KM1'],
    closed: [],
    loads: [],
    iterations: 1,
    stable: true,
    oscillating: null,
    fault: null,
    motorDirections: [],
    flow: { carrying: [], reversed: [] },
  };
  const begun = beginRun(emptySimulation(), { documentId: 'doc-a', records });
  const run = activeRun(begun)!;
  let state = loadAccepted(begun, { documentId: 'doc-a', token: run.token, revision: 1, snapshot });
  state = frameAccepted(state, { documentId: 'doc-a', token: run.token, revision: 1, result });
  assert.deepEqual(timerPlanOf(activeRun(advanceClock(state, 69900))!).timers['-KM1'], { onReady: false, offReady: false });
  assert.deepEqual(timerPlanOf(activeRun(advanceClock(state, 70000))!).timers['-KM1'], { onReady: true, offReady: false });
});

test('withTimerSetting no toca una bobina sin slot o un contacto temporizado', () => {
  const coil = project.records.find((r) => r.code === 9000)!;
  assert.equal(withTimerSetting(coil, { scale: 1, value: 3 }), coil.raw);
  const contact = contactRecord();
  assert.equal(withTimerSetting(contact, { scale: 1, value: 3 }), contact.raw);
});

test('una bobina 9004 insertada desde la paleta nace con su temporización 0#10', () => {
  const raw = templateForPlacement(9004);
  assert.ok(raw);
  const rec = componentsOf(buildProject(parse(raw)))[0]!;
  assert.deepEqual(rec.pins, ['A1', 'A2']);
  assert.deepEqual(rec.timerSetting, { scale: 0, value: 10 });
  const changed = buildProject(parse(withTimerSetting(rec, { scale: 3, value: 5 }))).records[0]!;
  assert.deepEqual(changed.pins, ['A1', 'A2']);
  assert.deepEqual(changed.timerSetting, { scale: 3, value: 5 });
  assert.ok(serializeProject(buildProject(parse(withTimerSetting(rec, { scale: 3, value: 5 })))) === withTimerSetting(rec, { scale: 3, value: 5 }));
});

test('Función de la cabecera no es un borne y se conserva al editar', () => {
  const rec = timerRecord();
  const withFn = rec.raw.replace('#T1##A1#A2#0#10####', '#T1#FUNC#A1#A2#0#10####');
  assert.notEqual(withFn, rec.raw);
  const parsed = buildProject(parse(withFn)).records[0]!;
  assert.equal(parsed.functionLabel, 'FUNC');
  assert.deepEqual(parsed.pins, ['A1', 'A2']);
  assert.deepEqual(parsed.timerSetting, { scale: 0, value: 10 });

  let state = createEditor(withFn);
  state = setFunctionLabel(state, parsed.id, 'KT');
  const renamed = buildProject(parse(state.text)).records[0]!;
  assert.equal(renamed.functionLabel, 'KT');
  assert.deepEqual(renamed.pins, ['A1', 'A2']);
  assert.deepEqual(renamed.timerSetting, { scale: 0, value: 10 });

  assert.equal(withFunctionLabel(parsed, 'FUNC'), parsed.raw, 'mismo texto no edita');
  assert.equal(parsed.functionVisible, false);
  const shown = buildProject(parse(withFunctionVisible(parsed, true))).records[0]!;
  assert.equal(shown.functionVisible, true);
  assert.equal(shown.geometry[20], 1);
  assert.equal(withFunctionVisible(shown, false), parsed.raw);
});

test('7007 T1 con bornes 55/56/58 es el conmutado temporizado, no dos NA sueltos', () => {
  assert.equal(isTwoThrow(['55', '56', '58']), true);
  assert.equal(isTwoThrow(['11', '12', '14']), true);
  assert.equal(isTwoThrow(['55', '56', '60']), false);
  assert.deepEqual(polesOf(['55', '56', '58'], 3), [
    [0, 1],
    [0, 2],
  ]);

  const net = buildNetlist(project.records);
  const contact = net.devices.find((d) => d.code === 7007)!;
  assert.equal(contact.designator, 'T1');
  assert.deepEqual(contact.pinNames, ['55', '56', '58']);
  assert.deepEqual(contact.poles, [
    [0, 1],
    [0, 2],
  ]);
  assert.equal(contact.timer, 'on');

  const built = circuitFrom(project.records)!;
  const poles = built.circuit.devices.filter((d) => d.id.startsWith('139:'));
  assert.deepEqual(
    poles.map((d) => [d.kind, d.timer]),
    [
      ['contactNC', 'on'],
      ['contactNO', 'on'],
    ],
  );

  // El tiro NC conduce en reposo y el NO cierra al cumplirse el retardo.
  const circuit: Circuit = {
    supply: [0, 1],
    devices: [
      { id: 'coil', kind: 'coil', a: 0, b: 1, part: 'T1' },
      { id: 'nc', kind: 'contactNC', a: 0, b: 2, part: 'T1', timer: 'on', timerNC: true },
      { id: 'h1', kind: 'lamp', a: 2, b: 1, part: 'H1' },
      { id: 'no', kind: 'contactNO', a: 0, b: 3, part: 'T1', timer: 'on' },
      { id: 'h2', kind: 'lamp', a: 3, b: 1, part: 'H2' },
    ],
  };
  const waiting = simulate(circuit, { timers: new Map([['T1', { onReady: false, offReady: false }]]) });
  assert.equal(waiting.loads.has('h1'), true);
  assert.equal(waiting.loads.has('h2'), false);
  const ready = simulate(circuit, { timers: new Map([['T1', { onReady: true, offReady: false }]]) });
  assert.equal(ready.loads.has('h1'), false);
  assert.equal(ready.loads.has('h2'), true);
});

test('timerPlanOf usa los 10 s de CADESIMU3 en vez del retardo fijo de 1 s', () => {
  const device = { id: '69:0-1', kind: 'coil' as const, a: 1, b: 2, part: 'T1', timer: 'on' as const };
  const snapshot = { devices: [device], supply: [0, 1] as [number, number] };
  const result: SimulationResult = {
    energized: ['T1'],
    closed: [],
    loads: [],
    iterations: 1,
    stable: true,
    oscillating: null,
    fault: null,
    motorDirections: [],
    flow: { carrying: [], reversed: [] },
  };
  const begun = beginRun(emptySimulation(), { documentId: 'doc-a', records: project.records });
  const token = activeRun(begun)!;
  let state = loadAccepted(begun, { documentId: 'doc-a', token: token.token, revision: 1, snapshot });
  state = frameAccepted(state, { documentId: 'doc-a', token: token.token, revision: 1, result });

  assert.deepEqual(timerPlanOf(activeRun(state)!).timers.T1, { onReady: false, offReady: false });
  assert.deepEqual(timerPlanOf(activeRun(advanceClock(state, 9900))!).timers.T1, { onReady: false, offReady: false });
  const ready = timerPlanOf(activeRun(advanceClock(state, 10000))!);
  assert.deepEqual(ready.timers.T1, { onReady: true, offReady: false });
  assert.deepEqual([...ready.timerReady], [69]);
});
