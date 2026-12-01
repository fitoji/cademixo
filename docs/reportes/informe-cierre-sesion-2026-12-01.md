# Informe de cierre de sesión — 2026-12-01

Consolidado de lo aprendido y cambiado en esta sesión sobre CADe_SIMU V4 y
cadeMixo. Cada tema tiene su informe detallado; acá va el índice y lo que queda
abierto.

## 1. Simulación multi-documento y multi-hoja

CADe ofrece dos alcances excluyentes en `Modo`: **Simular Documento** (por
defecto, sólo el documento activo) y **Simular todos los documentos** (todos los
`.cad` abiertos, con un único play/stop y reloj compartido). No hay opción de
simular una hoja suelta: la unidad es el documento. Un `.cad` con dos hojas
(`inversion-giro-cej.cade`, dos registros `20000` y dos trailers) se simula
como un solo circuito; los designadores se vinculan por texto literal también
entre hojas.

cadeMixo ya coincide con **Simular Documento**: `buildCircuit` recibe
`project.records` (todas las hojas) y `activeSheet` sólo filtra lo dibujado. No
tiene el modo «todos los documentos» porque es editor de un solo documento.

Detalle: `docs/reportes/informe-simulacion-multiple-cadesimu.md`.

## 2. Tamaño de hoja y cajetines

El formato de hoja vive en el **trailer** `$$$*<11 numéricos>&&&`: numérico 0
(0 A4V, 1 A4H, 2 A3F1, 3 A3F2, 4 Personalizado) y numéricos 9/10 (alto/ancho,
sólo Personalizado, 1..800). Los presets no reescriben los tamaños. Se
implementó el selector en `Configuración del proyecto`, `sheetAreaOf`,
`withSheetFormat` y el dibujo de página por formato. El área útil es la página
menos 18 mm del lado ancho: A4H 279×210, A4V 192×297, A3 402×297.

El bloque de título usa la geometría medida (207×42, 7 filas de 6, columnas
0/30/60/90/120/156/207) en los cinco formatos; se achica al ancho disponible
cuando la hoja es más angosta (A4V). Existe una medición raster preliminar que
sugiere que CADe ensancha el bloque en A3; queda como pendiente, sin cambiar el
diseño sin evidencia.

Detalle: `docs/reportes/informe-tamano-hoja-cadesimu.md`.

## 3. `inversion-giro-cej.cade` en ambos editores

Tres hallazgos, dos corregidos:

1. **Parser**: descartaba registros con id repetido (creía que los ids eran
   únicos y crecientes). El archivo tiene 6 registros así (50, 62, 88, 127, 154
   repetidos y un 154 fuera de orden) y la app perdía 6 componentes. Con el fix
   pasa de 160 registros / 21 componentes a 166 / 27, y los avisos bajan de 59
   a 36. Verificado con tests, round-trip byte a byte y en el navegador.
2. **Bloque `Simu` (10501)**: estaba clasificado como `config`, así que no se
   dibujaba. Ahora es componente con símbolo y caja correcta (layout extendido:
   x/y y w/h van un índice después que en un componente normal). El conteo
   pasa a 28 componentes y el rótulo `Simu` aparece en el lienzo.
3. **Simulación**: abierta. Con el circuito completo el solver no energiza nada
   ni con S1/S2/S3/S4. La rama de mando no llega a las barras (`supply [0,9]`)
   y quedan 36 avisos de extremos sueltos. El rol eléctrico del bloque `Simu`
   (actuador de doble efecto con E/S de simulación en CADe) no está modelado.
   Tampoco se pudo confirmar en vivo qué contacto cierra CADe con S1 por
   problemas de foco en la automatización; el informe no afirma ese dato.

También quedó registrada la observación del usuario sobre 8012/8013: el icono
se ve rotado respecto de CADe aunque los bornes están conectados. Es fidelidad
de símbolo, no conectividad.

Detalle: `docs/reportes/informe-comparacion-inversion-giro-cej.md`.

## 4. Componentes «3D» de CADe

CADe **no tiene mallas 3D**: sus imports son `KERNEL32`, `USER32`, `GDI32`, sin
OpenGL ni Direct3D. El «componente 3D» es un dibujo isométrico con GDI. Los
datos son 23 recursos PE tipo 241 incrustados en el exe (ids 128, 159…307),
blobs de 26-80 bytes con cabecera `[versión=1, anchoCelda, altoCelda, cantidad]`
y una lista de tokens de 16 bits agrupados por `0x0000`. Se extrajeron y
versionaron en `docs/re/cadesimu-3d/` con `decoded.json`.

No se identificó la tabla de primitivas a la que apuntan los índices
(`0x80xx`, `0x81xx`, `0x82xx`, `0xE1xx`). El único `PUSH 0xf1` en código
(VA `0x894a66`, `FUN_00894a30`) parece un id de control de diálogo, no el lector
de recursos. MFC42D se importa por ordinal (467 entradas).

Detalle: `docs/reportes/informe-componentes-3d-cadesimu.md`.

## 5. Historial de commits de la sesión

| Commit | Contenido |
| --- | --- |
| `9d7ba34` | informe de tamaño de hoja y trailer |
| `6f815ec` | selector de formato y tamaño de hoja |
| `2770b77` | cajetín en los cinco formatos |
| `57a12e7` | evidencia del binario sobre el dibujante del cajetín |
| `6555353` | informe de simulación multi-documento |
| `9b56918` | fix del parser: conservar ids repetidos |
| `d758cfe` | render del bloque Simu (10501) |
| `3159382` / `38b20f0` | informe de comparación y avance del Simu |
| `7b8dd35` | informe de componentes 3D |
| `b90497f` | extracción de recursos tipo 241 |

## 6. Pendientes

- Simulación de `inversion-giro-cej.cade`: medir la rama de mando en CADe antes
  de tocar el solver; modelar el rol del bloque `Simu`.
- Rotación visual de 8012/8013: medir contra capturas de CADe.
- Geometría del cajetín en A3: medir si CADe ensancha el bloque.
- Tabla de primitivas de los recursos 3D tipo 241.
- Persistencia del modo «Simular Documento / todos» en `config.cfg`.
