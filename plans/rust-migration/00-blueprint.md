# Blueprint de migración a Rust — motor de simulación

Fecha: 2026-12-02. Skill aplicada: `migrate-to-rust` (`.agents/skills/migrate-to-rust`).
Alcance: **motor de simulación**, no la UI. El ADR `docs/adr-frontera-react-motor-rust.md`
deja fuera de alcance migrar React/la UI y añadir transporte sin mediciones.

## 0. Corrección de encuadre antes de empezar

La skill asume un codebase legacy (C++, Fortran, Java, Python, C, Shell) que se reescribe
completo. Este proyecto **no es ese caso** y el plan no debe forzarlo:

- `app/src` son 135 archivos TypeScript, 22.911 líneas de código, 20 % de comentarios.
  La UI (45 `.tsx`, 11.225 líneas, `App.tsx` sola 3.380) **no se migra**: la decisión ya
  está tomada en el ADR.
- Ya existe un motor Rust: `rust-headless-parity:crates/engine-headless`, 14 archivos
  `*.rs` (≈2.700 líneas), binario que habla el contrato v1 por líneas JSON en stdin/stdout.
- La frontera TS que lo consume ya existe en `app/src/engine/` (931 líneas, 7 archivos) y
  el host de proceso en `app/src/engine/host/rust-process.ts`.

Por lo tanto el trabajo no es "migrar el proyecto a Rust" sino **terminar, verificar y
aterrizar el motor Rust que ya está escrito**, cerrando brechas de paridad y decidiendo el
transporte. Lo que la skill aporta de valor real acá: censo medido, registro de bugs
latentes, blueprint explícito, presupuesto de auto-corrección, paridad diferencial y PGO.

## 1. Auditoría, censo y bugs latentes

Censo medido sobre `app/src` (el `scan-codebase` de la skill no soporta TypeScript: devuelve
0 archivos porque su mapa de extensiones no incluye `.ts`/`.tsx`; se midió aparte y el
resultado quedó en `migration_telemetry.json`):

| Ámbito | Archivos | LOC código | Comentarios | Archivo máx. | ≤400 LOC |
|---|---|---|---|---|---|
| `app/src` total | 135 | 22.911 | 20,0 % | `ui/App.tsx` 3.380 | 90 % |
| `app/src/engine` (frontera) | 7 | 931 | 18,8 % | `engine/simulation-session.ts` 428 | 86 % |
| Motor + símbolos + modelo + cableado | 35 | 7.617 | 25,6 % | `symbols/library.ts` 1.860 | 80 % |

Bugs latentes y comportamientos sin definir detectados en la auditoría:

| # | Hallazgo | Evidencia |
|---|---|---|
| L1 | **`reset` asimétrico**: TS nunca reenvía `reset` al motor, Rust sí lo aplica. La rama Rust hace algo que el motor de referencia no hace y ninguna fixture de paridad lo ejerce. | `app/src/engine/runtime.ts:145-151` vs `rust-headless-parity:crates/engine-headless/src/main.rs:169-215`, `solver.rs:263-269` |
| L2 | **`protections` validado y no usado** en ambos lados: se acepta el campo, nadie lo lee. | `rust-headless-parity:crates/engine-headless/src/wire.rs:60` |
| L3 | **Paridad por igualdad exacta de JSON** con normalización de enteros "estilo JS": un cambio de redondeo entra como divergencia silenciosa y no hay semillas ni tolerancia declarada. | `rust-headless-parity:crates/engine-headless/src/main.rs:224-232`, `tests/parity.rs:76-92`, `LIMITACIONES.md` |
| L4 | **Sin `#![forbid(unsafe_code)]`** en el crate: el único atributo es `#![expect(dead_code, …)]`. El objetivo de la skill (100 % seguro, verificable) no está declarado. | `rust-headless-parity:crates/engine-headless/src/main.rs:9` |
| L5 | **Crate sólo binario**: no hay `lib.rs`, así que no hay tests unitarios, doc-tests ni cobertura medibles; todo se prueba a través del binario spawneado. | `rust-headless-parity:crates/engine-headless/Cargo.toml:1-12` |
| L6 | **Sin puerta de CI**: la paridad corre sólo a mano con `ENGINE_HEADLESS_BIN` seteado; no hay `.github/workflows` ni pin de toolchain ni de fixtures. | `app/test/rust-engine-real.test.ts:35-38`, `app/e2e/rust-opt-in.spec.ts:22` |
| L7 | **Base de la rama no verificable**: la rama nace en `d43cb6b` (v0.17.0) y `main` fue reescrito con force-reset; el merge-base real no está probado, así que "cuántos commits atrás" es una incógnita. | `.git/logs/refs/heads/rust-headless-parity:1`, `.git/logs/refs/heads/main:254` |
| L8 | **Contrato híbrido**: `Engine` mezcla `execute()` async con `buildCircuit()` **sync**, y la UI lo llama por edición. Un motor externo no puede resolver eso sin transporte in-process. | `app/src/engine/port.ts:12-16`, `app/src/engine/runtime.ts:135-137` |

