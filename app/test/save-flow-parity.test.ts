import { test } from 'node:test';
import assert from 'node:assert/strict';

import { drawingHash as canonicalHash } from '../src/format/hash.ts';
import { encodeLatin1 } from '../src/format/latin1.ts';
import { drawingHash } from '../src/ui/component-shortcuts.ts';
import { encodeLatin1 as movedEncode } from '../src/ui/files.ts';
import { beginSave, isCurrentSave, observeRevision, emptyRevisions } from '../src/ui/save-coordinator.ts';

test('los helpers re-exportados coinciden con los módulos canónicos', () => {
  for (const text of ['', 'ABC', 'á é ñ', '中', 'a'.repeat(4096)]) {
    assert.equal(drawingHash(text), canonicalHash(text));
    assert.deepEqual([...movedEncode(text)], [...encodeLatin1(text)]);
  }
});

test('una finalización vieja nunca limpia cambios pendientes', () => {
  const handle = { name: 'a.mixo' } as FileSystemFileHandle;
  const ctx = {
    documentId: 'doc-a',
    revision: 1,
    text: 'CADe_SIMU*1*1#',
    fileName: 'a.mixo',
    mode: 'mixo' as const,
    handle,
    sidecarHandle: null,
    bindings: { Q1: 'q' },
  };
  const snapshot = beginSave(ctx, 7);

  assert.equal(isCurrentSave(snapshot, 'confirmed', ctx, 8), false);
  assert.equal(isCurrentSave(snapshot, 'confirmed', { ...ctx, text: 'otro' }, 7), false);
  assert.equal(isCurrentSave(snapshot, 'confirmed', { ...ctx, documentId: 'doc-b' }, 7), false);
  assert.equal(isCurrentSave(snapshot, 'download-started', ctx, 7), false);
  assert.equal(isCurrentSave(snapshot, 'confirmed', ctx, 7), true);
});

test('la revisión observada del documento capturado manda sobre el texto igual', () => {
  const observed = observeRevision(emptyRevisions(), 'doc-a', 'CADe_SIMU*1*1#', { Q1: 'q' });
  const ctx = {
    documentId: 'doc-a',
    revision: observed.revision,
    text: 'CADe_SIMU*1*1#',
    fileName: 'a.mixo',
    mode: 'mixo' as const,
    handle: null,
    sidecarHandle: null,
    bindings: { Q1: 'q' },
  };
  const snapshot = beginSave(ctx, 9);
  assert.equal(isCurrentSave(snapshot, 'confirmed', ctx, 9), true);

  // Un guardado en vuelo mientras el editor sigue trabajando: el texto vuelve
  // al mismo valor, pero la revisión ya avanzó y la captura no limpia nada.
  const despues = observeRevision(observed.book, 'doc-a', 'CADe_SIMU*1*2#', { Q1: 'q' });
  assert.equal(
    isCurrentSave(snapshot, 'confirmed', { ...ctx, revision: despues.revision }, 9),
    false,
  );
});
