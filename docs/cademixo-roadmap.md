# cadeMixo — Revisión técnica y plan de evolución hacia v1.0

> Propuesta de roadmap verificada contra el árbol de trabajo el 2026-12-10 (ref. `01a803e`, versión `0.20.3`). No constituye un compromiso de versiones ni sustituye la validación del simulador con CADe_SIMU V4.

| Campo | Valor |
|---|---|
| Repositorio | [fitoji/cademixo](https://github.com/fitoji/cademixo) |
| Rama revisada | `main` |
| Referencia revisada | [`01a803e`](https://github.com/fitoji/cademixo/commit/01a803e42ff2d9085804cf2350065c47d89e37ac), 10 de diciembre de 2026 |
| Versión de referencia | `0.20.3` |
| Estado estimado | Alfa avanzada, en transición hacia beta; el corte 4 de simulación multidocumento está en cierre |
| Fuente de verdad | Este documento fija versiones, prioridades y puertas. `README.md` resume las fases; `plans/README.md` indexa planes; `todo.md` es el backlog de edición |
| Objetivo | Editor y simulador fiable, compatible con un alcance explícito de CADe_SIMU e instalable en macOS y Windows |

## 1. Resumen ejecutivo

cadeMixo ya dispone de una base funcional que supera la etapa de prueba de concepto: parser, edición de esquemas, cableado ortogonal, simulación eléctrica, persistencia y gestión multidocumento. Su mayor diferenciación es la experiencia moderna de edición, no solamente reproducir el comportamiento de CADe_SIMU.

La prioridad debe desplazarse hacia la fiabilidad eléctrica, la integridad de documentos y la distribución. Se recomienda conservar React/TypeScript como base operativa, avanzar hacia una aplicación de escritorio con Tauri y mantener Rust como línea independiente hasta demostrar paridad y beneficios medibles.

**Decisión propuesta:** no iniciar una reescritura general ni ampliar indiscriminadamente el catálogo de funciones antes de consolidar los flujos principales.

## 2. Estado del repositorio

| Área | Estado observado |
|---|---|
| Parser `.cad` / `.cade` | Avanzado; conservación de registros y round-trip |
| Editor y cableado | Avanzado; anclajes, autoruteo, uniones y edición de segmentos |
| Motor TypeScript | Funcional para los casos cubiertos por pruebas |
| Multidocumento | Pestañas, guardado por propietario, simulación del documento activo y «Simular todos los documentos» implementados; la verificación E2E del corte 4 sigue abierta |
| Multihoja | Navegación y creación de hojas en un subconjunto seguro; soporte general pendiente |
| Motor Rust | Experimental, en `rust-headless-parity`; adaptador opcional |
| Pruebas | 134 archivos unitarios y 24 especificaciones E2E en el árbol actual |
| CI | No se encontraron workflows de GitHub Actions en `main` ni ejecuciones registradas |
| Escritorio | Empaquetado Tauri pendiente según README y árbol revisado |
| Documentación | Amplia pero contradictoria, y con un caso vivo: `plans/README.md` marca el plan 010 como `TODO` mientras el plan dice `IN PROGRESS` con el corte 4 implementado, y el README declara `0.16.0` sobre `0.20.3` |
| Licencia | No se encontró un archivo `LICENSE` en la raíz revisada |

El [commit de creación de hojas del 3 de diciembre](https://github.com/fitoji/cademixo/commit/053f95798a5a29dea00f699ecaf35e969ee8d77a) informa 1.156 pruebas unitarias superadas y 5 omitidas, 126 pruebas de navegador superadas y 2 omitidas, además de TypeScript y compilación correctos. Estos resultados son históricos y no equivalen a una ejecución independiente sobre el HEAD revisado.

El plan 010 avanzó después de esa referencia: la validación **D1 se ejecutó el 2026-12-09** sobre CADe_SIMU 1.0.0.1 en Windows, con capturas leídas por histograma de píxeles y hashes verificados, y sus conclusiones desbloquearon el corte 4, cuyas tareas T1–T4 están implementadas. Ver [§4.1](#41-v021--cierre-del-corte-4-y-ci).

### Fortalezas

- Modelo de dominio separado de la representación SVG y de la interfaz.
- Preservación de los registros originales y atención a la compatibilidad de formatos.
- Motor de cableado con una ventaja de experiencia de usuario clara.
- Contrato de simulación versionado, apto para evolucionar sin reescribir React.
- Aislamiento de sesiones por documento mediante identidad, token y revisión.
- Fixtures reales, pruebas de regresión y protocolos experimentales de CADe_SIMU.

### Riesgos técnicos

| Riesgo | Acción recomendada |
|---|---|
| `App.tsx` concentra coordinación de varios dominios | Extraer responsabilidades completas al tocar cada flujo; evitar una refactorización global |
| Divergencias eléctricas con CADe_SIMU | Validar con controles positivos y negativos, fixtures y evidencia reproducible |
| Corrupción o pérdida de datos multihoja | Exigir comparación de registros por posición, round-trip y reapertura real |
| Regresiones no detectadas entre commits | CI obligatoria y pruebas de aceptación antes de integrar cambios |
| Migración Rust sin paridad completa | Mantener TypeScript por defecto y separar la migración del lanzamiento de producto |
| Documentación que contradice al código | Actualizar estados con evidencia y SHA de verificación (caso vivo: plan 010 entre `plans/README.md` y el plan; versión del README) |
| Distribución sin licencia clara | Revisar licencia propia y derechos de recursos, símbolos y fixtures antes de publicar binarios |

## 3. Principios de ejecución

1. No alterar la semántica eléctrica basándose en hipótesis sobre CADe_SIMU.
2. No modificar formatos ni serialización sin pruebas de integridad y compatibilidad.
3. Mantener el contrato de motor v1 mientras siga siendo suficiente.
4. Cada cambio funcional debe tener pruebas de regresión reproducibles.
5. Medir antes de optimizar; evitar migraciones por preferencia tecnológica.
6. No marcar un plan como cerrado si sus puertas de validación no se han ejecutado.
7. Los hitos de versión son orientativos: prevalecen los criterios de aceptación sobre la numeración.
8. Toda regla de comportamiento entre documentos se deriva del registro de evidencia D1, no de la intuición de diseño.

## 4. Roadmap propuesto

| Hito | Objetivo | Prioridad | Dependencia principal |
|---|---|---|---|
| v0.21 | Cierre del corte 4 y CI | P0 | Evidencia D1 (obtenida 2026-12-09) |
| v0.22 | Proyectos y multihoja robustos | P0 | Evidencia de formato y guardado |
| v0.23 | Desktop Preview con Tauri | P1 | Flujos básicos estables y revisión de distribución |
| v0.24 | Compatibilidad eléctrica ampliada | P1 | Matriz de componentes y casos CADe_SIMU |
| v0.25 | Beta con usuarios reales | P1 | Instaladores, estabilidad y alcance documentado |
| v1.0 | Primera versión estable | P0 | Cumplimiento de los criterios de salida |
| Paralelo | Motor Rust | P2 | Paridad, CI y mediciones |

### 4.1. v0.21 — Cierre del corte 4 y CI

**Objetivo:** cerrar el plan 010 con paridad CADe demostrada —no supuesta— y dejar el repositorio con integración continua.

> **Corrección de premisa (2026-12-09).** Este documento asumía que dos documentos simulados no debían comunicarse entre sí. La validación D1 midió lo contrario: en CADe_SIMU las bobinas y los contactos **se acoplan por designador literal entre archivos**. La regla vigente es la evidencia, no la intuición de diseño.

#### A. D1 — cerrado (ejecutado 2026-12-09)

`010-C` se ejecutó el 2026-12-09 sobre **CADe_SIMU 1.0.0.1** (Windows), con capturas leídas por histograma de píxeles de la bobina y del piloto, y hashes verificados contra los seis fixtures. Resultado: **política (a), registro compartido de designadores**; el corte 4 quedó desbloqueado. No hace falta repetir la corrida completa: sólo repetir una observación si una regla nueva la usa.

- [x] Controles locales D0 igual, D0 renombrado y B con bobina local.
- [x] Comparación A/B aislados en modo documento activo y modo todos, incluida la variante B renombrada.
- [x] Acciones directas de operador sobre mandos con el mismo rótulo literal.
- [x] Versión de CADe_SIMU, hashes, estado de alimentación, foco, Run/Stop y capturas registrados.
- [x] Resultados utilizados como regla repetidos.

**Reglas eléctricas fijadas por la evidencia:**

| Qué | Comportamiento demostrado |
|---|---|
| Bobinas y contactos | Se acoplan **por designador literal** entre documentos; renombrar corta el vínculo |
| Interruptor mantenido `8008`–`8011` | La acción del operador cruza por designador literal no vacío y tipo compatible |
| Disyuntor multipolar `6009` / `8018` | Queda **por instancia**: abrir en A no abre en B |
| `8000` momentáneo | No probado para posición entre documentos: no extrapolar |
| Pestaña abierta después | Se une sólo con Stop y reinicio explícitos |

#### B. Corte 4 — implementado, verificación en curso

Registro de trabajo: [tarea del corte 4](https://github.com/fitoji/cademixo/blob/main/odd/tasks/cut4-shared-designator-registry.md). T1–T4 están cerradas con tests unitarios en verde; T5 (E2E) y T6 (gate final y actualización del plan) siguen abiertas.

- [x] Coordinador con arranque completo o cancelación completa.
- [x] Pertenencia congelada hasta detener y reiniciar.
- [x] Modo explícito «Simular todos los documentos» (menú Simulación).
- [x] Aislamiento de resultados y fallos por documento, con el dueño del corte etiquetado.
- [x] Stop global.
- [x] Acople bobina→contacto y propagación de operador por designador literal, con negativos para multipolares y para etiquetas vacías o distintas.
- [x] Bloqueo de edición y de cierre de las pestañas participantes mientras corre el conjunto.
- [ ] E2E de membresía real, all-or-none, fallo tardío tras Stop, cambio de vista, acople y negativos.
- [ ] Gate final (unit + E2E + build) y plan 010 actualizado.

**Aceptación:** dos documentos simulando con acople por designador donde la evidencia lo exige y aislamiento donde no, cambio de pestaña seguro y un Stop que termina todo el conjunto sin sesiones invisibles.

#### C. Integración continua (independiente de D1)

- [ ] Fijar versiones de Node y pnpm según la configuración del proyecto.
- [ ] Instalar dependencias con lockfile congelado.
- [ ] Ejecutar pruebas unitarias y compilación en cada PR.
- [ ] Ejecutar Playwright con navegador instalado y conservar resultados ante fallos.
- [ ] Exigir los checks antes de integrar cambios en `main` cuando la configuración del repositorio lo permita.
- [ ] Registrar explícitamente las pruebas que se omiten y su motivo.
- [ ] Añadir posteriormente un job separado para la paridad Rust.

Comandos de referencia (desde la raíz, verificar scripts antes de ejecutar):

```bash
pnpm install --frozen-lockfile
pnpm test
pnpm test:e2e
pnpm build
git diff --check
```

#### D. Sincronizar documentación

- [x] Versión del README alineada a la versión efectiva (`0.20.3`).
- [x] `plans/README.md` con el plan 010 en su estado real.
- [ ] Eliminar contradicciones entre la hoja de corrida D1 y su índice de evidencia.
- [ ] Registrar cambios y limitaciones en las notas de versión.

### 4.2. v0.22 — Gestión robusta de proyectos y hojas

**Objetivo:** que abrir, modificar, guardar, recuperar y volver a abrir documentos sea fiable incluso con archivos reales complejos.

- [ ] Completar el [plan 012](https://github.com/fitoji/cademixo/blob/main/plans/012-add-sheet-to-active-document.md) más allá del subconjunto seguro.
- [ ] Investigar archivos con registros posteriores al último cajetín y documentos sin cajetín explícito.
- [ ] Definir estrategia de escritura que no cambie la pertenencia de registros existentes a hojas.
- [ ] Validar documentos con IDs repetidos y preservar registros no reconocidos.
- [ ] Verificar con CADe_SIMU V4 que las nuevas hojas son realmente compatibles.
- [ ] Probar edición en distintas hojas, deshacer/rehacer y guardado con otra hoja seleccionada.
- [ ] Revisar conflictos de destino, Guardar como, cierre de pestañas y recuperación `.mixo`.
- [ ] Mantener rechazo explícito y no destructivo para archivos no soportados.

**Aceptación:** guardar y reabrir documentos de una y varias hojas sin pérdida de registros ni contaminación entre archivos. Los casos no compatibles deben rechazarse sin cambios.

**Fuera de alcance:** cambiar la conectividad eléctrica entre hojas sin cerrar las hipótesis H1/H2 correspondientes.

### 4.3. v0.23 — Desktop Preview con Tauri

**Objetivo:** instalar y utilizar cadeMixo sin servidor de desarrollo.

- [ ] Crear un spike mínimo de Tauri conservando React/Vite.
- [ ] Definir una interfaz estrecha para adaptadores de archivos web y nativos.
- [ ] Verificar apertura, guardado y Guardar como sobre archivos locales reales.
- [ ] Estudiar asociaciones `.cad`, `.cade` y `.mixo` sin apropiarse de extensiones de forma inesperada.
- [ ] Verificar lanzamiento desde el explorador/Finder y apertura en pestañas.
- [ ] Definir permisos mínimos, comportamiento offline y recuperación tras cierre inesperado.
- [ ] Generar instaladores de prueba para macOS y Windows.
- [ ] Revisar firma, notarización, licencia y procedencia de recursos antes de distribuir públicamente.

**Aceptación:** instalación en máquinas limpias de ambos sistemas, apertura de fixtures, edición, simulación y guardado sin depender de un servidor de desarrollo. Rust no es requisito para este hito.

### 4.4. v0.24 — Compatibilidad eléctrica ampliada

**Objetivo:** ampliar y demostrar la cobertura de simulación, priorizando los componentes más utilizados.

- [ ] Construir una matriz por componente: renderizado, bornes, orientación, estados, semántica eléctrica, guardado y evidencia CADe_SIMU.
- [ ] Priorizar contactores, contactos auxiliares, protecciones, temporizadores, motores y pulsadores.
- [ ] Incorporar casos reales de mando y fuerza, enclavamiento, inversión de giro y averías.
- [ ] Cerrar hipótesis H1/H2 con experimentos independientes antes de cambiar reglas entre hojas.
- [ ] Automatizar como fixtures los casos confirmados en Windows.
- [ ] Documentar limitaciones eléctricas y componentes solamente dibujables.

**Aceptación:** cada comportamiento declarado compatible dispone de evidencia y pruebas de regresión; la aplicación distingue visualización de simulación soportada. No presentar el simulador como herramienta certificada para dimensionar o validar la seguridad de instalaciones reales.

### 4.5. v0.25 — Beta con usuarios reales

- [ ] Seleccionar usuarios de FP, docentes y técnicos de automatización.
- [ ] Preparar guía de inicio, atajos y ejemplos de circuitos reproducibles.
- [ ] Publicar matriz de compatibilidad y limitaciones conocidas.
- [ ] Definir canal para reportar defectos con archivo de ejemplo, pasos y versión.
- [ ] Revisar accesibilidad de teclado, contrastes y usabilidad de los paneles.
- [ ] Medir rendimiento de edición y simulación en planos grandes; ejecutar plan 003 antes de optimizar si procede.
- [ ] Resolver fallos críticos de pérdida de datos, bloqueo y resultados eléctricos incorrectos.

**Aceptación:** usuarios externos completan los flujos principales sin asistencia del desarrollador y los defectos críticos están resueltos o los casos afectados se encuentran deshabilitados explícitamente.

### 4.6. v1.0 — Primera versión estable

Puertas de lanzamiento:

- [ ] Instaladores verificados en macOS y Windows.
- [ ] CI verde sobre el commit de release; ninguna prueba crítica omitida sin excepción justificada.
- [ ] Casos eléctricos de referencia verificados y alcance de compatibilidad publicado.
- [ ] Guardado, reapertura y recuperación verificados con fixtures reales.
- [ ] Ningún defecto crítico conocido de corrupción, pérdida de datos o simulación incorrecta dentro del alcance declarado.
- [ ] Licencia, distribución y atribuciones resueltas.
- [ ] Documentación de usuario, notas de versión y procedimiento de reporte de errores.

No exigir paridad completa con todos los componentes de CADe_SIMU ni migración total a Rust si quedan fuera del alcance declarado de v1.0.

## 5. Líneas paralelas

Las dos líneas de abajo no bloquean el lanzamiento: se ejecutan cuando su criterio propio se cumple y nunca a costa de la estabilidad.

### 5.1. Motor Rust

Referencia: [blueprint de migración](https://github.com/fitoji/cademixo/blob/main/plans/rust-migration/00-blueprint.md) y [ADR de frontera React–Rust](https://github.com/fitoji/cademixo/blob/main/docs/adr-frontera-react-motor-rust.md).

El objetivo es completar y verificar el motor existente, no migrar toda la aplicación.

- [ ] Verificar la base y divergencia de `rust-headless-parity` respecto a `main`.
- [ ] Resolver la semántica de `reset` y del campo `protections` detectadas en el blueprint.
- [ ] Separar biblioteca de lógica eléctrica y CLI de transporte; incorporar tests unitarios.
- [ ] Definir comparación diferencial semántica, tolerancias cuando procedan y fixtures compartidos.
- [ ] Configurar toolchain y pruebas de Rust reproducibles en CI.
- [ ] Evaluar el contrato híbrido `execute()` asíncrono / `buildCircuit()` síncrono sin introducir una abstracción innecesaria.
- [ ] Medir latencia, memoria, arranque y rendimiento de circuitos pequeños y grandes.
- [ ] Evaluar WASM, IPC o integración nativa según resultados y necesidades de producto.
- [ ] Mantener TypeScript como opción predeterminada hasta pasar los criterios de adopción.

**Criterio de adopción:** Rust cumple la misma semántica en el alcance soportado, no introduce regresiones de integración y aporta un beneficio medible o una necesidad técnica justificada. La elección del transporte queda abierta.

### 5.2. Editor y experiencia de edición

La diferenciación declarada del producto es la edición, y hasta hoy no tenía hito propio: su backlog vivía sólo en [`todo.md`](https://github.com/fitoji/cademixo/blob/main/todo.md). Se incorpora acá como línea P1 porque no bloquea la estabilidad, pero define el producto.

| Idea | Problema que resuelve | Estado |
|---|---|---|
| Nombre completo y código del componente al pasar el puntero | Hoy no hay forma de saber qué es un símbolo sin abrirlo | Pendiente: evaluar hover-card o tooltip de shadcn |
| Atajos visibles con `kbd` | Los atajos existen pero se descubren por accidente | Pendiente |
| Cruces de cables limpios | Al mover cables quedan puntos sueltos en los cruces | Pendiente (defecto) |
| Dibujo de cable por clic inicial y clic final | El arrastre obligatorio es incómodo frente a CADe_SIMU | Pendiente: conviene soportar ambos modos |
| «Rotar» en el menú contextual inferior | Girar exige pasar por el inspector | Pendiente |
| Formatos `.cad` simple y `.mixo` | Se generan archivos distintos según el flujo | Pendiente: decidir si se generan ambos |
| Cajetín propio | El cajetín de CADe_SIMU no está replicado | Pendiente |
| Grilla alineada al formato | La malla fija de 10/50 no coincidía con el circuito, que se direcciona en múltiplos de 3 | ✅ Resuelto (`gridPattern` en `app/src/ui/grid.ts`) |

**Criterio de cierre:** cada idea entra sólo con su prueba y su efecto observable documentado, y ninguna mejora de edición puede alterar la semántica eléctrica ni el formato sin pasar por las puertas de §4.4.

## 6. Refactorización incremental

El árbol revisado contiene `app/src/ui/App.tsx` (~158 kB), `Canvas.tsx` (~70 kB), `symbols/library.ts` (~64 kB) y `editor/state.ts` (~61 kB). El tamaño es una señal para investigar, no un defecto por sí mismo.

- [ ] Mantener `App.tsx` como composición de dominios y extraer orquestación cuando cambie cada flujo.
- [ ] Consolidar los módulos existentes `document-simulation.ts`, `open-documents.ts` y `save-coordinator.ts` antes de crear nuevas abstracciones.
- [ ] Mantener estados puros y efectos en capas separadas cuando sea práctico.
- [ ] Preservar el comportamiento observable mediante pruebas antes de extraer código.
- [ ] Evitar cambios estéticos, de arquitectura y de semántica eléctrica en una misma entrega.

## 7. Evolución de producto después de la estabilización

| Funcionalidad | Valor estimado | Observación |
|---|---|---|
| Diagnóstico interactivo de circuitos | Muy alto | Explicar por qué no se energiza una carga |
| Recorrido de corriente | Muy alto | Extender y validar las capacidades visuales existentes |
| Modo profesor y prácticas guiadas | Muy alto | Diferenciación educativa |
| Cronograma de señales | Alto | Analizar secuencias y temporizaciones |
| Simulación de averías | Alto | Prácticas de diagnóstico controladas |
| Referencias cruzadas entre hojas | Alto | Proyectos complejos; no confundir con conectividad eléctrica |
| Numeración automática de conductores | Alto | Productividad de documentación |
| Exportación PDF | Alto | Presentación y entrega de esquemas |
| Lista de materiales | Alto | Aprovechar el modelo de aparatos |
| Biblioteca de circuitos reutilizables | Alto | Extender las plantillas existentes |

Se propone priorizar el diagnóstico interactivo después de estabilizar la semántica de simulación. Antes de desarrollar cada función, verificar qué parte ya existe para evitar duplicidades.

## 8. Primera secuencia de trabajo

El siguiente orden permite avanzar incluso sin acceso inmediato a Windows:

1. Cerrar el corte 4: E2E de membresía, all-or-none, fallo tardío y acople, más el gate final (T5/T6).
2. Incorporar CI con unitarias, build y Playwright, y sincronizar README, `plans/README.md` y plan 010.
3. Atacar el backlog de edición que hoy no tiene hito: cruces de cables y dibujo de cable por clic.
4. Investigar los archivos multihoja no soportados por plan 012 y ampliar únicamente los casos demostrados.
5. Realizar el spike Tauri sin bloquearlo por la migración Rust.
6. Repetir una observación D1 sólo si una regla nueva entre documentos la necesita; no repetir la corrida completa.

No se recomienda crear todas las tareas a la vez como cambios de código: cerrar cada unidad con pruebas, evidencia y documentación antes de pasar a la siguiente.

## 9. Referencias y alcance de la revisión

- [README del proyecto](https://github.com/fitoji/cademixo/blob/main/README.md)
- [Versión y scripts](https://github.com/fitoji/cademixo/blob/main/app/package.json)
- [Índice de planes](https://github.com/fitoji/cademixo/blob/main/plans/README.md)
- [Plan 010](https://github.com/fitoji/cademixo/blob/main/plans/010-coordinate-open-document-simulation.md)
- [Hoja de corrida D1](https://github.com/fitoji/cademixo/blob/main/docs/pruebas/cadesimu-d1/010-c-hoja-de-corrida.md)
- [Índice de evidencia D1](https://github.com/fitoji/cademixo/blob/main/docs/pruebas/cadesimu-d1/README.md)
- [Plan 012](https://github.com/fitoji/cademixo/blob/main/plans/012-add-sheet-to-active-document.md)
- [Simulación por documento, commit `ce4ff02`](https://github.com/fitoji/cademixo/commit/ce4ff02157a2f7348d710e949294b3ef335ae71f)
- [Creación segura de hojas, commit `053f957`](https://github.com/fitoji/cademixo/commit/053f95798a5a29dea00f699ecaf35e969ee8d77a)
- [Tarea del corte 4](https://github.com/fitoji/cademixo/blob/main/odd/tasks/cut4-shared-designator-registry.md)
- [Backlog de edición](https://github.com/fitoji/cademixo/blob/main/todo.md)
- [Grilla del plano](https://github.com/fitoji/cademixo/blob/main/app/src/ui/grid.ts)
- [Blueprint Rust](https://github.com/fitoji/cademixo/blob/main/plans/rust-migration/00-blueprint.md)
- [ADR React–Rust](https://github.com/fitoji/cademixo/blob/main/docs/adr-frontera-react-motor-rust.md)

**Limitaciones:** este plan se verificó contra el árbol de trabajo el 2026-12-10 (`01a803e`, versión `0.20.3`) leyendo el repositorio, no ejecutando la aplicación, los benchmarks ni CADe_SIMU. La corrida D1 que cita es la del 2026-12-09 y su detalle vive en el índice de evidencia; los hallazgos del blueprint Rust requieren revalidación antes de modificarlos. Las prioridades, versiones y criterios adicionales son recomendaciones, no decisiones aprobadas por el mantenedor.
