import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  beginSave,
  destinationOwnership,
  emptyRevisions,
  forgetRevision,
  isCurrentSave,
  isLiveSource,
  knownRevision,
  mayOverwrite,
  observeRevision,
  resolveClose,
  revisionSignature,
  type CloseFacts,
  type DestinationProbe,
  type RevisionBook,
  type SaveContext,
} from '../src/ui/save-coordinator.ts';

const handleA = { name: 'plano.mixo' } as FileSystemFileHandle;
const handleB = { name: 'otro.mixo' } as FileSystemFileHandle;
const sidecarA = { name: 'plano.cad.keys.json' } as FileSystemFileHandle;

function context(overrides: Partial<SaveContext> = {}): SaveContext {
  return {
    documentId: 'doc-a',
    revision: 3,
    text: 'CADe_SIMU*1*3000#-X##',
    fileName: 'plano.mixo',
    mode: 'mixo',
    handle: handleA,
    sidecarHandle: null,
    bindings: { Q1: 'q', Q2: 'w' },
    ...overrides,
  };
}

/* ---------------------------- captura ---------------------------- */

test('la captura se toma completa antes de cualquier espera y congela los atajos', () => {
  const bindings: Record<string, string> = { Q1: 'q', Q2: 'w' };
  const capture = beginSave(context({ bindings, sidecarHandle: sidecarA }), 11);
  bindings.Q1 = 'z';

  assert.equal(capture.documentId, 'doc-a');
  assert.equal(capture.revision, 3);
  assert.equal(capture.mode, 'mixo');
  assert.equal(capture.handle, handleA);
  assert.equal(capture.sidecarHandle, sidecarA);
  assert.equal(capture.sequence, 11);
  assert.deepEqual(capture.bindings, { Q1: 'q', Q2: 'w' }, 'los atajos capturados no cambian después');
  // El orden de inserción de las claves no cambia la clave comparada.
  assert.equal(capture.bindingsKey, beginSave(context({ bindings: { Q2: 'w', Q1: 'q' } }), 11).bindingsKey);
});

test('sólo una escritura confirmada de la secuencia vigente limpia el documento', () => {
  const ctx = context();
  const saved = beginSave(ctx, 1);
  assert.equal(isCurrentSave(saved, 'confirmed', ctx, 1), true);
  assert.equal(isCurrentSave(saved, 'download-started', ctx, 1), false);
  assert.equal(isCurrentSave(saved, 'cancelled', ctx, 1), false);
  assert.equal(isCurrentSave(saved, 'failed', ctx, 1), false);
  assert.equal(isCurrentSave(saved, 'confirmed', ctx, 2), false, 'un guardado posterior manda');
});

test('la finalización de A no limpia a B aunque compartan nombre, bytes y atajos', () => {
  const a = beginSave(context({ documentId: 'doc-a' }), 4);
  // B es otro documento abierto, con el mismo nombre, el mismo texto y los
  // mismos atajos que A: sólo el dueño capturado distingue.
  const b = context({ documentId: 'doc-b' });

  assert.equal(isCurrentSave(a, 'confirmed', b, 4), false);
  assert.equal(isLiveSource(a, b), false);
  assert.equal(isCurrentSave(a, 'confirmed', context({ documentId: 'doc-a' }), 4), true);
});

test('una revisión superada no se limpia ni volviendo al mismo texto', () => {
  const capture = beginSave(context({ revision: 3 }), 2);

  // Editaron después de la captura: aunque el texto sea idéntico (Deshacer),
  // la revisión ya es otra y la captura quedó vieja.
  assert.equal(isCurrentSave(capture, 'confirmed', context({ revision: 4 }), 2), false);
  assert.equal(isCurrentSave(capture, 'confirmed', context({ revision: 3 }), 2), true);

  assert.equal(isCurrentSave(capture, 'confirmed', context({ text: 'CADe_SIMU editado' }), 2), false);
  assert.equal(isCurrentSave(capture, 'confirmed', context({ bindings: { Q1: 'q' } }), 2), false);
  assert.equal(isCurrentSave(capture, 'confirmed', context({ fileName: 'otro.mixo' }), 2), false);
  assert.equal(isCurrentSave(capture, 'confirmed', context({ handle: handleB }), 2), false);
  assert.equal(isCurrentSave(capture, 'confirmed', context({ sidecarHandle: sidecarA }), 2), false);
  assert.equal(isCurrentSave(capture, 'confirmed', context({ mode: 'cade' }), 2), false);
});

test('un documento cerrado mientras se elegía el destino no se escribe', () => {
  const capture = beginSave(context(), 5);

  assert.equal(isLiveSource(capture, null), false);
  assert.equal(isCurrentSave(capture, 'confirmed', null, 5), false);
  assert.equal(isLiveSource(capture, context()), true);
});

/* --------------------------- revisiones -------------------------- */

/** Observa el mismo par contenido+atajos y devuelve el libro y la revisión. */
function observe(
  book: RevisionBook,
  documentId: string,
  text: string,
  bindings: Record<string, string> = {},
): { book: RevisionBook; revision: number } {
  return observeRevision(book, documentId, text, bindings);
}

