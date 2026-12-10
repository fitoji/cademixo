# Cut 4 — Simular todos los documentos (registro compartido de designadores)

Objetivo: coordinar "Simular todos los documentos" con paridad CADe (política a) usando un registro compartido de designadores entre sesiones independientes.
Rama: `main` (local). Entrega: work units en rama feature cuando corresponda; por ahora local.
Test runner: `cd app && pnpm exec node --test` (unit) / `cd app && pnpm test:e2e` (e2e).

## Specs

- S1. **Inicio all-or-none / membresía congelada.** "Simular todos los documentos" arranca todas las pestañas abiertas como participantes; si alguna no carga, no se publica ningún paso y no queda corrida a medias. Los IDs participantes se congelan al inicio: una pestaña abierta después no se une hasta detener y reiniciar. Las pestañas participantes no se editan ni se cierran hasta Stop. Fuente: plan 010 Cut 4.
- S2. **Un coordinador, sesiones independientes, una parada.** Un coordinador gobierna sesiones independientes (una por documento) + registro compartido. Un Stop detiene todo el conjunto. Una falla de arranque/runtime detiene el conjunto, etiqueta el dueño del fallo, conserva logs afectados para inspección y rechaza respuestas viejas.
- S3. **Acople bobina→contacto por designador literal (política a).** Una bobina energizada en un documento impulsa contactos del mismo nombre en los otros (renombrar corta el vínculo). Los enclavamientos locales mantienen su estado. No se concatenan redes ni cables: solo cruza el registro de designadores.
- S4. **Propagación de operador 8008.** Cada acción directa sobre interruptor mantenido `8008` emite una asignación de estado ordenada (no toggles repetidos) que coincide por designador literal no vacío y tipo compatible dentro del conjunto. Sin recorte/case-folding, sin etiquetas vacías, sin pulsos momentáneos más allá del tipo probado, sin extrapolación de plantilla. Se resuelve dentro de cada destino contra el registro compartido.
- S5. **Negativos / aislamiento.** `6009`/`8018` disyuntores multipolares quedan por instancia. Sin propagación en modo activo-solo ni para etiquetas vacías/distintas o tipos incompatibles. Mismo nombre pero salidas eléctricas separadas cuando no hay acople de bobina/contacto aplicable (p. ej. breakers).

## Tasks

- T1 (S3,S5) — RED+GREEN unit: registro compartido de designadores (coil→contact coupling, renombre corta, 6009/8018 no) en `document-simulation`/coordinador. route: inline. status: done (sin commit: el árbol ya tenía trabajo previo sin commitear en los mismos dos archivos).
- T2 (S1,S2) — RED+GREEN unit: coordinador all-or-none, membresía congelada, stop-all, fallo etiqueta dueño, rechazo stale. route: inline. status: pending.
- T3 (S4,S5) — RED+GREEN unit: propagación 8008 state-assignment por designador literal/tipo compatible; negativos (vacío, distinto, incompatible, activo-solo). route: inline. status: pending.
- T4 (S1-S5) — Wiring App/UI: botón "Simular todos los documentos", bloqueo edición/cierre de participantes, estado visible. route: inline. status: pending.
- T5 (S1-S5) — e2e `open-documents.spec.ts` (o spec dedicada) para membresía real, all-or-none, late failure/stop, view switch, acople, negativos. route: inline. status: pending.
- T6 — verificación final (unit gate + e2e gate + build), actualizar plan 010. route: inline. status: pending.

## Log

- L1 (2026-12-09): "vamos con corte 4" — implementar corte 4 plan 010 bajo política (a) registro compartido de designadores (decisión usuario).
- L2 (2026-12-10): T1 implementado. El aporte de cada participante al registro se deriva de `couplingPartsOf(run)`: sólo bobinas (`specOf(code).kind === 'coil'`), sólo designadores literales (fuera `#id:<id>`), y sólo claves que el documento vigente todavía tiene (`apparatusKey` sobre `run.records`), intersectadas con el frame aceptado. Eso da S3 (bobina → contacto por designador literal), hace que el renombre corte el acoplamiento en el acto sin esperar el frame recargado, y deja 6009/8018 por instancia aunque un frame los nombre (S5). `sharedEnergizedParts` y `externalEnergizedFor` comparten el helper, así no divergen. RED→GREEN en `app/test/document-simulation.test.ts` (3 tests nuevos: acople+renombre, sin designador, 6009/8018); se ajustó el test previo de `externalEnergizedFor` para declarar la bobina en los registros. Gates: 1273 tests (1268 pass, 0 fail, 5 skips) y `pnpm build` (`tsc --noEmit` + vite) OK.
