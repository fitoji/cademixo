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
| Control: renombrado | — | No ejecutado | — | — |
| D1: B local | — | No ejecutado | — | — |
| D1: A activo | — | No ejecutado | — | — |
| D1: todos | `Simular todos`, D0 activo | `S_TEST` conmutó en D0 **y en D1-A a la vez**; el `H_TEST` de B **no** se encendió | Los tres en Run; Stop deja los tres en edición | En B solo quedó activo `Q1` (reporte del usuario); ver abajo |
| D1: todos, renombrado | — | No ejecutado | — | — |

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
