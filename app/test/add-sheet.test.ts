import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, serialize } from '../src/format/cade.ts';
import { blankDocument, cadeDate } from '../src/format/blank.ts';
import { buildProject, drawablesOf, roundTrips, type Project } from '../src/model/project.ts';
import { parseTitleBlock } from '../src/model/title-block.ts';
import { addComponent, appendSheet, createEditor, redo, undo } from '../src/editor/state.ts';
import { addSheetBlockReason, addSheetCandidate, addSheetMessage, titleBlockOfSheet } from '../src/editor/add-sheet.ts';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const fixture = (name: string): string => readFileSync(join(FIXTURES, name), 'latin1');
const FIXED = new Date(2026, 11, 3);
const ARRANQUE = fixture('arranque-paro-motor-3f.cad');
const MULTI = fixture('inversion-giro-cej.cade');
const SUFFIX = fixture('ej0def.cad');

/** Lo que no puede cambiar de un registro: id, código, tipo, hoja y bytes. */
function folded(project: Project): unknown[] {
  return project.records.map((r) => ({ id: r.id, code: r.code, kind: r.kind, sheet: r.sheet, raw: r.raw }));
}

/** Rangos y títulos tal como los ve el modelo. */
function sheetFingerprint(project: Project): unknown[] {
  return project.sheets.map((s) => ({
    index: s.index,
    start: s.startRecord,
    end: s.endRecord,
    title: s.titleBlock === null ? null : { id: s.titleBlock.id, raw: s.titleBlock.raw },
  }));
}

/** Un documento en blanco ya editado: el último registro deja de ser el título. */
function blankWithComponent(): string {
  const template = buildProject(parse(ARRANQUE)).records.find((r) => r.kind === 'component');
  assert.ok(template, 'el fixture tiene un componente para usar de plantilla');
  return addComponent(createEditor(blankDocument(FIXED)), template.raw, 120, 80).text;
}

/** La misma copia sin su bloque de título: hoja implícita. */
function withoutTitle(text: string): string {
  const project = buildProject(parse(text));
  const title = project.records.find((r) => r.code === 20000);
  assert.ok(title, 'el documento de origen tiene bloque de título');
  const at = text.indexOf(title.raw);
  assert.ok(at > 0, 'el título aparece una sola vez y no al principio');
  return text.slice(0, at) + text.slice(at + title.raw.length);
}

test('un documento en blanco gana una hoja al final', () => {
  const text = blankDocument(FIXED);
  const before = buildProject(parse(text));
  assert.equal(before.sheets.length, 1, 'el documento en blanco tiene una hoja');

  const result = addSheetCandidate(text, FIXED);
  assert.equal(result.ok, true, result.ok ? '' : result.message);
  if (!result.ok) return;

  const after = buildProject(parse(result.text));
  assert.equal(result.sheetIndex, 1, 'la hoja nueva es la última');
  assert.equal(result.titleId, before.records[0]!.id + 1, 'el id nuevo es el siguiente libre');
  assert.equal(after.sheets.length, 2, 'queda una hoja más');
  assert.equal(result.text, text + result.titleText, 'sólo se agregó el registro de título nuevo');
  assert.equal(result.text.slice(0, text.length), text, 'los bytes viejos no cambian');
  assert.deepEqual(folded(after).slice(0, before.records.length), folded(before), 'registros viejos intactos');

  const page = after.sheets[1]!;
  assert.equal(page.startRecord, before.records.length);
  assert.equal(page.endRecord, before.records.length + 1);
  assert.deepEqual(drawablesOf(after, page), [], 'la hoja nueva no hereda dibujos');
  assert.equal(page.titleBlock?.code, 20000);
  assert.equal(page.titleBlock?.id, result.titleId);
  assert.ok(titleBlockOfSheet(after, 1), 'el título de la hoja nueva se puede parsear');
  assert.equal(serialize(parse(result.text)), result.text, 'encode/decode devuelve los mismos bytes');
  assert.equal(roundTrips(result.text), true, 'el candidato vuelve a serializarse igual');
});

