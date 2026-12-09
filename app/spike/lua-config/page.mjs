import { run } from './watchdog.mjs';

globalThis.runSpike = (source, platform) => run((onMessage, onError) => {
  const worker = new Worker(new URL('./worker-web.mjs', import.meta.url), { type: 'module' });
  worker.addEventListener('message', event => onMessage(event.data));
  worker.addEventListener('error', onError);
  return worker;
}, source, platform);
