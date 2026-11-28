# Graph Report - release-patch  (2026-11-28)

## Corpus Check
- 309 files · ~802,640 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 58 file(s) not represented in the graph (top: .cad 41, (none) 8, .css 4)

## Summary
- 2726 nodes · 7460 edges · 152 communities (123 shown, 29 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 327 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `6df6f31a`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- ref_node_assert
- App.tsx
- library.ts
- make-inversion-demo.ts
- state.ts
- buildNetwork
- title-block.ts
- verifier-highrisk-probe.test.ts
- overlay-diff.ts
- ShortcutsDialog.tsx
- project.ts
- families.ts
- solver.ts
- hit-snap.ts
- Canvas.tsx
- mixo-revision.ts
- component-spec.ts
- Inspector.tsx
- select.tsx
- Point
- router.ts
- settings.ts
- F4: automatic T-junctions and orphan cleanup (ODD task)
- circuit.ts
- faults.ts
- shortcut-bindings.ts
- cade-shortcuts.ts
- Palette.tsx
- createEditor
- Análisis REA de CADe_SIMU V4
- wiring/cable-move.ts
- CadeRecordModel
- make-component-docs.ts
- resolveSymbol
- network.ts
- motor-hum.ts
- app/components.json
- state.ts
- compilerOptions
- compilerOptions
- react
- appearance.ts
- transform.test.ts
- Origin-anchored symbol calibration
- Calibración visual de símbolos CADe_SIMU sobre library.ts
- preview-trace.spec.ts
- import-dxf.ts
- symbol-grid.test.ts
- editor-smoke.spec.ts
- app/package.json
- geometry.ts
- draw.ts
- favorites.ts
- engine/types.ts
- scripts
- templates/components.json
- files.ts
- buildNetwork as the repeated primitive
- @playwright/test
- bump-version.ts
- withPinLabelsVisible
- preview-geometry.ts
- transform.test.ts
- catalog.test.ts
- Arquitectura propuesta de sistema de cableado
- wire-corner.ts
- Tabla única ComponentSpec por código
- mixo-open.ts
- recent.ts
- pins.ts
- scripts
- wiring-keyboard.test.ts
- insertion-matches.ts
- ComponentInsertionBar.tsx
- recovery-store.ts
- save-coordinator.ts
- contraste.test.ts
- Barra de inserción de componentes del catálogo
- Bloque de hoja / bloque de título (20000)
- Report index with confidence and status
- Separación códec / coordinador / adaptador de almacenamiento
- Plan 001: browser smoke coverage for critical editor flows
- make-calibration.ts
- resizable-storage.ts
- color-pair.tsx
- Plan B sidecar .cad.keys.json
- line
- engine-serialization.ts
- cade.ts
- editor-preview.ts
- compat.test.ts
- pnpm-workspace.yaml
- circuit.ts
- make-catalog.ts
- rest-ink.test.ts
- cuelume engine and semantic cue table
- theme-provider.tsx
- make-templates.ts
- apparatus.ts
- CadeSymbol.tsx
- Emparejamiento por texto literal del designador
- detectFaults(netlist, state) implementation
- showcase-coverage.mjs
- component-shortcut.spec.ts
- engine-contract.test.ts
- shortcuts.ts
- storage-contract.ts
- Trailer format strings
- cuelume 0.2.8 audio library
- interface
- No vectorizar automáticamente símbolos de esquema
- runtime.ts
- Plan de optimización del editor de circuitos
- Three pre-existing E2E failures
- search.ts
- fixture-orphans.ts
- Garantía de guardado seguro y recuperación
- Repo-travelling vs machine-only assets
- Escribir geometry[17] junto con geometry[12..15]
- Pure hit-test with explicit priorities (endpoint > segment > component > background)
- Shared dirty-open guard (save-before-replace policy)
- faults.ts — detectFaults(records, netlist, state)
- vercel.json
- make-spike.ts
- samples.ts
- Clave de proyecto legacy rea-ing-inversa
- Generation snapshots in IndexedDB
- storage-contract guarantees as data
- CADe_SIMU parity matrix
- Editor consequences of CADe title-block behavior
- Auxiliary contact not mouse-actuatable
- Emission rules: coalescence, edges, unlock
- bornes-grilla-del-archivo
- Cancellable gesture controller (Escape/pointercancel leave document unchanged)
- Device.pinNodes + node-level tag propagation design
- Traspaso Windows a macOS
- Recuperación de proyectos .mixo
- Responsibility concentration in central modules
- No AI runtime dependency found
- Índice de reportes
- Sonidos de cadeMixo
- animacion-de-estados
- apariencia-ajustes
- Atajos por componente y persistencia en .cad
- Backlog de todo.md
- Drop, center button, favorites, motor 1000
- cadesimu-2001-6007
- make-inventory.ts
- selection-rect.ts
- Barra de inserción de componentes

## God Nodes (most connected - your core abstractions)
1. `App()` - 165 edges
2. `parse()` - 91 edges
3. `buildProject()` - 74 edges
4. `projectOf()` - 69 edges
5. `buildNetwork()` - 57 edges
6. `Canvas()` - 56 edges
7. `wirePoints()` - 51 edges
8. `Point` - 50 edges
9. `createEditor()` - 50 edges
10. `react` - 45 edges

## Surprising Connections (you probably didn't know these)
- `Modelo intermedio de cableado (WirePath/Junction/WiringDocument)` --conceptually_related_to--> `NetSegment`  [INFERRED]
  docs/WIRING_ARCHITECTURE.md → app/src/editor/network.ts
- `Modelo intermedio de cableado (WirePath/Junction/WiringDocument)` --shares_data_with--> `Network`  [INFERRED]
  docs/WIRING_ARCHITECTURE.md → app/src/editor/network.ts
- `Modelo de cables: número, tramos y uniones` --rationale_for--> `buildNetwork()`  [INFERRED]
  docs/cade-format.md → app/src/editor/network.ts
- `Discriminación de registros por ids crecientes` --shares_data_with--> `Candidate`  [INFERRED]
  docs/cade-format.md → app/src/format/cade.ts
- `Código 8: etiqueta de texto libre` --shares_data_with--> `parse()`  [INFERRED]
  docs/cade-format.md → app/src/format/cade.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Browser-harness implementation plans (001 → 002 → 003)** — plans_001_browser_smoke_tests_plan_001, plans_002_guard_file_open_plan_002, plans_003_measure_drag_preview_plan_003, plans_readme_indice_de_planes [EXTRACTED 1.00]
- **Cableado, geometría y conectividad eléctrica** — docs_wiring_architecture_motor_de_cableado, docs_wiring_architecture_modelo_intermedio_wiring, docs_wiring_architecture_router_ortogonal, docs_wiring_architecture_review_gap_conectividad_persistencia, docs_plan_manejo_cables_wybrow_modo_ortogonal, docs_cade_format_modelo_cables [INFERRED 0.75]
- **Designador literal y aparato lógico en simulación** — docs_pruebas_cadesimu_windows_emparejamiento_designador, docs_pruebas_cadesimu_windows_agrupacion_aparato, docs_pruebas_cadesimu_windows_apparatus_key, docs_pruebas_contactos_auxiliares_cadesimu_vinculo_designador, docs_pruebas_cadesimu_windows_auxiliar_no_accionable [INFERRED 0.75]
- **Performance optimization evidence chain** — docs_reportes_auditoria_plan_optimizacion_buildnetwork_primitive, docs_reportes_auditoria_plan_optimizacion_delta_preview, docs_reportes_auditoria_sistema_avisos_f1_f8, docs_reportes_auditoria_v0_3_parser_quadratic, docs_reportes_auditoria_plan_optimizacion_measurement_traps [INFERRED 0.75]
- **Modernización de la UI del editor** — odd_tasks_component_insertion_bar_barra_insercion, odd_tasks_paleta_horizontal_vertical_preferencia_paneles, odd_tasks_paneles_redimensionables_resizable_ui_sdk, odd_tasks_modo_moderno_codia_mundo_codia [INFERRED 0.75]
- **Símbolos CADe_SIMU y calibración raster** — docs_re_informe_calibracion_simbolos_cadesimu_pole, docs_re_informe_calibracion_simbolos_gate_stray, docs_re_informe_calibracion_simbolos_refonly, docs_cadesimu_svg_readme_calibracion_real, docs_cade_format_geometria_bornes, docs_re_informe_calibracion_simbolos_componentes02_invalida [INFERRED 0.75]
- **Symbol calibration and anchoring pipeline** — odd_tasks_cadesimu_2001_6007_powercontact_origin, odd_tasks_cadesimu_docs03_calibration_origin_anchoring, odd_tasks_bornes_grilla_del_archivo_pin_grid_priority, odd_tasks_animacion_de_estados_blade_metadata [INFERRED 0.75]
- **CADe compatibility gates drive app design** — docs_re_traspaso_2026_11_24_shortcut_gate_t3, docs_reportes_informe_cajetin_ocultamiento_y_guardado_save_rewrites, odd_tasks_atajos_componentes_cadesimu_sidecar_plan_b, docs_reportes_informe_rea_cadesimu_designadores_literal_matching [INFERRED 0.85]
- **Calibración visual de símbolos contra CADe_SIMU** — odd_tasks_cadesimu_fidelity_calibracion_visual, odd_tasks_cadesimu_pulsadores_calibracion_pulsadores, odd_tasks_polos_cadesimu_polos_verticales, odd_tasks_simbolos_anclados_anchor_origin, odd_tasks_fusibles_5000_5002_traslacion_12 [INFERRED 0.85]
- **Fault detection and fault-avisos localization** — plans_004_short_circuit_detection_plan_004, plans_004_short_circuit_detection_detectfaults, plans_005_avisos_fallas_audit_auditoria_avisos, plans_005_avisos_fallas_audit_shortnode_puente [INFERRED 0.85]
- **Guardado seguro de archivos .mixo** — odd_tasks_guardar_y_guardar_como_guardar_vs_guardar_como, odd_tasks_guardado_seguro_mixo_v1_revision_inmutable, odd_tasks_guardado_seguro_mixo_fase2_separacion_responsabilidades, odd_tasks_guardado_seguro_mixo_fase3_pendiente_contrato_v2 [INFERRED 0.85]
- **Professional wiring plan phases F0–F5** — odd_tasks_wiring_router_f0_f1_contrato_y_router, odd_tasks_wiring_segment_editing_f2_arrastre_de_tramos, odd_tasks_wiring_pin_anchors_f3_anclas_por_pin, odd_tasks_wiring_junctions_f4_uniones_automaticas, odd_tasks_wiring_performance_f5_f5_benchmark_fuzz [INFERRED 0.95]

## Communities (152 total, 29 thin omitted)

### Community 0 - "ref_node_assert"
Cohesion: 0.05
Nodes (40): codeInventory(), REFERENCE_METRICS, files, FIXTURES, CANVAS, CSS, HERE, UI (+32 more)

### Community 1 - "App.tsx"
Cohesion: 0.09
Nodes (47): Menubar(), MenubarCheckboxItem(), MenubarContent(), MenubarGroup(), MenubarItem(), MenubarLabel(), MenubarMenu(), MenubarPortal() (+39 more)

### Community 2 - "library.ts"
Cohesion: 0.03
Nodes (72): CADESIMU_BLADE_DEG, ALL, auxCO7003, auxContact, auxContactNC, auxNANC, Blade, BladeWhen (+64 more)

### Community 3 - "make-inversion-demo.ts"
Cohesion: 0.08
Nodes (29): codes, HERE, lamp, OUT, place(), state, sw, twoPinsOf() (+21 more)

### Community 4 - "state.ts"
Cohesion: 0.13
Nodes (40): cableNumberOf(), addJunction(), addRoutedWire(), addWire(), bendCable(), commit(), deleteSelection(), deleteVertex() (+32 more)

### Community 5 - "buildNetwork"
Cohesion: 0.14
Nodes (30): fixture, fixtureBench(), here, JSON_OUT, LARGE, largeBench(), median(), results (+22 more)

### Community 6 - "title-block.ts"
Cohesion: 0.08
Nodes (51): CajetinKind, clampSheetSize(), fieldTokens(), isFlag(), alignOf(), BLOCK1, cajetin1Layout(), Cell (+43 more)

### Community 7 - "verifier-highrisk-probe.test.ts"
Cohesion: 0.14
Nodes (18): bytesEqual(), readHandleBytes(), VerificationError, writeVerifiedBytes(), keepLatestGenerations(), projectIdFor(), RecoverySnapshotStore, revisionIdForBytes() (+10 more)

### Community 8 - "overlay-diff.ts"
Cohesion: 0.08
Nodes (17): code, drawn, HERE, Image, img, OX, OY, REF (+9 more)

### Community 9 - "ShortcutsDialog.tsx"
Cohesion: 0.12
Nodes (47): Checkbox(), Dialog(), DialogClose(), DialogContent(), DialogDescription(), DialogFooter(), DialogHeader(), DialogOverlay() (+39 more)

### Community 10 - "project.ts"
Cohesion: 0.08
Nodes (44): parse(), serialize(), buildProject(), classify(), COMPONENT_CODES, componentsByCode(), componentsOf(), drawablesOf() (+36 more)

### Community 11 - "families.ts"
Cohesion: 0.14
Nodes (30): GRID, left(), MOTOR_BODY_RATIO, pinsBoth(), rect(), right(), spread(), actuator() (+22 more)

### Community 12 - "solver.ts"
Cohesion: 0.08
Nodes (30): circuitFrom(), CONDUCTIVE_CONTACT, LOAD_KINDS, setKey(), SimDevice, SimOptions, simulate(), conmutadoCableado() (+22 more)

### Community 13 - "hit-snap.ts"
Cohesion: 0.08
Nodes (26): hitCtx, median(), network, obstacles, p95(), pins, points, project (+18 more)

### Community 14 - "Canvas.tsx"
Cohesion: 0.08
Nodes (39): ConductorTone, conductorToneOf(), TONE_BY_CODE, DragOp, cablePlanToDelta(), dFrom(), Effect, Gesture (+31 more)

### Community 15 - "mixo-revision.ts"
Cohesion: 0.21
Nodes (16): drawingHash(), decodeLatin1(), decoder, encodeLatin1(), MixoManifest, buildVerifiedDocumentBytes(), captureMixoRevision(), DocumentBytes (+8 more)

### Community 16 - "component-spec.ts"
Cohesion: 0.09
Nodes (30): applyClick(), ClickAction, clickActionOf(), ComponentSpec, isChangeover(), isLamp(), isLatching(), isMomentary() (+22 more)

### Community 17 - "Inspector.tsx"
Cohesion: 0.11
Nodes (31): Alert(), AlertDescription(), alertVariants, ScrollArea(), ScrollBar(), Tooltip(), TooltipContent(), TooltipTrigger() (+23 more)

### Community 18 - "select.tsx"
Cohesion: 0.22
Nodes (3): SelectContent(), SelectScrollDownButton(), SelectScrollUpButton()

### Community 19 - "Point"
Cohesion: 0.07
Nodes (36): Finding, Network, Point, VertexMerge, AddedSegment, AttachedWire, CableMoveContext, ChangedSegment (+28 more)

### Community 20 - "router.ts"
Cohesion: 0.08
Nodes (30): goldens, here, obstacles, project, Scenario, scenarios, sheet, Box (+22 more)

### Community 21 - "settings.ts"
Cohesion: 0.11
Nodes (28): CABLE_HANDLINGS, CableHandling, attachPinRadius(), CAMPOS, current, DEFAULT_SETTINGS, getSettings(), isCableHandling() (+20 more)

### Community 22 - "F4: automatic T-junctions and orphan cleanup (ODD task)"
Cohesion: 0.07
Nodes (25): Rounded wire corners, presentation only (ODD task), Corner rounding only in modern style; classic keeps the sharp CADe break, Fixed corner radius in plan units (starts at 1), scales with zoom, 4001 junction / component pin blocks corner rounding, pruneOrphanJunctions on add/addRouted/deleteSelection/mergeVertex, removeJunction + Inspector 'Quitar unión' action, teeJunctionRaws (strict projection 0.01 < t < 0.99), F4: automatic T-junctions and orphan cleanup (ODD task) (+17 more)

### Community 23 - "circuit.ts"
Cohesion: 0.08
Nodes (27): built, HERE, nl, project, simKindOf(), simKindsOf(), buildNetlist(), Device (+19 more)

### Community 24 - "faults.ts"
Cohesion: 0.15
Nodes (20): NetNode, ClosedPole, closedPoleList(), conductionAdjacency(), detectFaults(), FaultCulprit, FaultNode, findCulprit() (+12 more)

### Community 25 - "shortcut-bindings.ts"
Cohesion: 0.09
Nodes (38): BindingCheck, checkComponentBinding(), ComponentShortcuts, EMPTY, emptySidecar(), parseSidecar(), readBindingsForDocument(), readComponentBindings() (+30 more)

### Community 26 - "cade-shortcuts.ts"
Cohesion: 0.12
Nodes (23): after, BASE_OUT, before, extra, metadata, original, OUT_DIR, SOURCE (+15 more)

### Community 27 - "Palette.tsx"
Cohesion: 0.11
Nodes (35): Accordion(), AccordionContent(), AccordionItem(), AccordionTrigger(), Badge(), Button(), Empty(), EmptyDescription() (+27 more)

### Community 28 - "createEditor"
Cohesion: 0.09
Nodes (33): createEditor(), setCableNumber(), undo(), Anchor, anchorAt(), anchorPointOf(), orderSegments(), pathPoints() (+25 more)

### Community 29 - "Análisis REA de CADe_SIMU V4"
Cohesion: 0.07
Nodes (22): Calibración pendiente de símbolos docs/03, Conflicto comp01↔comp02 por mismo código, Gate stray=0 en overlay-diff, Bloqueo de soporte a 8 bornes (PIN_SLOTS), Calibración real en library.ts (originPins), Análisis REA de CADe_SIMU V4, Identidad del artefacto (SHA-256, PE32 x86), Dos layouts de registro (estándar/extendido) (+14 more)

### Community 30 - "wiring/cable-move.ts"
Cohesion: 0.10
Nodes (43): applyProposalToRecords(), asBox(), boxContains(), boxHits(), boxInteriorIntersects(), CableMovePlan, collinearOverlap(), differentNetOverlaps() (+35 more)

### Community 31 - "CadeRecordModel"
Cohesion: 0.14
Nodes (20): IndexedRecord, buildSimulateRequest(), createSimulationFacade(), LoadRequestInput, SimulateRequestInput, SimulationFacade, toSimInputs(), Engine (+12 more)

### Community 32 - "make-component-docs.ts"
Cohesion: 0.12
Nodes (16): byGroup, catalogCodes, DOCS, drawn, drawnCodes, escapeXml(), fallback, glyphSvg() (+8 more)

### Community 33 - "resolveSymbol"
Cohesion: 0.16
Nodes (13): Parts, round(), shapesBounds(), resolveSymbol(), Bounds, point(), PREVIEW_H, PREVIEW_W (+5 more)

### Community 34 - "network.ts"
Cohesion: 0.12
Nodes (24): FIXTURES, REFERENCE, WiredSheet, sheet, target, CABLE_NUMBER_INDEX, cableKey(), cableSegments() (+16 more)

### Community 35 - "motor-hum.ts"
Cohesion: 0.07
Nodes (33): apply(), ATTACK_MS, audioContextCtor(), ensureGraph(), Graph, HumFrame, HumInput, humLevel() (+25 more)

### Community 36 - "app/components.json"
Cohesion: 0.09
Nodes (21): aliases, components, hooks, lib, ui, utils, iconLibrary, menuAccent (+13 more)

### Community 37 - "state.ts"
Cohesion: 0.11
Nodes (31): applyOrientation(), canDeleteVertex(), copySelection(), DragResult, editComponent(), EditorState, groupsEqual(), indexed() (+23 more)

### Community 38 - "compilerOptions"
Cohesion: 0.10
Nodes (20): compilerOptions, allowImportingTsExtensions, baseUrl, jsx, lib, module, moduleDetection, moduleResolution (+12 more)

### Community 39 - "compilerOptions"
Cohesion: 0.10
Nodes (20): compilerOptions, allowImportingTsExtensions, baseUrl, exactOptionalPropertyTypes, jsx, lib, module, moduleResolution (+12 more)

### Community 40 - "react"
Cohesion: 0.14
Nodes (26): badgeVariants, buttonVariants, Drawer(), DrawerBody(), DrawerClose(), DrawerContent(), DrawerDescription(), DrawerDismiss() (+18 more)

### Community 41 - "appearance.ts"
Cohesion: 0.19
Nodes (15): applyAppearance(), Mode, MODE_KEY, panelesForStyle(), parseMode(), parseStyle(), persistMode(), persistStyle() (+7 more)

### Community 42 - "transform.test.ts"
Cohesion: 0.12
Nodes (31): HeaderSlot, LAMP_COLORS, LampColor, applyMatrix(), IDENTITY, isIdentity(), Matrix, mirrorMatrix() (+23 more)

### Community 43 - "Origin-anchored symbol calibration"
Cohesion: 0.11
Nodes (16): Blade metadata for cadesimuPole, Lamp halo and fill driven by lamp color, 8000 blade declared when active, nextOpenCats auto-close reducer, Appearance menu item moved to View, Tolerant settings codec and store, 9004 blocked without reference capture, Ink shifted with extended lower branch (+8 more)

### Community 44 - "Calibración visual de símbolos CADe_SIMU sobre library.ts"
Cohesion: 0.11
Nodes (8): Calibración visual de símbolos CADe_SIMU sobre library.ts, Preservación de estados de simulación (closed/live/lampColor), Identidad de bornes (designadores 13/14, 11/12, A1/A2), Calibración de pulsadores 8002/8003/8004/8005, Actuador de seta (semicírculo + vástago) para 8004/8005, Elementos gráficos UNE del polo vertical, Grilla de bornes (x ∈ {0,6,12,18…}, y ∈ {0,h-3}), Rotulado de bornes y designador a la izquierda (labels.ts)

### Community 45 - "preview-trace.spec.ts"
Cohesion: 0.10
Nodes (9): APP, DIR, GESTURE, RECORDS, Row, RUNS, STEP_PX, STEPS (+1 more)

### Community 46 - "import-dxf.ts"
Cohesion: 0.13
Nodes (16): body, Box, boxOf(), DEFAULT, Ent, found, Group, groupEntities() (+8 more)

### Community 47 - "symbol-grid.test.ts"
Cohesion: 0.15
Nodes (15): FAMILY_SYMBOLS, Shape, bbox(), Box, closedPolys(), devices, isDevice(), isHook() (+7 more)

### Community 48 - "editor-smoke.spec.ts"
Cohesion: 0.12
Nodes (10): DragTarget, findDraggableComponent(), fixture, makeDocumentDirty(), noExtensionFile, OpenGuardState, pickerFiles, PickerState (+2 more)

### Community 49 - "app/package.json"
Cohesion: 0.05
Nodes (54): dependencies, class-variance-authority@^0.7.1, cn@^0.5.1, cuelume@0.2.8, @fontsource-variable/dm-sans@^5.3.0, @fontsource-variable/geist@^5.3.0, @fontsource-variable/jetbrains-mono@^5.3.0, @fontsource-variable/manrope@^5.3.0 (+46 more)

### Community 50 - "geometry.ts"
Cohesion: 0.16
Nodes (20): collinearMiddle(), Crossing, crossProduct(), dist(), EPS, isOrthogonal(), lineLine(), near() (+12 more)

### Community 51 - "draw.ts"
Cohesion: 0.17
Nodes (27): BladeRotation, BodyFrame, bodyFrame(), bodyRow(), BOTTOM_INSET, cadesimuPole(), cellBody(), dashed() (+19 more)

### Community 52 - "favorites.ts"
Cohesion: 0.22
Nodes (10): current, FAVORITES_KEY, FavoritesStorage, isFavorite(), listeners, parseFavorites(), readFavorites(), toggleFavorite() (+2 more)

### Community 53 - "engine/types.ts"
Cohesion: 0.10
Nodes (22): EngineError, EngineErrorCode, EngineOperation, EngineResultData, EngineValidation, FaultCulpritWire, FaultNodeWire, FaultResult (+14 more)

### Community 54 - "scripts"
Cohesion: 0.11
Nodes (17): name, packageManager, private, scripts, bench, bench:query, build, bump (+9 more)

### Community 55 - "templates/components.json"
Cohesion: 0.12
Nodes (16): aliases, components, hooks, lib, ui, utils, rsc, $schema (+8 more)

### Community 56 - "files.ts"
Cohesion: 0.14
Nodes (19): cadFileName(), DEFAULT_FILE_NAME, isMixoFileName(), mixoFileName(), NATIVE_EXTENSION, SAVE_EXTENSION, suggestedSaveName(), isAbort() (+11 more)

### Community 57 - "buildNetwork as the repeated primitive"
Cohesion: 0.12
Nodes (12): attachPoints drag cost, buildNetwork as the repeated primitive, Production gesture baselines, Stable SceneLayer memo, Shared final network across consumers, Duplicate orphan-end and cable-disconnected warnings, Vetted findings F1 through F8, Finding model and six warning codes (+4 more)

### Community 58 - "@playwright/test"
Cohesion: 0.12
Nodes (7): Group, fixture, crossFixture, fixture, fixture, probe, @playwright/test

### Community 59 - "bump-version.ts"
Cohesion: 0.29
Nodes (13): BumpKind, bumpKind(), commitsOf(), git(), KINDS, main(), nextVersion(), packageFiles() (+5 more)

### Community 60 - "withPinLabelsVisible"
Cohesion: 0.83
Nodes (3): withPinLabelsVisible(), withPinVisible(), Visibilidad de bornes y de sus nombres (flags)

### Community 61 - "preview-geometry.ts"
Cohesion: 0.27
Nodes (13): bendPreviewLegs(), collinearOverlap(), isVertexPlanSafe(), legsOf(), ortho(), planSegmentPolyline(), planSplitBend(), planVertexMove() (+5 more)

### Community 62 - "transform.test.ts"
Cohesion: 0.18
Nodes (14): Box, Point, transformBox(), transformBoxAround(), boxOfInk(), centre(), componentHitBox(), HitBoxInput (+6 more)

### Community 63 - "catalog.test.ts"
Cohesion: 0.26
Nodes (10): CATALOG, CatalogEntry, catalogFor(), symbolFor(), baseFor(), BASES, GROUP_DESIGNATOR, synthesize() (+2 more)

### Community 64 - "Arquitectura propuesta de sistema de cableado"
Cohesion: 0.14
Nodes (13): WirePreviewState, Algoritmo de Wybrow, Marriott y Stuckey, Modo de manejo de cables Ortogonal (Wybrow), Arquitectura propuesta de sistema de cableado, Controller de máquina de estados del cableado, Migración incremental por PRs pequeños, Modelo intermedio de cableado (WirePath/Junction/WiringDocument), Motor de cableado por capas (+5 more)

### Community 65 - "wire-corner.ts"
Cohesion: 0.20
Nodes (10): End, fmt(), groupKey(), otherEnd(), pt(), Trim, WIRE_CORNER_RADIUS, WIRE_CORNER_TOL (+2 more)

### Community 66 - "Tabla única ComponentSpec por código"
Cohesion: 0.15
Nodes (5): CATALOG como clave maestra extraída del binario, Tabla única ComponentSpec por código, polesOf / isTwoThrow / throwIndices en sim/netlist.ts, Higiene del camino de simulación (sin cambio visible), Estados de CADeSimu del PR1 como criterio de aceptación

### Community 67 - "mixo-open.ts"
Cohesion: 0.18
Nodes (14): drawingFile, isCadeDocument(), isMixo(), MIXO_MAGIC, MixoBundle, parseMixo(), serializeMixo(), bindingsWereDropped() (+6 more)

### Community 68 - "recent.ts"
Cohesion: 0.22
Nodes (10): current, listeners, parseRecent(), pushRecent(), readRecent(), RECENT_KEY, RECENT_MAX, RecentStorage (+2 more)

### Community 69 - "pins.ts"
Cohesion: 0.12
Nodes (19): Box, boxesOf(), insideBox(), baseBoxOf(), boundsOf(), boxOf(), declaredBoxOf(), GEOMETRY (+11 more)

### Community 70 - "scripts"
Cohesion: 0.13
Nodes (15): scripts, bench, bench:cables, bench:query, build, bump, catalog, componentes (+7 more)

### Community 71 - "wiring-keyboard.test.ts"
Cohesion: 0.21
Nodes (11): Direction, firstPin(), nextPin(), pinKey(), PinRef, pinRefs(), samePin(), CANVAS (+3 more)

### Community 72 - "insertion-matches.ts"
Cohesion: 0.33
Nodes (9): lineList(), symbolList(), insertableSymbols(), insertionMatches(), codeOrder(), GROUP_ORDER, groupSymbols(), paletteMatches() (+1 more)

### Community 73 - "ComponentInsertionBar.tsx"
Cohesion: 0.13
Nodes (12): current, listeners, PaletteScope, setScope(), Box, clamp(), ComponentInsertionBar, ComponentInsertionBarHandle (+4 more)

### Community 74 - "recovery-store.ts"
Cohesion: 0.15
Nodes (14): browserRecoveryStore(), createMemoryRecoveryStore(), fail(), openDatabase(), RecoveryEntry, RecoveryKey, recoveryKey(), requestResult() (+6 more)

### Community 75 - "save-coordinator.ts"
Cohesion: 0.26
Nodes (10): beginSave(), bindingsKey(), completionHandle(), completionName(), isCurrentSave(), SaveContext, SaveOutcome, SaveSnapshot (+2 more)

### Community 76 - "contraste.test.ts"
Cohesion: 0.22
Nodes (13): block(), contrast(), CSS, decls(), HERE, luminance(), over(), parse() (+5 more)

### Community 77 - "Barra de inserción de componentes del catálogo"
Cohesion: 0.14
Nodes (6): Barra de inserción de componentes del catálogo, Command de UI SDK con filter={false}, Chrome flotante sobre el lienzo (zoom + dock), Inspector en secciones colapsables con plegado persistido, Preferencia de paneles horizontal/vertical en Ver → Apariencia, Persistencia de ancho con prefijo simuelectro:

### Community 78 - "Bloque de hoja / bloque de título (20000)"
Cohesion: 0.22
Nodes (8): Cajetín de CADe_SIMU: referencia técnica, Ocultar cajetín con campo 4 (+0x90), Registro 20000 del cajetín, Formato del trailer ($$$…***$$$&&&), Cajetín 1 implementado y medido, Medición en CADe_SIMU V4 reemplaza la propuesta, Render del cajetín en el canvas, titleBlockLayout (layout puro)

### Community 79 - "Report index with confidence and status"
Cohesion: 0.17
Nodes (12): Análisis ampliado del informe de CADe_SIMU V4, Four-phase verification roadmap, Per-phase validation gates and non-goals, Auditoría de las 4D en cadeMixo, Auditoría del plan de optimización del editor, Auditoría del sistema de avisos, Auditoría Electro-Simulador v0.3.0, Fallos E2E preexistentes (+4 more)

### Community 80 - "Separación códec / coordinador / adaptador de almacenamiento"
Cohesion: 0.18
Nodes (5): Interfaz de garantías del destino de almacenamiento, Recuperación independiente del archivo candidato, Conversión v1→v2 como copia, sin migrar v1, Guardar (⌘S) vs Guardar como… (⇧⌘S), SaveAsDialog para navegador sin File System Access API

### Community 81 - "Plan 001: browser smoke coverage for critical editor flows"
Cohesion: 0.19
Nodes (12): app/e2e/editor-smoke.spec.ts, Plan 001: browser smoke coverage for critical editor flows, app/playwright.config.ts — Chromium-only project with Vite webServer, Plan 002: preserve unsaved work when opening a file, app/e2e/drag-preview.perf.spec.ts, Plan 003: measure cable-drag preview cost before optimizing, Ghidra/REA reverse-engineering evidence (CADe_SIMU V4), Plan 004: CADe-style short circuit and earth leakage detection (+4 more)

### Community 82 - "make-calibration.ts"
Cohesion: 0.16
Nodes (16): chunk(), crc32(), CRC_TABLE, Crop, decodePng(), encodePng(), HERE, Image (+8 more)

### Community 83 - "resizable-storage.ts"
Cohesion: 0.21
Nodes (13): Resizable(), ResizableHandle(), ResizablePanel(), createLayoutStorage(), isLayout(), LAYOUT_PREFIX, layoutKey(), Layouts (+5 more)

### Community 84 - "color-pair.tsx"
Cohesion: 0.25
Nodes (6): ColorPair(), contrast(), luminance(), toHex(), toRgb(), defaultStates

### Community 85 - "Plan B sidecar .cad.keys.json"
Cohesion: 0.18
Nodes (8): Per-component shortcut implementation, Windows toolchain findings, Invalid shortcut sidecar rejects open, apparatusKey and linkedProtection app changes, Apparatus groups all components sharing a designator, activateRecord shared activation path, Bindings keyed by apparatusKey, Shortcut metadata codec experiment

### Community 86 - "line"
Cohesion: 0.16
Nodes (16): cadesimuLamp(), changeoverPole(), circle(), clock(), contact(), line(), mechanicalLink(), octagon() (+8 more)

### Community 87 - "engine-serialization.ts"
Cohesion: 0.22
Nodes (9): blocksArg, bytesOf(), emptyInputs, engine, HERE, JSON_OUT, PR1, responseBytes() (+1 more)

### Community 88 - "cade.ts"
Cohesion: 0.12
Nodes (20): doc, fields, HERE, OUT, SOURCE, tail, title, CadeDocument (+12 more)

### Community 89 - "editor-preview.ts"
Cohesion: 0.16
Nodes (14): argValue(), Breakdown, fmt(), gc(), JSON_OUT, line(), median(), MOVE_RUNS (+6 more)

### Community 90 - "compat.test.ts"
Cohesion: 0.25
Nodes (8): blankDocument(), cadeDate(), MONTHS, CADESIMU_DIR, FIXTURES, HERE, installed, realFiles

### Community 91 - "pnpm-workspace.yaml"
Cohesion: 0.20
Nodes (9): allowBuilds, esbuild, minimumReleaseAgeExclude, nodeLinker, packages, permissions, @ui-sdk/core, skills (+1 more)

### Community 92 - "circuit.ts"
Cohesion: 0.20
Nodes (8): CABLE_TYPE_BY_CODE, CableType, cableTypeOf(), cableTypes(), supplyNetOf(), Circuit, Union-find sobre nets originales de BuiltCircuit.devices, Alimentación inferida del dibujo como CADe_SIMU

### Community 93 - "make-catalog.ts"
Cohesion: 0.25
Nodes (8): EXE, HERE, main(), NAME_FIELDS, OUT, Row, Section, sections()

### Community 94 - "rest-ink.test.ts"
Cohesion: 0.21
Nodes (9): bladeAngle(), SymbolDef, Props, Category, DEFAULT_SIZE, inkOf(), inkOfSymbol(), REST (+1 more)

### Community 95 - "cuelume engine and semantic cue table"
Cohesion: 0.22
Nodes (4): Indexed ghost-wire obstacle router, Hit-test and snap query measurement, Hover equality by snapped point, cuelume engine and semantic cue table

### Community 96 - "theme-provider.tsx"
Cohesion: 0.25
Nodes (5): initialState, Theme, ThemeProviderContext, ThemeProviderProps, ThemeProviderState

### Community 97 - "make-templates.ts"
Cohesion: 0.20
Nodes (9): body, entries, FIXTURES, HERE, OUT, templates, wireBody, wireEntries (+1 more)

### Community 98 - "apparatus.ts"
Cohesion: 0.31
Nodes (8): startsOpen(), apparatusKey(), changeoverPositions(), groupIdsWith(), linkedProtection(), ProtectionState, ProtectionStates, protectionStateOf()

### Community 99 - "CadeSymbol.tsx"
Cohesion: 0.32
Nodes (5): CadeDemo(), CadeKind, CadeSymbol(), CadeSymbolProps, terminals

### Community 100 - "Emparejamiento por texto literal del designador"
Cohesion: 0.32
Nodes (8): CADe agrupa todos los componentes con mismo designador, apparatusKey vs partKey, El auxiliar 8018 no es accionable por mouse en CADe, Emparejamiento por texto literal del designador, Pruebas en Windows con CADe_SIMU, Comportamiento actual de apparatus.ts en la app, Inventario de pares de designador compartido, Hipótesis: vínculo de auxiliar por texto del designador

### Community 101 - "detectFaults(netlist, state) implementation"
Cohesion: 0.25
Nodes (7): detectFaults(netlist, state) implementation, Detección de cortocircuito en CADe_SIMU V4, Short and earth-leakage test fixtures, Ghidra REA fault-detection functions, CADe phase-tag short-circuit model, Traspaso 2026-11-24, REA fault functions and address rebasing

### Community 102 - "showcase-coverage.mjs"
Cohesion: 0.29
Nodes (6): components, missing, source, [uiArg, ...roots], uiDir, walk()

### Community 103 - "component-shortcut.spec.ts"
Cohesion: 0.29
Nodes (4): component(), fixture, inversion, mixoFixture

### Community 104 - "engine-contract.test.ts"
Cohesion: 0.24
Nodes (8): buildLoadRequest(), ENGINE_PROTOCOL_VERSION, GRUPO_Q1, HERE, loadRevision(), PR1, protectionIds, runStep()

### Community 105 - "shortcuts.ts"
Cohesion: 0.31
Nodes (3): isTypingTarget(), ownsSpaceKey(), SPACE_OWNER_SELECTOR

### Community 106 - "storage-contract.ts"
Cohesion: 0.33
Nodes (5): CONTRACTS, describeDestination(), DestinationContract, StorageDestination, StorageGuarantee

### Community 107 - "Trailer format strings"
Cohesion: 0.29
Nodes (6): 10 versus 12 token text variant, App title-block implementation, 11 numeric trailer fields mapping, Trailer format strings, Cajetín stored in record 20000 plus trailer, Cajetín hidden by numeric field 4 equals 0

### Community 108 - "cuelume 0.2.8 audio library"
Cohesion: 0.29
Nodes (7): Coalescer (pure 50 ms cue coalescing), cuelume 0.2.8 audio library, Master mute button (speaker next to Simular), simuelectro:ajustes settings store, Sonidos de interfaz y de simulación (ODD task), SoundEvent = keyof CUES (muted event will not compile), Synthesized continuous motor hum (WebAudio)

### Community 109 - "interface"
Cohesion: 0.33
Nodes (5): interface, display_name, icon_large, icon_small, short_description

### Community 110 - "No vectorizar automáticamente símbolos de esquema"
Cohesion: 0.40
Nodes (4): Catálogo de símbolos UNE reutilizable (idea), Inventario de iconos de cadeMixo, lucide-react como única librería de iconos, Símbolos del lienzo no son iconografía de interfaz

### Community 112 - "runtime.ts"
Cohesion: 0.16
Nodes (18): buildCircuit(), failure(), runSimulation(), SimulationRunOutcome, success(), toCircuitSnapshot(), toSimulationResult(), CircuitSnapshot (+10 more)

### Community 113 - "Plan de optimización del editor de circuitos"
Cohesion: 0.50
Nodes (3): Escena estable y capas transitorias, Plan de optimización del editor de circuitos, Eliminar la reconstrucción del documento durante el arrastre

### Community 114 - "Three pre-existing E2E failures"
Cohesion: 0.50
Nodes (4): PR 10 release and review gate, Hitbox not covering drawn block, Samples catalog drift causes two failures, Three pre-existing E2E failures

### Community 115 - "search.ts"
Cohesion: 0.33
Nodes (7): normalize(), RANK, rankOf(), SearchableSymbol, searchSymbols(), withinEdits(), cat

### Community 116 - "fixture-orphans.ts"
Cohesion: 0.22
Nodes (7): boxes, findings, HERE, network, project, tees, text

### Community 122 - "Shared dirty-open guard (save-before-replace policy)"
Cohesion: 0.67
Nodes (3): Shared dirty-open guard (save-before-replace policy), openDocument (File System Access picker path), openDropped (drop policy: declining the prompt aborts the open)

### Community 123 - "faults.ts — detectFaults(records, netlist, state)"
Cohesion: 0.67
Nodes (3): buildNetlist / UnionFind nets (one phase tag per net), faults.ts — detectFaults(records, netlist, state), phase.ts — PhaseTag incompatibility table (64 ordered pairs)

### Community 125 - "make-spike.ts"
Cohesion: 0.22
Nodes (8): components, HERE, out, project, scene, SceneComponent, SceneWire, wires

### Community 126 - "samples.ts"
Cohesion: 0.25
Nodes (6): downloadBytes(), downloadCade(), loadFile(), loadSample(), Sample, SAMPLES

### Community 149 - "make-inventory.ts"
Cohesion: 0.29
Nodes (5): all, extras, HERE, inCatalog, OUT

### Community 150 - "selection-rect.ts"
Cohesion: 0.60
Nodes (4): idsInRect(), inside(), overlaps(), SelectionRect

### Community 151 - "Barra de inserción de componentes"
Cohesion: 0.67
Nodes (3): Barra de inserción de componentes, Command de UI SDK con filter=false, searchSymbols y paridad con la paleta

## Knowledge Gaps
- **131 isolated node(s):** `CADe agrupa todos los componentes con mismo designador`, `El auxiliar 8018 no es accionable por mouse en CADe`, `Short and earth-leakage test fixtures`, `Detección de cortocircuito en CADe_SIMU V4`, `Traspaso 2026-11-24` (+126 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1049 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **29 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `theme-provider.tsx`, `App.tsx`, `resolveSymbol`, `CadeSymbol.tsx`, `ShortcutsDialog.tsx`, `ComponentInsertionBar.tsx`, `appearance.ts`, `transform.test.ts`, `Canvas.tsx`, `app/package.json`, `Inspector.tsx`, `resizable-storage.ts`, `color-pair.tsx`, `select.tsx`, `Palette.tsx`?**
  _High betweenness centrality (0.021) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `App()` (e.g. with `getScope()` and `subscribeScope()`) actually correct?**
  _`App()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **What connects `CADe agrupa todos los componentes con mismo designador`, `El auxiliar 8018 no es accionable por mouse en CADe`, `Short and earth-leakage test fixtures` to the rest of the system?**
  _131 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `ref_node_assert` be split into smaller, more focused modules?**
  _Cohesion score 0.048771929824561404 - nodes in this community are weakly interconnected._
- **Why does `parse()` connect `project.ts` to `ref_node_assert`, `make-inversion-demo.ts`, `state.ts`, `buildNetwork`, `title-block.ts`, `solver.ts`, `circuit.ts`, `cade-shortcuts.ts`, `createEditor`, `network.ts`, `state.ts`, `transform.test.ts`, `catalog.test.ts`, `pins.ts`, `make-calibration.ts`, `engine-serialization.ts`, `cade.ts`, `compat.test.ts`, `make-templates.ts`, `engine-contract.test.ts`, `fixture-orphans.ts`, `make-spike.ts`?**
  _High betweenness centrality (0.017) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `parse()` (e.g. with `Código 8: etiqueta de texto libre` and `Delimitadores * y #`) actually correct?**
  _`parse()` has 5 INFERRED edges - model-reasoned connections that need verification._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.08925979680696662 - nodes in this community are weakly interconnected._