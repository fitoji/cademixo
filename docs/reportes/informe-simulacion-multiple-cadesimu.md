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
## Protocolo de verificación en Windows

**Estado:** pendiente de ejecución. El objetivo es distinguir tres reglas: si los
designadores cruzan hojas, si los cables se conectan por coordenadas entre hojas
y si dos archivos comparten estado eléctrico cuando se simulan juntos.

### Preparación y control de referencia

1. Anotar la versión exacta de CADe_SIMU y trabajar sobre copias de los archivos.
   Usar circuitos pequeños y una sola instancia de CADe.
2. Preparar dos ramas con alimentación y retorno válidos: un selector mantenido
   `S_TEST` acciona una bobina `-K_TEST`; un contacto normalmente abierto
   `-K_TEST` controla un piloto `H_TEST`. No añadir enclavamiento, temporizadores,
   conectores entre hojas ni otros aparatos con esos designadores. Accionar el
   selector, no el contacto. Conservar exactamente el mismo tipo de bobina y
   contacto en las variantes.
3. En **una sola hoja**, comprobar que el piloto pasa **apagado → encendido →
   apagado** al mover el selector OFF → ON → OFF. Renombrar **solo** el contacto a
   `-K_OTRO`: la bobina debe seguir actuando, pero no el piloto. Si este control
   falla, no interpretar las otras pruebas.
4. Antes de cada variante: pulsar Stop, dejar `S_TEST` en OFF, elegir el modo,
   iniciar una corrida nueva y anotar qué documento estaba activo al iniciar.
   Repetir dos veces cualquier resultado que se vaya a usar como evidencia.

### H1 — Mismo designador en dos hojas de un archivo

1. Partir del control que funciona. Dejar selector y bobina en la hoja 1 y mover
   contacto y piloto a la hoja 2 del **mismo archivo**. Mantener alimentación y
   retorno completos en cada hoja; ubicar las ramas de forma que sus terminales
   y extremos no coincidan por coordenadas. Confirmar que CADe reconoce dos hojas
   en el archivo guardado; si no se puede aislar esa condición, marcar el caso
   como inconcluso y conservar el archivo para inspección.
2. En `Simular Documento`, accionar `S_TEST` y observar bobina, contacto y piloto
   en OFF → ON → OFF. Dejar el selector en ON al cambiar la vista; no detener la
   corrida para mirar la otra hoja. Repetir renombrando solo el contacto y luego
   restaurar el designador original.
3. **Lectura:** si el piloto sigue a la bobina solo con el nombre igual, hay
   evidencia de vínculo por designador entre hojas. Si no responde y el control
   de una hoja sí, registrar el resultado negativo para este montaje. Se puede
   ensayar también `-S3` en `inversion-giro-cej.cade` como comprobación adicional;
   no sustituye al montaje controlado.

### H2 — Extremos en la misma coordenada, sin designador compartido

1. Preparar otro circuito: en la hoja 1, fuente y retorno con dos extremos libres;
   en la hoja 2, piloto con otros dos extremos. No usar borneras, referencias,
   puentes entre hojas ni una segunda fuente para el piloto. Alinear los extremos
   de a pares en las mismas coordenadas del documento, no de la pantalla.
2. Simular y anotar si el piloto se enciende. En otra copia, desplazar uno de los
   extremos lo suficiente para que no coincida ni se ajuste al otro. Como control
   positivo, llevar ambas partes a una sola hoja y unirlas explícitamente;
   el piloto debe encenderse con la misma fuente.
3. **Lectura:** si solo enciende con los extremos alineados entre hojas, hay
   evidencia de conexión geométrica. Si ambas variantes quedan apagadas y el
   control positivo funciona, la coincidencia no conecta este montaje. Si ambas
   encienden, hay otra ruta y el resultado es inconcluso.

### D1 — Mismo designador en archivos distintos

1. Usar dos archivos de una sola hoja: **A** contiene selector y bobina
   `-K_TEST`; **B** contiene contacto `-K_TEST` y piloto, con su propia
   alimentación. Verificar en una **copia separada de B** que el piloto funciona
   con una bobina local del mismo designador. No dejar esa bobina en el B usado
   para la prueba.
2. Con A activo, ejecutar `Simular Documento`. Accionar el selector y anotar qué
   archivo entra en Run y si B queda en edición. Repetir en `Simular todos los
   documentos`, comprobar en el dibujo de **cada** archivo que pasó a simulación
   (la barra global no alcanza) y observar H_TEST de B en OFF → ON → OFF.
   Confirmar qué sucede en ambos al pulsar una sola vez Stop.
3. Repetir `Simular todos los documentos` con solo el contacto de B renombrado.
   **Lectura:** si B sigue a A solo cuando coincide el designador, hay evidencia
   de acoplamiento eléctrico entre archivos en ese modo. Si B está en Run pero
   no sigue a A y su control positivo funciona, el control global no acopla los
   dos circuitos de este montaje. No deducir de esta prueba que comparten solver
   o reloj interno.

### Resultados que se deben conservar

Entregar los `.cad`/`.cade` **exactos** de los controles y variantes, y un video
corto o capturas de OFF/ON/OFF con el estado Run visible. Etiquetar cada archivo
de evidencia con el caso y la variante. Si no se ven las dos hojas a la vez,
mostrar el cambio de vista en la misma corrida. Registrar también fallos y casos
inconclusos, sin convertir un resultado esperado en observado.

| Caso / variante | Modo y documento inicial | Bobina / contacto / piloto en OFF → ON → OFF | Documentos en Run / tras Stop | Evidencia y observaciones |
| --- | --- | --- | --- | --- |
| Control: igual / renombrado | | | | |
| H1: igual / renombrado / restaurado | | | | |
| H2: alineado / desplazado / misma hoja | | | | |
| D1: B local / activo / todos / renombrado | | | | |

**Orden si hay poco tiempo:** control, H1 y D1 primero; H2 es complementario.
Convertir solo los casos confirmados en fixtures de paridad de TypeScript y Rust.
No cambiar el solver ni definir «Simular todos» hasta comprobar si D1 aísla o
acopla los documentos.
