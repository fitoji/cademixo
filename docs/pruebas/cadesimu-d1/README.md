# CADs exactos — protocolo D1 (designador entre archivos)

Generados el 2026-12-01 desde `app/test/fixtures/marcha_motor.cad` con cambios
mínimos y verificados por round-trip byte a byte. Todos son una sola hoja.
El montaje de referencia es:

- `S_TEST` (`8008`, interruptor NA **mantenido**, bornes 13/14) alimenta la
  bobina `-K_TEST` (`9000`).
- Un contacto `-K_TEST` (NA) alimenta el piloto `H_TEST` (`9008`).
- **Sin enclavamiento, sin temporizadores y sin conectores entre hojas.**

## Archivos

| Archivo | SHA-256 (16) | Contenido |
| --- | --- | --- |
| `D0-control.cad` | `D8C89A7E087421B4` | Control: selector, bobina, contacto y piloto en el mismo archivo. El contacto es el `2006` renombrado `-K_TEST`; `S2` queda abierto. |
| `D0-control-renombrado.cad` | `3A8352E9BF7A4E6F` | Igual, pero el contacto pasa a `-K_OTRO`: el piloto **no** debe encenderse. |
| `D1-A.cad` | `6DA8A0AB30E0F842` | Selector `S_TEST` + bobina `-K_TEST`. Sin contacto ni piloto con ese designador. |
| `D1-B.cad` | `674701D798EC9D08` | Contacto `-K_TEST` + piloto `H_TEST`, con su propia alimentación. La bobina local se llama `-K_X`. |
| `D1-B-renombrado.cad` | `5C4265EDCD0B7F48` | Igual que B, pero el contacto pasa a `-K_OTRO`. |
| `D1-B-control-local.cad` | `56F00B9357119382` | Control positivo de B: la bobina local se llama `-K_TEST`. **No usar en la prueba D1**, sólo para probar que el piloto de B funciona. |

## Preparación común

1. Trabajar sobre copias. En cada archivo, antes de simular, **cerrar `Q1`**
   (conmutador `8018`) para cerrar la alimentación; `S0` (PARO, NC) ya está
   cerrado en reposo.
2. `S_TEST` es mantenido: un clic lo deja en ON, otro en OFF. No hace falta
   mantener el mouse apretado.
3. Secuencia a capturar siempre: **OFF → ON → OFF**, con el estado Run visible y
   una captura **por dibujo**, no sólo la barra global.

## Orden de ejecución

1. `D0-control.cad`, `Simular Documento`: OFF → ON → OFF. `H_TEST` debe
   apagarse → encenderse → apagarse. Repetir con `D0-control-renombrado.cad`:
   `H_TEST` debe quedar apagado. Si esto falla, no interpretar D1.
2. `D1-B-control-local.cad`, `Simular Documento`: confirmar que el piloto de B
   responde a una bobina local `-K_TEST`.
3. Abrir `D1-A.cad` y `D1-B.cad` juntos. Con A activo, `Simular Documento`:
   accionar `S_TEST` de A. Anotar si B queda en edición y si `H_TEST` de B
   permanece apagado.
4. Sin detener, pasar a `Simular todos los documentos` y repetir OFF → ON → OFF.
   Capturar **el dibujo de A y el de B por separado** en cada estado (si no caben
   a la vez, alternar la vista dentro de la misma corrida). Observar `H_TEST` de B.
5. Pulsar **Stop** una sola vez y anotar qué documentos vuelven a edición.
6. Repetir el punto 4 con `D1-B-renombrado.cad` en lugar de `D1-B.cad`.

## Resultados

