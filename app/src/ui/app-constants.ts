import type { ProtectionStates } from '../engine/index.ts';
import { layoutStorage } from '@/components/ui/resizable';
import type { DocumentPins } from './open-documents.ts';
import { browserRecoveryStore } from './recovery-store.ts';
import { emptyLog } from './simulation-events.ts';

/**
 * Layout de la paleta y el Inspector.
 *
 * La librería guarda bajo `ui-sdk-resizable:<autoSaveId>`; el adaptador le pone
 * delante el prefijo del proyecto (`simuelectro:`). El `autoSaveId` es uno solo
 * para las dos orientaciones: la librería guarda un layout por conjunto de
 * paneles, así que vertical (paleta, lienzo, inspector) y horizontal (lienzo,
 * inspector) recuerdan su propio ancho por separado.
 */
export const LAYOUT_AUTOSAVE_ID = 'paneles';
export const LAYOUT_STORAGE = layoutStorage();

/**
 * Ancho del drawer de Propiedades: el mismo `w-[288px] max-w-[88vw]` de
 * `src/components/ui/sheet.tsx`, escrito una sola vez acá. Mientras el
 * Inspector está abierto, la franja del borde se retira exactamente ese ancho
 * para que sus botones no queden debajo del cajón.
 */
export const INSPECTOR_DRAWER_WIDTH = 'min(288px, 88vw)';

/** Conjunto vacío de identidad estable: sin paso de simulación nadie cumple el retardo. */
export const NO_TIMER_READY: ReadonlySet<number> = new Set<number>();

/**
 * Vacíos estables por documento: una pestaña sin corrida no crea un objeto nuevo
 * en cada render.
 */
export const NO_RECORDS: readonly number[] = [];
export const NO_PROTECTIONS: ProtectionStates = {};
export const NO_CHANGEOVERS: Record<string, number> = {};

/** Registro y fijados vacíos estables: un documento sin corrida no crea uno por render. */
export const EMPTY_EVENT_LOG = emptyLog();
export const EMPTY_PINS: DocumentPins = { revision: null, items: [] };

/** Copias de recuperación del navegador; no toca IndexedDB hasta que se usa. */
export const recoveryStore = browserRecoveryStore();
