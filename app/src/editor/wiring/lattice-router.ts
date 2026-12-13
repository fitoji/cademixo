/**
 * Router ortogonal sobre la rejilla del editor (prototipo).
 *
 * Todos los bornes y vértices legales del dibujo viven en una rejilla entera
 * (paso `grid`). Buscar sobre ESA rejilla en vez de en coordenadas continuas
 * evita por construcción los carriles a 0,4 de un borne y los microcodos, y
 * permite un A* con matrices tipadas cuyo coste depende del tamaño de la
 * ventana, no de cuántos obstáculos haya en la hoja.
 *
 * - Estado del A*: (nodo, dirección). Coste = longitud + λ·codos.
 * - Heurística: Manhattan + λ·(mínimo de codos que aún faltan): admisible.
 * - Ventana: bbox de los extremos ± margen; se ensancha sólo si hace falta y
 *   una ruta hallada se acepta únicamente si ningún trayecto que salga de la
 *   ventana podría ser más barato (cota de optimalidad).
 * - Bornes/uniones ajenos: nodo bloqueado. Cables de otra red: una arista
 *   colineal con ellos está prohibida; un cruce perpendicular sólo se permite en
 *   línea recta (nunca girar encima de un cable ajeno: crearía una T).
 */

import type { Point } from '../pins.ts';
import { normalizeOrthogonal, pathLength } from './geometry.ts';
import type { Box, LineObstacle, RouteResult } from './router.ts';

const EPS = 1e-6;
const DX = [1, 0, -1, 0] as const;
const DY = [0, 1, 0, -1] as const;
const PREF_EPS = 1e-4; // desempate por trazado previo: < menor diferencia de coste (1)

export interface LatticeRequest {
  from: Point;
  to: Point;
  grid: number;
  /** Cajas cuyo INTERIOR no se puede atravesar (el borde sí). */
  boxes: readonly Box[];
  /** Puntos ajenos (bornes, uniones): su nodo queda bloqueado. */
  blockPoints: readonly Point[];
  /** Cables de otras redes. */
  avoid: readonly LineObstacle[];
  preferred?: readonly Point[];
  bendPenalty?: number;
  /** Margen máximo de la ventana, en unidades de dibujo. */
  maxMargin?: number;
}

export interface LatticeResult extends RouteResult {
  /** `true` si los extremos no están en la rejilla: el llamador debe usar otro router. */
  offLattice?: boolean;
}

const onLattice = (v: number, g: number): boolean => Math.abs(v / g - Math.round(v / g)) < 1e-6;

class Heap {
  keys = new Float64Array(1024);
  seqs = new Int32Array(1024);
  items = new Int32Array(1024);
  size = 0;
  private grow(): void {
    const n = this.keys.length * 2;
    const k = new Float64Array(n);
    const s = new Int32Array(n);
    const it = new Int32Array(n);
    k.set(this.keys);
    s.set(this.seqs);
    it.set(this.items);
    this.keys = k;
    this.seqs = s;
    this.items = it;
  }
  private less(i: number, j: number): boolean {
    return this.keys[i]! < this.keys[j]! || (this.keys[i] === this.keys[j] && this.seqs[i]! < this.seqs[j]!);
  }
  private swap(i: number, j: number): void {
    const k = this.keys[i]!;
    const s = this.seqs[i]!;
    const it = this.items[i]!;
    this.keys[i] = this.keys[j]!;
    this.seqs[i] = this.seqs[j]!;
    this.items[i] = this.items[j]!;
    this.keys[j] = k;
    this.seqs[j] = s;
    this.items[j] = it;
  }
  push(key: number, seq: number, item: number): void {
    if (this.size === this.keys.length) this.grow();
    let i = this.size++;
    this.keys[i] = key;
    this.seqs[i] = seq;
    this.items[i] = item;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(i, p)) break;
      this.swap(i, p);
      i = p;
    }
  }
  /** Quita la raíz y devuelve su ítem. */
  pop(): number {
    const top = this.items[0]!;
    this.size--;
    if (this.size > 0) {
      this.keys[0] = this.keys[this.size]!;
      this.seqs[0] = this.seqs[this.size]!;
      this.items[0] = this.items[this.size]!;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < this.size && this.less(l, m)) m = l;
        if (r < this.size && this.less(r, m)) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
}

