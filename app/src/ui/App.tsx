import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { JSX } from 'react';
import {
  BookOpenIcon,
  ClipboardPasteIcon,
  CopyIcon,
  DownloadIcon,
  FolderOpenIcon,
  FilePlusIcon,
  FileTextIcon,
  Grid3x3Icon,
  LayoutTemplateIcon,
  MagnetIcon,
  Maximize2Icon,
  MonitorIcon,
  MoonIcon,
  PaletteIcon,
  PanelsTopLeftIcon,
  PlayIcon,
  SquareIcon,
  FlipHorizontal2Icon,
  FlipVertical2Icon,
  Redo2Icon,
  RotateCcwIcon,
  RotateCwIcon,
  SaveAllIcon,
  SaveIcon,
  SparklesIcon,
  SunIcon,
  SunMediumIcon,
  Table2Icon,
  Trash2Icon,
  Undo2Icon,
  UploadIcon,
  Volume2Icon,
  VolumeXIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import pkg from '../../package.json';
import mascotUrl from '../mascot.webp';
import {
  createEditor,
  projectOf,
  select,
  deleteSelection,
  copySelection,
  paste,
  addComponent,
  applyOrientation,
  orientationBlock,
  setDesignator,
  setPinName,
  setPinVisible,
  setPinLabelsVisible,
  setLampColor,
  setCableNumber,
  insertVertex,
  deleteVertex,
  canDeleteVertex,
  selectVertex,
  addJunction,
  addRoutedWire,
  removeJunction,
  applyDrag,
  applyDragResult,
  takeCommittedNetwork,
  undo,
  redo,
  markSaved,
  setTitleBlock,
  appendSheet,
  type DragOp,
  type EditorState,
} from '../editor/state.ts';
import { addSheetBlockReason, addSheetCandidate, addSheetMessage, titleBlockOfSheet } from '../editor/add-sheet.ts';
import { buildNetwork, validate } from '../editor/network.ts';
import { DEFAULT_VISIBLE_ROWS, titleBlockLayout } from '../model/title-block-layout.ts';
import { LAMP_COLORS, apparatusKey, boundsOf, roundTrips, type CadeRecordModel } from '../model/project.ts';
import type { OrientationAction } from '../model/orientation.ts';
import {
  SIMULATION_TICK_MS,
  MOMENTARY_PULSE_MS,
  applyClick,
  isChangeover,
  isMomentary,
  isPushable,
  specOf,
} from '../model/component-spec.ts';
import type { Point } from '../editor/pins.ts';
import { Canvas } from './Canvas.tsx';
import { DocumentTabs } from './DocumentTabs.tsx';
import { ComponentInsertionBar, type ComponentInsertionBarHandle } from './ComponentInsertionBar.tsx';
// Esquinas redondeadas: sólo pintado, y sólo en el estilo moderno (S3).
import { WIRE_CORNER_RADIUS } from './wire-corner.ts';
import { Palette } from './Palette.tsx';
import { Inspector } from './Inspector.tsx';
import { SAMPLES, loadSample, loadFile, downloadBytes, downloadCade } from './samples.ts';
import {
  hasFileSystemAccess,
  normalizeSaveName,
  pickOpenHandle,
  pickSaveHandle,
  pickSidecarHandle,
  planSaveAction,
  suggestedSaveName,
  writeHandle,
} from './files.ts';
import { publishRevision } from './save-adapter.ts';
import { browserRecoveryStore, projectIdFor, type RecoveryEntry } from './recovery-store.ts';
import {
  beginSave,
  destinationOwnership,
  emptyRevisions,
  forgetRevision,
  isCurrentSave,
  isLiveSource,
  mayOverwrite,
  observeRevision,
  resolveClose,
  type CloseChoice,
  type DestinationMatch,
  type DestinationOwnership,
  type DestinationProbe,
  type RevisionBook,
  type SaveContext,
  type SaveOutcome,
  type SaveResolution,
  type SaveSnapshot,
  type SaveWritten,
} from './save-coordinator.ts';
import { isApplePlatform, isTypingTarget, ownsSpaceKey, useShortcut, useShortcutHint } from './shortcuts.ts';
import { getBindings, keyEventToKeys, subscribeBindings } from './shortcut-bindings.ts';
import { SimulationEventPanel } from './SimulationEventPanel.tsx';
import { CircuitControlsPanel, type CircuitButtonRow, type CircuitLampRow } from './CircuitControlsPanel.tsx';
import { controlLampOn, detectCircuitControls } from './circuit-controls.ts';
import { VirtualControlsPanel } from './VirtualControlsPanel.tsx';
import {
  PIN_REJECTION_TEXT,
  controlStateText,
  pinOf,
  pinRejection,
  pinnedLabel,
  resolvePinned,
  sameControl,
  type PinnedControl,
  type PinnedControlItem,
} from './pinned-controls.ts';
import {
  activeDocument,
  clampSheet,
  closeDocument,
  documentById,
  emptyDocuments,
  findWriterFor,
  openDocument as openDocumentTab,
  selectDocument,
  setDocumentSheet,
  setDocumentViewport,
  updateActiveDocument,
  updateDocument,
  updateEditor,
  type DocumentId,
  type DocumentMode,
  type DocumentPins,
  type OpenDocument,
  type OpenDocumentsState,
} from './open-documents.ts';
import {
  beginLog,
  emptyLog,
  endLog,
  observeSample,
  type SimulationEventTarget,
} from './simulation-events.ts';
import { JUNCTION_TEMPLATE, WIRE_TEMPLATES } from '../symbols/templates.ts';
import { templateForPlacement } from '../symbols/place.ts';
import { blankDocument } from '../format/blank.ts';
import { DEFAULT_FILE_NAME, cadFileName, isMixoFileName } from '../format/filename.ts';
import { buildVerifiedDocumentBytes } from '../format/mixo-revision.ts';
import { canAttemptOpen, inspectTextForOpen } from './mixo-open.ts';
import {
  changeoverPositions,
  groupIdsWith,
  isProtectionCode,
  linkedProtection,
  phasesByWire,
  visualStatesOf,
  type Engine,
  type ManagedExecutorFactory,
  type PhaseTag,
  type ProtectionStates,
  type SimulationFault,
  type SimulationResult,
} from '../engine/index.ts';
import {
  acknowledgeStop,
  activeRun,
  advanceClock,
  applyPressedState,
  beginAllRun,
  beginRun,
  clearAccepted,
  clearRetainedFault,
  closeOwner,
  dispatchKeyOf,
  DocumentSessions,
  emptySimulation,
  endAllRuns,
  endRun,
  externalEnergizedFor,
  faultedParticipantOf,
  frameAccepted,
  frameFailed,
  isCurrentRun,
  isSimulationActive,
  loadAccepted,
  openProtectionsOf,
  participantIdsOf,
  propagateMaintainedSwitch,
  protectionStateOf,
  releaseMomentary,
  retainedFaultOf,
  runOf,
  setRunRecords,
  simulationInputsOf,
  timerPlanOf,
  updateRun,
  withDispatchKey,
  type DocumentRun,
  type DocumentSimulationState,
} from './document-simulation.ts';
import { faultFinding } from './fault-avisos.ts';
import {
  checkComponentBinding,
  downloadSidecar,
  drawingHash,
  parseSidecar,
  readBindingsForDocument,
  serializeSidecar,
  sidecarFileName,
  writeComponentBindings,
  type ComponentShortcuts,
} from './component-shortcuts.ts';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Menubar,
  MenubarLabel,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarGroup,
  MenubarItem,
  MenubarMenu,
  MenubarRadioGroup,
  MenubarRadioItem,
  MenubarSeparator,
  MenubarShortcut,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
} from '@/components/ui/menubar';
import { Separator } from '@/components/ui/separator';
import { Spinner } from '@/components/ui/spinner';
import { Resizable, ResizableHandle, ResizablePanel, layoutStorage } from '@/components/ui/resizable';
import { Toaster } from '@/components/ui/sonner';
import { cableConflict } from './cable-toast.ts';
import { AboutDialog } from './AboutDialog.tsx';
import { SettingsDrawer } from './SettingsDrawer.tsx';
import type { LuaConfigRuntimeFactory } from '../config/lua-profile-workflow.ts';
import { ProjectSettingsDialog } from './ProjectSettingsDialog.tsx';
import { TitleBlockDialog } from './TitleBlockDialog.tsx';
import { ShortcutsDialog } from './ShortcutsDialog.tsx';
import { ConnectionsDialog } from './ConnectionsDialog.tsx';
import { SaveAsDialog } from './SaveAsDialog.tsx';
import { RecoveryDialog } from './RecoveryDialog.tsx';
import { getScope, setScope, subscribeScope } from '../symbols/scope.ts';
import { resolveSymbol } from '../symbols/library.ts';
import { getSettings, setSettings, setStyleDefaults, subscribeSettings, wireStroke } from './settings.ts';
import {
  applyAppearance,
  gridForStyle,
  parseStyle,
  persistMode,
  persistStyle,
  readMode,
  readStyle,
  type Mode,
  type StyleMode,
} from './appearance.ts';
import { armAudio, cue, unlockAudio, type SoundEvent } from './sound.ts';
import { setMotorHum } from './motor-hum.ts';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

/**
 * Layout de la paleta y el Inspector.
 *
 * La librería guarda bajo `ui-sdk-resizable:<autoSaveId>`; el adaptador le pone
 * delante el prefijo del proyecto (`simuelectro:`). El `autoSaveId` es uno solo
 * para las dos orientaciones: la librería guarda un layout por conjunto de
 * paneles, así que vertical (paleta, lienzo, inspector) y horizontal (lienzo,
 * inspector) recuerdan su propio ancho por separado.
 */
const LAYOUT_AUTOSAVE_ID = 'paneles';
const LAYOUT_STORAGE = layoutStorage();

/**
 * Ancho del drawer de Propiedades: el mismo `w-[288px] max-w-[88vw]` de
 * `src/components/ui/sheet.tsx`, escrito una sola vez acá. Mientras el
 * Inspector está abierto, la franja del borde se retira exactamente ese ancho
 * para que sus botones no queden debajo del cajón.
 */
const INSPECTOR_DRAWER_WIDTH = 'min(288px, 88vw)';

/**
 * Prioridad al accionar un designador compartido por varias piezas: primero la
 * protección (el disyuntor real), después el pulsador y al final el conmutador.
 * El contacto auxiliar de una protección no se acciona por separado.
 */
function activationRank(code: number): number {
  if (isProtectionCode(code)) return 0;
  if (isPushable(code)) return 1;
  if (isChangeover(code)) return 2;
  return 3;
}

/** Conjunto vacío de identidad estable: sin paso de simulación nadie cumple el retardo. */
const NO_TIMER_READY: ReadonlySet<number> = new Set<number>();

/**
 * Vacíos estables por documento: una pestaña sin corrida no crea un objeto nuevo
 * en cada render.
 */
const NO_RECORDS: readonly number[] = [];
const NO_PROTECTIONS: ProtectionStates = {};
const NO_CHANGEOVERS: Record<string, number> = {};

/** Registro y fijados vacíos estables: un documento sin corrida no crea uno por render. */
const EMPTY_EVENT_LOG = emptyLog();
const EMPTY_PINS: DocumentPins = { revision: null, items: [] };

/**
 * Rótulo verificado de un registro del dibujo, para el registro de simulación.
 * Se resuelve contra los registros del documento dueño de la corrida, no contra
 * la hoja visible.
 */
function eventTargetIn(records: readonly CadeRecordModel[], id: string): SimulationEventTarget | null {
  const recordId = Number(id);
  if (!Number.isInteger(recordId)) return null;
  const rec = records.find((candidate) => candidate.id === recordId && candidate.kind === 'component');
  if (!rec) return null;
  return {
    recordId: rec.id,
    designator: rec.designator,
    sheet: rec.sheet,
    label: rec.designator === '' ? `Componente ${rec.id}` : rec.designator,
  };
}

/**
 * Motores energizados de un paso aceptado, contados sobre los registros que se
 * simularon: los mismos que el lienzo dibuja girando.
 *
 * Es la cuenta del zumbido (S10) y se hace sobre el dueño de la corrida —sus
 * registros comprometidos y su paso aceptado—, no sobre la hoja visible: el
 * zumbido sigue a la corrida, no a la pestaña que se mira.
 */
function energizedMotorsOf(
  records: readonly CadeRecordModel[],
  result: SimulationResult | null,
): number {
  if (result === null) return 0;
  const loaded = new Set<number>();
  for (const id of result.loads) loaded.add(Number(id.split(':')[0]));
  let motores = 0;
  for (const rec of records) {
    if (rec.kind !== 'component') continue;
    if (!result.energized.includes(apparatusKey(rec)) && !loaded.has(rec.id)) continue;
    if (resolveSymbol(rec.code, rec.pins).group === 'motor') motores += 1;
  }
  return motores;
}

/**
 * Undo/redo devuelven el texto restaurado sin tocar `dirty`, así que una pestaña
 * guardada podía quedar limpia mostrando otro contenido. Si el texto cambió, la
 * marca vuelve.
 */
function keepDirty(before: EditorState, after: EditorState): EditorState {
  return after.text === before.text || after.dirty ? after : { ...after, dirty: true };
}

/**
 * Olvida la revisión de la marca de corte de un documento: la clave del mapa
 * desaparece. Sin corte retenido no había marca, así que no cambia nada visible.
 */
function withoutFaultMark(
  marks: Readonly<Record<DocumentId, string>>,
  id: DocumentId,
): Readonly<Record<DocumentId, string>> {
  if (!(id in marks)) return marks;
  const next = { ...marks };
  delete next[id];
  return next;
}

/** Copias de recuperación del navegador; no toca IndexedDB hasta que se usa. */
const recoveryStore = browserRecoveryStore();

/**
 * Compara dos entradas nativas antes de escribir. Dos nombres distintos son dos
 * archivos distintos —el nombre es el de la entrada—, así que eso se prueba sin
 * comparar handles. Con el mismo nombre sólo `isSameEntry` puede decidir; si el
 * navegador no puede, el destino queda sin prueba y no se sobrescribe.
 */
async function sameEntry(owned: FileSystemFileHandle, candidate: FileSystemFileHandle): Promise<DestinationMatch> {
  if (owned === candidate) return 'same';
  if (owned.name !== candidate.name) return 'different';
  if (typeof owned.isSameEntry !== 'function') return 'unknown';
  try {
    return (await owned.isSameEntry(candidate)) ? 'same' : 'different';
  } catch {
    return 'unknown';
  }
}

/** Cierre pedido sobre UNA pestaña, todavía sin decidir. */
interface CloseRequest {
  readonly id: DocumentId;
  readonly name: string;
  /**
   * `choose`: Guardar / Descartar / Cancelar. `unconfirmed`: el navegador sólo
   * inició una descarga y hace falta un «sí» explícito antes de perder la copia
   * en memoria.
   */
  readonly step: 'choose' | 'unconfirmed';
  /** Revisión que se le mostró al usuario al pedir la confirmación. */
  readonly revision: number;
}

export interface AppProps {
  /** Inyección del motor para pruebas: por defecto un `TypeScriptEngine` estable. */
  executor?: Pick<Engine, 'execute'>;
  /**
   * Inyección gestionada (host de prueba): la sesión usa deadline, retiro y
   * terminación confirmada. No hay fallback: si está presente, manda.
   */
  managed?: { factory: ManagedExecutorFactory; timeoutMs: number };
  createLuaRuntime?: LuaConfigRuntimeFactory;
}

