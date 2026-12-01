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

## Resultados (completar con la evidencia)

| Caso / variante | Modo y documento inicial | Bobina / contacto / piloto en OFF → ON → OFF | Documentos en Run / tras Stop | Evidencia y observaciones |
| --- | --- | --- | --- | --- |
| Control: igual / renombrado | | | | |
| D1: B local | | | | |
| D1: A activo | | | | |
| D1: todos | | | | |
| D1: todos, renombrado | | | | |

Registrar también los fallos y los casos inconclusos. No convertir un resultado
esperado en observado.
