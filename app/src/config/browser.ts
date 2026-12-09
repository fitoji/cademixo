import { readStyle } from '../ui/appearance.ts';
import { isApplePlatform } from './shortcut-policy.ts';
import type { ConfigSnapshot } from './resolve.ts';
import { createConfigStore } from './store.ts';

let browserConfig: ReturnType<typeof createConfigStore> | undefined;

export function getBrowserConfig(): ReturnType<typeof createConfigStore> {
  return browserConfig ??= createConfigStore(readStyle(), { platform: 'web', apple: isApplePlatform() },
    () => typeof localStorage === 'undefined' ? undefined : localStorage);
}

export function subscribeConfigView(group: keyof ConfigSnapshot, listener: () => void): () => void {
  const store = getBrowserConfig();
  let current = store.getSnapshot()[group];
  return store.subscribe(() => {
    const next = store.getSnapshot()[group];
    if (next !== current) {
      current = next;
      listener();
    }
  });
}