test('arranque-paro-motor-3f pasa de una hoja a dos sin tocar la primera', () => {
  const before = buildProject(parse(ARRANQUE));
  assert.equal(before.sheets.length, 1);
  assert.equal(before.records.at(-1)!.id, 51, 'el fixture termina en su bloque de título');

  const result = addSheetCandidate(ARRANQUE, FIXED);
  assert.equal(result.ok, true, result.ok ? '' : result.message);
  if (!result.ok) return;

  const after = buildProject(parse(result.text));
  assert.equal(after.sheets.length, 2);
  assert.equal(result.titleId, 52, 'el id nuevo sigue al máximo del archivo');
  assert.equal(result.text.slice(0, ARRANQUE.length), ARRANQUE, 'cada byte previo se conserva');
  assert.deepEqual(folded(after).slice(0, before.records.length), folded(before));
  assert.deepEqual(sheetFingerprint(after).slice(0, 1), sheetFingerprint(before), 'la hoja vieja conserva rango y título');
  assert.equal(
    drawablesOf(after, after.sheets[0]!).length,
    drawablesOf(before, before.sheets[0]!).length,
    'la hoja vieja conserva todos sus dibujos',
  );
  assert.deepEqual(drawablesOf(after, after.sheets[1]!), []);
  assert.ok(after.sheets[1]!.titleBlock!.raw.includes(cadeDate(FIXED)), 'el título nuevo lleva la fecha pedida');
  assert.equal(roundTrips(result.text), true);
});

test('inversion-giro-cej pasa de dos hojas a tres conservando ids repetidos', () => {
  const before = buildProject(parse(MULTI));
  assert.equal(before.sheets.length, 2);
  const ids = new Set(before.records.map((r) => r.id));
  assert.ok(before.records.length > ids.size, 'el fixture repite ids entre hojas');
  assert.notEqual(
    before.sheets[0]!.titleBlock!.raw,
    before.sheets[1]!.titleBlock!.raw,
    'las dos hojas viejas tienen layouts de título distintos',
  );

  const result = addSheetCandidate(MULTI, FIXED);
  assert.equal(result.ok, true, result.ok ? '' : result.message);
  if (!result.ok) return;

  const after = buildProject(parse(result.text));
  assert.equal(after.sheets.length, 3);
  assert.equal(result.titleId, 202);
  assert.equal(result.text.slice(0, MULTI.length), MULTI);
  assert.deepEqual(folded(after).slice(0, before.records.length), folded(before), 'ids repetidos, orden y hojas intactos');
  assert.deepEqual(sheetFingerprint(after).slice(0, 2), sheetFingerprint(before), 'rangos y títulos viejos iguales');
  assert.equal(titleBlockOfSheet(after, 0)!.raw, titleBlockOfSheet(before, 0)!.raw);
  assert.equal(titleBlockOfSheet(after, 1)!.raw, titleBlockOfSheet(before, 1)!.raw);
  assert.deepEqual(drawablesOf(after, after.sheets[2]!), []);
});

test('rechaza los documentos donde la hoja nueva se llevaría registros ajenos', () => {
  const cases: { name: string; text: string; reason: string }[] = [
    { name: 'ej0def.cad', text: SUFFIX, reason: 'title-not-terminal' },
    { name: 'marcha_motor.cad', text: fixture('marcha_motor.cad'), reason: 'title-not-terminal' },
    { name: 'inversion-giro-mini.cade', text: fixture('inversion-giro-mini.cade'), reason: 'title-not-terminal' },
    { name: 'documento en blanco ya editado', text: blankWithComponent(), reason: 'title-not-terminal' },
    { name: 'documento sin bloque de título', text: withoutTitle(SUFFIX), reason: 'no-title' },
  ];
  const titleless = buildProject(parse(withoutTitle(SUFFIX)));
  assert.ok(titleless.sheets.every((s) => s.titleBlock === null), 'la copia sin título no tiene ninguno');

  for (const item of cases) {
    const result = addSheetCandidate(item.text, FIXED);
    assert.equal(result.ok, false, `${item.name} no puede aceptarse`);
    if (result.ok) continue;
    assert.equal(result.reason, item.reason, item.name);
    assert.match(result.message, /^no se agregó la hoja: /, item.name);
    assert.equal('text' in result, false, `${item.name} no devuelve texto`);
  }
});

