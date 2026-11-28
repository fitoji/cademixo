# Plan: frontera React ↔ motor Rust

Preparar el reemplazo futuro del motor de simulación sin migrar ahora React ni la UI a GPUI. Primera meta: encapsular el motor TypeScript detrás de un contrato estable, serializable y testeable; Rust podrá implementar ese contrato más adelante.

## Mapa actual (Graphify + CodeGraph)

- `app/src/ui/App.tsx` coordina la aplicación React y consume estado/editor y simulación; no debe seguir importando el solver directamente al completar la extracción.
- `app/src/editor/state.ts` posee edición del documento y selección. No mezclar el estado efímero de interacción con el modelo que consume el motor.
- `app/src/sim/circuit.ts` transforma registros CADe_SIMU en circuito eléctrico (`circuitFrom`); `app/src/sim/netlist.ts` construye topología; `app/src/sim/solver.ts` resuelve el estado; `direction.ts` y `flow.ts` derivan resultados.
- `app/src/ui/motor-hum.ts` y `sound.ts` son efectos de presentación/audio, fuera del motor.
- Graphify describe 2549 nodos y 6829 relaciones en el repositorio completo. Usar vistas/subgrafos de `app/src/ui`, `app/src/editor` y `app/src/sim` para explorar; no reconstruir el grafo completo para cada fase.

## Principios y límites

1. **Motor:** semántica eléctrica, simulación determinista, resultados y diagnósticos. Sin React/DOM, audio, almacenamiento del navegador ni tipos de UI.
2. **Editor:** edición geométrica/documento, selección, undo/redo y formato CADe_SIMU. Decidir explícitamente si construir el netlist forma parte del motor; el contrato externo no debe exponer `Network`, `Map` ni estructuras internas.
3. **Aplicación/adaptador:** traduce el modelo persistido a DTOs, despacha comandos al runtime y adapta respuestas a vistas. Es la única capa consciente de React hoy y Rust/IPC/WASM mañana.
4. **UI:** invoca casos de uso y representa eventos/resultados; no calcula continuidad eléctrica ni interpreta IDs internos del solver.
5. No cambiar el formato de archivo, el comportamiento eléctrico ni el transporte durante la primera fase de extracción.

## Fases ejecutables

### F0 — Inventario y contrato de comportamiento

- Consultar Graphify y CodeGraph para mapear importaciones/callers UI → editor → circuito/netlist/solver/resultados. Anotar dependencias que cruzan capas y funciones puras reutilizables.
- Congelar ejemplos y resultados de referencia: inversión de giro, contactos auxiliares, temporizadores, protecciones, fallos y carga inválida.
- Especificar qué cambia el usuario (comandos/inputs) y qué devuelve el motor (estado completo de simulación y diagnósticos). Separar estado persistido, estado de sesión y estado derivado.
- Entregar mapa conciso, riesgos y propuesta de contrato antes de tocar varios módulos.

### F1 — Contrato independiente del runtime

- Definir DTOs versionados de JSON: `EngineRequest`, `EngineResponse`, comandos, resultados, diagnóstico y error discriminado.
- Toda solicitud/respuesta incluye `protocolVersion`, `requestId` y `projectRevision`; resultados de revisiones obsoletas se descartan.
- Usar IDs estables de componente/terminal/operación; no filtrar índices de array o IDs efímeros de net.
- Definir comandos mínimos para cargar una revisión de circuito y simular entradas (contactos, temporizadores, protecciones). La geometría y edición permanecen en editor salvo decisión explícita.
- Canonizar orden de colecciones y números/valores para paridad entre JS y Rust. Contrato no contiene `Map`, `Set`, clases, callbacks, errores textuales como único canal, ni tipos React.

### F2 — Adaptador TypeScript y fachada de aplicación

- Implementar un runtime TypeScript que adapte DTOs al pipeline existente: `circuitFrom` → simulación → dirección/flujo/diagnósticos aplicables.
- Poner una fachada/caso de uso entre React y runtime. Eliminar imports directos del solver desde UI gradualmente; conservar componentes como presentadores.
- Definir qué módulo transforma el documento en entrada del motor y evitar duplicar semántica CADe_SIMU en UI.
- No añadir todavía WASM, worker, IPC ni UI SDK. El contrato debe permitir sustituir el runtime sin obligar a elegir transporte hoy.

### F3 — Pruebas de conformidad

- Golden tests serializables para los circuitos de referencia, errores y entradas interactivas; validar energización, redes, dirección y diagnósticos con resultados canónicos.
- Probar JSON round-trip, requestId/revisión, resultados obsoletos, ausencia de mutación de solicitudes e invariantes de estabilidad.
- Mantener pruebas de dominio unitarias; no reemplazarlas por snapshots de JSON opacos.
- Añadir runtime fake que responda al contrato y comprobar que los casos de uso/UI funcionan sin solver real.

### F4 — Prueba de reemplazo y decisión Rust

- Medir latencia y costo de serialización en circuitos representativos antes de decidir worker/WASM/IPC.
- Prototipar implementación Rust en proceso aislado que pase la misma suite de conformidad. Comparar semántica y errores; resolver discrepancias antes de migrar producción.
- Decidir transporte por runtime: worker/WASM para web o IPC si el host nativo lo requiere. GPUI sería una UI separada que consume el mismo contrato, no un adaptador de React.

## Aceptación

- `App.tsx` no importa solver/netlist ni calcula resultados eléctricos.
- Se puede cambiar runtime real por fake sin alterar UI ni casos de uso.
- JSON del contrato está versionado, validado y no filtra estructuras internas.
- Golden tests prueban paridad con el comportamiento actual; edición y persistencia siguen intactas.
- ADR registra propiedad de modelo, conversión, protocolo, revisión, errores y transporte aplazado.

## Fuera de alcance

Migrar a Rust/GPUI, cambiar CADe_SIMU, reescribir el editor, crear abstracción multiplaforma genérica, o añadir transporte sin mediciones.
