# Protocolo Windows: mando neumático del bloque Simu 10501

**Objetivo:** comprobar en CADe_SIMU si el mando recibe alimentación por `-F1` (`8016`), qué ocurre al pulsar `S1` y `S2`, y si `EV2` en el bloque `10501` es un borne conectable o una referencia a la bobina externa. No se debe cambiar Cademixo como parte de esta prueba.

## Preparación

1. Abrir [`inversion-giro-cej.cade`](../../app/test/fixtures/inversion-giro-cej.cade) en CADe_SIMU en Windows. Registrar versión de CADe_SIMU, revisión Git del fixture y nombre de la hoja. Usar la hoja que contiene el mando y el bloque `Simu` (primera hoja en la lectura de Cademixo).
2. No sobrescribir el fixture. Usar copias separadas para cualquier edición, empezando cada prueba desde una copia sin cambios. Mantener el foco en CADe_SIMU; el informe anterior no pudo comprobar la maniobra porque los clics llegaron a otra ventana.
3. Identificar los dos símbolos `-F1` del mando: `6002` aguas arriba y `8016` (id `108`) debajo. No confundirlos con el `-F1` de potencia (`6009`). En el `8016`, observar tres puntos: superior `(153,75)`, lateral `(159,78)` e inferior `(153,87)` en coordenadas del archivo; orientarse por el dibujo si CADe no muestra esas coordenadas.

## A. Alimentación del mando y conexión lateral

| Paso | Acción | Evidencia que se debe registrar |
|---|---|---|
| A1 | Iniciar la simulación sin accionar nada. | Estado del `6002`, indicación del `8016` y color o indicación de alimentación en los cables superior, lateral e inferior del `8016`. Seguir el cable inferior hasta la entrada de `S0`. Capturar la zona ampliada. |
| A2 | Si CADe permite accionar o disparar el `6002` del mando, hacerlo y luego rearmarlo. No provocar un cortocircuito para forzar el disparo. | Capturar antes, durante y después. Indicar qué cable cambia, si `S0` pierde alimentación y qué cambia en el `8016`. Si no se puede accionar con la interfaz, anotarlo explícitamente. |
| A3 | Con la simulación detenida, comprobar en una copia si el punto lateral es un borne que CADe permite conectar. Usar una señal inequívoca de enganche o una prueba de edición aislada. | Registrar si el extremo se engancha o solo toca el dibujo. Si la interfaz no lo distingue, marcar **no verificable**: la cercanía o el color por sí solos no prueban conectividad. No reutilizar esta copia en la prueba B. |

## B. Maniobras de arranque

1. Volver a una copia intacta. Registrar el estado inicial de `S0`, `S3` y `S4` y si se ve alimentación antes de `S1` y `S2`.
2. Pulsar y soltar **solo S1**. Registrar por separado qué ocurre mientras se mantiene pulsado y después de soltarlo. Anotar los estados de `KM1`, `KM2`, `EV1`, `EV2`, la posición del cilindro y cualquier cambio en `S3`/`S4`. Capturar el estado o grabar la transición si es breve.
3. Detener y reiniciar desde el mismo estado inicial. Repetir con **solo S2**. Si persiste un estado mecánico, volver a abrir la copia intacta y dejar constancia. No usar el resultado de una maniobra como estado inicial de la otra.

No usar como resultado esperado lo que produjo Cademixo en una prueba en memoria. Si CADe no energiza ninguna bobina, registrar también ese resultado.

## C. Qué representa EV2 en el bloque 10501

1. Distinguir la **bobina externa `EV2`** (`9003`, id `116`) del texto `EV2` de la válvula dibujada dentro de `Simu`. Inspeccionar las propiedades del bloque y capturar cómo aparece el campo `EV2`, si es accesible. Usar `EV1` como control comparable.
2. En modo edición y en una copia, probar si CADe ofrece un punto de conexión seleccionable junto al `EV2` interno. Si permite guardar un extremo enganchado, reabrir la copia y confirmar que sigue unido. Anotar el punto exacto. No inferir un borne a partir del texto o de un cable simplemente superpuesto.
3. Si no hay borne verificable y se puede editar el campo del bloque, en **otra copia** cambiar solo esa referencia por un nombre que no exista, dejando intacta la bobina externa `EV2`. Repetir únicamente la maniobra de B que haya activado `EV2` en el original. Comparar si la bobina sigue activa y si cambia la respuesta del cilindro. Si B nunca activa `EV2`, no interpretar este control.

## Entrega

Devolver una fila por paso, con **versión de CADe_SIMU, revisión del fixture, hoja y nombres de las copias**. Adjuntar capturas o video numerados y los archivos modificados, sin incluir cambios en el fixture original.

| Paso | Estado inicial y acción | Resultado visible | Evidencia | Certeza |
|---|---|---|---|---|
| A1, A2, A3, B–S1, B–S2, C | … | … | Nombre de archivo y tiempo si es un video | Observado / no verificable |

La decisión de implementación depende de dos observaciones: si la salida inferior del `8016` recibe alimentación en reposo y qué cambia al disparar `-F1`; y si el `EV2` interno se puede cablear o si el campo enlaza el movimiento del bloque con la bobina externa. Si algo no se puede distinguir, documentar el límite en vez de proponer un puente o un borne nuevo.