test('rechaza entrada vacía, sin cabecera o con id fuera del entero seguro', () => {
  const cases: { name: string; text: string; reason: string }[] = [
    { name: 'texto vacío', text: '', reason: 'empty' },
    { name: 'sólo la cabecera', text: 'CADe_SIMU', reason: 'empty' },
    { name: 'texto que no es CADe', text: 'no es un documento\ncon lineas', reason: 'no-magic' },
    {
      name: 'id en el límite seguro',
      text: ARRANQUE.replace('*51*20000#', `*${Number.MAX_SAFE_INTEGER}*20000#`),
      reason: 'unsafe-id',
    },
  ];
  assert.notEqual(cases[3]!.text, ARRANQUE, 'el caso del id cambia el texto de verdad');

  for (const item of cases) {
    const result = addSheetCandidate(item.text, FIXED);
    assert.equal(result.ok, false, `${item.name} no puede aceptarse`);
    if (result.ok) continue;
    assert.equal(result.reason, item.reason, item.name);
    assert.match(result.message, /^no se agregó la hoja: /, item.name);
  }
});

test('conserva Latin-1 y los fines de línea al agregar la hoja', () => {
  const cut = ARRANQUE.indexOf('*51*20000#');
  assert.ok(cut > 0, 'el título viejo está al final del fixture');
  const latin = '*46*8#Ñandú\r\nRótulo de prueba';
  const source = ARRANQUE.slice(0, cut) + latin + ARRANQUE.slice(cut);
  const before = buildProject(parse(source));
  assert.equal(before.records.length, 44, 'el registro Latin-1 se reconoce como propio');

  const result = addSheetCandidate(source, FIXED);
  assert.equal(result.ok, true, result.ok ? '' : result.message);
  if (!result.ok) return;

  assert.equal(result.text.slice(0, source.length), source, 'Latin-1 y CRLF sobreviven exactos');
  assert.ok(result.text.includes('Ñandú\r\nRótulo de prueba'));
  assert.equal(result.text.length, source.length + result.titleText.length);
  assert.deepEqual(folded(buildProject(parse(result.text))).slice(0, before.records.length), folded(before));
  assert.equal(serialize(parse(result.text)), result.text);
});

test('la hoja entra por una sola entrada de historial', () => {
  const state = createEditor(ARRANQUE);
  const result = addSheetCandidate(state.text, FIXED);
  assert.equal(result.ok, true);
  if (!result.ok) return;

  const edited = appendSheet(state, result);
  assert.equal(edited.text, result.text);
  assert.equal(edited.past.length, 1, 'un solo paso de undo');
  assert.equal(edited.dirty, true, 'agregar una hoja deja el documento sucio');
  assert.deepEqual(edited.selection, [], 'la hoja nueva arranca sin selección');

  const back = undo(edited);
  assert.equal(back.text, ARRANQUE, 'undo quita la hoja en una sola acción');
  assert.equal(buildProject(parse(back.text)).sheets.length, 1);

  const again = redo(back);
  assert.equal(again.text, result.text, 'redo restaura exactamente los mismos bytes');
  assert.equal(buildProject(parse(again.text)).sheets.length, 2);
});

test('acepta el id más grande que todavía es seguro', () => {
  const max = Number.MAX_SAFE_INTEGER;
  const casi = ARRANQUE.replace('*51*20000#', `*${max - 1}*20000#`);
  const result = addSheetCandidate(casi, FIXED);
  assert.equal(result.ok, true, result.ok ? '' : result.message);
  if (!result.ok) return;
  assert.equal(result.titleId, max, 'el id nuevo es el último entero seguro');
  assert.equal(result.text.slice(0, casi.length), casi);
  assert.equal(buildProject(parse(result.text)).sheets.length, 2);
});

test('dos hojas seguidas se apilan sin tocar las anteriores', () => {
  const first = addSheetCandidate(blankDocument(FIXED), FIXED);
  assert.equal(first.ok, true);
  if (!first.ok) return;
  const second = addSheetCandidate(first.text, FIXED);
  assert.equal(second.ok, true, second.ok ? '' : second.message);
  if (!second.ok) return;

  const project = buildProject(parse(second.text));
  assert.equal(project.sheets.length, 3);
  assert.equal(project.records.length, 3, 'cabecera + un título por hoja');
  assert.equal(second.text.slice(0, first.text.length), first.text, 'la primera hoja no cambia');
  assert.deepEqual(
    project.sheets.map((sheet) => drawablesOf(project, sheet).length),
    [0, 0, 0],
    'ninguna página hereda dibujos',
  );
});

