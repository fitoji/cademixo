import type { CircuitSnapshot, SimulationResult } from '../engine/index.ts';
import { LAMP_COLORS, apparatusKey, type Project } from '../model/project.ts';
import { isChangeover, specOf } from '../model/component-spec.ts';
import type { CircuitButtonRow, CircuitLampRow } from './CircuitControlsPanel.tsx';
import { controlLampOn, detectCircuitControls } from './circuit-controls.ts';
import { controlStateText, pinnedLabel } from './pinned-controls.ts';

/** Registros cuyo aparato quedó energizado: bobina, lámpara o motor. */
export function liveRecordsOf(simulation: SimulationResult | null, project: Project | null): Set<number> {
  const out = new Set<number>();
  if (!simulation || !project) return out;
  const loaded = new Set<number>();
  for (const id of simulation.loads) loaded.add(Number(id.split(':')[0]));
  for (const rec of project.records) {
    if (rec.kind !== 'component') continue;
    if (simulation.energized.includes(apparatusKey(rec)) || loaded.has(rec.id)) out.add(rec.id);
  }
  return out;
}

/** Sentido de giro por motor, leído de la topología trifásica (no del contactor). */
export function motorDirectionsOf(simulation: SimulationResult | null): Map<number, 1 | -1> {
  return simulation
    ? new Map<number, 1 | -1>(simulation.motorDirections.map((d) => [d.recordId, d.direction] as [number, 1 | -1]))
    : new Map<number, 1 | -1>();
}

/**
 * Mandos detectados del dibujo comprometido: se recalculan al cambiar el
 * documento o la hoja, sin lista guardada. Las lámparas leen el mismo conjunto
 * de aparatos energizados que pinta el lienzo.
 */
export function detectedControlsOf(input: {
  project: Project | null;
  sheet: number;
  pressedRecords: readonly number[];
  running: boolean;
  positions: Readonly<Record<string, number>>;
  live: ReadonlySet<number>;
}): { buttons: CircuitButtonRow[]; lamps: CircuitLampRow[] } {
  const { project, sheet, pressedRecords, running, positions, live } = input;
  const empty: { buttons: CircuitButtonRow[]; lamps: CircuitLampRow[] } = { buttons: [], lamps: [] };
  if (!project) return empty;
  const records = project.records;
  const found = detectCircuitControls(records, sheet);
  const pressed = new Set(pressedRecords);
  return {
    buttons: found.buttons.map((rec) => {
      const estado = controlStateText(rec, { running, pressed, positions });
      return {
        id: rec.id,
        label: pinnedLabel(records, rec),
        state: estado,
        on: controlLampOn(estado),
        usable: running,
      };
    }),
    lamps: found.lamps.map((rec) => ({
      id: rec.id,
      label: pinnedLabel(records, rec),
      lit: live.has(rec.id),
      color: rec.lampColor === null ? null : LAMP_COLORS[rec.lampColor],
    })),
  };
}

/**
 * Contactos cerrados en este estado: la hoja se dibuja apoyada.
 *
 * El solver informa los dispositivos que conducen, pero un contacto auxiliar
 * no está entre ellos: su estado lo manda el aparato del mismo designador.
 * Por eso además se miran los contactos NA (7000/2001) de un aparato
 * energizado y se abren los NC (7001) del mismo aparato.
 *
 * El conmutador (8018) es el caso aparte: de sus dos salidas sólo una
 * conduce, y "apoyada" es la de la posición de reposo. El lienzo rota las dos
 * cuchillas al revés, así que hay que decirle cuál está apoyada.
 */
export function closedContactsOf(
  simulation: SimulationResult | null,
  project: Project | null,
  positions: Readonly<Record<string, number>>,
  snapshot: CircuitSnapshot | null,
): Set<number> {
  const out = new Set<number>();
  if (!simulation || !project) return out;
  const byId = new Map(project.records.map((r) => [r.id, r]));
  // Conmutados de tres bornes: tienen dos tiros (0-1 en reposo, 0-2 al
  // accionar) y el símbolo está dibujado en una de las dos poses, así que el
  // registro cuenta con el tiro que le toca según su polaridad: para un
  // aparato de reposo abierto (8003) la pose activa es el 0-2, y para uno de
  // reposo cerrado (8015) es el 0-1. Sin esto el símbolo se dibujaría al
  // revés en uno de los dos casos.
  const twoThrow = new Set<number>();
  for (const device of snapshot ? snapshot.devices : []) {
    if (device.id.endsWith(':0-2')) twoThrow.add(Number(device.id.split(':')[0]));
  }
  for (const id of simulation.closed) {
    const [head, pair] = id.split(':');
    const recordId = Number(head);
    const rec = byId.get(recordId);
    if (rec && isChangeover(rec.code)) {
      if ((positions[String(recordId)] ?? 0) === 0) out.add(recordId);
      continue;
    }
    if (rec && twoThrow.has(recordId)) {
      const wants = specOf(rec.code).rest === 'closed' ? '0-1' : '0-2';
      if (pair !== wants) continue;
    }
    out.add(recordId);
  }
  for (const rec of project.records) {
    if (rec.kind !== 'component') continue;
    if (rec.code !== 7000 && rec.code !== 7001 && rec.code !== 2001) continue;
    const live = simulation.energized.includes(apparatusKey(rec));
    if (rec.code === 7001) {
      if (!live) out.add(rec.id);
      else out.delete(rec.id);
    } else if (live) {
      out.add(rec.id);
    }
  }
  return out;
}
