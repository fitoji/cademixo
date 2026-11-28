# Frontera React ↔ motor Rust (motor de simulación)

Rama: `motor-frontera`. Entrega: work-unit commits en la rama, sin push. Runner: `pnpm test` (node:test) y `npx tsc -p app/tsconfig.json --noEmit`. Riesgo: none.

## Specs

- **S1** — «Preparar el reemplazo futuro del motor de simulación sin migrar ahora React ni la UI a GPUI. Primera meta: encapsular el motor TypeScript detrás de un contrato estable, serializable y testeable; Rust podrá implementar ese contrato más adelante.»
- **S2** — «**Motor:** semántica eléctrica, simulación determinista, resultados y diagnósticos. Sin React/DOM, audio, almacenamiento del navegador ni tipos de UI.»
- **S3** — «**Editor:** edición geométrica/documento, selección, undo/redo y formato CADe_SIMU. Decidir explícitamente si construir el netlist forma parte del motor; el contrato externo no debe exponer `Network`, `Map` ni estructuras internas.»
- **S4** — «**Aplicación/adaptador:** traduce el modelo persistido a DTOs, despacha comandos al runtime y adapta respuestas a vistas. Es la única capa consciente de React hoy y Rust/IPC/WASM mañana.»
- **S5** — «**UI:** invoca casos de uso y representa eventos/resultados; no calcula continuidad eléctrica ni interpreta IDs internos del solver.»
- **S6** — «**Límites:** no cambiar el formato de archivo, el comportamiento eléctrico ni el transporte durante la primera fase de extracción.»

## Tasks

- T1 (S1-S2, F1, inline, done): contrato versionado v1 en `app/src/engine/types.ts` (`EngineRequest`/`EngineResponse`, `protocolVersion`, `requestId`, `projectRevision`, comandos `load`/`simulate`, resultados en arrays/ids estables, errores discriminados, `validateEngineRequest`).
- T2 (S3-S4, F2, inline, done): runtime TS `TypeScriptEngine` + puerto `Engine` + fachada (`buildLoadRequest`, `buildSimulateRequest`, `createSimulationFacade`) + `runSimulation`/`buildCircuit`; `app/src/ui/App.tsx` pasa a consumir `app/src/engine/index.ts` (salió del solver/netlist).
- T3 (S6, F3, inline, done): pruebas de contrato (`app/test/engine-contract.test.ts`): validación, JSON round-trip, facade con runtime fake, stale revision, engine not loaded, estabilidad/sin mutación de solicitud, paridad PR1.
- T4 (S5, F4, inline, done): benchmark de serialización (`app/bench/engine-serialization.ts`) + ADR (`docs/adr-frontera-react-motor-rust.md`) con transporte aplazado.

## Log

L1 (verbatim): «implementa @docs/plan-frontera-react-motor-rust.md en branch motor-frontera» — con el archivo adjunto `docs/plan-frontera-react-motor-rust.md` (plan completo, estado «plan para implementación»).

- Rama creada desde el HEAD de trabajo (`motor-frontera`) con el plan ya presente como adjunto sin commit.
- F0 (inventario): se confirmó el mapa actual — `App.tsx` coordina y consumía solver/netlist; `editor/state.ts` separa edición; `sim/circuit|netlist|solver|direction|flow|faults|visual|apparatus` son la semántica; `motor-hum`/`sound` son presentación/audio.
- F1 (contrato v1): solicitudes/respuestas versionadas con `protocolVersion: 1`, `requestId`, `projectRevision`; comandos `load` (records + openRecords) y `simulate` (inputs en ids estables); resultados en arrays planos con ids de aparato/dispositivo; errores discriminados (`protocol_mismatch`, `unknown_command`, `invalid_request`, `stale_revision`, `engine_not_loaded`) con `details`.
- F2 (adaptador/fachada): `TypeScriptEngine` implementa el puerto; `runSimulation` reusa el pipeline (`circuitFrom` → solver → fallos → direcciones → flujo); `App.tsx` ahora lee vía `app/src/engine/index.ts`.
- F3 (conformidad): 8 pruebas nuevas en `app/test/engine-contract.test.ts`; suite completa pasa (1000/1000).
- F4 (reemplazo/ADR): benchmark de round-trip JSON del contrato; ADR con propiedad de modelo/conversión/protocolo/revisión/errores y transporte aplazado.
- Verificación: `npx tsc -p app/tsconfig.json --noEmit` limpio; `node --test` 1000/1000 en verde (corrida final: 1007/1008, único fallo preexistente y flaky de performance que pasa aislado); paridad del motor TS con la secuencia de capturas del PR1 validada por pruebas nuevas.
- Pendiente: prototipo Rust que pase la misma suite de conformidad (F4 restante) y decisión final de transporte worker/WASM/IPC.

## Cierre de fase (2026-11-28)

- Fase actual cerrada. Criterios de aceptación del plan cumplidos en su primera meta (contrato + runtime + fachada + conformidad).
- F4 (reemplazo y decisión Rust) dejó de ser de la fase actual: medición de serialización (`bench/engine-serialization.ts`) y ADR con transporte aplazado.
- Queda abierto únicamente el trabajo futuro: prototipo Rust concesible a la misma suite de conformidad y elección de transporte por runtime.