/** Mínimo de codos que aún faltan desde la dirección `d` hasta el destino. */
function minBends(d: number, dx: number, dy: number): number {
  if (dx === 0 && dy === 0) return 0;
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  const towardX = d === 0 ? sx > 0 : d === 2 ? sx < 0 : false;
  const awayX = d === 0 ? sx < 0 : d === 2 ? sx > 0 : false;
  const towardY = d === 1 ? sy > 0 : d === 3 ? sy < 0 : false;
  const awayY = d === 1 ? sy < 0 : d === 3 ? sy > 0 : false;
  const horizontal = d === 0 || d === 2;
  if (dy === 0) {
    if (horizontal) return towardX ? 0 : 2;
    return 1;
  }
  if (dx === 0) {
    if (!horizontal) return towardY ? 0 : 2;
    return 1;
  }
  // ambos ejes pendientes
  if (towardX || towardY) return 1;
  if (awayX || awayY) return 2;
  return 1;
}

export function routeLattice(req: LatticeRequest): LatticeResult {
  const g = req.grid;
  const bendPenalty = req.bendPenalty ?? 20;
  const { from, to } = req;
  const fail = (explored: number, off = false): LatticeResult => ({
    waypoints: [],
    length: 0,
    bends: 0,
    explored,
    found: false,
    ...(off ? { offLattice: true } : {}),
  });
  if (![from.x, from.y, to.x, to.y].every((v) => onLattice(v, g))) return fail(0, true);
  const sx = Math.round(from.x / g);
  const sy = Math.round(from.y / g);
  const tx = Math.round(to.x / g);
  const ty = Math.round(to.y / g);
  if (sx === tx && sy === ty) return { waypoints: [{ ...from }], length: 0, bends: 0, explored: 0, found: true };

  // Un obstáculo con un extremo ESTRICTAMENTE adentro no bloquea (regla histórica).
  const strictIn = (b: Box, p: Point): boolean =>
    p.x > b.minX + EPS && p.x < b.maxX - EPS && p.y > b.minY + EPS && p.y < b.maxY - EPS;
  const boxes = req.boxes.filter((b) => !strictIn(b, from) && !strictIn(b, to));

  const manhattanUnits = (Math.abs(tx - sx) + Math.abs(ty - sy)) * g;
  const maxMarginCells = Math.max(4, Math.ceil((req.maxMargin ?? 200) / g));
  let marginCells = 6;
  let explored = 0;
  for (;;) {
    const res = search(marginCells);
    explored += res.explored;
    if (res.found) {
      // Un trayecto que salga de la ventana mide al menos Manhattan + 2·margen.
      const lengthUnits = pathLength(res.waypoints);
      if (lengthUnits <= manhattanUnits + 2 * marginCells * g + EPS || marginCells >= maxMarginCells) {
        return { ...res, explored };
      }
    } else if (marginCells >= maxMarginCells) {
      return fail(explored);
    }
    marginCells = Math.min(maxMarginCells, marginCells * 3);
  }

  function search(m: number): LatticeResult {
    const ix0 = Math.min(sx, tx) - m;
    const iy0 = Math.min(sy, ty) - m;
    const ix1 = Math.max(sx, tx) + m;
    const iy1 = Math.max(sy, ty) + m;
    const W = ix1 - ix0 + 1;
    const H = iy1 - iy0 + 1;
    const N = W * H;
    const node = (ix: number, iy: number): number => (iy - iy0) * W + (ix - ix0);
    const nodeBlocked = new Uint8Array(N);
    const straightOnly = new Uint8Array(N);
    // arista horizontal i: (ix,iy)->(ix+1,iy); vertical i: (ix,iy)->(ix,iy+1)
    const hBlocked = new Uint8Array(N);
    const vBlocked = new Uint8Array(N);
    const hPref = new Uint8Array(N);
    const vPref = new Uint8Array(N);

    const wx0 = ix0 * g - g;
    const wx1 = ix1 * g + g;
    const wy0 = iy0 * g - g;
    const wy1 = iy1 * g + g;

    for (const b of boxes) {
      if (b.maxX < wx0 || b.minX > wx1 || b.maxY < wy0 || b.minY > wy1) continue;
      const iLo = Math.floor((b.minX + EPS) / g) + 1;
      const iHi = Math.ceil((b.maxX - EPS) / g) - 1;
      const jLo = Math.floor((b.minY + EPS) / g) + 1;
      const jHi = Math.ceil((b.maxY - EPS) / g) - 1;
      // nodos dentro de la caja, borde incluido: un vértice sobre el borde
      // le inventaría un borne al símbolo (lo rechaza la validación geométrica)
      const cLo = Math.ceil((b.minX - EPS) / g);
      const cHi = Math.floor((b.maxX + EPS) / g);
      const rLo = Math.ceil((b.minY - EPS) / g);
      const rHi = Math.floor((b.maxY + EPS) / g);
      for (let j = Math.max(rLo, iy0); j <= Math.min(rHi, iy1); j++) {
        for (let i = Math.max(cLo, ix0); i <= Math.min(cHi, ix1); i++) nodeBlocked[node(i, j)] = 1;
      }
      // aristas horizontales que atraviesan el interior (fila estrictamente adentro)
      for (let j = Math.max(jLo, iy0); j <= Math.min(jHi, iy1); j++) {
        for (let i = Math.max(iLo - 1, ix0); i <= Math.min(iHi, ix1 - 1); i++) hBlocked[node(i, j)] = 1;
      }
      // aristas verticales (columna estrictamente adentro)
      for (let i = Math.max(iLo, ix0); i <= Math.min(iHi, ix1); i++) {
        for (let j = Math.max(jLo - 1, iy0); j <= Math.min(jHi, iy1 - 1); j++) vBlocked[node(i, j)] = 1;
      }
    }

    const startNode = node(sx, sy);
    const goalNode = node(tx, ty);

    for (const p of req.blockPoints) {
      if (p.x < wx0 || p.x > wx1 || p.y < wy0 || p.y > wy1) continue;
      const i = Math.round(p.x / g);
      const j = Math.round(p.y / g);
      if (Math.abs(p.x - i * g) >= 0.5 || Math.abs(p.y - j * g) >= 0.5) continue;
      if (i < ix0 || i > ix1 || j < iy0 || j > iy1) continue;
      nodeBlocked[node(i, j)] = 1;
    }

    for (const a of req.avoid) {
      const vertical = Math.abs(a.x1 - a.x2) < EPS;
      const horizontal = Math.abs(a.y1 - a.y2) < EPS;
      if (!vertical && !horizontal) continue;
      if (vertical) {
        if (!onLattice(a.x1, g)) continue;
        const i = Math.round(a.x1 / g);
        if (i < ix0 || i > ix1) continue;
        const lo = Math.min(a.y1, a.y2);
        const hi = Math.max(a.y1, a.y2);
        const jStart = Math.max(iy0, Math.floor(lo / g + EPS));
        const jEnd = Math.min(iy1, Math.ceil(hi / g - EPS));
        for (let j = jStart; j <= jEnd; j++) {
          const y = j * g;
          if (y > lo + EPS && y < hi - EPS) straightOnly[node(i, j)] = 1;
          else if (Math.abs(y - lo) < EPS || Math.abs(y - hi) < EPS) nodeBlocked[node(i, j)] = 1;
          // arista (j -> j+1) solapa si comparte longitud
          if (j < iy1) {
            const overlap = Math.min(hi, (j + 1) * g) - Math.max(lo, j * g);
            if (overlap > EPS) vBlocked[node(i, j)] = 1;
          }
        }
      } else {
        if (!onLattice(a.y1, g)) continue;
        const j = Math.round(a.y1 / g);
        if (j < iy0 || j > iy1) continue;
        const lo = Math.min(a.x1, a.x2);
        const hi = Math.max(a.x1, a.x2);
        const iStart = Math.max(ix0, Math.floor(lo / g + EPS));
        const iEnd = Math.min(ix1, Math.ceil(hi / g - EPS));
        for (let i = iStart; i <= iEnd; i++) {
          const x = i * g;
          if (x > lo + EPS && x < hi - EPS) straightOnly[node(i, j)] = 1;
          else if (Math.abs(x - lo) < EPS || Math.abs(x - hi) < EPS) nodeBlocked[node(i, j)] = 1;
          if (i < ix1) {
            const overlap = Math.min(hi, (i + 1) * g) - Math.max(lo, i * g);
            if (overlap > EPS) hBlocked[node(i, j)] = 1;
          }
        }
      }
    }

    if (req.preferred && req.preferred.length > 1) {
      for (let k = 0; k + 1 < req.preferred.length; k++) {
        const a = req.preferred[k]!;
        const b = req.preferred[k + 1]!;
        if (Math.abs(a.x - b.x) < EPS && onLattice(a.x, g)) {
          const i = Math.round(a.x / g);
          if (i < ix0 || i > ix1) continue;
          const j0 = Math.round(Math.min(a.y, b.y) / g);
          const j1 = Math.round(Math.max(a.y, b.y) / g);
          for (let j = Math.max(j0, iy0); j < Math.min(j1, iy1); j++) vPref[node(i, j)] = 1;
        } else if (Math.abs(a.y - b.y) < EPS && onLattice(a.y, g)) {
          const j = Math.round(a.y / g);
          if (j < iy0 || j > iy1) continue;
          const i0 = Math.round(Math.min(a.x, b.x) / g);
          const i1 = Math.round(Math.max(a.x, b.x) / g);
          for (let i = Math.max(i0, ix0); i < Math.min(i1, ix1); i++) hPref[node(i, j)] = 1;
        }
      }
    }

    // Los extremos nunca quedan bloqueados por su propio entorno.
    nodeBlocked[startNode] = 0;
    nodeBlocked[goalNode] = 0;

    const S = N * 4;
    const gScore = new Float64Array(S).fill(Infinity);
    const parent = new Int32Array(S).fill(-1);
    const heap = new Heap();
    let seq = 0;
    let exploredLocal = 0;

    const hOf = (n: number, d: number): number => {
      const ix = (n % W) + ix0;
      const iy = Math.floor(n / W) + iy0;
      const dxs = tx - ix;
      const dys = ty - iy;
      return (Math.abs(dxs) + Math.abs(dys)) * g + bendPenalty * minBends(d, dxs, dys);
    };

    /** Coste y destino de dar un paso desde `n` en la dirección `d`; -1 si no se puede. */
    const step = (n: number, d: number): number => {
      const ix = (n % W) + ix0;
      const iy = Math.floor(n / W) + iy0;
      const nx = ix + DX[d]!;
      const ny = iy + DY[d]!;
      if (nx < ix0 || nx > ix1 || ny < iy0 || ny > iy1) return -1;
      const to2 = node(nx, ny);
      // arista bloqueada
      let edge: number;
      let pref: number;
      if (d === 0) {
        edge = hBlocked[n]!;
        pref = hPref[n]!;
      } else if (d === 2) {
        edge = hBlocked[to2]!;
        pref = hPref[to2]!;
      } else if (d === 1) {
        edge = vBlocked[n]!;
        pref = vPref[n]!;
      } else {
        edge = vBlocked[to2]!;
        pref = vPref[to2]!;
      }
      if (edge) return -1;
      if (nodeBlocked[to2]) return -1;
      return to2 * 8 + (pref ? 1 : 0); // codificado: nodo y bit de preferencia
    };

    // Primer paso desde el origen en las 4 direcciones, sin codo.
    for (let d = 0; d < 4; d++) {
      const r = step(startNode, d);
      if (r < 0) continue;
      const to2 = r >> 3;
      const pref = r & 1;
      const cost = g - (pref ? PREF_EPS : 0);
      const st = to2 * 4 + d;
      if (cost < gScore[st]!) {
        gScore[st] = cost;
        parent[st] = -2;
        heap.push(cost + hOf(to2, d), seq++, st);
      }
    }

    while (heap.size > 0) {
      const st = heap.pop();
      const n = st >> 2;
      const d = st & 3;
      const cur = gScore[st]!;
      exploredLocal++;
      // la clave puede ser vieja: se recalcula contra gScore
      if (n === goalNode) {
        // reconstruir
        const pts: Point[] = [];
        let at = st;
        while (at >= 0) {
          const nn = at >> 2;
          pts.push({ x: ((nn % W) + ix0) * g, y: (Math.floor(nn / W) + iy0) * g });
          at = parent[at]!;
        }
        pts.push({ ...from });
        pts.reverse();
        const waypoints = normalizeOrthogonal(pts);
        return {
          waypoints,
          length: pathLength(waypoints),
          bends: Math.max(0, waypoints.length - 2),
          explored: exploredLocal,
          found: true,
        };
      }
      // descartar entradas obsoletas
      // (guardamos sólo la mejor g por estado; una entrada vieja tiene f mayor y se expande de más una vez como mucho)
      for (const nd of [d, (d + 1) & 3, (d + 3) & 3]) {
        const bend = nd !== d;
        if (bend && straightOnly[n]) continue; // no girar sobre un cable ajeno
        const r = step(n, nd);
        if (r < 0) continue;
        const to2 = r >> 3;
        const pref = r & 1;
        const cost = cur + g + (bend ? bendPenalty : 0) - (pref ? PREF_EPS : 0);
        const ns = to2 * 4 + nd;
        if (cost < gScore[ns]! - 1e-12) {
          gScore[ns] = cost;
          parent[ns] = st;
          heap.push(cost + hOf(to2, nd), seq++, ns);
        }
      }
    }
    return fail(exploredLocal);
  }
}