test('la revisión avanza sólo cuando cambia el contenido o los atajos', () => {
  const inicial = observe(emptyRevisions(), 'doc-a', 'uno');
  assert.equal(inicial.revision, 1);
  assert.equal(knownRevision(inicial.book, 'doc-a'), 1);

  const igual = observe(inicial.book, 'doc-a', 'uno');
  assert.equal(igual.revision, 1, 'observar lo mismo devuelve la misma revisión');
  assert.equal(igual.book, inicial.book, 'sin cambios no se toca el libro');

  const texto = observe(inicial.book, 'doc-a', 'dos');
  assert.ok(texto.revision > inicial.revision, 'la revisión es monótona');
  assert.equal(observe(texto.book, 'doc-a', 'dos', { Q1: 'q' }).revision > texto.revision, true);
  assert.equal(
    observe(observe(inicial.book, 'doc-a', 'dos').book, 'doc-a', 'uno').revision > texto.revision,
    true,
    'volver al texto anterior es otra revisión, no la vieja',
  );
});

test('la revisión de cada documento es independiente y se olvida al cerrarlo', () => {
  const a = observe(emptyRevisions(), 'doc-a', 'uno');
  const b = observe(a.book, 'doc-b', 'uno');

  assert.notEqual(a.revision, b.revision, 'dos documentos no comparten revisión');
  assert.equal(observe(b.book, 'doc-b', 'uno').revision, b.revision, 'B conserva la suya');

  const cerrado = forgetRevision(b.book, 'doc-b');
  assert.equal(knownRevision(cerrado, 'doc-b'), null);
  assert.equal(knownRevision(cerrado, 'doc-a'), a.revision);
  assert.equal(forgetRevision(cerrado, 'doc-b'), cerrado, 'olvidar dos veces no cambia nada');
  assert.ok(observe(cerrado, 'doc-b', 'uno').revision > b.revision, 'reabrir acuña otra revisión');
});

test('la firma de revisión no depende del orden de los atajos', () => {
  assert.equal(revisionSignature('x', { Q1: 'q', Q2: 'w' }), revisionSignature('x', { Q2: 'w', Q1: 'q' }));
  assert.notEqual(revisionSignature('x', { Q1: 'q' }), revisionSignature('y', { Q1: 'q' }));
});

/* ---------------------------- destinos --------------------------- */

function probe(ownerId: string, match: DestinationProbe['match']): DestinationProbe {
  return { ownerId, match };
}

test('un destino que ya tiene otra pestaña no se sobrescribe', () => {
  assert.equal(destinationOwnership('doc-a', []), 'free');
  assert.equal(destinationOwnership('doc-a', [probe('doc-a', 'same')]), 'self');
  assert.equal(destinationOwnership('doc-a', [probe('doc-a', 'same'), probe('doc-b', 'different')]), 'self');
  assert.equal(destinationOwnership('doc-a', [probe('doc-b', 'same')]), 'other');
  assert.equal(destinationOwnership('doc-a', [probe('doc-a', 'same'), probe('doc-b', 'same')]), 'other');
});

test('sin prueba de propiedad no se sobrescribe un destino potencialmente compartido', () => {
  assert.equal(destinationOwnership('doc-a', [probe('doc-b', 'unknown')]), 'unproven');
  assert.equal(destinationOwnership('doc-a', [probe('doc-a', 'same'), probe('doc-b', 'unknown')]), 'unproven');
  assert.equal(destinationOwnership('doc-a', [probe('doc-b', 'different')]), 'free');
});

test('sólo un destino libre o propio es escribible', () => {
  assert.equal(mayOverwrite('free'), true, 'un destino nuevo no se pisa');
  assert.equal(mayOverwrite('self'), true, 'reescribir el archivo abierto es el caso normal');
  assert.equal(mayOverwrite('other'), false, 'el archivo de otra pestaña queda intacto');
  assert.equal(mayOverwrite('unproven'), false, 'sin prueba no se escribe');
});

/* ----------------------------- cierre ---------------------------- */

function facts(overrides: Partial<CloseFacts> = {}): CloseFacts {
  return { save: 'confirmed', unchanged: true, clean: true, ...overrides };
}

test('«Guardar» cierra sólo con un guardado confirmado de la revisión sin cambios', () => {
  assert.equal(resolveClose('guardar', facts()).close, true);
  assert.equal(resolveClose('guardar', facts({ clean: false })).close, false);
  assert.equal(resolveClose('guardar', facts({ unchanged: false })).close, false);
  assert.equal(resolveClose('guardar', facts({ save: 'failed' })).keepOpen, true);
  assert.equal(resolveClose('guardar', facts({ save: 'cancelled' })).keepOpen, true);
  assert.equal(resolveClose('guardar', facts({ save: null })).keepOpen, true);
});

test('una descarga iniciada no confirma el archivo: se avisa y se pide un sí aparte', () => {
  const descarga = resolveClose('guardar', facts({ save: 'download-started', clean: false }));
  assert.equal(descarga.close, false);
  assert.equal(descarga.keepOpen, false, 'no se descarta en silencio');
  assert.equal(descarga.askUnconfirmedDownload, true);

  // Con ediciones posteriores a la captura tampoco alcanza la confirmación.
  const editado = resolveClose('guardar', facts({ save: 'download-started', unchanged: false, clean: false }));
  assert.equal(editado.askUnconfirmedDownload, false);
  assert.equal(editado.keepOpen, true);
});

test('«Descartar» cierra el objetivo y «Cancelar» lo deja abierto y sucio', () => {
  assert.deepEqual(resolveClose('descartar', facts({ save: null, clean: false })), {
    close: true,
    keepOpen: false,
    askUnconfirmedDownload: false,
  });
  assert.deepEqual(resolveClose('cancelar', facts()), {
    close: false,
    keepOpen: true,
    askUnconfirmedDownload: false,
  });
});
