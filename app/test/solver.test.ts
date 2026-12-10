import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate, type Circuit } from '../src/sim/solver.ts';

/**
 * Circuitos canónicos escritos como datos.
 *
 * Se escriben a mano y no se extraen de un `.cade` a propósito: así el test
 * mide el SOLVER. La extracción de la netlist tiene sus propios tests contra
 * archivos reales. Mezclar las dos cosas haría que un fallo de interpretación
 * del dibujo pareciera un fallo de lógica.
 */

const FASE = 0;
const NEUTRO = 1;

/** Arranque directo con enclavamiento: PARO - [STAR || aux KM1] - bobina. */
function arranqueDirecto(): Circuit {
  return {
    supply: [FASE, NEUTRO],
    devices: [
      { id: 'paro', kind: 'buttonNC', a: FASE, b: 2, part: 'PARO' },
      { id: 'star', kind: 'buttonNO', a: 2, b: 3, part: 'STAR' },
      { id: 'aux', kind: 'contactNO', a: 2, b: 3, part: 'KM1' },
      { id: 'bobina', kind: 'coil', a: 3, b: NEUTRO, part: 'KM1' },
    ],
  };
}

test('arranque directo: en reposo la bobina está desenergizada', () => {
  const s = simulate(arranqueDirecto());
  assert.equal(s.stable, true);
  assert.equal(s.energized.has('KM1'), false);
  assert.equal(s.loads.size, 0);
});

test('arranque directo: al pulsar STAR la bobina se energiza', () => {
  const s = simulate(arranqueDirecto(), { pressed: new Set(['star']) });
  assert.equal(s.stable, true);
  assert.equal(s.energized.has('KM1'), true);
  assert.equal(s.loads.has('bobina'), true);
  assert.equal(s.stable, true);
});

test('arranque directo: al soltar STAR queda enclavado por el auxiliar', () => {
  const pulsado = simulate(arranqueDirecto(), { pressed: new Set(['star']) });
  assert.equal(pulsado.energized.has('KM1'), true);

  const soltado = simulate(arranqueDirecto(), { initialEnergized: pulsado.energized });
  assert.equal(soltado.stable, true);
  assert.equal(soltado.energized.has('KM1'), true, 'el contacto auxiliar lo mantiene');
  assert.equal(soltado.loads.has('bobina'), true);
});

test('arranque directo: PARO corta el enclavamiento y no vuelve', () => {
  const enclavado = simulate(arranqueDirecto(), {
    pressed: new Set(['star']),
  });
  const parado = simulate(arranqueDirecto(), {
    pressed: new Set(['paro']),
    initialEnergized: enclavado.energized,
  });
  assert.equal(parado.energized.has('KM1'), false);
  assert.equal(parado.loads.has('bobina'), false);

  // soltar PARO no lo vuelve a energizar: el pulsador de marcha está suelto
  const despues = simulate(arranqueDirecto(), { initialEnergized: parado.energized });
  assert.equal(despues.energized.has('KM1'), false);
});

test('sin camino al neutro la bobina no se energiza', () => {
  const circuit: Circuit = {
    supply: [FASE, NEUTRO],
    devices: [
      { id: 'paro', kind: 'buttonNC', a: FASE, b: 2, part: 'PARO' },
      { id: 'bobina', kind: 'coil', a: 3, b: NEUTRO, part: 'KM1' },
    ],
  };
  const s = simulate(circuit);
  assert.equal(s.energized.size, 0);
});

test('el fusible y el térmico conducen sin condición', () => {
  const circuit: Circuit = {
    supply: [FASE, NEUTRO],
    devices: [
      { id: 'fusible', kind: 'fuse', a: FASE, b: 2, part: 'F1' },
      { id: 'rele', kind: 'thermal', a: 2, b: 3, part: 'F2' },
      { id: 'lamp', kind: 'lamp', a: 3, b: NEUTRO, part: 'H1' },
    ],
  };
  const s = simulate(circuit);
  assert.equal(s.loads.has('lamp'), true);
  assert.equal(s.energized.size, 0, 'una lámpara no energiza ningún aparato');
});

test('motor como carga: se alimenta si sus bornes llegan a fase y neutro', () => {
  const circuit: Circuit = {
    supply: [FASE, NEUTRO],
    devices: [
      { id: 'guardamotor', kind: 'thermal', a: FASE, b: 2, part: 'F1' },
      { id: 'motor', kind: 'motor', a: 2, b: NEUTRO, part: 'M1' },
    ],
  };
  assert.equal(simulate(circuit).loads.has('motor'), true);
});

test('variantes de motor (CC y monofásico) se alimentan igual que el trifásico', () => {
  for (const code of [1006, 1007]) {
    const circuit: Circuit = { supply: [FASE, NEUTRO], devices: [{ id: `m${code}`, kind: 'motor', a: FASE, b: NEUTRO, part: `M${code}` }] };
    assert.equal(simulate(circuit).loads.has(`m${code}`), true, `motor ${code}`);
  }
});

