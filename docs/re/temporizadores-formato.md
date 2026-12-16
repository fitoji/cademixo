# Temporizadores CADe_SIMU: formato y cambios en cadeMixo

Fecha: 2026-12-16. Evidencia obtenida abriendo `app/test/fixtures/CADESIMU3.cad` en
CADe_SIMU V4 (Windows) y guardando copias de prueba desde su diálogo de propiedades.

## Lo que guarda el archivo (evidencia de CADe)

- El diálogo **Temporizadores** del 9004 T1 muestra Nombre (`T1`), Función (vacío),
  Conexión 1 (`A1`), Conexión 2 (`A2`), checkboxes Visualizar y Temporización con
  valor `10` y escala seleccionada `x 1 Seg`.
- Los **9005, 9006 y 9007** abren el mismo diálogo **Temporizadores** con las mismas
  cuatro escalas y valor; el título cambia (`Temporizador a la desconexión`,
  `Temporizador a la conexión desconexión`, `Temporizador intermitente`) y
  `Conexión 1/2` son `A1/A2`. Al cambiar el 9006 a `x 10 Seg` y guardar, su
  cabecera pasó de `#A1#A2#0#10####` a `#A1#A2#1#10####`: misma codificación
  `escala#valor` que el 9004.
- Los **7020 `Contactos ON Delay` y 7021 `Contactos OFF Delay`** también abren
  **Temporizadores**, con `Conexión 1/2 = 13/14`, valor inicialmente **vacío** y
  las mismas escalas. Al configurar 7020 con `7 × x 10 Seg` guardó
  `*4*7020#-KM1##13#14#1#7####*`; al configurar 7021 con `4 × x 0,1 Seg` guardó
  `*6*7021#-KM2##13#14#3#4####*`. El mismo diálogo muestra además `Tipo Imagen`
  (Símbolo / Imagen 2D / Imagen 3D) y `Tamaño` (Pequeño / Mediano / Grande),
  exclusivos de estos dos códigos.
- Los **7004-7015** abren el diálogo genérico **Editar** (Nombre, Función,
  `Conexión 1..12`), sin bloque Temporización: no guardan tiempo propio; lo
  toman de la bobina con el mismo designador.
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
  - `timerSetting: { scale, value } | null` en las bobinas 9004-9007 y en los
    contactos 7020/7021 (`timerSlot: true`), sin confundir los tokens con bornes.
  - `7020` = contacto NO `timer: 'on'`; `7021` = contacto NO `timer: 'off'`; los
    7004-7015 siguen sin slot de tiempo y heredan el de su bobina.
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
- **Paleta** (`app/src/symbols/place.ts`): los 9004-9007 y 7020/7021 sintetizados
  nacen con `0#10`.
- **Docs** (`docs/cade-format.md`) y tests en `app/test/timer-setting.test.ts` y
  `app/test/component-spec.test.ts`.

## Pendiente de verificar

- Comportamiento real del **9007 intermitente** en CADe (ciclo/período) frente al
  `timer: 'both'` actual, compartido con el 9006.
- Semántica exacta de **7020/7021** en simulación (se asumió contacto NO del
  aparato con el mismo designador; falta confirmarlo con un circuito en CADe).
- `Tipo Imagen` y `Tamaño` de 7020/7021 (opciones visuales del diálogo) y el
  dibujo real de estos dos códigos, hoy fuera de cadeMixo.
- **Fixture** `app/test/fixtures/CADESIMU3.cad` (sin modificar su contenido).

## Verificación

- `pnpm --filter cademixo exec node --test test/timer-setting.test.ts`: 8/8.
- Tests relacionados (document-simulation, component-spec, circuit, netlist,
  project, catalog, pin-names, lamp-color): verdes.
- `tsc --noEmit` y `pnpm --filter cademixo build`: limpios.
- En la suite completa quedan 2 fallos preexistentes/ajenos al cambio:
  timing de `rust-process-adapter` (terminate) y umbral de `wiring-performance`
  bajo carga de la máquina.
