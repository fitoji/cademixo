import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '../src/format/cade.ts';
import { buildProject } from '../src/model/project.ts';
import { createEditor, deleteSelection, redo, select, undo } from '../src/editor/state.ts';
import { beginLog, emptyLog, endLog } from '../src/ui/simulation-events.ts';
import { pinOf } from '../src/ui/pinned-controls.ts';
import {
  activeDocument,
  closeDocument,
  documentById,
  emptyDocuments,
  findWriterFor,
  mintDocumentId,
  openDocument,
  selectDocument,
  setDocumentSheet,
  setDocumentViewport,
  updateDocument,
  updateEditor,
  type OpenDocumentsState,
} from '../src/ui/open-documents.ts';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const CEJ = readFileSync(join(FIXTURES, 'inversion-giro-cej.cade'), 'latin1');
const MOTOR = readFileSync(join(FIXTURES, 'marcha_motor.cad'), 'latin1');

/** Abre un documento con su propio `EditorState` (nunca compartido). */
function abrir(
  state: OpenDocumentsState,
  name: string,
  text = MOTOR,
): { state: OpenDocumentsState; id: string } {
  return openDocument(state, { state: createEditor(text), name });
}

/** Primer componente del dibujo: sirve para editar de verdad y ver el historial. */
function primerComponente(text: string): number {
  const record = buildProject(parse(text)).records.find((candidate) => candidate.kind === 'component');
  assert.ok(record, 'el fixture debe tener al menos un componente');
  return record.id;
}

/** Handle nativo falso: sólo lo que la colección compara (`isSameEntry`). */
function handle(name: string, same: string[] = []): FileSystemFileHandle {
  const fake = {
    name,
    isSameEntry: async (other: FileSystemFileHandle & { name?: string }) => same.includes(other.name ?? ''),
  };
  return fake as unknown as FileSystemFileHandle;
}

test('dos aperturas con el mismo nombre y los mismos bytes son dos documentos', () => {
  const primera = abrir(emptyDocuments(), 'compartido.cad');
  const segunda = abrir(primera.state, 'compartido.cad');

  assert.notEqual(primera.id, segunda.id, 'cada instancia abierta acuña su propia identidad');
  assert.deepEqual(segunda.state.ids, [primera.id, segunda.id], 'abrir anexa una pestaña');
  assert.equal(segunda.state.activeId, segunda.id, 'la recién abierta queda activa');
  assert.equal(documentById(segunda.state, primera.id)?.name, 'compartido.cad');
  assert.equal(activeDocument(segunda.state)?.name, 'compartido.cad');
});

test('la identidad del documento no se deriva del nombre ni del contenido', () => {
  const id = mintDocumentId();
  assert.match(id, /^doc-/);
  assert.ok(!id.includes(MOTOR.slice(0, 12)), 'el id no puede contener el dibujo');
  assert.notEqual(mintDocumentId(), mintDocumentId());
});

test('actualizar un documento no toca a los demás y exige dueño explícito', () => {
  const a = abrir(emptyDocuments(), 'a.cad');
  const b = abrir(a.state, 'b.cad', CEJ);

  const cambiado = updateEditor(b.state, a.id, (editor) => ({ ...editor, dirty: true }));
  assert.equal(documentById(cambiado, a.id)?.state.dirty, true);
  assert.equal(documentById(cambiado, b.id)?.state.dirty, false, 'B conserva su marca');

  const fantasma = updateDocument(cambiado, 'no-existe', (doc) => ({ ...doc, name: 'otro.cad' }));
  assert.equal(fantasma, cambiado, 'un id desconocido no crea ni modifica nada');
});

test('seleccionar una pestaña no edita el dibujo ni la marca de sucio', () => {
  const a = abrir(emptyDocuments(), 'a.cad');
  const b = abrir(a.state, 'b.cad', CEJ);
  const antes = documentById(b.state, b.id)?.state;

  const seleccionado = selectDocument(b.state, a.id);
  assert.equal(seleccionado.activeId, a.id);
  assert.equal(documentById(seleccionado, b.id)?.state, antes, 'el estado del otro documento es el mismo');
  assert.equal(documentById(seleccionado, a.id)?.state.text, documentById(b.state, a.id)?.state.text);
  assert.equal(selectDocument(seleccionado, 'no-existe'), seleccionado);
});