## 2. Arquitectura Rust objetivo y grafo de módulos

```
crates/
  engine-headless/            # lib: #![forbid(unsafe_code)], toda la lógica
    src/lib.rs                # superficie pública tipada (Engine, Loaded, Snapshot)
    src/model.rs spec.rs pins.rs network.rs netlist.rs circuit.rs
    src/solver.rs faults.rs direction.rs flow.rs symbols.rs
    src/wire.rs               # contrato v1: validación y sobres de error
  engine-headless-cli/        # bin: bucle stdin/stdout, sin lógica propia
tests/ (proptest + golden)
```

Objetivo por archivo: ≤400 LOC (hoy `faults.rs` 486 y `main.rs` 313 incluyen bucle y lógica
mezclados; separarlos baja ambos). Sin `unsafe`; dependencias mínimas (`serde_json` hoy, más
`proptest` en dev).

| Origen TS | Origen Rust actual | Destino | Transformación |
|---|---|---|---|
| `app/src/model/project.ts` (records, geometría) | `model.rs` (263) | `engine-headless/src/model.rs` | DTO ya serializado; mantener tipos planos y `#[derive]` explícito |
| `app/src/netlist` / `app/src/sim/circuit` | `netlist.rs` (236), `circuit.rs` (256) | igual | union-find sin cambios; añadir doc-tests |
| `app/src/sim/solver` | `solver.rs` (279) | igual | SoA sólo si el perfil lo justifica (ver §5) |
| `app/src/sim/faults` | `faults.rs` (486) | `faults/` con 2 archivos | partir detección / localización de culpable |
| `app/src/sim/apparatus.ts`, `App.tsx:1452` (`protectionStateOf`) | **faltante** | `apparatus.rs` (nuevo) o quedarse en TS | decisión abierta OQ3 |
| `app/src/sim/connections.ts` | **faltante** | `connections.rs` (nuevo) | tabla de conexiones por par |
| `app/src/symbols/library.ts` (1.860) | `symbols.rs` (237, sólo W/H) | queda en TS | la geometría SVG no se migra |
| `app/src/format/cade.ts` (parser) | **faltante** | queda en TS | el motor recibe records ya parseados |
| `engine/simulation-session.ts` (428) | **faltante** | queda en TS | deadline/retire/terminate es capa de app |

## 3. Ergonomía de API: antes y después

Antes (TS, lo que la UI hace hoy):

```ts
const res = await session.execute({ protocolVersion: 1, requestId, projectRevision, command: 'simulate', payload });
if (!res.ok) throw new EngineError(res.error.code, res.error.details);
const loads = res.result.loads; // arrays planos
```

Después (Rust, dentro del crate, sin sobres de protocolo):