test('motores trifásicos y de dos velocidades se alimentan entre fase y neutro', () => {
  for (const code of [1000, 1001, 1002, 1003, 1004, 1005, 1010]) {
    const circuit: Circuit = { supply: [FASE, NEUTRO], devices: [{ id: `m${code}`, kind: 'motor', a: FASE, b: NEUTRO, part: `M${code}` }] };
    assert.equal(simulate(circuit).loads.has(`m${code}`), true, `motor ${code}`);
  }
});

test('temporizador a la conexión: el contacto cierra tras el retardo', () => {
  const circuit: Circuit = {
    supply: [FASE, NEUTRO],
    devices: [
      { id: 'coil', kind: 'coil', a: FASE, b: NEUTRO, part: 'T1' },
      { id: 'timed', kind: 'contactNO', a: FASE, b: 3, part: 'T1', timer: 'on', timerNC: false },
      { id: 'lamp', kind: 'lamp', a: 3, b: NEUTRO, part: 'H1' },
    ],
  };
  assert.equal(simulate(circuit).loads.has('lamp'), false);
  const ready = simulate(circuit, { timers: new Map([['T1', { onReady: true, offReady: false }]]) });
  assert.equal(ready.loads.has('lamp'), true);
});

test('temporizador a la conexión NC: se abre tras el retardo', () => {
  const circuit: Circuit = {
    supply: [FASE, NEUTRO],
    devices: [
      { id: 'coil', kind: 'coil', a: FASE, b: NEUTRO, part: 'T1' },
      { id: 'timed', kind: 'contactNC', a: FASE, b: 3, part: 'T1', timer: 'on', timerNC: true },
      { id: 'lamp', kind: 'lamp', a: 3, b: NEUTRO, part: 'H1' },
    ],
  };
  assert.equal(simulate(circuit).loads.has('lamp'), true, 'NC conduce antes del retardo');
  const ready = simulate(circuit, { timers: new Map([['T1', { onReady: true, offReady: false }]]) });
  assert.equal(ready.loads.has('lamp'), false, 'NC se abre tras el retardo');
});

test('bobina biestable mantiene el estado sin entrada', () => {
  const circuit: Circuit = {
    supply: [FASE, NEUTRO],
    devices: [
      { id: 'btn', kind: 'buttonNO', a: FASE, b: 2, part: 'S1' },
      { id: 'bob', kind: 'coil', a: 2, b: NEUTRO, part: 'K1', latching: true },
    ],
  };
  const on = simulate(circuit, { pressed: new Set(['btn']) });
  assert.equal(on.energized.has('K1'), true);

  const off = simulate(circuit, { latched: on.energized });
  assert.equal(off.energized.has('K1'), true, 'la biestable no olvida');

  // Un reset explícito la desenergiza.
  const reset = simulate(circuit, { latched: on.energized, reset: new Set(['K1']) });
  assert.equal(reset.energized.has('K1'), false);
});

test('detecta la oscilación en vez de colgarse', () => {
  // Un contacto NC del propio aparato en serie con su bobina: si se energiza,
  // abre el contacto, se desenergiza, cierra... Un lazo mal puesto.
  const circuit: Circuit = {
    supply: [FASE, NEUTRO],
    devices: [
      { id: 'nc', kind: 'contactNC', a: FASE, b: 2, part: 'K9' },
      { id: 'bobina', kind: 'coil', a: 2, b: NEUTRO, part: 'K9' },
    ],
  };
  const s = simulate(circuit, { maxIterations: 20 });
  assert.equal(s.stable, false, 'un lazo inestable no puede reportarse estable');
  assert.ok(s.iterations <= 20);
});

test('conmutado de tres bornes: conduce el tiro de su posición, nunca los dos', () => {
  // Es lo que arma `circuit.ts` para un aparato de bornes 11/12/14: dos tiros
  // que comparten el común, el 12 NC y el 14 NA.
  const circuit: Circuit = {
    supply: [FASE, NEUTRO],
    devices: [
      { id: 's1:12', kind: 'buttonNC', a: FASE, b: 2, part: 'S1' },
      { id: 's1:14', kind: 'buttonNO', a: FASE, b: 3, part: 'S1' },
      { id: 'h1', kind: 'lamp', a: 2, b: NEUTRO, part: 'H1' },
      { id: 'h2', kind: 'lamp', a: 3, b: NEUTRO, part: 'H2' },
    ],
  };

  const reposo = simulate(circuit);
  assert.equal(reposo.closed.has('s1:12'), true, 'en reposo conduce el 12');
  assert.equal(reposo.closed.has('s1:14'), false, 'el 14 todavía no');
  assert.equal(reposo.loads.has('h1'), true);
  assert.equal(reposo.loads.has('h2'), false);

  const accionado = simulate(circuit, { pressed: new Set(['s1:12', 's1:14']) });
  assert.equal(accionado.closed.has('s1:12'), false, 'accionar abre el 12');
  assert.equal(accionado.closed.has('s1:14'), true, 'y conduce el 14');
  assert.equal(accionado.loads.has('h1'), false);
  assert.equal(accionado.loads.has('h2'), true);
});