test('la hoja activa se recuerda por documento y se limita a las disponibles', () => {
  const a = abrir(emptyDocuments(), 'a.cad', CEJ);
  const b = abrir(a.state, 'b.cad');
  const hojas = buildProject(parse(CEJ)).sheets.length;
  assert.ok(hojas >= 2, 'el fixture CEJ tiene dos hojas');

  const enHoja2 = setDocumentSheet(b.state, a.id, 1, hojas);
  assert.equal(documentById(enHoja2, a.id)?.activeSheet, 1);
  assert.equal(documentById(enHoja2, b.id)?.activeSheet, 0, 'cada documento arranca en su hoja');

  assert.equal(documentById(setDocumentSheet(enHoja2, a.id, 9, hojas), a.id)?.activeSheet, hojas - 1);
  assert.equal(documentById(setDocumentSheet(enHoja2, a.id, -4, hojas), a.id)?.activeSheet, 0);
  assert.equal(documentById(setDocumentSheet(enHoja2, a.id, 3, 0), a.id)?.activeSheet, 0);
});

test('la vista se guarda por documento y nunca se hereda de otro', () => {
  const a = abrir(emptyDocuments(), 'a.cad');
  const b = abrir(a.state, 'b.cad');
  const vista = { x: 120, y: -40, k: 2.5 };

  const conVista = setDocumentViewport(b.state, a.id, vista);
  assert.deepEqual(documentById(conVista, a.id)?.viewport, vista);
  assert.equal(documentById(conVista, b.id)?.viewport, null, 'B no hereda el encuadre de A');

  const vuelta = selectDocument(selectDocument(conVista, b.id), a.id);
  assert.deepEqual(documentById(vuelta, a.id)?.viewport, vista, 'volver a la pestaña restaura su vista');
});

test('el historial de edición pertenece a cada documento', () => {
  const a = abrir(emptyDocuments(), 'a.cad', CEJ);
  const b = abrir(a.state, 'b.cad', CEJ);
  const id = primerComponente(CEJ);

  const editado = updateEditor(b.state, b.id, (editor) => deleteSelection(select(editor, [id], false)));
  const despuesA = documentById(editado, a.id)!.state;
  const despuesB = documentById(editado, b.id)!.state;

  assert.equal(despuesA.past.length, 0, 'A no gana historial por una edición en B');
  assert.equal(despuesA.text, createEditor(CEJ).text);
  assert.equal(despuesB.past.length, 1);
  assert.equal(despuesB.dirty, true);
  assert.ok(despuesB.text.length < despuesA.text.length);

  // Deshacer en B no puede tocar A, y rehacer queda disponible sólo en B.
  const deshecho = updateEditor(editado, b.id, (editor) => undo(editor));
  assert.equal(documentById(deshecho, a.id)!.state.text, despuesA.text);
  assert.equal(documentById(deshecho, b.id)!.state.future.length, 1);
  assert.equal(documentById(deshecho, a.id)!.state.future.length, 0);
  assert.equal(documentById(updateEditor(deshecho, b.id, (editor) => redo(editor)), b.id)!.state.text, despuesB.text);
});

test('navegar entre pestañas no cambia texto ni la marca de sucio', () => {
  const a = abrir(emptyDocuments(), 'a.cad');
  const b = abrir(a.state, 'b.cad', CEJ);
  const sucio = updateEditor(b.state, b.id, (editor) => ({ ...editor, dirty: true }));

  const ida = selectDocument(sucio, a.id);
  const vuelta = selectDocument(ida, b.id);

  assert.equal(documentById(vuelta, b.id)!.state.text, CEJ);
  assert.equal(documentById(vuelta, b.id)!.state.dirty, true, 'la marca viaja con su documento');
  assert.equal(documentById(vuelta, a.id)!.state.dirty, false);
});