```rust
let loaded = Engine::load(&records, revision)?;      // tipado, sin JSON
let out = solver::simulate(&loaded, &inputs);        // Snapshot / SimulationResult
assert!(out.stable);
```

El contrato v1 sigue siendo la frontera (ADR). El JSON queda sólo en el CLI; la lib no
conoce `serde_json` de entrada. `buildCircuit` (sync) no se duplica en Rust hasta resolver
OQ2.

## 4. Harness de pruebas, propiedades y paridad

- **Unitarios + doc-tests** en la lib nueva (`cargo test --all-targets`, `cargo test --doc`).
  Hoy imposible: no hay lib (L5).
- **`proptest`** sobre invariantes del solver, no sobre strings JSON: monotonía de
  `iterations`, `stable` ⇒ sin `oscillating`, todo `loads` energizado ∈ `energized`, y
  determinismo (misma entrada ⇒ misma salida byte a byte).
- **Paridad diferencial** contra el motor TS congelado, extendida a lo que hoy no se ejerce:
  `reset`, `protections`, latcheo, aparatos mecánicamente unidos (L1, L2). Semillas
  deterministas derivadas del fixture; epsilon documentado (enteros exactos; si aparece
  cualquier flotante, tolerancia explícita por campo).
- **Puerta de CI** con toolchain pinneado y SHA de fixtures; hoy no existe (L6).
- Cobertura objetivo ≥95 % de ramas con `cargo-llvm-cov`, registrada por corrida en
  `migration_telemetry.json`.

## 5. Escalera de benchmarks y PGO

| Etapa | Qué se mide | Nota de honestidad |
|---|---|---|
| `legacy_baseline` | motor TS vía Node (`app/bench/`) | ya existe arnés de serialización |
| `safe_rust` | la lib nueva por el CLI | misma carga, mismo fixture |
| `soa_simd` | **sólo si el perfil muestra un bucle caliente** | el solver es iteración de grafos pequeños; declarar "no aplica, medido" es un resultado válido, no un fracaso |
| `pgo_lto` | `-Cprofile-use` + `lto="fat"` | si falta `llvm-profdata`, usar el fallback `-Ctarget-cpu=native` y registrarlo |

## 6. Hoja de ruta y preguntas abiertas

1. **Fase A — aterrizar la rama**: rehacer `rust-headless-parity` sobre `main` actual
   (L7), partir en lib+bin (L5), declarar `#![forbid(unsafe_code)]` (L4). Sin cambiar el
   comportamiento: el motor TS sigue siendo el default (`App.tsx:331`).
2. **Fase B — puerta de paridad en CI**: fixtures + toolchain pinneados, paridad exacta
   corriendo en CI (L6), y cobertura medida.
3. **Fase C — cerrar brechas funcionales**: `reset` (L1), `protections` (L2), aparatos
   unidos y `protectionStateOf` (OQ3), tabla de conexiones.
4. **Fase D — transporte**: decidir proceso vs WASM (OQ2) y recién ahí medir latencia real
   con la UI, como pide el ADR.
5. **Fase E — PGO y cierre**: escalera completa, censo `after`, infografía.

### Preguntas abiertas

- **OQ1** ¿La rama se rebasa sobre `main` o se rehace desde el contrato? Depende del
  merge-base real (L7), que hay que calcular antes de tocar código.
- **OQ2** ¿`buildCircuit` (sync, por edición) se queda en TS, pasa a WASM in-process, o la
  UI acepta asincronía? Es la decisión que define la forma del crate.
- **OQ3** ¿`apparatus.ts` y `protectionStateOf` se mudan al motor? Si sí, el contrato v1
  cambia: hoy la app empuja `openRecords` y `changeovers`.
- **OQ4** ¿Se acepta igualdad exacta de JSON como criterio de paridad, o se define epsilon
  por campo? (L3)
- **OQ5** ¿El producto quiere multi-documento (ver `plans/010`)? Si sí, el motor debe
  soportar varias sesiones y eso entra en el contrato antes de Fase D.