test('ningún fixture del repo deja el candidato incoherente ni hace explotar', () => {
  const files = readdirSync(FIXTURES).filter((name) => name.endsWith('.cad') || name.endsWith('.cade'));
  assert.ok(files.length >= 15, `el repo tiene fixtures suficientes (${files.length})`);

  for (const name of files) {
    const text = readFileSync(join(FIXTURES, name), 'latin1');
    try {
      const result = addSheetCandidate(text, FIXED);
      const blocked = addSheetBlockReason(buildProject(parse(text)));
      if (blocked !== null) {
        assert.equal(result.ok, false, name);
        if (result.ok) continue;
        assert.equal(result.reason, blocked, `${name}: mismo motivo que la UI`);
      }
      if (!result.ok) continue;
      assert.equal(blocked, null, `${name}: si se acepta, la UI debe ofrecerlo`);
      assert.equal(result.text.slice(0, text.length), text, `${name}: bytes viejos intactos`);
      const before = buildProject(parse(text));
      const after = buildProject(parse(result.text));
      assert.equal(after.records.length, before.records.length + 1, name);
      assert.equal(after.sheets.length, before.sheets.length + 1, name);
      assert.deepEqual(drawablesOf(after, after.sheets.at(-1)!), [], `${name}: página nueva vacía`);
      assert.equal(serialize(parse(result.text)), result.text, name);
    } catch (error: unknown) {
      assert.fail(`${name}: ${String(error)}`);
    }
  }
});

test('el preflight barato coincide con el candidato y con sus rechazos', () => {
  const accept = [blankDocument(FIXED), ARRANQUE, MULTI];
  for (const text of accept) {
    assert.equal(addSheetBlockReason(buildProject(parse(text))), null);
  }
  const rejected: string[] = [
    SUFFIX,
    fixture('marcha_motor.cad'),
    fixture('inversion-giro-mini.cade'),
    blankWithComponent(),
    withoutTitle(SUFFIX),
    ARRANQUE.replace('*51*20000#', `*${Number.MAX_SAFE_INTEGER}*20000#`),
  ];
  for (const text of rejected) {
    const result = addSheetCandidate(text, FIXED);
    assert.equal(result.ok, false, 'el candidato rechaza');
    if (result.ok) continue;
    assert.equal(addSheetBlockReason(buildProject(parse(text))), result.reason, 'mismo motivo en los dos');
    assert.equal(addSheetMessage(result.reason), result.message, 'el mensaje de UI es el del candidato');
  }
});

test('el título de cada hoja sale de su propio rango, no del último trailer', () => {
  const project = buildProject(parse(MULTI));
  const first = titleBlockOfSheet(project, 0);
  const second = titleBlockOfSheet(project, 1);
  assert.ok(first, 'la primera hoja tiene título');
  assert.ok(second, 'la segunda hoja tiene título');
  assert.notEqual(first.raw, second.raw, 'cada hoja devuelve el suyo');
  assert.equal(second.raw, parseTitleBlock(MULTI)!.raw, 'el parseo del documento entero devuelve el último');

  const single = fixture('marcha_motor.cad');
  assert.equal(
    titleBlockOfSheet(buildProject(parse(single)), 0)!.raw,
    parseTitleBlock(single)!.raw,
    'el trailer dentro del rango de la única hoja se sigue leyendo',
  );

  assert.equal(titleBlockOfSheet(project, 2), null, 'una hoja inexistente no tiene título');
  assert.equal(titleBlockOfSheet(project, -1), null);

  const result = addSheetCandidate(MULTI, FIXED);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const added = titleBlockOfSheet(buildProject(parse(result.text)), 2);
  assert.ok(added, 'la hoja agregada trae su propio título');
  assert.ok(result.titleText.includes(added.raw), 'el título dibujado es el registro que se agregó');
});