export function App({ executor, managed, createLuaRuntime }: AppProps = {}): JSX.Element {
  /**
   * Sesiones de simulación por dueño. Cada documento recibe la suya —y su propia
   * red comprometida— cuando se simula por primera vez: dos dibujos idénticos
   * byte a byte no comparten ejecutor, aunque se miren desde la misma app.
   */
  const sessions = useMemo(
    () =>
      new DocumentSessions(
        managed !== undefined ? { managed } : executor !== undefined ? { executor } : {},
      ),
    [executor, managed],
  );
  useEffect(() => () => sessions.clear(), [sessions]);
  /**
   * Corrida por documento: dueño activo, paso aceptado, reloj, entradas y cortes
   * retenidos. Es UNA ranura con dueño, no una ranura "del archivo abierto":
   * mirar otra pestaña no la mueve ni la detiene.
   */
  const [simulationState, setSimulationState] = useState<DocumentSimulationState>(emptySimulation);
  const simulationRef = useRef(simulationState);

  /**
   * Cada transición de la corrida pasa por acá: el ref se actualiza en el acto,
   * así una respuesta asíncrona puede comparar contra lo vigente sin depender del
   * próximo render.
   */
  const updateSimulation = useCallback(
    (update: (state: DocumentSimulationState) => DocumentSimulationState): DocumentSimulationState => {
      const next = update(simulationRef.current);
      if (next === simulationRef.current) return next;
      simulationRef.current = next;
      setSimulationState(next);
      return next;
    },
    [],
  );
  /**
   * Documentos abiertos: la colección es la fuente de verdad por dueño. Guarda
   * el `EditorState` con su historial, el nombre y el modo, los atajos, los
   * handles, la hoja activa, la vista del lienzo y el registro detenido de cada
   * pestaña. La app no mantiene una copia aparte del documento activo.
   */
  const [documents, setDocuments] = useState<OpenDocumentsState>(emptyDocuments);
  const documentsRef = useRef(documents);
  useEffect(() => {
    documentsRef.current = documents;
  }, [documents]);
  const activeDoc = activeDocument(documents);
  const documentId = activeDoc?.id ?? null;
  const state = activeDoc?.state ?? null;
  const fileName = activeDoc?.name ?? '';
  const documentMode: DocumentMode = activeDoc?.mode ?? 'cade';
  const componentShortcuts = useMemo<ComponentShortcuts>(
    () => ({ version: 2, bindings: activeDoc?.bindings ?? {} }),
    [activeDoc?.bindings],
  );
  const rowVisibility = activeDoc?.rowVisibility ?? null;
  const eventLog = activeDoc?.eventLog ?? EMPTY_EVENT_LOG;
  const eventLogHash = activeDoc?.eventLogHash ?? null;
  const pinnedBoard = activeDoc?.pins ?? EMPTY_PINS;
  /**
   * La corrida activa —una sola— y la del documento que se está mirando. Lo que
   * el lienzo, los paneles y el pie muestran sale **sólo** de la segunda: el
   * estado de A nunca se dibuja en B, ni siquiera con dibujos idénticos.
   */
  const run = activeRun(simulationState);
  const allMode = simulationState.mode === 'all';
  const runOwnerId = run?.documentId ?? null;
  const runDocument = runOwnerId === null ? null : (documents.byId[runOwnerId] ?? null);
  const runName = allMode
    ? `${simulationState.participants.length} documentos`
    : (runDocument?.name ?? '');
  const stoppedByName =
    simulationState.stoppedBy === null
      ? ''
      : (documents.byId[simulationState.stoppedBy]?.name ?? 'un documento');
  const shownRun = runOf(simulationState, documentId);
  /** Hay una corrida en curso (single o todos): gobierna el único Play/Stop. */
  const runActive = isSimulationActive(simulationState);
  /** El documento visible está simulando: gobierna edición, lienzo y controles. */
  const running = shownRun?.running ?? false;
  const snapshot = shownRun?.snapshot ?? null;
  const accepted = shownRun?.accepted ?? null;
  const pressedRecords = shownRun?.pressed ?? NO_RECORDS;
  const protectionStates = shownRun?.protections ?? NO_PROTECTIONS;
  const trippedProtections = shownRun?.tripped ?? NO_RECORDS;
  const changeovers = shownRun?.changeovers ?? NO_CHANGEOVERS;
  /** Corte retenido del documento visible (no el de la corrida de al lado). */
  const lastFault = retainedFaultOf(simulationState, documentId);
  /** El aviso de arranque espera al primer paso del documento visible. */
  const startPending = shownRun !== null && !shownRun.running;

  /**
   * Edición bloqueada: la corrida en curso o su ventana de arranque, cuando el
   * documento todavía no tiene un `load` aceptado. Sin esto los guardas de
   * edición quedaban inertes justo entre el Play y la primera carga (S1).
   */
  const editingLocked = running || startPending;
  /** Fallo detectado: el diálogo nombra al dueño si la corrida es de otra pestaña. */
  const [faultDialog, setFaultDialog] = useState<{ fault: SimulationFault; source: string | null } | null>(
    null,
  );
  /**
   * Edita el documento activo. Las operaciones síncronas de la UI apuntan a la
   * pestaña visible; las asíncronas capturan su dueño antes de esperar.
   */
  const setState = useCallback(
    (update: EditorState | ((editor: EditorState | null) => EditorState | null)) => {
      setDocuments((docs) => {
        if (docs.activeId === null) return docs;
        return updateEditor(docs, docs.activeId, (editor) => {
          const next = typeof update === 'function' ? update(editor) : update;
          return next ?? editor;
        });
      });
    },
    [],
  );
  /** Actualiza un documento por dueño; `null` no hace nada. */
  const updateDoc = useCallback((id: DocumentId | null, update: (doc: OpenDocument) => OpenDocument) => {
    if (id === null) return;
    setDocuments((docs) => updateDocument(docs, id, update));
  }, []);

  /** Deshacer del documento visible, con la marca de sucio al día. */
  const deshacer = useCallback(() => {
    setState((editor) => (editor === null ? null : keepDirty(editor, undo(editor))));
  }, [setState]);
  /** Rehacer del documento visible, con la marca de sucio al día. */
  const rehacer = useCallback(() => {
    setState((editor) => (editor === null ? null : keepDirty(editor, redo(editor))));
  }, [setState]);
  const setComponentShortcuts = useCallback(
    (next: ComponentShortcuts | ((prev: ComponentShortcuts) => ComponentShortcuts)) => {
      setDocuments((docs) =>
        updateActiveDocument(docs, (doc) => {
          const prev: ComponentShortcuts = { version: 2, bindings: doc.bindings };
          const value = typeof next === 'function' ? next(prev) : next;
          return value.bindings === doc.bindings ? doc : { ...doc, bindings: value.bindings };
        }),
      );
    },
    [],
  );
  const setRowVisibility = useCallback((visibility: boolean[] | null) => {
    setDocuments((docs) => updateActiveDocument(docs, (doc) => ({ ...doc, rowVisibility: visibility })));
  }, []);
  const setPinnedBoard = useCallback((update: (prev: DocumentPins) => DocumentPins) => {
    setDocuments((docs) =>
      updateActiveDocument(docs, (doc) => {
        const pins = update(doc.pins);
        return pins === doc.pins ? doc : { ...doc, pins };
      }),
    );
  }, []);
  /** «Ir» señala un registro de ESTE documento y de ESTA revisión. */
  const setLocate = useCallback((value: { ids: number[] } | null) => {
    setDocuments((docs) =>
      updateActiveDocument(docs, (doc) => {
        if (value === null) return doc.locate === null ? doc : { ...doc, locate: null };
        return { ...doc, locate: { revision: doc.state.text, ids: [...value.ids] } };
      }),
    );
  }, []);
  /** La barra de inserción puede acoplarse al borde inferior como franja fija. */
  const [insertionBarDocked, setInsertionBarDocked] = useState(false);
  const [placing, setPlacing] = useState<number | null>(null);
  const [preview, setPreview] = useState<DragOp | null>(null);
  const [showGrid, setShowGrid] = useState(() => gridForStyle(readStyle()));
  const [snap, setSnap] = useState(true);
  const [fitToken, setFitToken] = useState(0);
  const [sheetFitToken, setSheetFitToken] = useState(0);
  /** Oculta la capa dibujada sin tocar el documento: es una preferencia de vista. */
  const [titleBlockHidden, setTitleBlockHidden] = useState(false);
  const [zoom, setZoom] = useState(4);
  const [mode, setMode] = useState<Mode>(readMode);
  const [styleMode, setStyleMode] = useState<StyleMode>(readStyle);
  // Neon y Clara fijan la luminosidad: el interruptor día/noche no aplica.
  const fixedMode: Mode | null = styleMode === 'neon' ? 'dark' : styleMode === 'clara' ? 'light' : null;
  const floatingChrome = styleMode !== 'clasico';
  const scope = useSyncExternalStore(subscribeScope, getScope, getScope);
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [projectSettingsOpen, setProjectSettingsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  /** La marca abre «Acerca de…»; al cerrar, el foco vuelve a ella. */
  const aboutTrigger = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<SVGSVGElement | null>(null);
  const insertionBar = useRef<ComponentInsertionBarHandle | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const [titleBlockOpen, setTitleBlockOpen] = useState(false);
  /** Propiedades/Avisos: el mismo Drawer lateral con dos entradas. */
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const openShortcuts = useCallback(() => {
    // El Inspector es una capa nativa del navegador y quedaría por encima del
    // diálogo; el referente de atajos se abre sin esa competencia.
    setPropertiesOpen(false);
    setShortcutsOpen(true);
  }, []);
  const openConnections = useCallback(() => {
    setPropertiesOpen(false);
    setConnectionsOpen(true);
  }, []);
  const [sheetView, setSheetView] = useState<'propiedades' | 'avisos'>('propiedades');
  /**
   * «Guardar como…» sin File System Access API: el navegador no tiene selector
   * donde pedir el nombre, así que se pide acá antes de descargar.
   */
  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const [saveAsTarget, setSaveAsTarget] = useState<'cade' | 'mixo'>('cade');
  /** Copias buenas conservadas en el navegador, independientes del archivo actual. */
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryEntries, setRecoveryEntries] = useState<RecoveryEntry[]>([]);
  /** Primer clic de un cable: origen. El segundo clic lo cierra. */
  const [wireStart, setWireStart] = useState<{ x: number; y: number } | null>(null);
  // Drop de archivos: profundidad de `dragenter` para que el aviso no parpadee
  // al pasar sobre los hijos del layout.
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  /**
   * Pulsos momentáneos en curso, por `${documento}:${registro}`. Un pulsador
   * (8000-8007) se acciona y vuelve solo, así que su soltada es un `setTimeout`;
   * el handle vive acá —claveado por documento y registro, así se pueden pulsar
   * dos botones a la vez y dos pestañas con los mismos ids de registro no se
   * cancelan la soltada— para poder reiniciar el pulso con un segundo clic y
   * para cancelarlo cuando la simulación se detiene (S5) o la app se desmonta.
   * Son de la corrida activa: accionar otra pestaña agenda en SU clave.
   */
  const pulseTimers = useRef(new Map<string, number>());

  // El reloj corre para la corrida activa aunque se esté mirando otra pestaña:
  // el dueño sigue simulando y el paso aceptado se publica en SU registro.
  const clockRunning = run?.running ?? false;
  useEffect(() => {
    if (!clockRunning) return;
    const id = window.setInterval(
      () => updateSimulation((state) => advanceClock(state, SIMULATION_TICK_MS)),
      SIMULATION_TICK_MS,
    );
    return () => window.clearInterval(id);
  }, [clockRunning, updateSimulation]);

  /**
   * Cancela los pulsos pendientes. Se llama al detener la simulación y al
   * desmontar: un `setTimeout` vivo después de parar volvería a accionar el
   * componente en una corrida que ya terminó (S5), y al desmontar apuntaría al
   * `setState` de un componente que ya no existe.
   */
  const clearPulses = useCallback(() => {
    for (const handle of pulseTimers.current.values()) window.clearTimeout(handle);
    pulseTimers.current.clear();
  }, []);

  // Desmontaje: ningún timer sobrevive a la app.
  useEffect(() => clearPulses, [clearPulses]);

  /**
   * Cierra la corrida del dueño: invalida su sesión, cancela sus pulsos y deja el
   * registro cerrado con su motivo. En modo all detiene TODO el conjunto.
   */
  const finishRun = useCallback(
    (ownerId: DocumentId, reason: 'detenido' | 'falla' | 'transporte') => {
      const current = simulationRef.current;
      if (runOf(current, ownerId) === null) return;
      const ids = current.mode === 'all' ? [...current.participants] : [ownerId];
      for (const id of ids) sessions.sessionFor(id).stop();
      updateSimulation((state) => endRun(state, ownerId));
      // El registro cierra con su propio motivo. La fila de la falla se escribió
      // antes, en el observador; `endLog` es idempotente, así que un segundo
      // cierre no reescribe el motivo real.
      for (const id of ids) {
        updateDoc(id, (doc) => {
          const log = endLog(doc.eventLog, reason, performance.now());
          return log === doc.eventLog ? doc : { ...doc, eventLog: log };
        });
      }
      clearPulses();
    },
    [sessions, updateSimulation, updateDoc, clearPulses],
  );

  /** La parada pedida por el usuario sobre la corrida vigente (single o todos). */
  const stopSimulation = useCallback((): void => {
    const current = simulationRef.current;
    if (!isSimulationActive(current)) return;
    const ids = participantIdsOf(current);
    for (const id of ids) sessions.sessionFor(id).stop();
    updateSimulation((state) => endAllRuns(state));
    for (const id of ids) {
      updateDoc(id, (doc) => {
        const log = endLog(doc.eventLog, 'detenido', performance.now());
        return log === doc.eventLog ? doc : { ...doc, eventLog: log };
      });
    }
    clearPulses();
    cue('simulación detiene');
  }, [sessions, updateSimulation, updateDoc, clearPulses]);


  /**
   * Acciona un pulsador momentáneo y agenda su vuelta. Un segundo clic durante
   * el pulso lo reinicia —no lo apaga— porque el aparato es un pulsador y no un
   * interruptor: se cancela el handle anterior y se vuelve a agendar.
   *
   * La apretada y la soltada van al documento que recibió el clic
   * (`updateRun(state, documentId, …)`), no a `ownerId`: en modo all no hay
   * dueño único —cada participante tiene su corrida— y un participante también
   * puede accionar sus pulsadores. En modo single `documentId` es el dueño, así
   * que el comportamiento es el mismo de siempre.
   *
   * La duración es `MOMENTARY_PULSE_MS`, que se deriva del paso del reloj de
   * simulación justamente para que el solver alcance a muestrear el contacto:
   * el razonamiento completo está junto a la constante
   * (`model/component-spec.ts`).
   */
  const strikeMomentary = useCallback(
    (documentId: DocumentId, id: number, code: number) => {
      const token = runOf(simulationRef.current, documentId)?.token ?? null;
      if (token === null) return;
      const key = `${documentId}:${id}`;
      const pending = pulseTimers.current.get(key);
      if (pending !== undefined) {
        // El segundo clic reinicia el pulso: el anterior se suelta antes de que
        // suene la nueva apretada, así el par press/release queda balanceado.
        window.clearTimeout(pending);
        cue('pulsador suelta');
      }
      updateSimulation((state) =>
        updateRun(state, documentId, (current) => ({
          ...current,
          pressed: [...applyClick([...current.pressed], id, code)],
        })),
      );
      cue('pulsador aprieta');
      pulseTimers.current.set(
        key,
        window.setTimeout(() => {
          pulseTimers.current.delete(key);
          // Sólo la corrida que agendó el pulso puede soltarlo: si el documento
          // se detuvo y volvió a arrancar, este handle ya no manda. Y lo suelta
          // en su documento: el id de registro puede repetirse en otra pestaña.
          updateSimulation((state) => releaseMomentary(state, documentId, token, id));
          cue('pulsador suelta');
        }, MOMENTARY_PULSE_MS),
      );
    },
    [updateSimulation],
  );

  /** Aviso enfocado desde el panel: se resalta en rojo en el lienzo. */
  const [focusMark, setFocusMark] = useState<{ ids: number[]; at: Point | null } | null>(null);
  /**
   * Revisión del texto con la que cada documento retuvo su corte. La marca del
   * lienzo pertenece a **su documento** —dueño y revisión—, no a la pestaña que
   * se mire: A no marca la hoja de B y editar A retira la marca, igual que con
   * un solo documento. Es una referencia de identidad, no un estado eléctrico.
   */
  const [faultMarkRevision, setFaultMarkRevision] = useState<Readonly<Record<DocumentId, string>>>({});
  const startingRef = useRef(false);
  /**
   * Último frame que sonó (S5). La simulación se recalcula cada 100 ms aunque
   * nada cambie, así que los cues de simulación salen de comparar contra este
   * ref —bobinas que se energizan o se desenergizan, protecciones que
   * disparan— y nunca de un re-render (S4).
   */
  const audioFrame = useRef<{ energized: ReadonlySet<string>; tripped: ReadonlySet<number> }>({
    energized: new Set<string>(),
    tripped: new Set<number>(),
  });
  const fileInput = useRef<HTMLInputElement | null>(null);
  /**
   * Guardado: secuencia creciente y cola de escrituras. Una finalización vieja
   * nunca gana a una revisión posterior ni marca el documento equivocado.
   * Los espejos se actualizan en efectos para comparar contra lo que hay en
   * pantalla cuando la escritura en vuelo termina.
   */
  const saveSequence = useRef(0);
  const saveChain = useRef<Promise<unknown>>(Promise.resolve());
  const fileNameRef = useRef(fileName);
  useEffect(() => {
    fileNameRef.current = fileName;
  }, [fileName]);

  // El grosor de cable es una variable CSS: el lienzo la consume en `diagram.css`.
  useEffect(() => {
    document.documentElement.style.setProperty('--wire-w', String(wireStroke(settings.wireWidth)));
  }, [settings.wireWidth]);

  useEffect(() => {
    applyAppearance(mode, styleMode);
    persistMode(mode);
    persistStyle(styleMode);
  }, [mode, styleMode]);

  // El estilo cambia los defaults, nunca las preferencias explícitas. La
  // grilla sigue siendo una preferencia del lienzo fuera de Config v1.
  useEffect(() => {
    setStyleDefaults(styleMode);
    setShowGrid(gridForStyle(styleMode));
  }, [styleMode]);

  /**
   * Aviso al pie, con el cue opcional de S3: el mensaje de error, el rechazo y
   * las confirmaciones del camino de archivo son los mismos puntos que suenan.
   */
  const flash = useCallback((message: string, sonido?: SoundEvent) => {
    if (sonido) cue(sonido);
    toast(message, { duration: 2200 });
  }, []);

  /** Dueño capturado al abrir el diálogo de nombre de «Guardar como…». */
  const saveAsOwner = useRef<DocumentId | null>(null);
  /** Revisión que se estaba guardando cuando se abrió ese diálogo. */
  const saveAsRevision = useRef<number | null>(null);
  /**
   * Revisión vigente por documento: contenido más atajos, monótona. Se observa
   * al capturar un guardado y otra vez al terminar, así una finalización vieja
   * compara contra lo que realmente hay en pantalla.
   */
  const revisions = useRef<RevisionBook>(emptyRevisions());
  /** Cierre pendiente: la pestaña sigue abierta hasta que el usuario decida. */
  const [closeRequest, setCloseRequest] = useState<CloseRequest | null>(null);
  const closeRequestRef = useRef<CloseRequest | null>(null);
  /**
   * Observa el contenido y los atajos del dueño y devuelve su revisión vigente.
   * Síncrona y monótona: sirve para capturar antes de cualquier espera y para
   * volver a comprobar después.
   */
  const revisionFor = useCallback((doc: OpenDocument): number => {
    const observed = observeRevision(revisions.current, doc.id, doc.state.text, doc.bindings);
    revisions.current = observed.book;
    return observed.revision;
  }, []);

  /** Todo lo que identifica el guardado de un documento; nunca se relee después. */
  const saveContextOf = useCallback(
    (doc: OpenDocument): SaveContext => ({
      documentId: doc.id,
      revision: revisionFor(doc),
      text: doc.state.text,
      fileName: doc.name,
      mode: doc.mode,
      handle: doc.fileHandle,
      sidecarHandle: doc.sidecarHandle,
      bindings: doc.bindings,
    }),
    [revisionFor],
  );

  /** Contexto vigente del dueño, o `null` si ya no está abierto. */
  const liveContext = useCallback(
    (id: DocumentId): SaveContext | null => {
      const doc = documentById(documentsRef.current, id);
      return doc === null ? null : saveContextOf(doc);
    },
    [saveContextOf],
  );

  /**
   * Qué documentos abiertos podrían ser dueños del destino elegido. La
   * comparación la prueba el navegador (`isSameEntry`); si no puede, el destino
   * queda sin prueba y no se sobrescribe.
   */
  const ownershipOfDestination = useCallback(
    async (ownerId: DocumentId, destination: FileSystemFileHandle): Promise<DestinationOwnership> => {
      const probes: DestinationProbe[] = [];
      for (const id of documentsRef.current.ids) {
        const doc = documentById(documentsRef.current, id);
        if (doc === null) continue;
        for (const owned of [doc.fileHandle, doc.sidecarHandle]) {
          if (owned === null) continue;
          probes.push({ ownerId: id, match: await sameEntry(owned, destination) });
        }
      }
      return destinationOwnership(ownerId, probes);
    },
    [],
  );

  /**
   * Descarta los transitorios de la vista: colocación, previews, cable a medio
   * dibujar y el foco de un aviso. No toca el dibujo, su historial ni la corrida
   * del dueño: mirar otra pestaña no detiene la simulación de la anterior.
   */
  const resetViewTransients = useCallback(() => {
    setPlacing(null);
    setPreview(null);
    setWireStart(null);
    setFaultDialog(null);
    setFocusMark(null);
  }, []);

  /**
   * Enfoca una pestaña ya abierta. Cambiar de pestaña no es un evento de la
   * corrida: la simulación sigue con su dueño, se marque donde se marque.
   */
  const focusTab = useCallback(
    (id: DocumentId): void => {
      if (documentsRef.current.activeId === id) return;
      resetViewTransients();
      setDocuments((docs) => selectDocument(docs, id));
    },
    [resetViewTransients],
  );

  const selectTab = useCallback(
    (id: DocumentId): void => {
      if (documentsRef.current.activeId === id) return;
      focusTab(id);
    },
    [focusTab],
  );

  /**
   * Quita una pestaña ya decidida: cerrar el activo elige la de la derecha y, si
   * no hay, la de la izquierda; cerrar una de fondo no cambia la activa. Cerrar
   * la última deja una vista en blanco utilizable.
   */
  const closeTarget = useCallback(
    (id: DocumentId): void => {
      revisions.current = forgetRevision(revisions.current, id);
      // Cerrar el dueño invalida su sesión y cancela lo que hubiera agendado.
      sessions.close(id);
      updateSimulation((state) => closeOwner(state, id));
      setFaultMarkRevision((prev) => withoutFaultMark(prev, id));
      // Cerrar una pestaña de fondo no toca la vista ni los transitorios de la
      // activa: sólo se descartan cuando el cierre cambia lo que se muestra.
      if (documentsRef.current.activeId === id) resetViewTransients();
      setDocuments((docs) => {
        const next = closeDocument(docs, id);
        if (next.activeId !== null) return next;
        return openDocumentTab(next, { state: createEditor(blankDocument()), name: DEFAULT_FILE_NAME }).state;
      });
    },
    [resetViewTransients, sessions, updateSimulation],
  );

  /**
   * Pide cerrar una pestaña. Un documento sucio no se descarta por su cuenta: se
   * abre la decisión Guardar / Descartar / Cancelar sobre ESA pestaña. Un
   * participante de la simulación no se cierra: primero se detiene.
   */
  const requestClose = useCallback(
    (id: DocumentId): void => {
      const target = documentById(documentsRef.current, id);
      if (target === null) return;
      const sim = simulationRef.current;
      const isParticipant = sim.ownerId === id || (sim.mode === 'all' && sim.participants.includes(id));
      if (isParticipant) {
        flash('no se puede cerrar el documento en simulación: detené la simulación primero', 'rechazo');
        return;
      }
      if (!target.state.dirty) {
        closeTarget(id);
        return;
      }
      const request: CloseRequest = { id, name: target.name, step: 'choose', revision: revisionFor(target) };
      closeRequestRef.current = request;
      setCloseRequest(request);
    },
    [closeTarget, revisionFor, flash],
  );

  const onViewChange = useCallback((view: { x: number; y: number; k: number }): void => {
    const id = documentsRef.current.activeId;
    if (id === null) return;
    setDocuments((docs) => setDocumentViewport(docs, id, view));
  }, []);

  /**
   * Giro o espejo con guardia: un componente con cables no se puede orientar.
   * Los bornes salen de los extremos de cable y el giro cambia la caja de
   * conexión, así que la tabla y el netlist podrían cambiar. Se bloquea la
   * selección completa y se explica el motivo, en vez de girar unos sí y otros no.
   */
  const orientSelection = useCallback(
    (action: OrientationAction) => {
      if (!state || editingLocked) return;
      const blocked = orientationBlock(state);
      if (blocked) {
        const what = action === 'mirror-h' || action === 'mirror-v' ? 'espejar' : 'girar';
        flash(
          `No se puede ${what} ${blocked}: tiene cables conectados. Desconectá los cables primero.`,
          'error',
        );
        return;
      }
      setState(applyOrientation(state, action));
    },
    [state, editingLocked, flash],
  );

  /**
   * Desbloqueo temprano del audio (S8, bug #22 de `cuelume`): el primer clic o
   * tecla real carga el motor dentro del gesto. `unlock()` fuera de un gesto
   * resuelve `false` y el audio queda mudo para siempre.
   */
  useEffect(() => {
    armAudio();
  }, []);

  /**
   * Anexa un documento ya validado y lo activa. Es el único camino de
   * apertura: input, selector, drop, ejemplos y «Nuevo» pasan por acá. Abrir no
   * reemplaza ni guarda: agrega una pestaña y deja las demás intactas.
   */
  const openText = useCallback(
    (
      text: string,
      name: string,
      handle: FileSystemFileHandle | null = null,
      options: { bindings?: Record<string, string>; mode?: DocumentMode } = {},
    ) => {
      const mode = options.mode ?? 'cade';
      const hash = drawingHash(text);
      const bindings = options.bindings
        ? writeComponentBindings(hash, options.bindings, { drawingHash: hash, sourceName: name }).bindings
        : readBindingsForDocument(name, hash).bindings;
      setDocuments(
        (docs) =>
          openDocumentTab(docs, {
            state: createEditor(text),
            name,
            mode,
            fileHandle: handle,
            sidecarHandle: null,
            bindings,
            activeSheet: 0,
            viewport: null,
            rowVisibility: null,
          }).state,
      );
      // Abrir no detiene nada: una corrida pertenece a su documento y sigue con
      // él aunque la pestaña nueva pase a estar adelante.
      resetViewTransients();
    },
    [resetViewTransients],
  );

  /**
   * Abre un archivo cargado: si es un `.mixo`, extrae el dibujo y las keys; si
   * es un `.cad`/`.cade`, sigue el camino compatible. Devuelve si abrió.
   */
  const openLoaded = useCallback(
    (text: string, name: string, handle: FileSystemFileHandle | null = null): boolean => {
      const inspection = inspectTextForOpen(text);
      if (inspection.kind === 'rejected') {
        if (inspection.reason === 'bad-keys' && inspection.drawing !== null) {
          // El documento actual NO se toca y el archivo original NO se reescribe.
          // La recuperación es una copia nueva con nombre de `.cad`.
          const drawing = inspection.drawing;
          toast('no se cargó: los atajos del proyecto no son válidos', {
            duration: 8000,
            action: {
              label: 'Recuperar dibujo como copia',
              onClick: () => {
                downloadCade(drawing, cadFileName(name));
                toast('dibujo recuperado como copia; el archivo original no se tocó');
              },
            },
          });
          void recoveryStore.list(projectIdFor(name)).then((entries) => {
            if (entries.length > 0) {
              toast(`hay ${entries.length} copia(s) recuperable(s) en este navegador`, {
                action: {
                  label: 'Ver copias',
                  onClick: () => {
                    setRecoveryEntries(entries);
                    setRecoveryOpen(true);
                  },
                },
              });
            }
          });
        } else {
          flash('no se cargó: el proyecto no contiene un esquema CADe_SIMU', 'error');
        }
        return false;
      }
      if (inspection.kind === 'mixo-valid') {
        openText(inspection.bundle.drawing, name, handle, {
          bindings: inspection.keys.bindings,
          mode: 'mixo',
        });
        return true;
      }
      openText(text, name, handle);
      return true;
    },
    [flash, openText],
  );

  /**
   * El contenido es abrible si es un `.cad` o un `.mixo` con dibujo CADe. Un
   * sidecar roto llega hasta `openLoaded`, que ofrece recuperar el dibujo; un
   * archivo que ni siquiera es CADe se corta antes de preguntar por guardar.
   */
  const isValidOpenText = useCallback((text: string): boolean => canAttemptOpen(text), []);

  /** «Nuevo»: un dibujo en blanco independiente, por el mismo camino validado. */
  const newProject = useCallback(() => {
    if (!openLoaded(blankDocument(), DEFAULT_FILE_NAME)) return;
    flash('proyecto nuevo', 'proyecto nuevo');
  }, [openLoaded, flash]);

  /**
   * Escribe el sidecar de atajos junto al destino. La primera vez pide el
   * handle; después reescribe el mismo. Sin selectores, lo descarga.
   *
   * Devuelve el handle que el destino deja reutilizable, o `null` si no hay uno.
   * Adoptarlo es tarea de la finalización, la única que sabe si esta escritura
   * sigue siendo la vigente del documento capturado.
   */
  const writeSidecar = useCallback(
    async (
      ownerId: DocumentId,
      text: string,
      sidecar: FileSystemFileHandle | null,
      cadName: string,
      bindings: Readonly<Record<string, string>>,
    ): Promise<FileSystemFileHandle | null> => {
      const hasBindings = Object.keys(bindings).length > 0;
      if (!hasBindings && sidecar === null) return null;
      const hash = drawingHash(text);
      const metadata: ComponentShortcuts = { version: 2, drawingHash: hash, sourceName: cadName, bindings };
      writeComponentBindings(hash, bindings, { drawingHash: hash, sourceName: cadName });
      if (!hasFileSystemAccess()) {
        if (hasBindings) downloadSidecar(cadName, metadata);
        return sidecar;
      }
      let handle = sidecar;
      if (handle === null) {
        try {
          handle = await pickSidecarHandle(sidecarFileName(cadName));
        } catch {
          flash('el .cad se guardó sin los atajos: no se pudo abrir el selector del sidecar', 'error');
          return null;
        }
        if (handle === null) {
          flash('el .cad se guardó sin el archivo de atajos', 'error');
          return null;
        }
      }
      // Los atajos de otra pestaña no se pisan: el destino tiene que estar libre
      // o ser el del propio documento, y sin prueba tampoco se escribe.
      const ownership = await ownershipOfDestination(ownerId, handle);
      if (!mayOverwrite(ownership)) {
        flash(
          ownership === 'other'
            ? `el .cad se guardó sin los atajos: «${handle.name}» pertenece a otro documento abierto`
            : `el .cad se guardó sin los atajos: no se pudo comprobar que «${handle.name}» no sea de otra pestaña`,
          'error',
        );
        return sidecar;
      }
      try {
        await writeHandle(handle, serializeSidecar(metadata));
        return handle;
      } catch {
        flash('el .cad se guardó pero falló la escritura de los atajos', 'error');
        return sidecar;
      }
    },
    [flash, ownershipOfDestination],
  );

  const exportComponentShortcuts = useCallback((): void => {
    const bindings = componentShortcuts.bindings;
    if (Object.keys(bindings).length === 0) {
      flash('no hay atajos para exportar');
      return;
    }
    const hash = state ? drawingHash(state.text) : '';
    downloadSidecar(fileName, { version: 2, drawingHash: hash, sourceName: fileName, bindings });
  }, [componentShortcuts, state, fileName, flash]);

  const importSidecarFile = useCallback(
    async (file: File): Promise<void> => {
      const parsed = parseSidecar(await file.text());
      if (!parsed) {
        flash('el archivo de atajos no es válido', 'error');
        return;
      }
      const hash = state ? drawingHash(state.text) : '';
      if (parsed.drawingHash && hash !== parsed.drawingHash) {
        flash('los atajos son de otro dibujo; revisalos', 'error');
      }
      setComponentShortcuts(writeComponentBindings(hash, parsed.bindings, { drawingHash: hash, sourceName: fileName }));
      flash(`${Object.keys(parsed.bindings).length} atajos importados`, 'abrir archivo');
    },
    [state, fileName, flash],
  );

  const importComponentShortcuts = useCallback((): void => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) void importSidecarFile(file);
    };
    input.click();
  }, [importSidecarFile]);

  /**
   * Escribe la revisión capturada en el destino capturado. Devuelve el desenlace
   * y la identidad del sidecar que ese destino aporta; adoptar handle, nombre y
   * marca de limpio es tarea de la finalización, que es la única que sabe si la
   * captura sigue vigente.
   *
   * Antes de tocar el archivo se comprueba que el destino no pertenezca a otra
   * pestaña abierta: pisar el archivo de otro documento perdería datos que el
   * usuario no eligió perder. Se escriben los MISMOS bytes que se verificaron; no
   * se vuelve a serializar después de la comprobación.
   */
  const writeDocument = useCallback(
    async (
      capture: SaveSnapshot,
      destination: FileSystemFileHandle,
      sidecar: FileSystemFileHandle | null,
    ): Promise<SaveWritten> => {
      const ownership = await ownershipOfDestination(capture.documentId, destination);
      if (!mayOverwrite(ownership)) {
        flash(
          ownership === 'other'
            ? `no se guardó: «${destination.name}» pertenece a otro documento abierto`
            : `no se guardó: no se pudo comprobar que «${destination.name}» no pertenezca a otro documento abierto`,
          'error',
        );
        return { outcome: 'failed', sidecarHandle: null };
      }
      // Los atajos son los capturados al empezar, aunque la pestaña visible haya
      // cambiado o el editor haya seguido trabajando.
      const native = isMixoFileName(destination.name);
      const hash = drawingHash(capture.text);
      const bindings = capture.bindings;
      const payload = buildVerifiedDocumentBytes({
        drawing: capture.text,
        native,
        ...(native
          ? {
              keys: serializeSidecar({ version: 2, drawingHash: hash, sourceName: destination.name, bindings }),
              manifest: { format: 'cademixo' as const, version: 1 as const, sourceName: destination.name },
            }
          : {}),
      });
      if (payload === null) {
        flash('no se guardó: la revisión no coincide con los bytes a escribir', 'error');
        return { outcome: 'failed', sidecarHandle: null };
      }
      // El adaptador conserva primero la generación previa, escribe y espera
      // el cierre, y confirma por relectura antes de rotar las copias.
      const published = await publishRevision({ handle: destination, bytes: payload.bytes, store: recoveryStore });
      if (!published.ok) {
        const advice =
          published.reason === 'preserve-failed'
            ? ' no se tocó el archivo; probá Guardar como…'
            : '';
        flash(`no se guardó: ${published.detail}.${advice}`, 'error');
        return { outcome: 'failed', sidecarHandle: null };
      }
      writeComponentBindings(hash, bindings, { drawingHash: hash, sourceName: destination.name });
      // Todo vive adentro del `.mixo`: el sidecar hermano deja de tener sentido.
      const written = native
        ? null
        : await writeSidecar(capture.documentId, capture.text, sidecar, destination.name, bindings);
      return { outcome: 'confirmed', sidecarHandle: written };
    },
    [flash, ownershipOfDestination, writeSidecar],
  );

  /**
   * «Guardar» y «Guardar como…» para UNA pestaña concreta.
   *
   * `'save'` puede reescribir el archivo abierto; `'save-as'` siempre pide
   * destino (o descarga). La validación va primero: escribir sobre el archivo
   * del usuario es irreversible, así que un documento que no re-parsea igual no
   * se escribe por ningún camino.
   *
   * Todo lo que identifica el guardado se captura ANTES del primer selector o
   * espera: dueño, revisión, texto, nombre, modo, handles y atajos inmutables. Un
   * selector que responde tarde no escribe en otra pestaña ni en otra revisión, y
   * una escritura en curso termina en su destino capturado pero sólo adopta
   * handle y limpia la marca si su dueño sigue siendo el capturado.
   */
  const saveDocumentFor = useCallback(
    async (
      ownerId: DocumentId | null,
      mode: 'save' | 'save-as',
      targetArg?: 'cade' | 'mixo',
    ): Promise<SaveResolution> => {
      const owner = ownerId === null ? null : documentById(documentsRef.current, ownerId);
      if (owner === null) return { outcome: 'failed', applied: false, unchanged: false };
      const target = targetArg ?? owner.mode;
      if (!roundTrips(owner.state.text)) {
        flash('no se guardó: el documento no re-parsea igual', 'error');
        return { outcome: 'failed', applied: false, unchanged: false };
      }
      const capture = beginSave(saveContextOf(owner), saveSequence.current + 1);
      saveSequence.current = capture.sequence;
      // «Guardar como…» NUNCA reescribe el archivo abierto, aunque haya handle:
      // siempre pide destino (o abre el diálogo de nombre en el fallback).
      const openHandle = mode === 'save' ? capture.handle : null;
      const action = planSaveAction({
        hasHandle: openHandle !== null,
        browserSupportsPickers: hasFileSystemAccess(),
      });

      let destination = openHandle;
      let sidecar = capture.sidecarHandle;
      if (action === 'pick-location') {
        // Se sugiere el `.cad` normalizado; el nombre que queda en pantalla es
        // el del archivo que el usuario eligió.
        try {
          destination = await pickSaveHandle(suggestedSaveName(capture.fileName, target === 'mixo'), target === 'mixo');
        } catch {
          flash('no se guardó: no se pudo abrir el selector de destino', 'error');
          return { outcome: 'failed', applied: false, unchanged: false };
        }
        if (destination === null) {
          flash('no se guardó: no se eligió destino', 'error');
          return { outcome: 'cancelled', applied: false, unchanged: false };
        }
        // El selector pudo tardar: si el documento cambió o se cerró mientras
        // estaba abierto, el destino elegido ya no corresponde a esta revisión.
        if (!isLiveSource(capture, liveContext(capture.documentId))) {
          flash('no se guardó: el documento cambió mientras se elegía el destino', 'error');
          return { outcome: 'cancelled', applied: false, unchanged: false };
        }
        // Otro archivo es otro sidecar: ese destino lo elige su propio guardado.
        sidecar = null;
      }

      // Sin selectores, «Guardar como…» pregunta el nombre en un diálogo propio.
      if (action === 'download' && mode === 'save-as') {
        saveAsOwner.current = capture.documentId;
        saveAsRevision.current = capture.revision;
        setSaveAsTarget(target);
        setSaveAsOpen(true);
        return { outcome: 'cancelled', applied: false, unchanged: true };
      }

      const native = destination ? isMixoFileName(destination.name) : target === 'mixo';
      const name = destination ? destination.name : suggestedSaveName(capture.fileName, native);

      // Dos guardados seguidos se escriben en orden: una finalización anterior no
      // puede sobrescribir la revisión posterior aunque termine más tarde.
      const run = async (): Promise<SaveWritten> => {
        if (destination !== null) return writeDocument(capture, destination, sidecar);
        const hash = drawingHash(capture.text);
        const bindings = capture.bindings;
        const payload = buildVerifiedDocumentBytes({
          drawing: capture.text,
          native,
          ...(native
            ? {
                keys: serializeSidecar({ version: 2, drawingHash: hash, sourceName: name, bindings }),
                manifest: { format: 'cademixo' as const, version: 1 as const, sourceName: name },
              }
            : {}),
        });
        if (payload === null) {
          flash('no se guardó: la revisión no coincide con los bytes a descargar', 'error');
          return { outcome: 'failed', sidecarHandle: sidecar };
        }
        downloadBytes(payload.bytes, name);
        if (native) {
          // Todo vive adentro del `.mixo` descargado: el sidecar hermano deja de
          // tener sentido para este documento.
          updateDoc(capture.documentId, (doc) => (doc.sidecarHandle === null ? doc : { ...doc, sidecarHandle: null }));
          writeComponentBindings(hash, bindings, { drawingHash: hash, sourceName: name });
          return { outcome: 'download-started', sidecarHandle: null };
        }
        const written = await writeSidecar(capture.documentId, capture.text, sidecar, name, bindings);
        writeComponentBindings(hash, bindings, { drawingHash: hash, sourceName: name });
        return { outcome: 'download-started', sidecarHandle: written };
      };
      const chained = saveChain.current.then(run, run);
      saveChain.current = chained.catch(() => {});
      const written = await chained;

      // La comparación final usa el estado del DUEÑO capturado, no el de la
      // pestaña visible: una finalización vieja no limpia otro documento.
      const live = liveContext(capture.documentId);
      const unchanged = isLiveSource(capture, live);
      const applied = isCurrentSave(capture, written.outcome, live, saveSequence.current);
      if (applied) {
        const adopted = destination;
        if (adopted !== null) {
          updateDoc(capture.documentId, (doc) => ({
            ...doc,
            fileHandle: adopted,
            name: adopted.name,
            mode: isMixoFileName(adopted.name) ? 'mixo' : 'cade',
            sidecarHandle: written.sidecarHandle,
            state: markSaved(doc.state),
          }));
          cue('guardar');
        }
      } else if (written.outcome === 'download-started') {
        flash(`descarga iniciada: ${name}; el archivo aún no está confirmado`);
      }
      return { outcome: written.outcome, applied, unchanged };
    },
    [flash, saveContextOf, liveContext, writeDocument, writeSidecar, updateDoc],
  );

  /** «Guardar» y «Guardar como…» de la pestaña visible. */
  const saveDocument = useCallback(
    async (mode: 'save' | 'save-as', targetArg?: 'cade' | 'mixo'): Promise<SaveOutcome> =>
      (await saveDocumentFor(documentsRef.current.activeId, mode, targetArg)).outcome,
    [saveDocumentFor],
  );

  /**
   * Decide el cierre pendiente de una pestaña sucia.
   *
   * `descartar` cierra sólo el objetivo nombrado. `guardar` cierra únicamente
   * con un guardado confirmado de la revisión sin cambios; si el navegador sólo
   * inició una descarga, se avisa que el archivo no está confirmado y se pide un
   * «sí» aparte. Cancelar, un guardado fallido o cancelado, o ediciones
   * posteriores a la captura dejan la pestaña abierta y sucia.
   */
  const resolveCloseRequest = useCallback(
    async (choice: CloseChoice): Promise<void> => {
      const request = closeRequestRef.current;
      if (request === null) return;
      const decide = (next: CloseRequest | null): void => {
        closeRequestRef.current = next;
        setCloseRequest(next);
      };
      if (choice === 'cancelar') {
        decide(null);
        return;
      }
      const live = documentById(documentsRef.current, request.id);
      if (live === null) {
        decide(null);
        return;
      }
      if (choice === 'descartar') {
        // La confirmación se dio sobre una revisión concreta: si el documento
        // cambió mientras el aviso estaba abierto, lo nuevo no se pierde.
        if (request.step === 'unconfirmed' && revisionFor(live) !== request.revision) {
          flash(`no se cerró «${request.name}»: cambió mientras decidías`, 'rechazo');
          decide(null);
          return;
        }
        decide(null);
        closeTarget(request.id);
        return;
      }
      // «Guardar» guarda ESA pestaña, no la que esté visible. La decisión usa lo
      // que el guardado afirma de sí mismo: el estado de React puede llegar un
      // render después del await.
      const resolution = await saveDocumentFor(request.id, 'save');
      const decision = resolveClose('guardar', {
        save: resolution.outcome,
        unchanged: resolution.unchanged,
        clean: resolution.applied,
      });
      if (decision.askUnconfirmedDownload) {
        decide({ ...request, step: 'unconfirmed', revision: request.revision });
        return;
      }
      decide(null);
      if (decision.close) {
        closeTarget(request.id);
        return;
      }
      if (resolution.outcome === 'failed' || resolution.outcome === 'cancelled') return;
      flash(`no se cerró «${request.name}»: el guardado no confirmó esta revisión`, 'rechazo');
    },
    [closeTarget, flash, revisionFor, saveDocumentFor],
  );

  /**
   * Abrir: con selectores se conserva el handle para poder reescribir después
   * ese mismo archivo. Sin soporte queda el input oculto de siempre.
   *
   * Abrir nunca reemplaza ni guarda: anexa una pestaña y deja las demás como
   * estaban, incluida su marca de cambios. Por eso ya no hay pregunta previa por
   * un documento sucio; la decisión vive en el cierre de esa pestaña.
   *
   * Cancelar es silencio; que el selector no se pueda abrir es otra cosa y se
   * avisa, porque si no el usuario ve que no pasa nada y no sabe por qué.
   */
  const openDocument = useCallback(async (): Promise<void> => {
    if (!hasFileSystemAccess()) {
      fileInput.current?.click();
      return;
    }
    let picked: Awaited<ReturnType<typeof pickOpenHandle>>;
    try {
      picked = await pickOpenHandle();
    } catch {
      flash('no se pudo abrir el selector de archivos', 'error');
      return;
    }
    if (!picked) return;
    // Dos selecciones de la MISMA entrada escribible no crean dos escritores:
    // se enfoca la pestaña que ya la tiene. La igualdad la prueba el navegador.
    const sameWriter = await findWriterFor(documentsRef.current, picked.handle);
    if (sameWriter !== null) {
      focusTab(sameWriter);
      toast(`«${documentById(documentsRef.current, sameWriter)?.name ?? ''}» ya está abierto`);
      return;
    }
    const { text, name } = await loadFile(picked.file);
    if (!isValidOpenText(text)) {
      flash('no se cargó: el archivo no parece un esquema CADe_SIMU', 'error');
      return;
    }
    if (!openLoaded(text, name, picked.handle)) return;
    cue('abrir archivo');
  }, [openLoaded, isValidOpenText, flash, focusTab]);

  /**
   * Drop de un archivo CADe sobre la app (S1). La extensión no importa: se
   * valida el contenido, así también entra un `.cad` renombrado.
   *
   * Abrir anexa: el documento que ya estaba abierto conserva sus cambios y su
   * marca. Descartar trabajo es una decisión del cierre de esa pestaña, no un
   * efecto colateral de abrir otro archivo.
   */
  const openDropped = useCallback(
    async (file: File): Promise<void> => {
      const { text, name } = await loadFile(file);
      if (!isValidOpenText(text)) {
        flash('no se cargó: el archivo no parece un esquema CADe_SIMU', 'error');
        return;
      }
      if (!openLoaded(text, name)) return;
      cue('abrir archivo');
      toast(`abierto ${name}`);
    },
    [flash, openLoaded, isValidOpenText],
  );

  /**
   * El nombre ya elegido en el diálogo: se descarga con ése y se adopta como
   * nombre del documento.
   *
   * La validación se repite acá y no se delega en `saveDocument`: el diálogo
   * puede haber quedado abierto mientras el documento cambiaba, y escribir sin
   * validar es irreversible. Tampoco se vuelve a llamar a `saveDocument` con
   * `'save-as'`, que reabriría el diálogo en un bucle. Limpio sólo si el texto
   * en pantalla sigue siendo el que se descargó.
   */
  const saveAsConfirmed = useCallback(
    (chosen: string): void => {
      setSaveAsOpen(false);
      // El diálogo pertenece a la pestaña que lo abrió, aunque el foco haya
      // cambiado mientras estaba visible.
      const ownerId = saveAsOwner.current;
      if (ownerId === null) return;
      const owner = documentById(documentsRef.current, ownerId);
      if (owner === null) return;
      // La descarga es de la revisión que se estaba guardando: si el documento
      // cambió mientras el diálogo estaba abierto, no se descarga otra cosa.
      const revision = saveAsRevision.current;
      if (revision === null || revisionFor(owner) !== revision) {
        flash('no se guardó: el documento cambió mientras se elegía el nombre', 'error');
        return;
      }
      if (!roundTrips(owner.state.text)) {
        flash('no se guardó: el documento no re-parsea igual', 'error');
        return;
      }
      const name = normalizeSaveName(chosen);
      if (name === null) return;
      const text = owner.state.text;
      const native = isMixoFileName(name);
      const hash = drawingHash(text);
      const bindings = owner.bindings;
      const payload = buildVerifiedDocumentBytes({
        drawing: text,
        native,
        ...(native
          ? {
              keys: serializeSidecar({ version: 2, drawingHash: hash, sourceName: name, bindings }),
              manifest: { format: 'cademixo' as const, version: 1 as const, sourceName: name },
            }
          : {}),
      });
      if (payload === null) {
        flash('no se guardó: la revisión no coincide con los bytes a descargar', 'error');
        return;
      }
      // Invalida cualquier guardado en vuelo: esta descarga es otra revisión.
      saveSequence.current += 1;
      downloadBytes(payload.bytes, name);
      if (native) {
        updateDoc(ownerId, (doc) => (doc.sidecarHandle === null ? doc : { ...doc, sidecarHandle: null }));
      } else {
        void writeSidecar(ownerId, text, owner.sidecarHandle, name, bindings);
      }
      writeComponentBindings(hash, bindings, { drawingHash: hash, sourceName: name });
      flash(`descarga iniciada: ${name}; el archivo aún no está confirmado`);
    },
    [flash, revisionFor, updateDoc, writeSidecar],
  );

  /** Abre el inventario de copias; nunca modifica el archivo del documento. */
  const openRecovery = useCallback(async (): Promise<void> => {
    setRecoveryEntries(await recoveryStore.list(projectIdFor(fileNameRef.current)));
    setRecoveryOpen(true);
  }, []);

  const downloadRecovery = useCallback(
    (entry: RecoveryEntry): void => {
      // La copia conserva su extensión: si es un `.mixo`, sus bytes incluyen
      // dibujo, atajos y manifiesto; renombrarla a `.cad` los perdería al
      // volver a guardar.
      const name = entry.name;
      downloadBytes(entry.bytes, name);
      flash(`descarga iniciada: ${name}; el archivo original no se reparó`);
    },
    [flash],
  );

  const deleteRecovery = useCallback(async (entry: RecoveryEntry): Promise<void> => {
    await recoveryStore.delete({ projectId: entry.projectId, revisionId: entry.revisionId });
    setRecoveryEntries(await recoveryStore.list(projectIdFor(fileNameRef.current)));
  }, []);

  /** Copia limpia para CADe, sin cambiar el archivo ni el modo actual. */
  const exportToCade = useCallback(async (): Promise<void> => {
    if (!state) return;
    if (!roundTrips(state.text)) {
      flash('no se exportó: el documento no re-parsea igual', 'error');
      return;
    }
    const name = suggestedSaveName(fileName, false);
    if (!hasFileSystemAccess()) {
      downloadCade(state.text, name);
      flash(`exportado ${name}`, 'guardar como');
      return;
    }
    let picked: FileSystemFileHandle | null;
    try {
      picked = await pickSaveHandle(name, false);
    } catch {
      flash('no se exportó: no se pudo abrir el selector de destino', 'error');
      return;
    }
    if (!picked) return;
    try {
      await writeHandle(picked, state.text);
      flash(`exportado ${picked.name}`, 'guardar como');
    } catch {
      flash('no se exportó: no se pudo escribir el archivo', 'error');
    }
  }, [state, fileName, flash]);

  /**
   * Arranque con el primer ejemplo. StrictMode monta los efectos dos veces:
   * abrir anexa, así que la muestra se pide una sola vez por sesión de montaje.
   */
  const sampleStarted = useRef(false);
  useEffect(() => {
    if (sampleStarted.current) return;
    sampleStarted.current = true;
    void loadSample(SAMPLES[0]!).then((text) => {
      if (!openLoaded(text, SAMPLES[0]!.name)) flash('no se cargó el ejemplo de arranque', 'error');
    });
  }, [openLoaded, flash]);

  const project = useMemo(() => (state ? projectOf(state) : null), [state]);
  /**
   * Hoja activa del documento, limitada a las que el dibujo realmente tiene:
   * una hoja que ya no existe no puede quedar seleccionada.
   */
  const activeSheet = clampSheet(activeDoc?.activeSheet ?? 0, project?.sheets.length ?? 0);
  const setActiveSheet = useCallback(
    (index: number): void => {
      setDocuments((docs) => {
        if (docs.activeId === null) return docs;
        return setDocumentSheet(docs, docs.activeId, index, project?.sheets.length ?? 0);
      });
    },
    [project?.sheets.length],
  );

  const display = useMemo(() => {
    if (!state || !preview) return project;
    return projectOf(applyDrag(state, preview));
  }, [state, preview, project]);

  const sheet = display?.sheets[activeSheet];
  const records = useMemo(() => {
    if (!display || !sheet) return [];
    return display.records.slice(sheet.startRecord, sheet.endRecord);
  }, [display, sheet]);

  const selection = useMemo(() => new Set(state?.selection ?? []), [state]);

  /**
   * Geometría del cajetín de la hoja ACTIVA: su propio trailer, no el último
   * del documento. Con varias páginas el último trailer es el de la última, y
   * dibujarlo acá mostraba el cajetín de otra hoja.
   */
  const titleLayout = useMemo(
    () =>
      titleBlockLayout(
        project ? titleBlockOfSheet(project, activeSheet) : null,
        rowVisibility ?? DEFAULT_VISIBLE_ROWS,
      ),
    [project, activeSheet, rowVisibility],
  );

  /**
   * El cajetín y la configuración de página escriben el ÚLTIMO trailer del
   * texto (`title-block.ts`), no el de la hoja visible. Mientras la hoja activa
   * no sea la última, aplicar esos cambios escribiría en otra página: se
   * bloquea la escritura en vez de mentir.
   */
  const titleWritable = project !== null && activeSheet === project.sheets.length - 1;

  // Si la última edición confirmada dejó su red final, se reutiliza: representa
  // exactamente el texto actual y el mismo alcance (documento completo).
  const network = useMemo(() => {
    const shared = state ? takeCommittedNetwork(state) : null;
    return shared ?? buildNetwork(project?.records ?? [], 'app');
    // Sólo el documento decide la red: cambiar la selección no puede reconstruirla
    // ni arrastrar al circuito, que ahora la reutiliza.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, state?.text]);
  /**
   * La red comprometida del documento visible se registra en SU dueño: el motor
   * de ese documento la reutiliza, y el de otra pestaña no la ve nunca.
   */
  useEffect(() => {
    if (documentId === null) return;
    sessions.setNetwork(documentId, network);
  }, [documentId, network, sessions]);

  /**
   * Los registros del dueño son los de SU documento, aunque se esté mirando otra
   * pestaña: si ese dibujo cambia, la corrida se recarga con el texto vigente y
   * nunca con el de la hoja visible de otro.
   */
  useEffect(() => {
    if (runDocument === null) return;
    const records = projectOf(runDocument.state).records;
    updateSimulation((state) => setRunRecords(state, runDocument.id, records));
  }, [runDocument, updateSimulation]);
  const findings = useMemo(() => validate(project?.records ?? [], network), [project, network]);
  /**
   * Fase por cable para el lienzo: sólo Neon y Clara pintan L1/L2/L3 con colores
   * distintos. Memoizado por documento y red; los otros estilos no pagan el netlist.
   */
  const phaseByWire = useMemo<Map<number, PhaseTag> | null>(() => {
    if (styleMode !== 'neon' && styleMode !== 'clara') return null;
    if (!project) return null;
    return phasesByWire(project.records, network);
  }, [styleMode, project, network]);
  // El corte de la última simulación se suma a los avisos del documento con su
  // propia ubicación, para que el lienzo lo marque igual que cualquier aviso.
  const faultAviso = useMemo(
    () => (lastFault && project ? faultFinding(project.records, lastFault) : null),
    [lastFault, project],
  );
  const allFindings = faultAviso ? [...findings, faultAviso] : findings;
  /**
   * Marca del corte del documento visible: sale del corte retenido de ESE
   * documento, con su dueño y su revisión. Mirar otra pestaña no la pinta ahí y
   * volver a su dueño la repinta en el punto del corte; editarlo la retira.
   */
  const faultMark = useMemo(() => {
    if (documentId === null || faultAviso === null) return null;
    if (faultMarkRevision[documentId] !== state?.text) return null;
    return { ids: [...faultAviso.ids], at: faultAviso.at ?? null };
  }, [documentId, faultAviso, faultMarkRevision, state?.text]);

  /**
   * Posición de cada conmutador. Un conmutador que comparte designador con una
   * protección es su contacto auxiliar: no se acciona por separado, sigue al
   * disyuntor (`sim/apparatus.ts`). El circuito armado sale del dibujo: la
   * alimentación viene de los símbolos de alimentación y, como en CADeSimu, las
   * protecciones que el usuario no cerró quedan abiertas (lo resuelve
   * `openProtectionsOf` al cargar el circuito del dueño).
   */
  const positions = useMemo(() => {
    if (!project) return {};
    return changeoverPositions(project.records, protectionStates, changeovers);
  }, [project, protectionStates, changeovers]);

  /**
   * Filas del panel de controles fijados: cada fijado resuelto contra los
   * registros comprometidos de ESTE dibujo. La guardia se repite al accionar,
   * así que una fila que perdió su aparato o su elegibilidad lo dice con
   * palabras en vez de ofrecer un botón que no hace nada.
   */
  const pinnedItems = useMemo<PinnedControlItem[]>(() => {
    if (!project || !state) return [];
    const records = project.records;
    const accionados = new Set(pressedRecords);
    return pinnedBoard.items.map((pin) => {
      const resolved = resolvePinned(records, pin);
      if (!resolved.ok) {
        return {
          pin,
          label: `Registro ${pin.recordId}`,
          state: '',
          usable: false,
          reason: PIN_REJECTION_TEXT[resolved.reason],
        };
      }
      return {
        pin,
        label: pinnedLabel(records, resolved.record),
        state: controlStateText(resolved.record, { running, pressed: accionados, positions }),
        usable: running && pinnedBoard.revision === state.text,
        reason: null,
      };
    });
  }, [project, state, pinnedBoard, pressedRecords, running, positions]);

  /**
   * Un paso de simulación: el estado del solver más los temporizadores que ya
   * cumplieron el retardo. El plan es puro y se deriva del dueño: el render no
   * muta nada y el lienzo no se queda un paso atrás.
   */
  const stepTimers = useMemo(() => (shownRun === null ? null : timerPlanOf(shownRun)), [shownRun]);

  const step = useMemo(() => {
    if (!running || !shownRun || !accepted || stepTimers === null) return null;
    return {
      state: accepted,
      timerReady: stepTimers.timerReady,
      fault: shownRun.fault,
    };
  }, [running, shownRun, accepted, stepTimers]);

  const simulation = step === null ? null : step.state;
  const timerReady = step === null ? NO_TIMER_READY : step.timerReady;

  /**
   * Despacha `simulate` por participante (single o todos). En modo all cada
   * participante lleva su propio registro externo (bobinas de los otros) para
   * el acople por designador (plan 010, corte 4).
   */
  useEffect(() => {
    const simState = simulationState;
    const ids = participantIdsOf(simState);
    for (const ownerId of ids) {
      const current = runOf(simState, ownerId);
      if (current === null || !current.running || current.snapshot === null) continue;
      const external = externalEnergizedFor(simState, ownerId);
      const runKey = dispatchKeyOf(current, external);
      if (current.lastDispatchKey === runKey) continue;
      const token = current.token;
      const openRecords = openProtectionsOf(current.records, current.protections);
      const inputs = simulationInputsOf(current, external);
      updateSimulation((state) => withDispatchKey(state, ownerId, token, runKey));
      const session = sessions.sessionFor(ownerId);
      void (async () => {
        const loadOutcome = await session.ensureLoad({ records: current.records, openRecords });
        if (!isCurrentRun(simulationRef.current, ownerId, token)) return;
        if (!loadOutcome.ok) {
          updateSimulation((state) => clearAccepted(state, ownerId, token));
          return;
        }
        updateSimulation((state) =>
          loadAccepted(state, {
            documentId: ownerId,
            token,
            revision: loadOutcome.revision,
            snapshot: loadOutcome.snapshot,
          }),
        );
        const outcome = await session.simulate({ records: current.records, openRecords, inputs });
        if (!isCurrentRun(simulationRef.current, ownerId, token)) return;
        if (outcome.ok) {
          updateSimulation((state) =>
            frameAccepted(state, { documentId: ownerId, token, revision: outcome.revision, result: outcome.result }),
          );
          return;
        }
        if (outcome.transportFailed) {
          finishRun(ownerId, 'transporte');
          return;
        }
        updateSimulation((state) =>
          frameFailed(state, { documentId: ownerId, token, transportFailed: false }),
        );
      })();
    }
  }, [simulationState, sessions, updateSimulation, finishRun]);

  /**
   * Paso **ya aceptado** para audio/avisos. En modo single es el dueño; en
   * modo all es el documento visible (si participa y corre).
   */
  const runFrame = useMemo(() => {
    const source = allMode ? shownRun : run;
    if (source === null || !source.running || source.accepted === null) return null;
    return {
      documentId: source.documentId,
      token: source.token,
      records: source.records,
      state: source.accepted,
      tripped: source.tripped,
      fault: source.fault,
    };
  }, [allMode, run, shownRun]);

  /**
   * Estado retenido del paso anterior: se avanza en un efecto, no durante el
   * render, para que un doble render (StrictMode) no lo adelante dos pasos.
   * El solver igual lee el paso ANTERIOR: el efecto se aplica después del commit
   * y React vacía los efectos pendientes antes del próximo render, así que la
   * secuencia de conjuntos energizados es la misma que antes.
   *
   * El reinicio también vive acá (sin paso cuando se detiene): así el último
   * efecto del último commit es siempre el que deja el valor, y un efecto
   * pendiente del tick anterior no puede reponer el estado de una corrida vieja.
   */
  useEffect(() => {
    const energized: ReadonlySet<string> = runFrame
      ? new Set<string>(runFrame.state.energized)
      : new Set<string>();
    const tripped: ReadonlySet<number> = new Set<number>(runFrame?.tripped ?? NO_RECORDS);
    const previous = audioFrame.current;
    audioFrame.current = { energized, tripped };
    // Detener la simulación no es un flanco: sin paso no hay nada que sonar.
    if (!runFrame) return;
    for (const part of energized) {
      if (!previous.energized.has(part)) cue('bobina energizada');
    }
    for (const part of previous.energized) {
      if (!energized.has(part)) cue('bobina desenergizada');
    }
    for (const id of tripped) {
      if (!previous.tripped.has(id)) cue('protección disparada');
    }
  }, [runFrame]);

  /**
   * Registro de simulación: observa el paso **ya aceptado** y las protecciones
   * disparadas, sin volver a llamar al solver ni leer el DOM. Sólo anota
   * cambios de la muestra: un frame repetido no inventa flancos. Se escribe en
   * el registro del DUEÑO, así el de A no aparece en B ni al revés.
   */
  useEffect(() => {
    if (!runFrame) return;
    const ownerId = runFrame.documentId;
    const records = runFrame.records;
    const now = performance.now();
    updateDoc(ownerId, (doc) => {
      const log = observeSample(
        doc.eventLog,
        {
          energized: runFrame.state.energized,
          tripped: runFrame.tripped.map(String),
          fault: runFrame.fault ? { detail: 'Falla eléctrica detectada' } : null,
        },
        now,
        (id) => eventTargetIn(records, id),
      );
      return log === doc.eventLog ? doc : { ...doc, eventLog: log };
    });
  }, [runFrame, updateDoc]);

  /**
   * Un corte detectado es un flanco: CADe para la simulación y muestra el error.
   * El dueño puede estar en segundo plano: el corte se le atribuye por nombre y
   * el diálogo lo dice, en vez de aparentar que es del documento visible.
   */
  useEffect(() => {
    const ownerId = faultedParticipantOf(simulationState);
    if (ownerId === null) return;
    const faulted = runOf(simulationState, ownerId)?.fault ?? null;
    if (faulted === null) return;
    const owner = documentById(documentsRef.current, ownerId);
    finishRun(ownerId, 'falla');
    cue('error');
    // La marca se retiene con la revisión del dibujo del DUEÑO: se dibuja cuando
    // ese documento es el visible y su texto sigue siendo el del corte.
    const revision = owner?.state.text;
    if (revision !== undefined) {
      setFaultMarkRevision((prev) =>
        prev[ownerId] === revision ? prev : { ...prev, [ownerId]: revision },
      );
    }
    // El mismo corte entra al sistema de avisos del documento visible cuando el
    // dueño es el documento visible: queda en la lista y marca el punto.
    if (documentsRef.current.activeId === ownerId) {
      // Un corte nuevo reemplaza el foco anterior: la marca que se ve es la suya.
      setFocusMark(null);
      setSheetView('avisos');
      setPropertiesOpen(true);
      setFaultDialog({ fault: faulted, source: null });
      return;
    }
    setFaultDialog({ fault: faulted, source: owner?.name ?? '' });
  }, [simulationState, finishRun]);

  // Editar el esquema invalida un corte de simulación previo: el aviso dejaría
  // de describir el dibujo actual y la marca quedaría en un punto ya movido.
  // La marca de «Ir» no se borra acá: cada documento la guarda con la revisión
  // en la que se pidió, y sólo se dibuja si el texto sigue siendo ése. Cambiar
  // de pestaña no edita: el corte retenido de cada documento es suyo.
  const editWatch = useRef<{ id: DocumentId | null; text: string }>({ id: null, text: '' });
  useEffect(() => {
    const previous = editWatch.current;
    const text = state?.text ?? '';
    editWatch.current = { id: documentId, text };
    setFocusMark(null);
    if (documentId === null || previous.id !== documentId || previous.text === text) return;
    updateSimulation((current) => clearRetainedFault(current, documentId));
    setFaultMarkRevision((prev) => withoutFaultMark(prev, documentId));
  }, [documentId, state?.text, updateSimulation]);

  /**
   * Un cambio comprometido del dibujo invalida los controles fijados: editar,
   * deshacer, rehacer, abrir y reemplazar el documento cambian `state.text`.
   * La comparación es por el texto (no por el `EditorState`, el preview de
   * arrastre ni el nombre del archivo): mover la selección o la paleta no
   * vacía nada, y en cambio un id reusado o un designador repetido sí. La lista
   * no se rearma sola al deshacer: se vuelve a fijar a mano.
   */
  useEffect(() => {
    setPinnedBoard((prev) =>
      prev.items.length === 0 || prev.revision === state?.text ? prev : { revision: null, items: [] },
    );
  }, [state?.text]);

  /**
   * «Ir» de una vista de sólo lectura: abre la hoja del aparato con el encuadre
   * existente y lo señala con una marca neutra. No selecciona ni acciona el
   * aparato —no es un clic en el símbolo— y no edita el dibujo.
   */
  const irARegistro = useCallback(
    (recordId: number, sheet: number): void => {
      if (!project) return;
      const sheets = project.sheets.length;
      if (sheets === 0) return;
      setActiveSheet(Math.max(0, Math.min(sheets - 1, sheet)));
      setSheetFitToken((t) => t + 1);
      setLocate({ ids: [recordId] });
    },
    [project],
  );

  /** «Ir» del registro de simulación: el mismo traslado, con el destino tipado. */
  const irAEvento = useCallback(
    (target: SimulationEventTarget): void => irARegistro(target.recordId, target.sheet),
    [irARegistro],
  );

  /**
   * Cambiar de hoja a mano descarta la marca de «Ir» de la hoja anterior y
   * cancela colocación, previews y cable a medio dibujar: nada pendiente de la
   * hoja oculta puede caer sobre la visible.
   */
  const cambiarHoja = useCallback(
    (index: number): void => {
      setLocate(null);
      setPlacing(null);
      setPreview(null);
      setWireStart(null);
      setActiveSheet(index);
    },
    [setLocate, setActiveSheet],
  );

  /** Por qué «Nueva hoja» no está disponible; `null` cuando se puede pedir. */
  const addSheetBlocked = useMemo((): string | null => {
    if (editingLocked) return 'no se agregó la hoja: hay una simulación en curso';
    if (project === null) return 'no se agregó la hoja: no hay documento abierto';
    const reason = addSheetBlockReason(project);
    return reason === null ? null : addSheetMessage(reason);
  }, [project, editingLocked]);

  /**
   * «Nueva hoja»: una página en blanco al final del documento activo.
   *
   * El dueño se captura antes de tocar nada y el cambio entra en UNA sola
   * actualización suya: texto, hoja activa y nada más. El candidato ya viene
   * verificado contra los bytes reales; si el texto cambió mientras tanto, no se
   * aplica. La marca de «Ir», la colocación, el preview y el cable a medio
   * dibujar son de la página anterior y se descartan como al cambiar de hoja.
   */
  const nuevaHoja = useCallback((): void => {
    if (addSheetBlocked !== null) {
      flash(addSheetBlocked, 'rechazo');
      return;
    }
    const owner = activeDocument(documentsRef.current);
    if (owner === null) {
      flash(addSheetMessage('empty'), 'rechazo');
      return;
    }
    const result = addSheetCandidate(owner.state.text);
    if (!result.ok) {
      flash(result.message, 'rechazo');
      return;
    }
    setLocate(null);
    setPlacing(null);
    setPreview(null);
    setWireStart(null);
    // El estado se arma desde el documento VIGENTE del dueño, no desde la copia
    // capturada: si el texto no es el que se verificó, no se aplica nada.
    updateDoc(owner.id, (doc) =>
      doc.state.text !== result.text.slice(0, doc.state.text.length)
        ? doc
        : { ...doc, state: appendSheet(doc.state, result), activeSheet: result.sheetIndex },
    );
    setSheetFitToken((token) => token + 1);
  }, [addSheetBlocked, flash, setLocate, updateDoc]);

  /**
   * Aviso de arranque: usa el MISMO resultado que el badge (este `step`), no un
   * `simulate()` aparte que no veía `pressed`, `timers`, `changeovers` ni
   * `latched` y podía contradecirlo. Por eso espera al primer paso calculado, y
   * sólo avisa cuando el dueño de la corrida es el documento visible.
   */
  const startAnnounced = useRef<number | null>(null);
  useEffect(() => {
    if (!startPending || !simulation || run === null) return;
    if (startAnnounced.current === run.token) return;
    startAnnounced.current = run.token;
    const count = simulation.energized.length;
    flash(
      simulation.stable
        ? `simulando · ${count} aparato${count === 1 ? '' : 's'} energizado${count === 1 ? '' : 's'}`
        : 'la maniobra no converge: revisá los enclavamientos',
      simulation.stable ? undefined : 'error',
    );
  }, [startPending, simulation, run, flash]);

  /** Registros cuyo aparato quedó energizado: bobina, lámpara o motor. */
  const live = useMemo(() => {
    const out = new Set<number>();
    if (!simulation || !project) return out;
    const loaded = new Set<number>();
    for (const id of simulation.loads) loaded.add(Number(id.split(':')[0]));
    for (const rec of project.records) {
      if (rec.kind !== 'component') continue;
      if (simulation.energized.includes(apparatusKey(rec)) || loaded.has(rec.id)) out.add(rec.id);
    }
    return out;
  }, [simulation, project]);

  /**
   * Mandos detectados del dibujo comprometido: se recalculan al cambiar el
   * documento o la hoja, sin lista guardada. Las lámparas leen el mismo conjunto
   * de aparatos energizados que pinta el lienzo.
   */
  const detectedControls = useMemo(() => {
    const empty: { buttons: CircuitButtonRow[]; lamps: CircuitLampRow[] } = { buttons: [], lamps: [] };
    if (!project || !state) return empty;
    const records = project.records;
    const found = detectCircuitControls(records, activeSheet);
    const pressed = new Set(pressedRecords);
    return {
      buttons: found.buttons.map((rec) => {
        const estado = controlStateText(rec, { running, pressed, positions });
        return {
          id: rec.id,
          label: pinnedLabel(records, rec),
          state: estado,
          on: controlLampOn(estado),
          usable: running,
        };
      }),
      lamps: found.lamps.map((rec) => ({
        id: rec.id,
        label: pinnedLabel(records, rec),
        lit: live.has(rec.id),
        color: rec.lampColor === null ? null : LAMP_COLORS[rec.lampColor],
      })),
    };
  }, [project, state, activeSheet, pressedRecords, running, positions, live]);

  /** Sentido de giro por motor, leído de la topología trifásica (no del contactor). */
  const motorDirection = useMemo(
    () =>
      simulation
        ? new Map<number, 1 | -1>(simulation.motorDirections.map((d) => [d.recordId, d.direction] as [number, 1 | -1]))
        : new Map<number, 1 | -1>(),
    [simulation],
  );

  /**
   * Motores energizados (S10): los mismos que el lienzo dibuja girando, pero
   * contados sobre el DUEÑO de la corrida —sus registros comprometidos y su paso
   * aceptado—, no sobre la hoja visible.
   *
   * El zumbido es uno solo para todos, así que lo único que hace falta es la
   * cantidad: la amplitud sale de ella y tiene techo. Mirar otra pestaña no
   * cambia qué se simula, así que tampoco cambia qué suena.
   */
  const humMotors = useMemo(
    () => (run === null ? 0 : energizedMotorsOf(run.records, run.accepted)),
    [run?.records, run?.accepted],
  );
  /** La corrida del dueño está andando (no la de la pestaña visible). */
  const humRunning = run?.running ?? false;
  /** Hay corrida y su dueño no es el documento visible: zumbido de fondo. */
  const humBackground = run !== null && runOwnerId !== documentId;

  /**
   * Zumbido del motor (S10): sigue a la CORRIDA, no a la pestaña visible. Se
   * enciende en el flanco de un motor que pasa a estar energizado y baja a 0
   * cuando deja de haber alguno, cuando se detiene la simulación, con el mute
   * maestro y con el interruptor propio apagado. Con el dueño en otra pestaña
   * no se calla: pasa a segundo plano, atenuado y más opaco (`fondo`), y vuelve
   * a primer plano al volver a su pestaña. La pestaña oculta la resuelve
   * `motor-hum.ts`.
   *
   * `setMotorHum` es idempotente: repetir el mismo estado no reinicia el ataque
   * ni hace clic, así que este efecto puede correr en cada frame sin sonar de
   * más. No toca los cues ni pasa por el coalescer.
   */
  useEffect(() => {
    setMotorHum({
      motoresEnergizados: humMotors,
      simulando: humRunning,
      fondo: humBackground,
      ajustes: { silenciado: settings.silenciado, sonidoMotor: settings.sonidoMotor },
    });
  }, [humMotors, humRunning, humBackground, settings.silenciado, settings.sonidoMotor]);

  /**
   * Contactos cerrados en este estado: la hoja se dibuja apoyada.
   *
   * El solver informa los dispositivos que conducen, pero un contacto auxiliar
   * no está entre ellos: su estado lo manda el aparato del mismo designador.
   * Por eso además se miran los contactos NA (7000/2001) de un aparato
   * energizado y se abren los NC (7001) del mismo aparato.
   *
   * El conmutador (8018) es el caso aparte: de sus dos salidas sólo una
   * conduce, y "apoyada" es la de la posición de reposo. El lienzo rota las dos
   * cuchillas al revés, así que hay que decirle cuál está apoyada.
   */
  const closedContacts = useMemo(() => {
    const out = new Set<number>();
    if (!simulation || !project) return out;
    const byId = new Map(project.records.map((r) => [r.id, r]));
    // Conmutados de tres bornes: tienen dos tiros (0-1 en reposo, 0-2 al
    // accionar) y el símbolo está dibujado en una de las dos poses, así que el
    // registro cuenta con el tiro que le toca según su polaridad: para un
    // aparato de reposo abierto (8003) la pose activa es el 0-2, y para uno de
    // reposo cerrado (8015) es el 0-1. Sin esto el símbolo se dibujaría al
    // revés en uno de los dos casos.
    const twoThrow = new Set<number>();
    for (const device of snapshot ? snapshot.devices : []) {
      if (device.id.endsWith(':0-2')) twoThrow.add(Number(device.id.split(':')[0]));
    }
    for (const id of simulation.closed) {
      const [head, pair] = id.split(':');
      const recordId = Number(head);
      const rec = byId.get(recordId);
      if (rec && isChangeover(rec.code)) {
        if ((positions[String(recordId)] ?? 0) === 0) out.add(recordId);
        continue;
      }
      if (rec && twoThrow.has(recordId)) {
        const wants = specOf(rec.code).rest === 'closed' ? '0-1' : '0-2';
        if (pair !== wants) continue;
      }
      out.add(recordId);
    }
    for (const rec of project.records) {
      if (rec.kind !== 'component') continue;
      if (rec.code !== 7000 && rec.code !== 7001 && rec.code !== 2001) continue;
      const live = simulation.energized.includes(apparatusKey(rec));
      if (rec.code === 7001) {
        if (!live) out.add(rec.id);
        else out.delete(rec.id);
      } else if (live) {
        out.add(rec.id);
      }
    }
    return out;
  }, [simulation, project, positions, snapshot]);

  /**
   * Tramos con tensión y sentido de la corriente: lazo completo desde la fase,
   * a través de la carga energizada, de vuelta por el retorno hasta el neutro.
   * `reversed` marca los tramos cuya corriente va contra el sentido del trazo,
   * para que el dibujo lea "fase -> carga -> neutro" y no dos flujos que
   * entran a la carga desde los dos lados.
   */
  const { carrying: liveWires, reversed: reversedWires } = useMemo(() => {
    if (!simulation) return { carrying: new Set<number>(), reversed: new Set<number>() };
    return { carrying: new Set<number>(simulation.flow.carrying), reversed: new Set<number>(simulation.flow.reversed) };
  }, [simulation, project]);

  /** Estado visual por componente para animar el lienzo. */
  const visualStates = useMemo(
    () =>
      visualStatesOf(project?.records ?? [], {
        simulating: running,
        live,
        closed: closedContacts,
        pressed: new Set(pressedRecords),
        tripped: new Set(trippedProtections),
        timerReady,
      }),
    [project, running, live, closedContacts, pressedRecords, trippedProtections, timerReady],
  );

  /**
   * **Simular documento**: arranca SÓLO el documento seleccionado. Sólo puede
   * haber una corrida: si otra pestaña está simulando, primero se detiene. El
   * dueño se captura antes de esperar, y la respuesta se aplica únicamente si esa
   * corrida —documento y token— sigue siendo la vigente.
   */
  const startSimulation = async (): Promise<void> => {
    const owner = activeDocument(documentsRef.current);
    if (owner === null) return;
    const ownerProject = projectOf(owner.state);
    if (!ownerProject) {
      flash('el dibujo no tiene alimentación: agregá un símbolo de fase y otro de neutro', 'error');
      return;
    }
    const active = activeRun(simulationRef.current);
    if (active !== null) {
      const activeName = documentsRef.current.byId[active.documentId]?.name ?? '';
      flash(
        `no se puede simular otro documento: hay una simulación en curso en «${activeName}»; detenela primero`,
        'rechazo',
      );
      return;
    }
    if (startingRef.current) return;
    startingRef.current = true;
    const ownerId = owner.id;
    const begun = updateSimulation((state) => beginRun(state, { documentId: ownerId, records: ownerProject.records }));
    const started = runOf(begun, ownerId);
    if (started === null) {
      startingRef.current = false;
      return;
    }
    const token = started.token;
    try {
      setFaultDialog(null);
      // Un nuevo arranque invalida el corte anterior y su marca en el lienzo.
      setFocusMark(null);
      setFaultMarkRevision((prev) => withoutFaultMark(prev, ownerId));
      const openRecords = openProtectionsOf(ownerProject.records, started.protections);
      // La red y la sesión son las de ESTE documento.
      sessions.setNetwork(ownerId, network);
      const session = sessions.sessionFor(ownerId);
      const epochBefore = session.currentEpoch;
      const outcome = await session.ensureLoad({ records: ownerProject.records, openRecords });
      // Un paro, un cierre o un dibujo distinto durante el vuelo deja este
      // arranque sin dueño: no se reanuda la corrida.
      if (!isCurrentRun(simulationRef.current, ownerId, token)) return;
      // Si un paro movió la generación durante el vuelo (más allá del propio
      // incremento que el load hace sobre la generación), tampoco.
      if (session.currentEpoch > epochBefore + 1) {
        updateSimulation((state) => endRun(state, ownerId));
        return;
      }
      if (!outcome.ok) {
        // Sin revisión cargada aceptada (fallo de build o transporte): no se
        // puede afirmar “sin alimentación” desde un pendiente o un fallo del motor.
        updateSimulation((state) => endRun(state, ownerId));
        if (outcome.error?.code === 'circuit_build_failed') {
          flash('el dibujo no tiene alimentación: agregá un símbolo de fase y otro de neutro', 'error');
        }
        return;
      }
      updateSimulation((state) =>
        loadAccepted(state, {
          documentId: ownerId,
          token,
          revision: outcome.revision,
          snapshot: outcome.snapshot,
        }),
      );
      // Registro nuevo sólo en el arranque aceptado: un intento fallido o viejo
      // no borra el registro anterior, que sigue disponible para inspección.
      updateDoc(ownerId, (doc) => ({
        ...doc,
        eventLog: beginLog(performance.now(), { energized: [], tripped: [], fault: null }),
        eventLogHash: drawingHash(doc.state.text),
      }));
      cue('simulación inicia');
      // El aviso lo da el efecto, con el primer paso aceptado por la sesión: el
      // mismo resultado que muestra el badge del pie.
    } finally {
      startingRef.current = false;
    }
  };

  /**
   * Simular todos los documentos (plan 010, corte 4): arranca todos los
   * documentos abiertos como participantes congelados. All-or-none: si alguno
   * no carga, no se publica ningún paso y no queda corrida a medias.
   */
  const startAllSimulation = async (): Promise<void> => {
    const docs = documentsRef.current;
    const ids = docs.ids;
    if (ids.length === 0) return;
    if (isSimulationActive(simulationRef.current)) {
      flash('hay una simulación en curso; detenela primero', 'rechazo');
      return;
    }
    if (startingRef.current) return;
    const participants: Array<{ id: DocumentId; records: CadeRecordModel[]; name: string; project: ReturnType<typeof projectOf> & object }> = [];
    for (const id of ids) {
      const doc = docs.byId[id];
      if (!doc) continue;
      const p = projectOf(doc.state);
      if (!p) {
        flash(`no se puede simular todos: «${doc.name}» no tiene alimentación`, 'error');
        return;
      }
      participants.push({ id, records: p.records, name: doc.name, project: p });
    }
    if (participants.length === 0) return;
    startingRef.current = true;
    const begun = updateSimulation((state) =>
      beginAllRun(state, { participants: participants.map((p) => ({ documentId: p.id, records: p.records })) }),
    );
    if (begun.mode !== 'all') {
      startingRef.current = false;
      return;
    }
    const startedIds = participants.map((p) => p.id);
    const failAll = (failedId: DocumentId, reason: string): void => {
      for (const id of startedIds) {
        const session = sessions.sessionFor(id);
        session.stop();
      }
      // La parada queda etiquetada con el documento que no cargó: no es el Stop
      // del usuario, así que `endAllRuns` (sin etiqueta) sería mentir (S2).
      updateSimulation((state) => endRun(state, failedId));
      for (const id of startedIds) {
        updateDoc(id, (doc) => {
          const log = endLog(doc.eventLog, 'falla', performance.now());
          return log === doc.eventLog ? doc : { ...doc, eventLog: log };
        });
      }
      clearPulses();
      flash(reason, 'error');
    };
    try {
      setFaultDialog(null);
      setFocusMark(null);
      // Cargar todos antes de publicar ninguno (all-or-none).
      const loaded: Array<{ id: DocumentId; token: number; revision: number; snapshot: import('../engine/index.ts').CircuitSnapshot; records: CadeRecordModel[]; name: string }> = [];
      for (const p of participants) {
        const run = runOf(simulationRef.current, p.id);
        if (!run) { failAll(p.id, `no se pudo iniciar la simulación de «${p.name}»`); return; }
        const token = run.token;
        setFaultMarkRevision((prev) => withoutFaultMark(prev, p.id));
        const openRecords = openProtectionsOf(p.records, run.protections);
        const net = buildNetwork(p.records, 'app');
        sessions.setNetwork(p.id, net);
        const session = sessions.sessionFor(p.id);
        const epochBefore = session.currentEpoch;
        const outcome = await session.ensureLoad({ records: p.records, openRecords });
        if (!isCurrentRun(simulationRef.current, p.id, token) || simulationRef.current.mode !== 'all') return;
        if (session.currentEpoch > epochBefore + 1) { failAll(p.id, `la simulación de «${p.name}» fue invalidada`); return; }
        if (!outcome.ok) { failAll(p.id, `no se pudo cargar «${p.name}» para simular todos`); return; }
        loaded.push({ id: p.id, token, revision: outcome.revision, snapshot: outcome.snapshot, records: p.records, name: p.name });
      }
      // Publicar todos juntos.
      for (const item of loaded) {
        if (!isCurrentRun(simulationRef.current, item.id, item.token) || simulationRef.current.mode !== 'all') return;
        updateSimulation((state) => loadAccepted(state, { documentId: item.id, token: item.token, revision: item.revision, snapshot: item.snapshot }));
        updateDoc(item.id, (doc) => ({
          ...doc,
          eventLog: beginLog(performance.now(), { energized: [], tripped: [], fault: null }),
          eventLogHash: drawingHash(doc.state.text),
        }));
      }
      cue('simulación inicia');
    } finally {
      startingRef.current = false;
    }
  };

  /**
   * El único Play/Stop actúa sobre LA CORRIDA, no sobre la pestaña visible: con
   * A simulando y B a la vista, el control detiene a A.
   */
  const toggleSimulation = (): void => {
    // El botón es un gesto real: sirve para desbloquear el audio aunque el
    // usuario haya llegado hasta acá sin tocar nada más.
    unlockAudio();
    if (isSimulationActive(simulationRef.current)) {
      stopSimulation();
      return;
    }
    void startSimulation();
  };

  const selectedRecords = useMemo(() => {
    if (!project || !state) return [];
    const ids = new Set(state.selection);
    return project.records.filter((r) => ids.has(r.id));
  }, [project, state]);

  const shortcutTarget = useMemo(() => {
    if (selectedRecords.length !== 1) return null;
    const rec = selectedRecords[0]!;
    if (rec.kind !== 'component') return null;
    // Sin designador no hay identidad estable: el id se renumera al guardar en CADe.
    if (rec.designator === '') return null;
    if (!isPushable(rec.code) && !isChangeover(rec.code) && !isProtectionCode(rec.code)) return null;
    const designator = apparatusKey(rec);
    return { designator, keys: componentShortcuts.bindings[designator] ?? null };
  }, [selectedRecords, componentShortcuts]);

  /**
   * Control fijable de la selección: un único componente que se accione solo y
   * que la guardia acepte. Un cable, una protección, el auxiliar de una
   * protección o una multi-selección no ofrecen la acción.
   */
  const pinSelection = useMemo(() => {
    if (!project || selectedRecords.length !== 1) return null;
    const rec = selectedRecords[0]!;
    if (pinRejection(project.records, rec) !== null) return null;
    const pin = pinOf(rec);
    return {
      record: rec,
      label: pinnedLabel(project.records, rec),
      pinned: pinnedBoard.items.some((item) => sameControl(item, pin)),
    };
  }, [project, selectedRecords, pinnedBoard.items]);

  const assignComponentShortcut = useCallback(
    (keys: string | null): void => {
      if (!shortcutTarget) return;
      const { designator } = shortcutTarget;
      if (keys !== null) {
        const check = checkComponentBinding(keys, designator, componentShortcuts.bindings, getBindings());
        if (!check.ok) {
          flash(
            check.reason === 'conflict'
              ? `esa tecla ya la usa «${check.conflictWith}»`
              : 'combinación no válida o reservada',
            'error',
          );
          return;
        }
      }
      const bindings = { ...componentShortcuts.bindings };
      if (keys === null) delete bindings[designator];
      else bindings[designator] = keys;
      const hash = state ? drawingHash(state.text) : '';
      setComponentShortcuts(writeComponentBindings(hash, bindings, { drawingHash: hash, sourceName: fileName }));
      cue('accionar');
    },
    [shortcutTarget, componentShortcuts, state, fileName, flash],
  );

  /** Renombrar el designador mueve el atajo: la clave del sidecar es el nombre. */
  const renameDesignator = useCallback(
    (id: number, value: string): void => {
      if (!state) return;
      const rec = projectOf(state).records.find((candidate) => candidate.id === id);
      if (!rec) return;
      const oldKey = apparatusKey(rec);
      const next = setDesignator(state, id, value);
      setState(next);
      if (!(oldKey in componentShortcuts.bindings)) return;
      const newKey = value === '' ? `#id:${id}` : value;
      if (oldKey === newKey) return;
      const bindings = { ...componentShortcuts.bindings };
      bindings[newKey] = bindings[oldKey]!;
      delete bindings[oldKey];
      const hash = drawingHash(next.text);
      setComponentShortcuts(writeComponentBindings(hash, bindings, { drawingHash: hash, sourceName: fileName }));
    },
    [state, componentShortcuts, fileName],
  );

  // Seleccionar algo abre el Drawer en modo propiedades. Cerrarlo no cambia la
  // selección, así que el efecto no lo vuelve a abrir hasta la próxima selección.
  const lastSelection = useRef<number[]>([]);
  useEffect(() => {
    const ids = state?.selection ?? [];
    const changed = ids.length > 0 && ids.join(',') !== lastSelection.current.join(',');
    lastSelection.current = ids;
    if (changed) {
      setSheetView('propiedades');
      setPropertiesOpen(true);
    } else if (ids.length === 0 && sheetView === 'propiedades') {
      // Sin selección no hay ficha que mostrar. El modo avisos se mantiene:
      // se abre desde el pie aunque no haya nada seleccionado.
      setPropertiesOpen(false);
    }
  }, [state?.selection, sheetView]);

  /**
   * Accionar un aparato: la misma lógica para el clic y para su atajo por teclado.
   *
   * Sólo acciona sobre la corrida del documento visible cuando ESA corrida es la
   * del documento: un clic en B mientras A simula no toca a A, y un control
   * fijado de otra pestaña no puede accionar la corrida ajena.
   */
  const activateRecord = useCallback(
    (id: number): boolean => {
      if (!state || documentId === null) return false;
      const current = runOf(simulationRef.current, documentId);
      if (current === null || !current.running) return false;
      const records = projectOf(state).records;
      const code = records.find((r) => r.id === id)?.code ?? -1;
      const change = (update: (run: DocumentRun) => DocumentRun): void => {
        updateSimulation((current) => updateRun(current, documentId, update));
      };
      if (isPushable(code)) {
        if (isMomentary(code)) {
          strikeMomentary(documentId, id, code);
        } else {
          const before = runOf(simulationRef.current, documentId);
          const nextPressed = !(before?.pressed.includes(id) ?? false);
          change((run) => ({ ...run, pressed: [...applyClick([...run.pressed], id, code)] }));
          cue('accionar');
          const simNow = simulationRef.current;
          if (simNow.mode === 'all') {
            const props = propagateMaintainedSwitch(simNow, { documentId, records, recordId: id, pressed: nextPressed });
            for (const p of props) updateSimulation((s) => applyPressedState(s, p.documentId, p.recordId, p.pressed));
          }
        }
        return true;
      }
      if (isChangeover(code)) {
        const rec = records.find((r) => r.id === id);
        if (rec && linkedProtection(records, rec)) return false;
        change((run) => ({
          ...run,
          changeovers: { ...run.changeovers, [String(id)]: run.changeovers[String(id)] === 1 ? 0 : 1 },
        }));
        cue('accionar');
        return true;
      }
      if (isProtectionCode(code)) {
        const rec = records.find((r) => r.id === id)!;
        const key = apparatusKey(rec);
        change((run) => {
          const currentState = protectionStateOf(code, run.protections[key]);
          const next = currentState === 'closed' ? 'open' : 'closed';
          return {
            ...run,
            protections: { ...run.protections, [key]: next },
            tripped:
              next === 'open' && currentState === 'closed'
                ? [...new Set([...run.tripped, ...groupIdsWith(records, rec)])]
                : run.tripped,
          };
        });
        return true;
      }
      return false;
    },
    [state, documentId, updateSimulation, strikeMomentary],
  );

  /**
   * Fijar o soltar el control seleccionado. **No** acciona: fijar es armar el
   * panel del borde, y la vida de ese fijado es la revisión actual del dibujo.
   */
  const togglePinnedControl = useCallback(
    (rec: CadeRecordModel): void => {
      if (!state) return;
      const records = projectOf(state).records;
      if (pinRejection(records, rec) !== null) return;
      const text = state.text;
      const pin = pinOf(rec);
      setPinnedBoard((prev) => {
        const exists = prev.items.some((item) => sameControl(item, pin));
        return {
          revision: text,
          items: exists
            ? prev.items.filter((item) => !sameControl(item, pin))
            : [...prev.items, pin],
        };
      });
    },
    [state],
  );

  /**
   * Accionar un control fijado: la misma puerta que el clic en el lienzo y el
   * atajo del componente (`activateRecord`), una sola vez. Antes se verifica
   * que sea el mismo documento y la misma revisión, que la corrida esté viva y
   * que el fijado siga resolviendo a un único registro elegible.
   */
  const usePinnedControl = useCallback(
    (pin: PinnedControl): void => {
      if (!state || !running) return;
      if (pinnedBoard.revision !== state.text) return;
      const resolved = resolvePinned(projectOf(state).records, pin);
      if (!resolved.ok) return;
      activateRecord(resolved.record.id);
    },
    [state, running, pinnedBoard.revision, activateRecord],
  );

  /** Soltar un control del panel: no toca la corrida ni el dibujo. */
  const unpinControl = useCallback((pin: PinnedControl): void => {
    setPinnedBoard((prev) => ({
      ...prev,
      items: prev.items.filter((item) => !sameControl(item, pin)),
    }));
  }, []);

  // Atajos por componente: sólo con la simulación activa, y reutilizando
  // `activateRecord` para que pulsador, conmutador y protección se comporten
  // exactamente igual que con el mouse (S7).
  useEffect(() => {
    if (!running || !state) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      // El drawer de Propiedades es un dialog pero no debe bloquear el atajo:
      // sólo se calla si el foco está dentro de un modal que captura teclas.
      const active = document.activeElement;
      const dialog = active instanceof HTMLElement ? active.closest('[role="dialog"]') : null;
      // El drawer de Propiedades también es `role=dialog`, pero no es un modal
      // que captura teclas: sus atajos de componente deben seguir funcionando.
      if (dialog instanceof HTMLElement && dialog.dataset.slot !== 'drawer-content') return;
      const keys = keyEventToKeys(event, isApplePlatform());
      if (keys === null) return;
      const records = projectOf(state).records;
      for (const [designator, bound] of Object.entries(componentShortcuts.bindings)) {
        if (bound !== keys) continue;
        // Un designador puede tener varias piezas (el disyuntor Q1 y su
        // auxiliar 8018). Se prueba primero la protección, después el pulsador
        // y por último el conmutador suelto: el auxiliar ligado a una
        // protección no se acciona por separado y no debe consumir la tecla.
        const candidates = records
          .filter((r) => r.kind === 'component' && apparatusKey(r) === designator)
          .sort(
            (a, b) =>
              activationRank(a.code) - activationRank(b.code) || a.id - b.id,
          );
        for (const candidate of candidates) {
          if (!activateRecord(candidate.id)) continue;
          event.preventDefault();
          return;
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [running, state, componentShortcuts, activateRecord]);

  const onSelect = useCallback(
    (ids: number[], additive: boolean) => {
      if (running && ids.length === 1 && activateRecord(ids[0]!)) return;
      setState((s) => (s ? select(s, ids, additive) : s));
      setPlacing(null);
    },
    [running, activateRecord],
  );

  const onDragPreview = useCallback((op: DragOp | null) => {
    setPreview(op);
  }, []);

  const onDragCommit = useCallback(
    (op: DragOp) => {
      if (!state) return;
      const mode = getSettings().cableHandling;
      const result = applyDragResult(state, op, mode);
      if (!result.ok) {
        cue('rechazo');
        cableConflict(result.reason ?? 'conflicto de enrutado');
        return;
      }
      setState(result.state);
      setPreview(null);
    },
    [state, flash],
  );

  const onInsertVertex = useCallback((id: number, x: number, y: number) => {
    setState((s) => (s ? insertVertex(s, id, x, y) : s));
  }, []);

  const onVertexSelect = useCallback((vertex: { x: number; y: number } | null) => {
    setState((s) => (s ? selectVertex(s, vertex) : s));
  }, []);

  /**
   * Cancelar lo que esté en curso: selección, vértice enfocado, cable a medio
   * dibujar y componente a medio colocar. Lo usan Escape y el botón derecho.
   */
  const cancel = useCallback(() => {
    setPlacing(null);
    setWireStart(null);
    setState((s) => (s ? selectVertex(select(s, [], false), null) : s));
  }, []);

  // Compartido con la barra: arma la herramienta, nunca inserta.
  const paletteOnPick = useCallback(
    (code: number | null): void => {
      if (editingLocked) {
        flash('detené la simulación para editar el circuito', 'rechazo');
        return;
      }
      setWireStart(null);
      setPlacing(code);
    },
    [editingLocked, flash],
  );

  const focusCanvas = useCallback((): void => {
    canvasRef.current?.focus({ preventScroll: true });
  }, []);

  const canSearch = useCallback(
    (): boolean =>
      state !== null &&
      !running &&
      placing === null &&
      wireStart === null &&
      preview === null &&
      !settingsOpen &&
      !projectSettingsOpen &&
      !aboutOpen &&
      !shortcutsOpen &&
      !titleBlockOpen &&
      !propertiesOpen &&
      !saveAsOpen &&
      closeRequest === null &&
      faultDialog === null,
    [
      state,
      running,
      placing,
      wireStart,
      preview,
      settingsOpen,
      projectSettingsOpen,
      aboutOpen,
      shortcutsOpen,
      titleBlockOpen,
      propertiesOpen,
      saveAsOpen,
      closeRequest,
      faultDialog,
    ],
  );

  // La barra se abre desde el lienzo, pero este listener va al final: si un
  // atajo ya marcó la tecla como manejada, no la robamos.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.repeat || event.isComposing) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.length !== 1 || isTypingTarget(event.target)) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest('svg[aria-label^="Lienzo del esquema"]') === null) return;
      if (!canSearch()) return;
      event.preventDefault();
      insertionBar.current?.openWith(event.key);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canSearch]);

  const onPlace = useCallback(
    (x: number, y: number) => {
      if (placing === null) return;
      const wire = WIRE_TEMPLATES[placing];
      if (wire) {
        // Dos clics: el primero marca el origen, el segundo cierra el tramo.
        if (!wireStart) {
          setWireStart({ x, y });
          return;
        }
        // Soltar o hacer clic sobre el mismo punto no forma un cable: se
        // descarta el origen y la herramienta sigue armada para reintentar.
        if (Math.abs(wireStart.x - x) < 0.01 && Math.abs(wireStart.y - y) < 0.01) {
          setWireStart(null);
          return;
        }
        const from = wireStart;
        setWireStart(null);
        setState((s) => {
          if (!s) return s;
          const obstacles = projectOf(s)
            .records.filter((rec) => rec.kind === 'component')
            .map((rec) => boundsOf(rec))
            .filter((b): b is NonNullable<typeof b> => b !== null)
            .map((b) => ({ minX: b.x, minY: b.y, maxX: b.x + b.w, maxY: b.y + b.h }));
          return addRoutedWire(s, from, { x, y }, obstacles, wire, JUNCTION_TEMPLATE ?? undefined);
        });
        return;
      }
      const template = templateForPlacement(placing);
      if (!template) {
        flash(`sin plantilla para el código ${placing}`);
        return;
      }
      setState((s) => (s ? addComponent(s, template, x, y) : s));
      // Sólo el componente colocado suena: el commit de cada cable es de S4.
      cue('colocar');
    },
    [placing, flash, wireStart],
  );

  // --- atajos ---------------------------------------------------------------

  // Todos los atajos globales se registran en el registro compartido de ui-sdk
  // (`./shortcuts.ts` es la puerta). Los handlers y los `when` se leen siempre
  // frescos, así que pueden ser flechas inline: no hay que volver a registrar
  // nada cuando cambia el estado.
  //
  // Reparto de guardas, el de siempre: guardar, cancelar y espacio valen también
  // con la simulación en marcha —no escriben el circuito, y espacio es
  // justamente el atajo que la corta—; el resto es sólo de edición, y ninguna
  // tecla que escriba le gana al campo de texto que tiene el foco.
  const editable = (): boolean => !editingLocked && !isTypingTarget(document.activeElement);

  // Las teclas salen del store de bindings; cada cambio re-registra ese atajo.
  const bindings = useSyncExternalStore(subscribeBindings, getBindings, getBindings);

  const deleteSelected = (): void =>
    setState((s) => {
      if (!s) return s;
      // Con un vértice enfocado se borra el vértice; si no, la selección.
      return s.vertex ? deleteVertex(s, s.vertex) : deleteSelection(s);
    });

  useShortcut('escape', cancel, {
    allowInInput: true,
    description: 'Cancelar lo que esté en curso',
  });
  useShortcut(bindings.simulate, () => toggleSimulation(), {
    // Un control con foco ya usa la barra espaciadora: se deja pasar para que la
    // resuelva él, una sola vez.
    when: () => !ownsSpaceKey(document.activeElement),
    description: 'Simular o detener la simulación',
  });
  useShortcut(bindings.save, () => void saveDocument('save'), { description: 'Guardar' });
  useShortcut(bindings.saveAs, () => void saveDocument('save-as'), { description: 'Guardar como…' });
  useShortcut(bindings.undo, deshacer, {
    when: editable,
    description: 'Deshacer',
  });
  useShortcut(bindings.redo, rehacer, {
    when: editable,
    description: 'Rehacer',
  });
  useShortcut(
    bindings.copy,
    () => {
      setState((s) => (s ? copySelection(s) : s));
      flash('copiado');
    },
    { when: editable, description: 'Copiar la selección' },
  );
  useShortcut(bindings.paste, () => setState((s) => (s ? paste(s) : s)), {
    when: editable,
    description: 'Pegar',
  });
  useShortcut(bindings.fit, () => setFitToken((t) => t + 1), {
    when: editable,
    description: 'Encuadrar el dibujo',
  });
  useShortcut(bindings.delete, deleteSelected, { when: editable, description: 'Borrar la selección' });
  useShortcut(bindings.backspace, deleteSelected, {
    when: editable,
    description: 'Borrar el vértice enfocado',
  });
  useShortcut(bindings.rotateRight, () => orientSelection('rotate-right'), {
    when: editable,
    description: 'Rotar 90°',
  });
  useShortcut(bindings.rotateLeft, () => orientSelection('rotate-left'), {
    when: editable,
    description: 'Rotar −90°',
  });

  // Hints por plataforma derivados de las teclas vigentes del store: si el
  // usuario rebindea, el menú y los tooltips muestran la tecla nueva.
  const hintSave = useShortcutHint(bindings.save).text;
  const hintSaveAs = useShortcutHint(bindings.saveAs).text;
  const hintUndo = useShortcutHint(bindings.undo).text;
  const hintRedo = useShortcutHint(bindings.redo).text;
  const hintCopy = useShortcutHint(bindings.copy).text;
  const hintPaste = useShortcutHint(bindings.paste).text;
  const hintRotateRight = useShortcutHint(bindings.rotateRight).text;
  const hintRotateLeft = useShortcutHint(bindings.rotateLeft).text;
  const hintDelete = useShortcutHint(bindings.delete).text;
  const hintFit = useShortcutHint(bindings.fit).text;

  if (!state || !project) {
    return (
      <div className="grid h-full place-items-center">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner />
          Cargando…
        </div>
      </div>
    );
  }

  // «Ir» sólo tiene sentido sobre el dibujo que el registro describe: al editar,
  // el texto queda legible pero la acción se retira. Cualquier reemplazo de
  // documento reinicia el registro y el token en el mismo commit.
  const puedeUbicar =
    settings.registroSimulacion &&
    eventLog.events.length > 0 &&
    eventLogHash !== null &&
    eventLogHash === drawingHash(state.text);
  /**
   * Marca de «Ir» del documento visible: sólo se dibuja si la revisión que la
   * pidió sigue siendo el texto actual. La marca de A no aparece en B.
   */
  const locate =
    activeDoc?.locate != null && activeDoc.locate.revision === state.text
      ? { ids: [...activeDoc.locate.ids] }
      : null;
  const componentCount = project.records.filter((r) => r.kind === 'component').length;
  const wireCount = project.records.filter((r) => r.kind === 'connection').length;

  const palette = (
    <Palette
      placing={placing}
      onPick={paletteOnPick}
      sheets={project.sheets}
      activeSheet={activeSheet}
      onSheet={cambiarHoja}
      onAddSheet={nuevaHoja}
      addSheetBlocked={addSheetBlocked}
    />
  );

  return (
    <TooltipProvider delayDuration={400}>
      <div
        className="relative flex h-full flex-col"
        data-pack="cadesimu"
        onDragEnter={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          dragDepth.current += 1;
          setDragging(true);
        }}
        onDragOver={(e) => {
          // Sin `preventDefault` el navegador abre el archivo y la app se va.
          if (!e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
        }}
        onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (dragDepth.current === 0) setDragging(false);
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          dragDepth.current = 0;
          setDragging(false);
          const file = e.dataTransfer.files[0];
          if (file) void openDropped(file);
        }}
      >
        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-background/80 text-sm font-medium">
            soltá el archivo para abrirlo
          </div>
        )}
        <header className="relative z-10 flex h-[46px] shrink-0 items-center gap-2 border-b border-border bg-card px-3 shadow-chrome-down">
          {/* La marca es un botón: es la entrada a «Acerca de…», como en CADe. */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                ref={aboutTrigger}
                aria-label="Acerca de cadeMixo"
                onClick={() => setAboutOpen(true)}
                className="-ml-1 mr-0.5 flex shrink-0 cursor-pointer items-baseline gap-1.5 rounded-[min(var(--radius-sm),4px)] px-1 py-0.5 transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <img
                  src={mascotUrl}
                  alt=""
                  aria-hidden="true"
                  className="h-6 w-6 shrink-0 self-center object-contain"
                />
                <strong className="text-[13.5px] font-semibold tracking-tight">cadeMixo</strong>
                <span className="font-mono text-[10.5px] text-muted-foreground">v{pkg.version}</span>
              </button>
            </TooltipTrigger>
            <TooltipContent>Acerca de cadeMixo</TooltipContent>
          </Tooltip>

          <Menubar>
            <MenubarMenu>
              <MenubarTrigger>Archivo</MenubarTrigger>
              <MenubarContent>
                <MenubarGroup>
                  <MenubarItem onSelect={newProject}>
                    <FilePlusIcon />
                    Nuevo
                  </MenubarItem>
                  <MenubarItem onSelect={() => void openDocument()}>
                    <FolderOpenIcon />
                    Abrir…
                  </MenubarItem>
                  <MenubarSub>
                    <MenubarSubTrigger>
                      <BookOpenIcon />
                      Ejemplos
                    </MenubarSubTrigger>
                    <MenubarSubContent>
                      <MenubarGroup>
                        {SAMPLES.map((s) => (
                          <MenubarItem
                            key={s.name}
                            onSelect={() => {
                              void loadSample(s).then((text) => {
                                if (openLoaded(text, s.name)) cue('abrir archivo');
                              });
                            }}
                          >
                            {s.label}
                            {cadFileName(fileName) === cadFileName(s.name) && <MenubarShortcut>actual</MenubarShortcut>}
                          </MenubarItem>
                        ))}
                      </MenubarGroup>
                    </MenubarSubContent>
                  </MenubarSub>
                </MenubarGroup>
                <MenubarSeparator />
                <MenubarGroup>
                  <MenubarItem onSelect={() => void saveDocument('save')}>
                    <SaveIcon />
                    Guardar
                    <MenubarShortcut>{hintSave}</MenubarShortcut>
                  </MenubarItem>
                  <MenubarSub>
                    <MenubarSubTrigger>
                      <SaveAllIcon />
                      Guardar como
                      <MenubarShortcut>{hintSaveAs}</MenubarShortcut>
                    </MenubarSubTrigger>
                    <MenubarSubContent>
                      <MenubarItem onSelect={() => void saveDocument('save-as', 'cade')}>
                        Esquema CADe (.cad)
                      </MenubarItem>
                      <MenubarItem onSelect={() => void saveDocument('save-as', 'mixo')}>
                        Proyecto cadeMixo (.mixo)
                      </MenubarItem>
                    </MenubarSubContent>
                  </MenubarSub>
                  <MenubarItem onSelect={() => void exportToCade()}>
                    <DownloadIcon />
                    Exportar para CADe…
                  </MenubarItem>
                  <MenubarItem onSelect={() => void openRecovery()}>
                    <RotateCcwIcon />
                    Recuperar versión…
                  </MenubarItem>
                </MenubarGroup>
                <MenubarSeparator />
                <MenubarGroup>
                  <MenubarItem onSelect={importComponentShortcuts}>
                    <UploadIcon />
                    Importar atajos…
                  </MenubarItem>
                  <MenubarItem onSelect={exportComponentShortcuts}>
                    <DownloadIcon />
                    Exportar atajos
                  </MenubarItem>
                </MenubarGroup>
                <MenubarSeparator />
                <MenubarGroup>
                  <MenubarItem disabled={!titleWritable} onSelect={() => setProjectSettingsOpen(true)}>
                    <PaletteIcon />
                    Configuración del proyecto…
                  </MenubarItem>
                </MenubarGroup>
              </MenubarContent>
            </MenubarMenu>

            <MenubarMenu>
              <MenubarTrigger>Editar</MenubarTrigger>
              <MenubarContent>
                <MenubarGroup>
                  <MenubarItem disabled={editingLocked || state.past.length === 0} onSelect={deshacer}>
                    <Undo2Icon />
                    Deshacer
                    <MenubarShortcut>{hintUndo}</MenubarShortcut>
                  </MenubarItem>
                  <MenubarItem disabled={editingLocked || state.future.length === 0} onSelect={rehacer}>
                    <Redo2Icon />
                    Rehacer
                    <MenubarShortcut>{hintRedo}</MenubarShortcut>
                  </MenubarItem>
                </MenubarGroup>
                <MenubarSeparator />
                <MenubarGroup>
                  <MenubarItem
                    disabled={running || state.selection.length === 0}
                    onSelect={() => {
                      setState((s) => (s ? copySelection(s) : s));
                      flash('copiado');
                    }}
                  >
                    <CopyIcon />
                    Copiar
                    <MenubarShortcut>{hintCopy}</MenubarShortcut>
                  </MenubarItem>
                  <MenubarItem disabled={editingLocked} onSelect={() => setState((s) => (s ? paste(s) : s))}>
                    <ClipboardPasteIcon />
                    Pegar
                    <MenubarShortcut>{hintPaste}</MenubarShortcut>
                  </MenubarItem>
                </MenubarGroup>
                <MenubarSeparator />
                <MenubarGroup>
                  <MenubarItem disabled={editingLocked} onSelect={() => orientSelection('rotate-right')}>
                    <RotateCwIcon />
                    Girar a la derecha
                    <MenubarShortcut>{hintRotateRight}</MenubarShortcut>
                  </MenubarItem>
                  <MenubarItem disabled={editingLocked} onSelect={() => orientSelection('rotate-left')}>
                    <RotateCcwIcon />
                    Girar a la izquierda
                    <MenubarShortcut>{hintRotateLeft}</MenubarShortcut>
                  </MenubarItem>
                  <MenubarItem disabled={editingLocked} onSelect={() => orientSelection('mirror-v')}>
                    <FlipVertical2Icon />
                    Espejo vertical
                  </MenubarItem>
                  <MenubarItem disabled={editingLocked} onSelect={() => orientSelection('mirror-h')}>
                    <FlipHorizontal2Icon />
                    Espejo horizontal
                  </MenubarItem>
                  <MenubarItem variant="destructive" disabled={editingLocked || state.selection.length === 0} onSelect={() => setState(deleteSelection(state))}>
                    <Trash2Icon />
                    Borrar selección
                    <MenubarShortcut>{hintDelete}</MenubarShortcut>
                  </MenubarItem>
                </MenubarGroup>
                <MenubarSeparator />
                <MenubarGroup>
                  <MenubarItem disabled={editingLocked || !titleWritable} onSelect={() => setTitleBlockOpen(true)}>
                    <FileTextIcon />
                    Cajetín
                  </MenubarItem>
                </MenubarGroup>
              </MenubarContent>
            </MenubarMenu>

            <MenubarMenu>
              <MenubarTrigger>Ver</MenubarTrigger>
              <MenubarContent>
                <MenubarGroup>
                  <MenubarCheckboxItem checked={showGrid} onCheckedChange={(checked) => setShowGrid(checked === true)}>
                    <Grid3x3Icon />
                    Grilla
                  </MenubarCheckboxItem>
                  <MenubarCheckboxItem checked={snap} onCheckedChange={(checked) => setSnap(checked === true)}>
                    <MagnetIcon />
                    Snap (paso de 3)
                  </MenubarCheckboxItem>
                  <MenubarItem onSelect={() => setFitToken((t) => t + 1)}>
                    <Maximize2Icon />
                    Encuadrar
                    <MenubarShortcut>{hintFit}</MenubarShortcut>
                  </MenubarItem>
                  <MenubarItem onSelect={() => setSheetFitToken((t) => t + 1)}>
                    <FileTextIcon />
                    Encuadrar hoja
                  </MenubarItem>
                  <MenubarItem onSelect={openConnections}>
                    <Table2Icon />
                    Tabla de conexiones
                  </MenubarItem>
                  <MenubarSub>
                    <MenubarSubTrigger>
                      <PanelsTopLeftIcon />
                      Paneles
                    </MenubarSubTrigger>
                    <MenubarSubContent>
                      <MenubarCheckboxItem
                        checked={settings.registroSimulacion}
                        onCheckedChange={(checked) => setSettings({ registroSimulacion: checked === true })}
                      >
                        Registro de simulación
                      </MenubarCheckboxItem>
                      <MenubarCheckboxItem
                        checked={settings.controlesFijados}
                        onCheckedChange={(checked) => setSettings({ controlesFijados: checked === true })}
                      >
                        Controles fijados
                      </MenubarCheckboxItem>
                      <MenubarCheckboxItem
                        checked={settings.controlesDetectados}
                        onCheckedChange={(checked) => setSettings({ controlesDetectados: checked === true })}
                      >
                        Mandos del circuito
                      </MenubarCheckboxItem>
                      {/* La sección vive dentro del Inspector: marcarla lo abre
                          en su vista de siempre. Cerrar el Inspector no la
                          apaga, y ocultarla no cierra el Inspector. */}
                      <MenubarCheckboxItem
                        checked={settings.conexionesInspector}
                        onCheckedChange={(checked) => {
                          const visible = checked === true;
                          setSettings({ conexionesInspector: visible });
                          if (!visible) return;
                          setSheetView('propiedades');
                          setPropertiesOpen(true);
                        }}
                      >
                        Conexiones en el Inspector
                      </MenubarCheckboxItem>
                    </MenubarSubContent>
                  </MenubarSub>
                </MenubarGroup>
                <MenubarSeparator />
                <MenubarGroup>
                  <MenubarItem onSelect={openShortcuts}>
                    <BookOpenIcon />
                    Atajos
                  </MenubarItem>
                  <MenubarItem onSelect={() => setSettingsOpen(true)}>
                    <PaletteIcon />
                    Configuración…
                  </MenubarItem>
                </MenubarGroup>
                <MenubarSeparator />
                <MenubarLabel>Estilos</MenubarLabel>
                <MenubarRadioGroup
                  value={styleMode}
                  onValueChange={(value) => setStyleMode(value as StyleMode)}
                >
                  <MenubarRadioItem value="moderno">
                    <LayoutTemplateIcon />
                    Moderno
                  </MenubarRadioItem>
                  <MenubarRadioItem value="clasico">
                    <MonitorIcon />
                    Clásico
                  </MenubarRadioItem>
                  <MenubarRadioItem value="neon">
                    <SparklesIcon />
                    Neon
                  </MenubarRadioItem>
                  <MenubarRadioItem value="clara">
                    <SunMediumIcon />
                    Clara
                  </MenubarRadioItem>
                </MenubarRadioGroup>
                <MenubarSeparator />
                <MenubarLabel>Modo de color</MenubarLabel>
                <MenubarRadioGroup
                  value={fixedMode ?? mode}
                  onValueChange={(value) => setMode(value as Mode)}
                >
                  <MenubarRadioItem value="light" disabled={fixedMode !== null}>
                    <SunIcon />
                    Modo día
                  </MenubarRadioItem>
                  <MenubarRadioItem value="dark" disabled={fixedMode !== null}>
                    <MoonIcon />
                    Modo noche
                  </MenubarRadioItem>
                </MenubarRadioGroup>
                <MenubarSeparator />
                <MenubarCheckboxItem
                  checked={scope === 'cadesimu'}
                  onCheckedChange={(checked) => setScope(checked === true ? 'cadesimu' : 'all')}
                >
                  Solo componentes CADe_SIMU
                </MenubarCheckboxItem>
              </MenubarContent>
            </MenubarMenu>

            <MenubarMenu>
              <MenubarTrigger>Simulación</MenubarTrigger>
              <MenubarContent>
                <MenubarGroup>
                  <MenubarItem
                    onSelect={toggleSimulation}
                    className={cn(
                      runActive
                        ? 'text-red-600 focus:text-red-700 dark:text-red-400 dark:focus:text-red-300'
                        : 'text-green-600 focus:text-green-700 dark:text-green-400 dark:focus:text-green-300'
                    )}
                  >
                    {runActive ? <SquareIcon /> : <PlayIcon />}
                    {runActive ? 'Detener simulación' : 'Simular documento'}
                    <span className="ml-auto pl-4 font-mono text-[11px] text-muted-foreground">espacio</span>
                  </MenubarItem>
                  {!runActive && documents.ids.length > 1 && (
                    <MenubarItem
                      onSelect={() => {
                        unlockAudio();
                        void startAllSimulation();
                      }}
                    >
                      <PlayIcon />
                      Simular todos los documentos
                    </MenubarItem>
                  )}
                </MenubarGroup>
              </MenubarContent>
            </MenubarMenu>
          </Menubar>

          <input
            ref={fileInput}
            type="file"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              void (async () => {
                const { text, name } = await loadFile(file);
                if (!isValidOpenText(text)) {
                  flash('no se cargó: el archivo no parece un esquema CADe_SIMU', 'error');
                  return;
                }
                if (!openLoaded(text, name)) return;
                cue('abrir archivo');
              })();
              e.target.value = '';
            }}
          />

          <DocumentTabs
            documents={documents.ids.map((id) => documents.byId[id]!)}
            activeId={documentId}
            onSelect={selectTab}
            onClose={requestClose}
          />

          {/* Marca de la corrida: dice A QUÉ documento pertenece, porque la
              pestaña que simula puede no ser la que se está mirando. Las
              palabras acompañan al punto: nunca se informa sólo con color. */}
          {runActive && (
            <span
              role="status"
              data-run-document={runOwnerId ?? undefined}
              data-run-mode={allMode ? 'all' : 'single'}
              aria-label={`Simulación en curso en «${runName}»`}
              title={`Simulación en curso en «${runName}»`}
              className="flex h-[18px] max-w-[190px] shrink-0 items-center gap-1 rounded-[min(var(--radius-sm),4px)] border border-border bg-muted/70 px-1.5 font-mono text-[10.5px] whitespace-nowrap text-muted-foreground"
            >
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-wire" />
              <span className="shrink-0">{(allMode ? participantIdsOf(simulationState).some((id) => runOf(simulationState, id)?.running) : run?.running) ? 'simulando' : 'iniciando'}</span>
              <span className="truncate text-foreground">{runName}</span>
            </span>
          )}

          {/* Parada etiquetada (S2): el conjunto se detuvo por la falla de un
              documento concreto. El aviso se descarta; el corte retenido del
              documento queda, porque son cosas distintas. */}
          {simulationState.stoppedBy !== null && (
            <span
              role="status"
              data-run-stopped-by={simulationState.stoppedBy}
              aria-label={`La falla de «${stoppedByName}» detuvo el conjunto`}
              title={`La falla de «${stoppedByName}» detuvo el conjunto`}
              className="flex h-[18px] max-w-[240px] shrink-0 items-center gap-1 rounded-[min(var(--radius-sm),4px)] border border-border bg-muted/70 px-1.5 font-mono text-[10.5px] whitespace-nowrap text-muted-foreground"
            >
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-destructive" />
              <span className="truncate text-foreground">{stoppedByName}</span>
              <span className="shrink-0">detuvo el conjunto</span>
              <button
                type="button"
                aria-label="Descartar el aviso de la falla"
                className="shrink-0 rounded-[2px] px-0.5 hover:text-foreground"
                onClick={() => updateSimulation(acknowledgeStop)}
              >
                ×
              </button>
            </span>
          )}

          {documentMode === 'mixo' && (
            <Badge variant="secondary" className="h-4 shrink-0 px-1.5 text-[10px]">
              cadeMixo
            </Badge>
          )}

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Deshacer"
                disabled={state.past.length === 0 || editingLocked}
                onClick={deshacer}
              >
                <Undo2Icon />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Deshacer ({hintUndo})</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Rehacer"
                disabled={state.future.length === 0 || editingLocked}
                onClick={rehacer}
              >
                <Redo2Icon />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Rehacer ({hintRedo})</TooltipContent>
          </Tooltip>

          <Separator orientation="vertical" className="mx-0.5 h-5" />

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size={floatingChrome ? 'sm' : 'icon-sm'}
                className={cn(
                  runActive
                    ? 'bg-red-500/15 text-red-700 hover:bg-red-500/25 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300'
                    : 'bg-green-500/15 text-green-700 hover:bg-green-500/25 hover:text-green-800 dark:text-green-400 dark:hover:text-green-300'
                )}
                aria-pressed={runActive}
                aria-label={runActive ? 'Detener simulación' : 'Simular'}
                onClick={toggleSimulation}
              >
                {/* En clásico el chrome imita CADe: el control es sólo el icono y el
                    rótulo lo da el tooltip + aria-label. En moderno lleva texto.
                    Refleja LA CORRIDA, no la pestaña: con A simulando y B a la
                    vista, este único control detiene a A. */}
                {floatingChrome ? (
                  <>
                    {runActive ? <SquareIcon data-icon="inline-start" /> : <PlayIcon data-icon="inline-start" />}
                    {runActive ? 'Detener' : 'Simular'}
                  </>
                ) : runActive ? (
                  <SquareIcon />
                ) : (
                  <PlayIcon />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {runActive
                ? `Detener la simulación de «${runName}» (espacio)`
                : 'Simular el documento seleccionado con la alimentación indicada (espacio)'}
            </TooltipContent>
          </Tooltip>

          {/* S9: mute maestro de todo el sonido, pegado al botón Simular. */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-pressed={settings.silenciado}
                aria-label={settings.silenciado ? 'Activar sonido' : 'Silenciar'}
                onClick={() => {
                  // El clic es un gesto real: reactivar también desbloquea.
                  unlockAudio();
                  setSettings({ silenciado: !settings.silenciado });
                }}
              >
                {settings.silenciado ? <VolumeXIcon /> : <Volume2Icon />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{settings.silenciado ? 'Activar sonido' : 'Silenciar'}</TooltipContent>
          </Tooltip>

          <label htmlFor="ui-theme" className="sr-only">Tema visual</label>
          <select
            id="ui-theme"
            name="ui-theme"
            value={styleMode}
            onChange={(event) => setStyleMode(parseStyle(event.currentTarget.value))}
            className="h-7 shrink-0 rounded-md border border-input bg-background px-1.5 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <option value="moderno">Moderno</option>
            <option value="clasico">Clásico</option>
            <option value="neon">Neon</option>
            <option value="clara">Clara</option>
          </select>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={
                  fixedMode === 'dark'
                    ? 'Neon usa modo noche'
                    : fixedMode === 'light'
                      ? 'Clara usa modo día'
                      : mode === 'dark'
                        ? 'Cambiar a modo día'
                        : 'Cambiar a modo noche'
                }
                aria-pressed={fixedMode === null && mode === 'light'}
                disabled={fixedMode !== null}
                onClick={() => setMode(mode === 'dark' ? 'light' : 'dark')}
              >
                {fixedMode === 'light' ? <SunIcon /> : fixedMode === 'dark' ? <MoonIcon /> : mode === 'dark' ? <SunIcon /> : <MoonIcon />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {fixedMode === 'dark' ? 'Neon usa modo noche' : fixedMode === 'light' ? 'Clara usa modo día' : mode === 'dark' ? 'Modo día' : 'Modo noche'}
            </TooltipContent>
          </Tooltip>

          <Separator orientation="vertical" className="mx-0.5 h-5" />

          <Button size="sm" onClick={() => void saveDocument('save')}>
            <SaveIcon data-icon="inline-start" />
            Guardar
          </Button>
        </header>

        <div
          id="documento-activo"
          role="tabpanel"
          aria-label={`Documento ${fileName}`}
          className="relative flex min-h-0 flex-1 flex-col"
        >
          {/* La paleta va arriba en horizontal y a la izquierda del lienzo en
              vertical: es la misma pieza, cambia sólo dónde se monta. */}
          {settings.paneles === 'horizontal' && palette}
          {/* El bloque del diagrama es el contenedor de la barra flotante: su
              «abajo» es el borde del lienzo, así la barra nunca se dibuja sobre
              la franja del borde que va después. La barra acoplada reserva su
              alto acá adentro. */}
          <div className={cn('relative flex min-h-0 flex-1 flex-col', insertionBarDocked && 'pb-9')}>
            <Resizable
              orientation="horizontal"
              autoSaveId={LAYOUT_AUTOSAVE_ID}
              storage={LAYOUT_STORAGE}
              className="min-h-0 flex-1"
            >
              {/* En vertical la paleta es un panel más; en horizontal la barra de
                  arriba conserva su alto y el grupo empieza en la fila del lienzo. */}
              {settings.paneles === 'vertical' && (
                <>
                  <ResizablePanel id="paleta" defaultSize="232px" minSize="160px" maxSize="420px">
                    {palette}
                  </ResizablePanel>
                  <ResizableHandle aria-label="Redimensionar paleta" />
                </>
              )}

              {/* Sin `defaultSize`: el lienzo se queda con lo que dejan los otros dos. */}
              <ResizablePanel id="lienzo">
                <Canvas
                  canvasRef={canvasRef}
                  records={records}
                  selection={selection}
                  rotation={state.rotation}
                  showGrid={showGrid}
                  snap={snap}
                  placing={placing}
                  fitToken={fitToken}
                  sheetFitToken={sheetFitToken}
                  view={activeDoc?.viewport ?? null}
                  viewKey={documentId ?? 'sin-documento'}
                  transientKey={`${documentId ?? 'sin-documento'}:${activeSheet}`}
                  onViewChange={onViewChange}
                  titleLayout={titleLayout}
                  showTitleBlock={!titleBlockHidden}
                  onSelect={onSelect}
                  onDragPreview={onDragPreview}
                  onDragCommit={onDragCommit}
                  onPlace={onPlace}
                  wireStart={wireStart}
                  live={live}
                  motorDirection={motorDirection}
                  states={visualStates}
                  liveWires={liveWires}
                  reversedWires={reversedWires}
                  closedContacts={closedContacts}
                  simulating={editingLocked}
                  cornerRadius={floatingChrome ? WIRE_CORNER_RADIUS : 0}
                  phaseByWire={phaseByWire}
                  highlight={focusMark ?? faultMark}
                  locate={locate}
                  onZoom={setZoom}
                  onInsertVertex={onInsertVertex}
                  onVertexSelect={onVertexSelect}
                  onCancel={cancel}
                  onFit={() => setFitToken((t) => t + 1)}
                  onToggleGrid={() => setShowGrid((on) => !on)}
                  onToggleSnap={() => setSnap((on) => !on)}
                  onShortcuts={openShortcuts}
                  floatingChrome={floatingChrome}
                  radialDock={styleMode === 'neon'}
                />
              </ResizablePanel>

            </Resizable>

            <ComponentInsertionBar
              ref={insertionBar}
              scope={scope}
              placing={placing}
              onPick={paletteOnPick}
              onFocusCanvas={focusCanvas}
              canSearch={canSearch}
              onDockChange={setInsertionBarDocked}
              className="absolute z-30"
            />
          </div>

          {/* Borde del área de trabajo, en el layout: una franja debajo del
              diagrama, sin capa modal ni trampa de foco. Los dos paneles
              comparten un único host, que no existe si los dos están
              ocultos. Con el Inspector abierto la franja se retira el ancho
              del cajón: sus botones quedan fuera del drawer, no debajo. */}
          {(settings.registroSimulacion || settings.controlesFijados || settings.controlesDetectados) && (
            <div
              className="flex shrink-0 flex-col"
              style={propertiesOpen ? { marginRight: INSPECTOR_DRAWER_WIDTH } : undefined}
            >
              {settings.registroSimulacion && (
                <SimulationEventPanel
                  log={eventLog}
                  canLocate={puedeUbicar}
                  onClose={() => {
                    setSettings({ registroSimulacion: false });
                    setLocate(null);
                  }}
                  onLocate={irAEvento}
                />
              )}
              {settings.controlesFijados && (
                <VirtualControlsPanel
                  items={pinnedItems}
                  running={running}
                  onClose={() => setSettings({ controlesFijados: false })}
                  onUse={usePinnedControl}
                  onUnpin={unpinControl}
                />
              )}
              {settings.controlesDetectados && (
                <CircuitControlsPanel
                  buttons={detectedControls.buttons}
                  lamps={detectedControls.lamps}
                  running={running}
                  onClose={() => setSettings({ controlesDetectados: false })}
                  onUse={(id) => {
                    activateRecord(id);
                  }}
                />
              )}
            </div>
          )}
        </div>

        <footer className="relative z-10 flex h-[26px] shrink-0 items-center gap-3.5 border-t border-border bg-card px-3 font-mono text-[11px] tabular-nums text-muted-foreground shadow-chrome-up">
          <span
            className={cn('size-1.5 shrink-0 rounded-full', state.dirty ? 'bg-warn' : 'bg-wire')}
            aria-hidden="true"
          />
          <span>{fileName}</span>
          <span>{project.records.length} registros</span>
          <span>{componentCount} componentes</span>
          <span>{wireCount} cables</span>
          <span>
            {project.sheets.length} hoja{project.sheets.length === 1 ? '' : 's'}
          </span>
          <span className="flex-1" />
          {snapshot ? (
            <span>alimentación detectada</span>
          ) : (
            <span>sin alimentación en el dibujo</span>
          )}
          {simulation && (
            <Badge variant={simulation.stable ? 'secondary' : 'destructive'} className="h-4 px-1.5 text-[10px]">
              {simulation.stable ? 'simulación estable' : 'oscila'} · {simulation.energized.length}
            </Badge>
          )}
          {allFindings.length > 0 && (
            <Button
              variant="destructive"
              size="xs"
              className="h-4 px-1.5 text-[10px]"
              onClick={() => {
                setSheetView('avisos');
                setPropertiesOpen(true);
              }}
            >
              {allFindings.length} aviso{allFindings.length === 1 ? '' : 's'}
            </Button>
          )}
          {state.selection.length > 0 && <span>{state.selection.length} seleccionados</span>}
          <span>{Math.round(zoom * 100)}%</span>
          {placing !== null && <span>colocando código {placing} · esc para salir</span>}
        </footer>
      </div>

      <Sheet open={propertiesOpen} onOpenChange={setPropertiesOpen} side="right">
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{sheetView === 'avisos' ? `Avisos (${allFindings.length})` : 'Propiedades'}</SheetTitle>
            <SheetClose />
          </SheetHeader>
          <SheetDescription className="sr-only">
            {sheetView === 'avisos'
              ? 'Avisos del esquema con acceso a su ubicación en el lienzo.'
              : 'Información del componente o cable seleccionado.'}
          </SheetDescription>
          <Inspector
            selected={selectedRecords}
            rotation={state.rotation}
            network={network}
            findings={allFindings}
            vertex={state.vertex}
            canDeleteVertex={state && state.vertex ? canDeleteVertex(state, state.vertex) : false}
            onDeleteVertex={() => setState((s) => (s && s.vertex ? deleteVertex(s, s.vertex) : s))}
            onDesignator={renameDesignator}
            onPinName={(id, index, value) => setState(setPinName(state, id, index, value))}
            onPinVisible={(id, index, visible) => setState(setPinVisible(state, id, index, visible))}
            onPinLabelsVisible={(id, visible) => setState(setPinLabelsVisible(state, id, visible))}
            onLampColor={(id, color) => setState(setLampColor(state, id, color))}
            onRotate={() => orientSelection('rotate-right')}
            onDelete={() => setState(deleteSelection(state))}
            onCableNumber={(ids, n) => setState(setCableNumber(state, ids, n))}
            readOnly={editingLocked}
            onAddJunction={(x, y) => setState(addJunction(state, x, y, JUNCTION_TEMPLATE ?? undefined))}
            onRemoveJunction={(id) => setState((s) => (s ? removeJunction(s, id) : s))}
            onFocusFinding={(f) => setFocusMark({ ids: f.ids, at: f.at ?? null })}
            collapsibleSections={floatingChrome}
            view={sheetView}
            componentShortcut={shortcutTarget?.keys ?? null}
            canAssignShortcut={shortcutTarget !== null}
            onAssignShortcut={assignComponentShortcut}
            pinCandidate={
              pinSelection ? { label: pinSelection.label, pinned: pinSelection.pinned } : null
            }
            onTogglePin={pinSelection ? () => togglePinnedControl(pinSelection.record) : undefined}
            records={project.records}
            connectionsVisible={settings.conexionesInspector}
            onHideConnections={() => {
              // La misma preferencia que la casilla; la marca de «Ir» de la
              // sección se retira con ella, como en el registro.
              setSettings({ conexionesInspector: false });
              setLocate(null);
            }}
            onLocateConnection={irARegistro}
          />
        </SheetContent>
      </Sheet>

      {faultDialog !== null && (
        <div className="fault-flash pointer-events-none fixed inset-0 z-40" aria-hidden="true" />
      )}

      <Dialog open={faultDialog !== null} onOpenChange={(open) => !open && setFaultDialog(null)}>
        <DialogContent aria-describedby="fault-description">
          <DialogHeader>
            <DialogTitle>Error</DialogTitle>
            <DialogDescription id="fault-description">
              {faultDialog?.fault.kind === 'earth'
                ? 'Se ha producido una derivación a tierra'
                : 'Se ha producido un cortocircuito'}
            </DialogDescription>
          </DialogHeader>
          {/* La corrida puede ser de otra pestaña: el corte se atribuye a su
              dueño en vez de aparentar que es del documento visible. */}
          {faultDialog?.source !== null && faultDialog !== null && (
            <p className="text-xs text-foreground">
              en «{faultDialog.source}», que sigue abierto en otra pestaña
            </p>
          )}
          {faultDialog?.fault.shortNode ? (
            <p className="text-xs text-muted-foreground">
              Cruce de conductores en la hoja {faultDialog.fault.shortNode.sheet + 1}
            </p>
          ) : faultDialog && faultDialog.fault.recordIds.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              Registros implicados: {faultDialog.fault.recordIds.join(', ')}
            </p>
          ) : null}
          <DialogFooter>
            <Button onClick={() => setFaultDialog(null)}>Aceptar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <TitleBlockDialog
        open={titleBlockOpen}
        onOpenChange={setTitleBlockOpen}
        text={state?.text ?? ''}
        visibility={rowVisibility ?? DEFAULT_VISIBLE_ROWS}
        disabled={editingLocked}
        onApply={(next, visibility) => {
          if (!titleWritable) {
            flash('no se agregó: el cajetín se escribe en la última hoja del documento', 'rechazo');
            return;
          }
          setRowVisibility(visibility);
          setState((s) => (s ? setTitleBlock(s, next) : s));
        }}
      />

      <SettingsDrawer open={settingsOpen} onOpenChange={setSettingsOpen} createLuaRuntime={createLuaRuntime} />
      <ProjectSettingsDialog
        open={projectSettingsOpen}
        onOpenChange={setProjectSettingsOpen}
        text={state?.text ?? ''}
        onApply={(next) => {
          if (editingLocked) {
            flash('detené la simulación para editar el circuito', 'rechazo');
            return;
          }
          if (!titleWritable) {
            flash('no se agregó: el cajetín se escribe en la última hoja del documento', 'rechazo');
            return;
          }
          setState((s) => (s ? setTitleBlock(s, next) : s));
        }}
        titleBlockHidden={titleBlockHidden}
        onTitleBlockHiddenChange={setTitleBlockHidden}
      />
      <AboutDialog
        open={aboutOpen}
        onOpenChange={setAboutOpen}
        version={pkg.version}
        returnFocusTo={aboutTrigger}
      />
      <ShortcutsDialog
        open={shortcutsOpen}
        onOpenChange={setShortcutsOpen}
        componentShortcuts={componentShortcuts}
      />

      <ConnectionsDialog
        open={connectionsOpen}
        onOpenChange={setConnectionsOpen}
        records={records}
      />

      {/* Cierre de una pestaña con cambios: Guardar / Descartar / Cancelar. */}
      <Dialog
        open={closeRequest !== null}
        onOpenChange={(next) => {
          if (next) return;
          closeRequestRef.current = null;
          setCloseRequest(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {closeRequest?.step === 'unconfirmed'
                ? 'La descarga no está confirmada'
                : 'Cerrar con cambios sin guardar'}
            </DialogTitle>
            <DialogDescription>
              {closeRequest?.step === 'unconfirmed'
                ? `El navegador inició la descarga de «${closeRequest.name}», pero no confirma que el archivo se haya escrito. Si descartás el documento, la copia en memoria se pierde y sólo queda esa descarga.`
                : `«${closeRequest?.name ?? ''}» tiene cambios sin guardar. Guardá una copia antes de cerrarlo o descartá esos cambios.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            {closeRequest?.step === 'unconfirmed' ? (
              <>
                <Button size="sm" variant="secondary" onClick={() => void resolveCloseRequest('cancelar')}>
                  Volver al documento
                </Button>
                <Button size="sm" onClick={() => void resolveCloseRequest('descartar')}>
                  Descartar de todos modos
                </Button>
              </>
            ) : (
              <>
                <Button size="sm" variant="secondary" onClick={() => void resolveCloseRequest('cancelar')}>
                  Cancelar
                </Button>
                <Button size="sm" variant="secondary" onClick={() => void resolveCloseRequest('descartar')}>
                  Descartar
                </Button>
                <Button size="sm" onClick={() => void resolveCloseRequest('guardar')}>
                  Guardar
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SaveAsDialog
        open={saveAsOpen}
        initialName={fileName}
        target={saveAsTarget}
        onCancel={() => setSaveAsOpen(false)}
        onConfirm={saveAsConfirmed}
      />

      <RecoveryDialog
        open={recoveryOpen}
        projectId={projectIdFor(fileNameRef.current)}
        entries={recoveryEntries}
        onCancel={() => setRecoveryOpen(false)}
        onDownload={downloadRecovery}
        onDelete={(entry) => void deleteRecovery(entry)}
      />

      <Toaster theme={mode} position="top-center" />
      <Toaster theme={mode} position="bottom-center" id="cables" />
    </TooltipProvider>
  );
}