| Caso / variante | Modo y documento inicial | Bobina / contacto / piloto en OFF → ON → OFF | Documentos en Run / tras Stop | Evidencia y observaciones |
| --- | --- | --- | --- | --- |
| Control: igual | `Simular todos`, D0 activo | OK con `F0` y `Q1` cerrados: `S_TEST` ON energiza la bobina y enciende `H_TEST`; al abrir `S_TEST` queda enclavado por el contacto en paralelo | D0 en Run; Stop vuelve a edición | Frames `D0-01`…`D0-04`; el enclavamiento es una desviación del montaje |
| Control: renombrado | `Simular Documento`, D0-renombrado activo | ON enciende bobina y piloto; al abrir `S_TEST` **se apaga** (no enclava) | D0-ren en Run; Stop vuelve a edición | `010C-ren-01/02/03`; discrimina contra el igual (2026-12-09) |
| D1: B local | `Simular Documento`, D1-B-control-local activo | Pulsación **sostenida** de `S1` (pulsador 8000): bobina local `-K_TEST` energizada, su contacto cierra y enciende `H_TEST`; queda enclavado | Doc en Run; Stop vuelve a edición | `010C-Blocal-01/02` (2026-12-09) |
| D1: A activo | `Simular Documento`, A activo con A+B abiertos | A OFF→ON: bobina `-K_TEST` energizada y `H3` verde. B queda en **Edición** (el clic selecciona, no acciona) y su `H_TEST` sigue apagado | Sólo A en Run; un Stop devuelve ambos a edición | `010C-AB-activo-*` (2026-12-09) |
| D1: todos | `Simular todos`, D0 activo | `S_TEST` conmutó en D0 **y en D1-A a la vez**; el `H_TEST` de B **no** se encendió | Los tres en Run; Stop deja los tres en edición | En B solo quedó activo `Q1` (reporte del usuario); ver abajo |
| Directa (2026-12-09) | `Simular todos`, A + B-directa | `S_TEST` de B sigue el clic de A (cierra y abre); `Q1` de B no sigue la apertura de A | Ambos en Run; Stop vuelve a edición | `010C-directa-*`; fixture derivado documentado en §Acciones directas |
| D1: todos (2026-12-09) | `Simular todos`, A + B alimentados | Con A en OFF, B apagado. Con A en ON, el contacto `-K_TEST` de B **cierra** y enciende su piloto | Ambos en Run; un Stop devuelve ambos a edición | `010C-AB-todos-*`, `010C-AB-todos2-*`; **acople eléctrico confirmado**; ver §Gate D1 2026-12-09 |
| D1: todos, renombrado | `Simular todos`, A + B-renombrado | Con A en ON el contacto `-K_OTRO` de B queda abierto, su bobina `-K_X` apagada y `H_TEST` apagado | Ambos en Run; Stop vuelve a edición | `010C-AB-ren-todos-*` (2026-12-09); control negativo del acople |

## Ejecución del 2026-12-02

Tres documentos abiertos en una sola instancia: `D0-control.cad`, `D1-A.cad`
y `D1-B.cad`. Modo: **Simular todos los documentos**. Las capturas se tomaron
con `PrintWindow` sobre la ventana de CADe, así que valen aunque OpenCode esté
al frente.

Secuencia grabada (75+90 frames): Play → cerrar `Q1` en D0 → `S_TEST` en OFF 5 s
→ ON 10 s → OFF 5 s → Stop.

Hallazgos observados:

1. **`Q1` se acopla entre archivos.** Al cerrar `Q1` en `D0-control.cad`, los
   contactos `Q1` de `D0`, `D1-A` y `D1-B` se activaron (reporte directo del
   usuario durante la corrida; en los frames `D1-02` y `D1-03` el `Q1` de D0 y
   el de D1-A están cerrados).
2. **`S_TEST` se acopla entre archivos.** Al accionar `S_TEST` en D0, el
   `S_TEST` de `D1-A` conmutó también. En los frames `D1-03` (ON) y `D1-04`
   (OFF) los dos símbolos cambian juntos.
3. **El piloto `H_TEST` no se encendió** en ninguna captura. La causa observada
   es que el fusible `F0` quedó abierto en D0: sin `F0` cerrado no hay
   alimentación de la rama de mando, así que el control positivo del montaje
   **no quedó validado**. No se puede afirmar todavía que el acoplamiento
   alcance a la bobina y su contacto (el caso D1 completo).

Conclusión preliminar: en `Simular todos los documentos` CADe propaga el
**accionamiento** entre archivos por designador literal (visto en `Q1` y
`S_TEST`). Falta cerrar `F0` y repetir para saber si esa propagación también
energiza la bobina y mueve el contacto `-K_TEST` de B.

## Evidencia

- `evidencia/D1-01-sim-off.png`: simulación en Run, `S_TEST` en OFF.
- `evidencia/D1-02-q1-cerrado.png`: `Q1` cerrado en D0 (y en D1-A).
- `evidencia/D1-03-stest-on.png`: `S_TEST` ON en D0 y D1-A; `H_TEST` sigue apagado.
- `evidencia/D1-04-stest-off.png`: `S_TEST` vuelve a OFF.

Registrar también los fallos y los casos inconclusos. No convertir un resultado
esperado en observado.


## Ejecución del control (2026-12-02)

Segunda corrida sobre `D0-control.cad`, con `F0` **y** `Q1` cerrados:

- Frames `D0-01`: `F0` y `Q1` cerrados.
- Frame `D0-02`: `S_TEST` ON → bobina `-K_TEST` energizada y `H_TEST` encendido.
- Frame `D0-03`: `S_TEST` OFF, pero `H_TEST` **sigue encendido**: el contacto
  `-K_TEST` está en paralelo con el selector en este circuito base y lo
  enclava. Es una desviación respecto de «sin enclavamiento»; el montaje sirve
  para validar la cadena bobina→contacto→piloto, no como control de pulso.
- Frame `D0-04`: Stop; todo vuelve a edición.

Queda pendiente el D1 eléctrico limpio (bobina en A → contacto y piloto en B)
con `D0-control` cerrado y la ventana de B visible.


## Ejecución D1 eléctrico (2026-12-02, tercera corrida)

Montaje: `D1-A.cad` (selector `S_TEST` + bobina `-K_TEST`) y `D1-B.cad`
(contacto `-K_TEST` + piloto `H_TEST`), modo **Simular todos los documentos**.
`D0-control.cad` quedó abierto por error, pero eso no cambia la lectura de B:
B tiene su propia alimentación y su propio piloto.

Resultado observado:

- El **clic** se propaga entre documentos por designador literal: accionar
  `S_TEST` en D0/A también conmuta el de los otros documentos; cerrar `Q1` en
  uno cierra el `Q1` de los demás.
- El **estado eléctrico no se propaga**: con `S_TEST` accionado en A (bobina
  `-K_TEST` de A energizada, igual que en el control D0), el contacto
  `-K_TEST` de B **no** cerró y `H_TEST` quedó apagado. En B solo quedó activo
  el contacto `Q1` (reporte directo del usuario durante la corrida).

Lectura: `Simular todos los documentos` corre todos los documentos juntos y
comparte el accionamiento (clic/estado de llaves) por designador, pero **no
acopla los solvers**: una bobina de un archivo no mueve el contacto del mismo
designador en otro archivo. El control D0 validó la cadena
bobina→contacto→piloto dentro de un mismo documento.

Caveat: en la captura, la ventana de A quedó recortada justo debajo del selector,
así que la bobina de A no se ve en el frame; la conclusión eléctrica se apoya en
el reporte del usuario sobre B y en el control D0.

## Gate D1 — ejecución del 2026-12-09 (Windows, CADe_SIMU V4)

Entorno: `CADe_SIMU.exe` **1.0.0.1** (2020-09-20, 46 833 717 bytes), Windows, ventana maximizada
1366×768. Todo se corrió sobre copias `d1run-*.cad` en `app/test/fixtures/` (se borran al terminar);
sus SHA-256 coinciden con la tabla de arriba (verificado: `D8C89A7E087421B4`, `3A8352E9BF7A4E6F`,
`6DA8A0AB30E0F842`, `674701D798EC9D08`, `5C4265EDCD0B7F48`, `56F00B9357119382`).

Método: capturas por `PrintWindow` sobre la ventana de CADe (valen aunque otra ventana esté al frente)
y verificación por histogramas de píxeles en bobina y piloto, no sólo por inspección visual.
Cómo se opera y captura CADe (foco por PID, `Ctrl+F6`, tipos de símbolo, generación de fixtures):
[notas-operativas.md](notas-operativas.md). Semántica
observada: bobina energizada = borde rojo + relleno gris; desenergizada = borde gris + relleno blanco.
Piloto `H_TEST`/`H3` encendido = relleno verde; apagado = blanco.

### Controles locales

| Caso | Secuencia | Resultado |
| --- | --- | --- |
| `D0-control.cad` (igual) | OFF → ON → OFF-post | OFF: bobina y piloto apagados. ON: bobina energizada y piloto verde. OFF-post: **sigue encendido → enclava** |
| `D0-control-renombrado.cad` | OFF → ON → OFF-post | ON enciende bobina y piloto igual que el original; OFF-post **se apaga → no enclava** |
| `D1-B-control-local.cad` | OFF → pulsación sostenida de `S1` | Bobina local `-K_TEST` energizada, su contacto cierra y enciende `H_TEST`; queda enclavado |

`S1` es tipo `8000` (pulsador momentáneo): un clic rápido no alcanza, hace falta mantener el botón
~900 ms. `S_TEST` es tipo `8008` (mantenido). En el renombrado el piloto enciende mientras `S_TEST`
está cerrado porque la lámpara cuelga del mismo nodo en paralelo que el selector; lo que discrimina es
el enclave, no el encendido momentáneo.

