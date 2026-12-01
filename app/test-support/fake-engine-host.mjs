#!/usr/bin/env node
/**
 * Fixture controlado para el adaptador host-side (Plan 009, corte 2).
 *
 * Habla el contrato v1 por líneas: una solicitud JSON por línea, una respuesta
 * JSON por línea (eco de la solicitud + `ok`/`result`). Modos:
 *   --exit-after=N  termina el proceso después de N respuestas
 *   --stall         nunca responde
 *   --stderr        escribe ruido de diagnóstico en stderr
 *   --stubborn      ignora SIGTERM (para probar la escalada a SIGKILL)
 *   --invalid       responde algo que no es JSON
 */
import process from 'node:process';

const options = new Map();
for (const arg of process.argv.slice(2)) {
  const [key, value = 'true'] = arg.replace(/^--/, '').split('=');
  options.set(key, value);
}

const exitAfter = options.has('exit-after') ? Number(options.get('exit-after')) : null;
const stall = options.get('stall') === 'true';
const stallSimulate = options.get('stall-simulate') === 'true';
const stderrNoise = options.get('stderr') === 'true';
const stubborn = options.get('stubborn') === 'true';
const invalid = options.get('invalid') === 'true';

if (stubborn) process.on('SIGTERM', () => undefined);

let buffer = '';
let responses = 0;

process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let index = buffer.indexOf('\n');
  while (index >= 0) {
    const line = buffer.slice(0, index);
    buffer = buffer.slice(index + 1);
    if (line.trim() !== '') respond(line);
    index = buffer.indexOf('\n');
  }
});

function simulated() {
  return {
    energized: [],
    closed: [],
    loads: [],
    iterations: 0,
    stable: true,
    oscillating: null,
    fault: null,
    motorDirections: [],
    flow: { carrying: [], reversed: [] },
  };
}

function respond(line) {
  if (stall) return;
  if (stderrNoise) process.stderr.write(`diagnóstico ${responses}\n`);
  if (invalid) {
    process.stdout.write('no-es-json\n');
    return;
  }
  const overflow = options.get('overflow');
  if (overflow !== undefined) {
    // Línea enorme SIN salto: el adaptador debe acotar el buffer igual.
    process.stdout.write('x'.repeat(Number(overflow) || 1024));
    return;
  }
  const request = JSON.parse(line);
  if (stallSimulate && request.command?.op === 'simulate') return;
  const load = request.command?.op === 'load';
  const result = load
    ? { op: 'load', data: { devices: [], supply: [0, 1] } }
    : { op: 'simulate', data: simulated() };
  const response = { ...request, ok: true, result };
  if (options.get('wrong-id') === 'true') response.requestId = `${request.requestId}-ajeno`;
  responses += 1;
  const exit = exitAfter !== null && responses >= exitAfter;
  process.stdout.write(`${JSON.stringify(response)}\n`, () => {
    if (exit) process.exit(0);
  });
  if (options.get('unsolicited') === 'true') {
    // Respuesta extra sin solicitud en vuelo: violación del protocolo.
    process.stdout.write(`${JSON.stringify({ ...response, requestId: 'stray-1' })}\n`);
  }
}
