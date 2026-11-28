# ADR: frontera React ↔ motor Rust (motor de simulación)

Fecha: 2026-11-28. Contexto: `docs/plan-frontera-react-motor-rust.md`. Rama: `motor-frontera`.

## Contexto

El motor de simulación (`app/src/sim/*`) es usado directamente por la capa de UI
(`app/src/ui/App.tsx`), que hoy construye el circuito, resuelve el paso, detecta
fallos y deriva direcciones/flujo para pintar. El objetivo del plan es preparar el
reemplazo futuro del motor por Rust sin migrar React ni la UI a GPUI: la primera
meta es encapsular el motor TypeScript detrás de un contrato estable,
serializable y testeable.

## Decisión

Se adopta el contrato versionado v1 como la frontera del motor, implementado en
TS por `TypeScriptEngine` (puerto `Engine`) con fachada de aplicación
(`createSimulationFacade`, builders de solicitud).

- **Propiedad del modelo**: el motor (semántica eléctrica, determinismo, resultados
  y diagnósticos) es dueño de la simulación; el editor sigue dueño de la edición
  geométrica/documento; la aplicación/adaptador traduce modelo persistido → DTOs →
  runtime → respuestas → vistas.
- **Conversión**: el adaptador TS convierte `records` + interacción a `SimInputs`
  y el runtime mapea resultados a DTOs planos (arrays, ids estables).
- **Protocolo**: `protocolVersion: 1`, `requestId`, `projectRevision`; comandos
  `load` y `simulate`; respuestas discriminadas por `ok` + `result`/`error`.
- **Revisión**: `projectRevision` entra en toda solicitud; simulaciones de revisiones
  obsoletas se descartan con error `stale_revision`.
- **Errores**: unión discriminada por código (`protocol_mismatch`, `unknown_command`,
  `invalid_request`, `stale_revision`, `engine_not_loaded`) con `details` estructurado;
  sin texto libre como único canal.
- **Transporte**: **aplazado**. No se añade WASM/worker/IPC en esta fase.

## Consecuencias

- La UI ya no importa del solver/netlist: consume `app/src/engine/index.ts`
  (`buildCircuit`, `runSimulation`, derivaciones, visual states).
- El contrato no filtra `Map`/`Set`/clases/callbacks/tipos React: los resultados
  viajan como arrays y uniones literales.
- F4 midió serialización JSON del contrato (`bench/engine-serialization.ts`):
  respuestas del orden de ~300 bytes y round-trip < 0.01 ms en los circuitos probados.
- Pendiente: implementación Rust que pase la suite de conformidad y decisión de
  transporte por runtime.

## Fuera de alcance

Migrar a Rust/GPUI, cambiar CADe_SIMU, reescribir el editor, crear abstracción
multiplaforma genérica, o añadir transporte sin mediciones.
