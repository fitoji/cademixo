import { MAX_LUA_SOURCE_BYTES } from './preference-storage.ts';

export type LuaDraftFileIssue = 'extension' | 'too-large' | 'invalid-utf8' | 'read-failed';
type FileFailure = { ok: false; reason: LuaDraftFileIssue };
type ReadDraft = { ok: true; source: string } | FileFailure;
type EncodedDraft = { ok: true; bytes: Uint8Array<ArrayBuffer> } | FileFailure;

function decodeUtf8(bytes: ArrayBuffer | Uint8Array<ArrayBuffer>): string {
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
}

/** Read user-selected bytes as inert source text; neither executes nor applies it. */
export async function readLuaDraftFile(file: Pick<File, 'name' | 'size' | 'arrayBuffer'>): Promise<ReadDraft> {
  if (!file.name.toLowerCase().endsWith('.lua')) return { ok: false, reason: 'extension' };
  if (file.size > MAX_LUA_SOURCE_BYTES) return { ok: false, reason: 'too-large' };

  let bytes: ArrayBuffer;
  try {
    bytes = await file.arrayBuffer();
  } catch {
    return { ok: false, reason: 'read-failed' };
  }
  if (bytes.byteLength > MAX_LUA_SOURCE_BYTES) return { ok: false, reason: 'too-large' };
  try {
    return { ok: true, source: decodeUtf8(bytes) };
  } catch {
    return { ok: false, reason: 'invalid-utf8' };
  }
}

export function encodeLuaDraft(source: string): EncodedDraft {
  // Avoid allocating an encoded buffer for a draft already too long in UTF-16.
  if (source.length > MAX_LUA_SOURCE_BYTES) return { ok: false, reason: 'too-large' };
  const bytes = new TextEncoder().encode(source);
  if (bytes.byteLength > MAX_LUA_SOURCE_BYTES) return { ok: false, reason: 'too-large' };
  // TextEncoder replaces lone surrogates. Reject rather than silently changing the draft.
  if (decodeUtf8(bytes) !== source) return { ok: false, reason: 'invalid-utf8' };
  return { ok: true, bytes };
}
