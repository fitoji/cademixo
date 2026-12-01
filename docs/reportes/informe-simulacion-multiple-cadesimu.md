# Informe: simulación de varias hojas y varios archivos en CADe_SIMU V4

**Fecha**: 2026-12-01
**Alcance**: responder si CADe simula un documento o varios a la vez, y qué pasa con
un `.cad` de dos hojas. No cambia código: es relevamiento para alinear la app.

## Resumen ejecutivo

CADe tiene **dos alcances de simulación**, elegibles en `Modo`:

- **Simular Documento** (marcado por defecto): corre **sólo el documento activo**.
- **Simular todos los documentos**: corre **todos los documentos abiertos a la vez**,
  con un único play/stop global.

La unidad es el **documento**, no la hoja: no hay opción para elegir qué hoja de un
archivo se simula. Un `.cad` con dos hojas se simula como un solo circuito; los
designadores se vinculan por texto literal también **entre hojas**.

Verificado en GUI con dos documentos abiertos: en el primer modo sólo cambia el
dibujo activo; en el segundo cambian los dos simultáneamente.

## Método

- CADe_SIMU V4 en Windows, una instancia con varios documentos MDI.
- Automatización con PowerShell + .NET (`AppActivate`, `mouse_event`,
  `CopyFromScreen`) desde `C:\Users\fitoj\AppData\Local\Temp\opencode\cadesimu-pruebas\`.
  Las capturas se toman con `focus` y `shot` en el mismo comando: si se separan, el
  foco vuelve a OpenCode y se captura la interfaz equivocada.
- Documentos abiertos por el usuario a pedido:
  - `app/test/fixtures/arranque-paro-motor-3f.cad` (pulsadores S0/S1, bobinas KM1/KM2).
  - `app/test/fixtures/marcha_motor.cad` (lámparas H1/H2/H3, S1/S2, K1M).
  - `app/test/fixtures/inversion-giro-cej.cade` (dos hojas; idéntico a `CADe_S1`).
- Capturas: `modo-actual.png`, `sim-one.png`, `sim-all.png`, `multisheet-open.png`,
  `multisheet-zoomtodo.png` en la carpeta indicada.

## Hallazgos

### 1. El menú `Modo`

```
Edición
Simulación
Pausa            (deshabilitado en edición)
Paso a Paso      (deshabilitado en edición)
✓ Simular Documento
  Simular todos los documentos
  Intercambio E/S (PLC)   (deshabilitado en edición)
```

Son opciones excluyentes. No hay ninguna opción «Simular hoja».

### 2. Prueba A — `Simular Documento`

Con `arranque-paro-motor-3f.cad` y `marcha_motor.cad` abiertos, activo
`marcha_motor.cad`, modo por defecto:

- Al pulsar play (barra de herramientas), **sólo `marcha_motor.cad`** pasa al
  render de simulación: cables en gris, `K1M` en negrita.
- `arranque-paro-motor-3f.cad` conserva sus cables rojos/azules y su dibujo de
  edición: **no se simula**.
- La barra de estado global pasa de `Edición / Stop` a `Simulación / Run`
  (`Preparado` a la izquierda).

Evidencia: `sim-one.png`.

### 3. Prueba B — `Simular todos los documentos`

Mismos dos documentos, se marca «Simular todos los documentos» y se pulsa play:

- **Ambos** documentos pasan al render de simulación al mismo tiempo: los cables
  de `arranque-paro-motor-3f.cad` se apagan y `marcha_motor.cad` queda como antes.
- Sigue habiendo un único play/stop y una única barra de estado: los documentos
  comparten el reloj de simulación.

Evidencia: `sim-all.png`.

### 4.Qué es una «hoja» dentro de un `.cad`

`inversion-giro-cej.cade` y `CADe_S1` son el mismo archivo (mismo SHA-256). El
parser de la app los parte en dos hojas:

| Hoja | Registros | Bloque de título | Diseñadores |
| --- | --- | --- | --- |
| 0 | 0..115 | índice 114 | `Simu`, `-M1`, `-KM1`, `-KM2`, `-F1`, `-S0..-S4`, `EV1`, `EV2`, `XXX` |
| 1 | 115..160 | índice 159 | `-S3`, `-KM2`, `XXX` |

Dos registros `20000` y dos trailers, ambos con geometría `42*486` (misma
posición) y campos «Hoja 1 de 1» en los dos: CADe **no renumera** las hojas
automáticamente; el usuario completa los campos.

La segunda hoja repite designadores de la primera (`-S3`, `-KM2`). Por la regla ya
verificada en `informe-rea-cadesimu-designadores.md`, CADe los trata como **el
mismo aparato** aunque estén en hojas distintas. No hay selección de hoja en el
menú `Modo`: un documento se simula completo.

Nota: en el lienzo de CADe las dos hojas comparten espacio de coordenadas
(`x` 0..255 y 42..366, `y` 54..486), y `Ver → Zoom Todo` encuadra una sola página.
La edición/simulación no distingue la hoja activa en la barra de herramientas.

## Implicancias para la app

- La app ya hace lo equivalente a **Simular Documento**: `buildCircuit` recibe
  `project.records` (todas las hojas) en `app/src/ui/App.tsx`; `activeSheet` sólo
  filtra los registros que se **dibujan**. No hay que cambiar el solver.
- El vinculado por designador ya es global al documento (`apparatusKey`), así que
  `-S3` de la hoja 2 se vincula con `-S3` de la hoja 1, igual que CADe.
- Lo que no existe en la app es el modo **«todos los documentos»**: la app es
  editor de un único documento a la vez. Si se quisiera, haría falta un modelo
  MDI y un reloj de simulación compartido; es una decisión de producto, no un
  faltante del solver.

## Pendientes

- Probar una acción sobre `-S3` de la hoja 2 y confirmar visualmente que mueve los
  contactos `-S3` de la hoja 1 (la vinculación está deducida de la regla de
  designador, no medida en esta sesión).
- Verificar si el modo «Simular Documento / todos los documentos» se persiste en
  `config.cfg` (no aparece en la carpeta de instalación; CADe podría guardarlo
  en otra ubicación).


## Estado de ejecución D1 (2026-12-02)

Primera corrida con los tres archivos de `docs/pruebas/cadesimu-d1/` abiertos en
una sola instancia, modo **Simular todos los documentos**:

- Cerrar `Q1` en `D0-control.cad` activó los contactos `Q1` de `D0`, `D1-A`
  y `D1-B`.
- Accionar `S_TEST` en `D0-control.cad` conmutó también el `S_TEST` de
  `D1-A`.
- El piloto `H_TEST` no se encendió porque `F0` quedó abierto; el control
  positivo del montaje todavía no está validado.

Lectura final: en ese modo CADe propaga el **accionamiento** entre archivos
por designador literal (clic sobre llaves y protecciones), pero **no** el estado
eléctrico. Con `S_TEST` accionado en A y su bobina `-K_TEST` energizada, el
contacto `-K_TEST` de B no cerró y `H_TEST` quedó apagado; en B solo quedó
activo `Q1`. El control en `D0-control.cad` validó la cadena
bobina→contacto→piloto dentro de un mismo documento (con `F0` y `Q1` cerrados).
Evidencia y detalle en `docs/pruebas/cadesimu-d1/`.