Repetición del 2026-12-15 sobre la misma copia (hash `3A8352E9BF7A4E6F`, medición por histograma):
baseline bobina rojo=7 / piloto verde=0; al cerrar `S_TEST`, rojo 87 / verde 231; al abrirlo, rojo=7 /
verde=0. Sin enclave, igual que en la corrida original.

### A/B aislados

Sólo `D1-A.cad` y `D1-B.cad` abiertos (o `D1-B-renombrado.cad` en lugar de B). Se cerraron los demás
documentos antes de correr.

**Modo activo** (`Simular Documento`, A activo): A OFF → ON con bobina `-K_TEST` energizada y `H3` verde.
B queda en **Edición** (un clic sobre `F0` la selecciona con recuadro en vez de accionarla) y su
`H_TEST` sigue apagado. Un único **Stop** devuelve ambos a edición. A sigue en ON tras ir a B y volver.

**Modo todos** (`Simular todos los documentos`), con A y B alimentados (`F0`+`Q1` cerrados):

| Momento | A: bobina `-K_TEST` | B: contacto `-K_TEST` | B: piloto `H_TEST` |
| --- | --- | --- | --- |
| A en OFF (línea base) | apagada | abierto | apagado |
| A en ON | energizada | **cerrado y con corriente** | **encendido** |

La corrida completa se repitió dos veces con el mismo resultado.

**Control negativo** (B reemplazado por `D1-B-renombrado.cad`, contacto `-K_OTRO`): con A en ON, el
contacto `-K_OTRO` queda abierto, la bobina local `-K_X` apagada y `H_TEST` apagado.

### Acciones directas

No existía un par con el mismo rótulo de mando en ambos archivos, así que se generó uno:

- **`010C-directa-B.cad`** = copia byte a byte de `D1-B.cad` con un único cambio:
  `*3*8000#S1##13#14` → `*3*8008#S_TEST##13#14` (5158 → 5162 bytes).
  SHA-256 (16): `ABE38146FA4A71F8`. Regenerable con ese reemplazo; no se versiona.

Par corrido: `D1-A.cad` + `010C-directa-B.cad`, modo todos, ambos con `F0` y `Q1` cerrados.

| Acción en A | Efecto en B |
| --- | --- |
| Clic en `S_TEST` (cierra) | El `S_TEST` de B **se cerró** sin tocarlo (13-14 en rojo) |
| Segundo clic en `S_TEST` (abre) | El `S_TEST` de B **se abrió** |
| Abrir `Q1` (dos veces) | El `Q1` de B **siguió cerrado** |

Lectura: la acción manual se propaga **por rótulo literal para los interruptores de 2 bornes**
(`8008`), en ambos sentidos. Para el breaker trifásico (`6009`, 6 bornes con auxiliar `8018`) **no**
se propagó en ninguna de las cuatro observaciones.

Esto **no reproduce** el acople de `Q1` reportado el 2026-12-02 (ver arriba), que se apoyaba en reporte
directo del usuario y no en medición por píxeles. Con la evidencia actual, `Q1` se trata como un
estado por instancia; queda como punto a revisar si el producto necesita acoplar breakers.

### Lectura

1. En `Simular todos los documentos` CADe **sí acopla eléctricamente por designador literal** entre
   archivos: la bobina `-K_TEST` de A cierra el contacto `-K_TEST` de B y enciende su piloto. El renombre
   del contacto (`-K_OTRO`) corta el acople. Es lo contrario de lo concluido el 2026-12-02, donde la
   corrida tenía `F0` abierto en D0 y la bobina de A nunca se energizó.
2. Las **acciones manuales** se propagan para los interruptores de 2 bornes (`S_TEST`, `8008`) en
   ambos sentidos, pero no para el breaker trifásico `Q1` (`6009`). La observación previa de «clic
   compartido» queda confirmada para el selector y acotada para el breaker.

### Consecuencia para 010-D

El plan esperaba que «todos» corriera cada documento por separado y que el estado eléctrico **no** se
acoplara. La evidencia dice que el acople existe y depende del rótulo literal. Implementar 010-D como
coordinador de sesiones independientes reproduciría un comportamiento distinto del de CADe. **010-D
queda detenido** hasta revisar la política de compatibilidad.

### Evidencia

`evidencia/010C-*.png`: `d0-01/02/03` (control igual), `ren-01/02/03` (renombrado), `Blocal-01/02`,
`AB-activo-*`, `AB-todos-*`, `AB-todos2-*`, `AB-ren-todos-*`, `directa-A-*`, `directa-B-*`,
`directa-Q1-*`.
Los frames descartados (etiquetas invertidas, captura con el foco en el navegador, corridas superadas)
quedaron en `evidencia/descartados/`.

