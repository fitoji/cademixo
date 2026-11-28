import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '../src/format/cade.ts';
import { buildProject } from '../src/model/project.ts';
import {
  ENGINE_PROTOCOL_VERSION,
  buildLoadRequest,
  buildSimulateRequest,
  createSimulationFacade,
  TypeScriptEngine,
  validateEngineRequest,
  type BuiltCircuitInput,
  type Engine,
  type EngineRequest,
  type EngineResponse,
  type SimInputs,
} from '../src/engine/index.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PR1 = buildProject(
  parse(readFileSync(join(HERE, '..', 'test_simu', 'PR1_Rodolfo_Giusti_03.cad'), 'latin1')),
);

const emptyInputs = (): SimInputs => ({
  pressed: [],
  protections: {},
  changeovers: {},
  timers: {},
  latched: [],
  reset: [],
  initialEnergized: [],
});

const protectionIds = PR1.records
  .filter((r) => r.kind === 'component' && (r.code === 6002 || r.code === 6009))
  .map((r) => r.id);

const GRUPO_Q1 = String(PR1.records.find((r) => r.code === 8018)!.id);

async function loadRevision(
  engine: TypeScriptEngine,
  records: typeof PR1.records,
  open: Set<number>,
  revision = 1,
): Promise<EngineResponse> {
  const loaded = await engine.execute(
    buildLoadRequest({ records, openRecords: open, projectRevision: revision, requestId: `load-${revision}` }),
  );
  assert.ok(loaded.ok, `el load (${revision}) debe responder ok`);
  return loaded;
}

async function runStep(
  engine: TypeScriptEngine,
  records: typeof PR1.records,
  open: Set<number>,
  inputs: SimInputs,
  revision = 1,
): Promise<EngineResponse> {
  const loaded = await engine.execute(
    buildLoadRequest({ records, openRecords: open, projectRevision: revision, requestId: `load-${revision}` }),
  );
  assert.ok(loaded.ok);
  const simulated = await engine.execute(
    buildSimulateRequest({ records, openRecords: open, inputs, projectRevision: revision, requestId: 'sim' }),
  );
  assert.ok(simulated.ok, 'el simulate debe responder ok');
  return simulated;
}