test('cerrar el activo elige la derecha y, si no hay, la izquierda', () => {
  const a = abrir(emptyDocuments(), 'a.cad');
  const b = abrir(a.state, 'b.cad');
  const c = abrir(b.state, 'c.cad');

  const sinB = closeDocument(selectDocument(c.state, b.id), b.id);
  assert.deepEqual(sinB.ids, [a.id, c.id]);
  assert.equal(sinB.activeId, c.id, 'con el activo cerrado manda la pestaña de la derecha');
  assert.equal(documentById(sinB, b.id), null);

  const sinC = closeDocument(sinB, c.id);
  assert.equal(sinC.activeId, a.id, 'sin derecha, la izquierda toma el relevo');

  const vacio = closeDocument(sinC, a.id);
  assert.deepEqual(vacio, emptyDocuments());
  assert.equal(closeDocument(vacio, a.id), vacio, 'cerrar un id que no está no hace nada');
});

test('cerrar una pestaña de fondo no cambia la activa', () => {
  const a = abrir(emptyDocuments(), 'a.cad');
  const b = abrir(a.state, 'b.cad');
  const c = abrir(b.state, 'c.cad');

  const cerrado = closeDocument(c.state, a.id);
  assert.equal(cerrado.activeId, c.id);
  assert.deepEqual(cerrado.ids, [b.id, c.id]);
  assert.equal(documentById(cerrado, b.id)!.state, documentById(c.state, b.id)!.state);
});

test('el registro detenido y los controles fijados viven con su documento', () => {
  const a = abrir(emptyDocuments(), 'a.cad');
  const b = abrir(a.state, 'b.cad', CEJ);
  const rec = buildProject(parse(CEJ)).records.find((candidate) => candidate.kind === 'component');
  assert.ok(rec, 'CEJ tiene componentes');
  const logDeB = documentById(b.state, b.id)!.eventLog;

  const conRegistro = updateDocument(b.state, a.id, (doc) => ({
    ...doc,
    eventLog: endLog(beginLog(0, { energized: [], tripped: [], fault: null }), 'detenido', 10),
    eventLogHash: 'hash-a',
    pins: { revision: doc.state.text, items: [pinOf(rec)] },
  }));

  assert.notDeepEqual(documentById(conRegistro, a.id)!.eventLog, emptyLog());
  assert.equal(documentById(conRegistro, b.id)!.eventLog, logDeB, 'B no muestra el registro de A');
  assert.equal(documentById(conRegistro, b.id)!.pins.items.length, 0, 'B no hereda los fijados de A');
  assert.equal(documentById(conRegistro, a.id)!.pins.items.length, 1);
});

test('una selección nativa del mismo archivo enfoca el dueño existente', async () => {
  const a = abrir(emptyDocuments(), 'a.cad');
  const b = abrir(a.state, 'b.cad');
  const handleA = handle('plano.cad', ['plano.cad']);
  const conHandle = updateDocument(updateDocument(b.state, a.id, (doc) => ({ ...doc, fileHandle: handleA })), b.id, (doc) => ({
    ...doc,
    fileHandle: handle('otro.cad'),
  }));

  assert.equal(await findWriterFor(conHandle, handle('plano.cad', ['plano.cad'])), a.id);
  assert.equal(await findWriterFor(conHandle, handle('nuevo.cad')), null, 'otro archivo no enfoca nada');
});

test('un archivo sin handle nativo no adquiere un dueño escribible compartido', async () => {
  const a = abrir(emptyDocuments(), 'a.cad');
  const b = abrir(a.state, 'b.cad');
  // A y B llegaron por drop o input: mismo nombre, sin handle.
  assert.equal(documentById(updateDocument(b.state, a.id, (doc) => ({ ...doc, fileHandle: null })), a.id)!.fileHandle, null);
  assert.equal(await findWriterFor(b.state, handle('a.cad', ['a.cad', 'b.cad'])), null);
});
