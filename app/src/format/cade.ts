/**
 * Parser del formato CADe_SIMU (.cade / .cad).
 *
 * El archivo es texto plano. Los registros empiezan con `*<id>*<codigo>#`, pero
 * ese patrón también aparece en la cola de la geometría de un componente
 * (`...*4*5#`) y dentro de bloques de texto libre. Anclar a segmentos no alcanza
 * porque una etiqueta de texto (código 8) termina pegada al registro siguiente.
 *
 * Discriminante real: la longitud del registro, no el id. Los ids de CADe no
 * son únicos ni están ordenados: `inversion-giro-cej.cade` repite 50, 62, 88,
 * 127 y 154, y además escribe un 154 después del 194. Los falsos positivos de
 * la cola de una geometría duran 5-7 caracteres; un registro real ocupa decenas.
 *
 * La serialización concatena los raw tal cual: lossless por construcción.
 */

export const MAGIC = 'CADe_SIMU';

const CANDIDATE = /\*(\d+)\*(\d+)#/g;

export interface CadeRecord {
  index: number;
  id: number;
  code: number;
  /** offset absoluto del inicio del registro dentro del texto completo */
  at: number;
  /** texto original exacto del registro */
  raw: string;
  /** segmentos del registro separados por '#' */
  fields: string[];
  /** primer segmento posterior al id/código (designador, o vacío) */
  designator: string;
}

export interface CadeDocument {
  hasMagic: boolean;
  /** texto entre el magic y el primer registro */
  prefix: string;
  records: CadeRecord[];
}

interface Candidate {
  at: number;
  id: number;
  code: number;
}

/**
 * Heurística barata para aceptar un archivo sin mirar su extensión: alcanza con
 * el magic o un candidato de registro. No reemplaza al parser (que después
 * decide si el documento es válido), pero evita abrir un binario cualquiera.
 */
export function isCadeDocument(text: string): boolean {
  if (text.startsWith(MAGIC)) return true;
  // Regex local y sin `g`: usar `CANDIDATE` dejaría su `lastIndex` tocado y
  // `parse` depende de que arranque en cero.
  return /\*\d+\*\d+#/.test(text);
}

export function parse(text: string): CadeDocument {
  const hasMagic = text.startsWith(MAGIC);
  const body = hasMagic ? text.slice(MAGIC.length) : text;

  const candidates: Candidate[] = [];
  // Posiciones de '#' precomputadas una sola vez. Antes se copiaba el resto del
  // documento por cada candidato para contarlas, y eso hacía el parseo
  // cuadrático (medido: 87 ms con 4000 registros, 343 ms con 8000).
  const hashes: number[] = [];
  for (let h = body.indexOf('#'); h !== -1; h = body.indexOf('#', h + 1)) hashes.push(h);
  let nextHash = 0;

  for (const m of body.matchAll(CANDIDATE)) {
    const at = m.index!;
    // Los candidatos llegan en orden creciente, así que el puntero solo avanza.
    while (nextHash < hashes.length && hashes[nextHash] < at) nextHash++;
    // Un registro real tiene, como mínimo, cabecera + designador + geometría:
    // al menos dos '#'. El final de una geometría puede imitar `*id*codigo#`
    // (`...*0*15*16#`) y quedarse con un solo '#' hasta el final del texto; sin
    // este filtro, en un documento corto se toma como un registro aparte.
    if (hashes.length - nextHash < 2) continue;
    candidates.push({ at, id: Number(m[1]), code: Number(m[2]) });
  }

  // La cola de una geometría puede imitar una cabecera (`...*6*5#`, `...*0*15#`).
  // Esos falsos positivos duran 5-7 caracteres; un registro real, aunque sea
  // mínimo, ocupa decenas. Se mantiene todo candidato largo del id, sin
  // deduplicar: CADe emite ids repetidos para componentes distintos
  // (`inversion-giro-cej.cade`: 50, 62, 88, 127 y 154).
  const scored = candidates.map((c, i) => ({
    ...c,
    span: (candidates[i + 1]?.at ?? body.length) - c.at,
  }));
  const real = scored.filter((c) => c.code !== 0 && c.code !== 5);
  const maxSpan = new Map<number, number>();
  for (const c of real) maxSpan.set(c.id, Math.max(maxSpan.get(c.id) ?? 0, c.span));
  const MIN_REAL_SPAN = 20;
  const unique = real.filter(
    (c) => c.span >= MIN_REAL_SPAN && c.span >= (maxSpan.get(c.id) ?? 0) / 2,
  );

  // Invariante verificada en las muestras: el primer registro empieza
  // exactamente donde termina el magic. Anclarlo evita que un `...*0*0#` de la
  // geometría empate en longitud con la cadena real y se lleve el primer lugar.
  const anchored = unique.find((c) => c.at === 0);
  const pool = anchored ? unique.filter((c) => c.at > 0 && c.id >= anchored.id) : unique;
  const starts = anchored ? [anchored, ...pool] : pool;
  const prefix = body.slice(0, starts[0]?.at ?? body.length);

  const records: CadeRecord[] = starts.map((s, i) => {
    const end = starts[i + 1]?.at ?? body.length;
    const raw = body.slice(s.at, end);
    const fields = raw.split('#');
    return {
      index: i,
      id: s.id,
      code: s.code,
      at: s.at,
      raw,
      fields,
      designator: fields[1] ?? '',
    };
  });

  return { hasMagic, prefix, records };
}

export function serialize(doc: CadeDocument): string {
  return (doc.hasMagic ? MAGIC : '') + doc.prefix + doc.records.map((r) => r.raw).join('');
}

export interface CodeStat {
  code: number;
  count: number;
  designators: string[];
  layouts: number[];
}

/** Inventario de códigos con designadores asociados (evidencia empírica). */
export function codeInventory(doc: CadeDocument): CodeStat[] {
  const byCode = new Map<number, CodeStat>();
  for (const rec of doc.records) {
    const stat = byCode.get(rec.code) ?? { code: rec.code, count: 0, designators: [], layouts: [] };
    stat.count += 1;
    const span = rec.fields.length;
    if (!stat.layouts.includes(span)) stat.layouts.push(span);
    if (rec.designator && !stat.designators.includes(rec.designator)) {
      stat.designators.push(rec.designator);
    }
    byCode.set(rec.code, stat);
  }
  return [...byCode.values()].sort((a, b) => b.count - a.count || a.code - b.code);
}