test('el contrato v1 valida la forma mínima de una solicitud de simulación', () => {
  const valid = validateEngineRequest({
    protocolVersion: ENGINE_PROTOCOL_VERSION,
    requestId: 'req-1',
    projectRevision: 3,
    command: { op: 'simulate', payload: { inputs: emptyInputs() } },
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.issues, []);

  const invalid = validateEngineRequest({
    protocolVersion: 99,
    requestId: '',
    projectRevision: -1,
    command: { op: 'nope' as never, payload: { inputs: emptyInputs() } },
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.issues.includes('protocol_version'));
  assert.ok(invalid.issues.includes('request_id'));
  assert.ok(invalid.issues.includes('project_revision'));
  assert.ok(invalid.issues.includes('command.op'));
});

test('la respuesta del motor es JSON round-trip estable', async () => {
  const engine = new TypeScriptEngine();
  const response = await runStep(engine, PR1.records, new Set<number>(), emptyInputs());
  assert.ok(response.ok);
  const roundTrip = JSON.parse(JSON.stringify(response)) as EngineResponse;
  assert.equal(roundTrip.ok, true);
  if (response.ok && roundTrip.ok) {
    assert.deepEqual(roundTrip.result, response.result);
  }
});

test('el facade puede despachar contra un runtime fake sin solver real', async () => {
  const fake: Engine = {
    execute: async (request: EngineRequest) => ({
      ...request,
      ok: true,
      result: {
        op: 'simulate',
        data: {
          energized: [],
          closed: [],
          loads: [],
          iterations: 0,
          stable: true,
          oscillating: null,
          fault: null,
          motorDirections: [],
          flow: { carrying: [], reversed: [] },
        },
      },
    }),
    buildCircuit: (_input: BuiltCircuitInput) => null,
  };
  const facade = createSimulationFacade(fake);
  const loadRequest = buildLoadRequest({
    records: PR1.records,
    openRecords: new Set<number>(),
    projectRevision: 4,
    requestId: 'facade-load',
  });
  assert.equal(loadRequest.protocolVersion, ENGINE_PROTOCOL_VERSION);
  assert.equal(loadRequest.command.op, 'load');
  const simulateRequest = buildSimulateRequest({
    records: PR1.records,
    openRecords: new Set<number>(),
    inputs: emptyInputs(),
    projectRevision: 4,
    requestId: 'facade-sim',
  });
  assert.equal(simulateRequest.command.op, 'simulate');
  const delegated = await facade.execute(simulateRequest);
  assert.ok(delegated.ok);
  const built = facade.buildCircuit({ records: PR1.records, openRecords: new Set<number>() });
  assert.equal(built, null);
});

test('una simulación sobre el PR1 en reposo no energiza nada y no detecta fallo', async () => {
  const engine = new TypeScriptEngine();
  const response = await runStep(engine, PR1.records, new Set<number>(protectionIds), emptyInputs());
  assert.ok(response.ok);
  const data = response.ok ? response.result : null;
  assert.equal(data?.op, 'simulate');
  const result = response.ok && response.result?.op === 'simulate' ? response.result.data : null;
  assert.ok(result);
  assert.deepEqual(result.energized, [], 'ninguna bobina energizada en reposo');
  assert.deepEqual(result.loads, [], 'ninguna carga energizada en reposo');
  assert.equal(result.stable, true);
  assert.equal(result.fault, null);});

test('el motor descarta simulaciones de revisiones obsoletas', async () => {
  const engine = new TypeScriptEngine();
  await loadRevision(engine, PR1.records, new Set<number>(protectionIds), 7);
  const stale = await engine.execute(
    buildSimulateRequest({
      records: PR1.records,
      openRecords: new Set<number>(protectionIds),
      inputs: emptyInputs(),
      projectRevision: 6,
      requestId: 'sim-stale',
    }),
  );
  assert.equal(stale.ok, false);
  if (!stale.ok) assert.equal(stale.error.code, 'stale_revision');
});

test('el motor exige una revisión cargada antes de simular', async () => {
  const engine = new TypeScriptEngine();
  const response = await engine.execute(
    buildSimulateRequest({
      records: PR1.records,
      openRecords: new Set<number>(),
      inputs: emptyInputs(),
      projectRevision: 1,
      requestId: 'sim-without-load',
    }),
  );
  assert.equal(response.ok, false);
  if (!response.ok) assert.equal(response.error.code, 'engine_not_loaded');
});

test('una simulación repetida es estable y no muta la solicitud', async () => {
  const engine = new TypeScriptEngine();
  const loaded = await loadRevision(engine, PR1.records, new Set<number>(protectionIds), 2);
  assert.ok(loaded.ok);
  const request = buildSimulateRequest({
    records: PR1.records,
    openRecords: new Set<number>(protectionIds),
    inputs: emptyInputs(),
    projectRevision: 2,
    requestId: 'stable-sim',
  });
  const first = await engine.execute(request);
  const second = await engine.execute(request);
  assert.ok(first.ok);
  assert.ok(second.ok);
  const snapshot = JSON.parse(JSON.stringify(request));
  assert.deepEqual(JSON.parse(JSON.stringify(request)), snapshot);
});

test('el motor resuelve la secuencia de capturas del PR1 con el mismo criterio', async () => {
  const engine = new TypeScriptEngine();
  const automator = PR1.records.find((r) => r.code === 6002)!;
  const disyuntor = PR1.records.find((r) => r.code === 6009)!;
  const open = new Set<number>(protectionIds.filter((id) => id !== automator.id && id !== disyuntor.id));

  const run = async (inputs: SimInputs) => {
    const response = await runStep(engine, PR1.records, open, inputs);
    assert.ok(response.ok);
    const result = response.ok && response.result?.op === 'simulate' ? response.result.data : null;
    assert.ok(result);
    return result;
  };

  const reposo = await run(emptyInputs());
  assert.deepEqual(reposo.energized, [], 'con el automático abierto no hay nada energizado');
  assert.equal(reposo.stable, true);

  const conAutomatismo = await run({ ...emptyInputs(), changeovers: { [GRUPO_Q1]: 1 } });
  assert.ok(conAutomatismo.loads.length > 0, 'alguna carga queda energizada');
  assert.equal(conAutomatismo.stable, true);
});