test('conmutado de tres bornes por bobina: el 14 conduce con el aparato energizado', () => {
  const circuit: Circuit = {
    supply: [FASE, NEUTRO],
    devices: [
      { id: 'btn', kind: 'buttonNO', a: FASE, b: 4, part: 'S1' },
      { id: 'coil', kind: 'coil', a: 4, b: NEUTRO, part: 'K1' },
      { id: 'k1:12', kind: 'contactNC', a: FASE, b: 2, part: 'K1' },
      { id: 'k1:14', kind: 'contactNO', a: FASE, b: 3, part: 'K1' },
      { id: 'h12', kind: 'lamp', a: 2, b: NEUTRO, part: 'H12' },
      { id: 'h14', kind: 'lamp', a: 3, b: NEUTRO, part: 'H14' },
    ],
  };

  const reposo = simulate(circuit);
  assert.equal(reposo.loads.has('h12'), true, 'sin bobina energizada conduce el 12');
  assert.equal(reposo.loads.has('h14'), false);

  const energizado = simulate(circuit, { pressed: new Set(['btn']) });
  assert.equal(energizado.energized.has('K1'), true);
  assert.equal(energizado.loads.has('h12'), false, 'con la bobina energizada el 12 se abre');
  assert.equal(energizado.loads.has('h14'), true, 'y conduce el 14');
});

test('inversión de giro: dos bobinas enclavadas no pueden estar activas a la vez', () => {
  // KM1 y KM2 con contacto NC cruzado: la rama de cada uno pasa por el NC del otro.
  const circuit: Circuit = {
    supply: [FASE, NEUTRO],
    devices: [
      { id: 'paro', kind: 'buttonNC', a: FASE, b: 2, part: 'PARO' },
      { id: 'giro1', kind: 'buttonNO', a: 2, b: 3, part: 'S1' },
      { id: 'giro2', kind: 'buttonNO', a: 2, b: 4, part: 'S2' },
      { id: 'aux1', kind: 'contactNO', a: 2, b: 3, part: 'KM1' },
      { id: 'aux2', kind: 'contactNO', a: 2, b: 4, part: 'KM2' },
      { id: 'encl1', kind: 'contactNC', a: 3, b: 5, part: 'KM2' },
      { id: 'encl2', kind: 'contactNC', a: 4, b: 6, part: 'KM1' },
      { id: 'bobina1', kind: 'coil', a: 5, b: NEUTRO, part: 'KM1' },
      { id: 'bobina2', kind: 'coil', a: 6, b: NEUTRO, part: 'KM2' },
    ],
  };

  const km1 = simulate(circuit, { pressed: new Set(['giro1']) });
  assert.equal(km1.energized.has('KM1'), true);
  assert.equal(km1.energized.has('KM2'), false);

  // con KM1 enclavado, apretar el otro sentido no lo activa
  const cruzado = simulate(circuit, { pressed: new Set(['giro2']), initialEnergized: km1.energized });
  assert.equal(cruzado.energized.has('KM1'), true);
  assert.equal(cruzado.energized.has('KM2'), false, 'el NC cruzado impide ambos sentidos');
});

test('registro compartido externo: una bobina energizada afuera cierra el contacto local del mismo designador', () => {
  // Solo hay un contacto NA y una lámpara: sin bobina local, la lámpara no enciende.
  // Si el mismo designador está energizado en otro documento (registro compartido),
  // el contacto cierra y la lámpara enciende, pero no se "inventa" energía local.
  const circuit: Circuit = {
    supply: [FASE, NEUTRO],
    devices: [
      { id: 'k1', kind: 'contactNO', a: FASE, b: 2, part: 'K1' },
      { id: 'h1', kind: 'lamp', a: 2, b: NEUTRO, part: 'H1' },
    ],
  };

  const sinExterno = simulate(circuit);
  assert.equal(sinExterno.loads.has('h1'), false);
  assert.equal(sinExterno.energized.has('K1'), false);

  const conExterno = simulate(circuit, { externalEnergized: new Set(['K1']) });
  assert.equal(conExterno.loads.has('h1'), true, 'el contacto cierra por el registro compartido');
  assert.equal(conExterno.energized.has('K1'), false, 'la bobina no está energizada en este circuito');

  // Un designador distinto no cruza el vínculo.
  const otroNombre = simulate(circuit, { externalEnergized: new Set(['K_OTRO']) });
  assert.equal(otroNombre.loads.has('h1'), false);
});
