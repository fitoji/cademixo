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
| A1 | Run, sin accionar nada | El `-F1` del mando (`6002`) está **abierto** de fábrica: 97/98 y todo lo de abajo sin tensión. Los cables quedan grises | `10501-A1-inicio.png` | Observado |
| A2 | Clic en el `-F1` del mando, después abrirlo y rearmarlo | Cierra (1/2 y 3/4 en rojo, 97 vivo). **Al cerrarlo arranca el automatismo solo**: el vástago sale de 1269 (reposo) y se extiende; `-KM1`/`-KM2` alternan. Abrirlo lo **congela** (1323→1323 en 3 s) y rearmarlo lo **reanuda** (1323→1284 en 3 s) | `10501-A2-f1-cerrado.png`, `10501-trip0/1/2.png`, `10501-rearm1/2.png`, `10501-tl0/4/10.png` | Observado |
| A3 | ¿El punto lateral del `8016` es borne? | En el archivo, el registro `*108*8016#-F1##97#98` declara **solo 97 y 98**. El punto lateral es el extremo de un cable `4009` libre (registro `*109*4009`, geometría 159,72 → 159,78). No es borne del símbolo | `10501-81-8016.png` y dump del `.cade` | Observado en archivo; enganche por UI **no verificable** en esta corrida |
| B–S1 | Automatismo en marcha; mantener `S1` 1,2 s y medir a +150 ms | `S1` **cierra 13-14** (verificado en el frame durante la pulsación) y **cambia el contactor de potencia**: `836 px` en la zona de potencia a +150 ms, contra `0 px` en 6 pares de 150 ms sin pulsar (tasa base) | `10501-tS1-before/during1.png`, `10501-qS1-during1.png` | Observado: `S1` manda el cambio de sentido |
| B–S2 | Ídem con `S2` | `S2` **cierra 13-14**, pero **0 px** en la zona de potencia a +150 ms (misma tasa base 0). En el estado observado no provoca cambio de contactor | `10501-tS2-before/during1.png` | Observado: `S2` no conmuta el sentido en ese estado |
| C1 | ¿El `EV2` interno es borne o referencia? | El bloque `10501` tiene textos propios `EV1`/`EV2`; hay una bobina externa `9003#EV2`. En ejecución el rótulo `EV2` se pinta en **rojo** cuando está activo y aparece un recuadro rojo sobre el solenoide derecho. No declara borne | `10501-A2-f1-cerrado.png` | Observado |
| C3 | Renombrar solo el `EV2` interno a `EV9` (misma longitud) | El rótulo del bloque pasa a `EV9` y **deja de activarse**: el cilindro extiende y **queda clavado en 1323 durante 12 s** (no retrae). El original oscila 1284–1323 | `10501-ev9-max2.png`, `10501-ev9-r12.png` | Observado (variante `sha256(16)=689EFDBCFF4128D7`) |

## Corrida del 2026-12-09

- CADe_SIMU **1.0.0.1** (Windows). Fixture `inversion-giro-cej.cade`,
  `sha256=4CEB118C…9D4A`, 12 940 bytes; se trabajó sobre copias `d1run-10501.cad` y
  `d1run-10501-ev9.cad`.
- La vista se maximizó en una ventana **hijo MDI**; el documento abre sin maximizar.
- El vástago se midió por píxeles: máximo x de los píxeles oscuros en la fila de la varilla
  (y≈352–372, x 1150–1360). Reposo en edición = **1269**.

### Lectura

1. El mando **sí recibe alimentación** al cerrar el `-F1` (`6002`) y el `8016` conduce (97→98).
   `S0` está cerrado como PARO NC.
2. Cerrar el `-F1` **inicia el automatismo neumático**: el cilindro cicla (1284–1323) y los
   contactores `-KM1`/`-KM2` se alternan. Abrir el `-F1` lo detiene en el punto en que esté.
3. El `EV2` del bloque **no es un borne**: es un **rótulo que enlaza por nombre** con la bobina
   externa `9003#EV2`. Renombrarlo rompe la carrera de retorno y el cilindro queda extendido.
   `EV1` funciona igual para el otro solenoide.
4. El punto lateral del `8016` es el extremo de un cable libre, no un terminal del símbolo.
5. `S1` y `S2` **sí se accionan** (cierran 13-14 al mantenerlos). `S1` produce un cambio de
   contactor inmediato y reproducible (836 px en ≤150 ms, con tasa base 0/6); `S2` no lo produce
   en el estado observado. El circuito además **cicla solo** por los finales de carrera `-S3`/`-S4`,
   así que no se puede asignar "adelante/atrás" a cada pulsador sin una corrida dedicada con el
   ciclo detenido en un estado conocido.

### Consecuencia para Cademixo

- Modelar los solenoides del bloque `10501` como **referencias por nombre** a bobinas, no como
  bornes cableables.
- No inventar un borne en el punto lateral del `8016`: si el editor necesita dibujarlo, es un
  cable con extremo libre, no un terminal eléctrico.
- No asumir que `S1`/`S2` gobiernan el ciclo: la evidencia muestra un automatismo que arranca con
  la alimentación. Falta la corrida de B para saber si además lo condicionan.

La decisión de implementación depende de dos observaciones: si la salida inferior del `8016` recibe alimentación en reposo y qué cambia al disparar `-F1`; y si el `EV2` interno se puede cablear o si el campo enlaza el movimiento del bloque con la bobina externa. Si algo no se puede distinguir, documentar el límite en vez de proponer un puente o un borne nuevo.
