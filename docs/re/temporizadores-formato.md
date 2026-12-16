# Temporizadores CADe_SIMU: formato y cambios en cadeMixo

Fecha: 2026-12-16. Evidencia obtenida abriendo `app/test/fixtures/CADESIMU3.cad` en
CADe_SIMU V4 (Windows) y guardando copias de prueba desde su diálogo de propiedades.

## Lo que guarda el archivo (evidencia de CADe)

- El diálogo **Temporizadores** del 9004 T1 muestra Nombre (`T1`), Función (vacío),
  Conexión 1 (`A1`), Conexión 2 (`A2`), checkboxes Visualizar y Temporización con
  valor `10` y escala seleccionada `x 1 Seg`.
- En la cabecera del registro, los dos tokens numéricos que siguen a los bornes son
  **escala** y **valor**:

  ```
  *69*9004#T1##A1#A2#0#10####*1*1*0*...
  ```

  - Escala guardada: `0` = x1 s, `1` = x10 s, `2` = x60 s, `3` = x0,1 s.
  - Verificado cambiando la escala en CADe y guardando: `0#10` → `1#10` (x10 s)
    → `2#10` (x60 s) → `3#10` (x0,1 s). El valor `10` es entonces 10 s en
    el archivo original.
  - Esos tokens no son bornes: el 9004 tiene sólo `A1` y `A2`.
- **Función** vive en el campo 2 de la cabecera, entre el designador y los bornes:
  al escribir `FUNC` el registro pasó de `#T1##A1#` a `#T1#FUNC#A1#`. No es un
  borne. Su checkbox Visualizar escribe `geometría[20]` (0/1). En el layout extendido
  de 11 textos (10500..10550) ese campo 2 sí es un borne y no hay Función.
- Los bornes Conexión 1/2 ya se guardan con los flags de `geometría[0..]`, y el
  checkbox Nombre con `geometría[19]`.
- El contacto temporizado 7007 T1 de `CADESIMU3.cad` usa los bornes `55` (común),
  `56` (NC) y `58` (NO): misma regla `n` / `n+1` / `n+3` que `11/12/14`.

## Cambios hechos en cadeMixo

- **Modelo** (`app/src/model/project.ts`, `component-spec.ts`):
  - `timerSetting: { scale, value } | null` en las bobinas 9004-9007, sin confundir
    los tokens con bornes.
  - `functionLabel`, `functionField` y `functionVisible` (`geometría[20]`).
  - `withTimerSetting` (actualiza o inserta los dos tokens sin tocar bornes/geometría),
    `withFunctionLabel` y `withFunctionVisible`.
  - `timerDelayMs` convierte escala + valor a milisegundos.
  - El layout extendido conserva su campo 2 como primer borne.
- **Editor** (`app/src/editor/state.ts`): acciones deshacibles `setTimerSetting`,
  `setFunctionLabel` y `setFunctionVisible`.
- **Inspector** (`app/src/ui/Inspector.tsx`, `App.tsx`): campos Función (con su
  checkbox) y Temporización (valor numérico + radios x0,1 / x1 / x10 / x60 Seg),
  con retardo total calculado. En simulación quedan de solo lectura.
- **Simulación** (`app/src/ui/document-simulation.ts`): `timerPlanOf` usa la
  temporización guardada por aparato (T1 = 10 s en CADESIMU3) y cae al retardo
  histórico de 1 s cuando el registro no trae tokens.
- **Netlist** (`app/src/sim/netlist.ts`): el conmutado de tres bornes reconoce
  `55/56/58` además de `11/12/14`, así el 7007 T1 produce `contactNC` + `contactNO`
  temporizados.
- **Paleta** (`app/src/symbols/place.ts`): el 9004 sintetizado nace con `0#10`.
- **Docs** (`docs/cade-format.md`) y test nuevo `app/test/timer-setting.test.ts`.
- **Fixture** `app/test/fixtures/CADESIMU3.cad` (sin modificar su contenido).

## Verificación

- `pnpm --filter cademixo exec node --test test/timer-setting.test.ts`: 8/8.
- Tests relacionados (document-simulation, component-spec, circuit, netlist,
  project, catalog, pin-names, lamp-color): verdes.
- `tsc --noEmit` y `pnpm --filter cademixo build`: limpios.
- En la suite completa quedan 2 fallos preexistentes/ajenos al cambio:
  timing de `rust-process-adapter` (terminate) y umbral de `wiring-performance`
  bajo carga de la máquina.
