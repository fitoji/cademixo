export const MAX_BYTES = 64 * 1024;
export const fail = code => ({ ok: false, diagnostics: [{ code, path: '' }] });
