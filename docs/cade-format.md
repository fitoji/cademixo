# Formato `.cade` — CADe_SIMU

Estado: **parcial**. Todo lo marcado ✅ está verificado sobre `data/CADe_SIMU V4/CADe_S1`. Lo marcado ⚠️ es hipótesis sin confirmar contra el binario.

## Codificación

✅ Texto plano, codificación Latin-1 (compatible ASCII). Sin compresión ni cifrado.

## Extensión al guardar

✅ `.cad` y `.cade` son **el mismo formato de texto**: la extensión no cambia un byte del contenido. La app abre las dos y también un archivo con **cualquier otra extensión o sin extensión**, porque al abrir valida el contenido (`isCadeDocument`: magic `CADe_SIMU` o un candidato de registro), no el nombre.

Con la File System Access API, «Guardar» **reescribe el archivo abierto tal como está**: un `.cade` abierto se vuelve a guardar como `.cade`. El `.cad` normalizado sólo se usa en dos lados: como nombre sugerido del selector de destino («Guardar como…») y como nombre de la descarga de respaldo en los navegadores sin esa API, donde «Guardar como…» abre un diálogo para escribir el nombre y descarga con él.

Regla del nombre sugerido, implementada en `app/src/format/filename.ts` (`cadFileName`): una extensión final `.cade`/`.cad` se reemplaza por `.cad`, y un nombre sin extensión la recibe. Esa regla es del nombre, no del archivo: el contenido que se escribe es el texto canónico del editor, con los mismos bytes se guarde donde se guarde.

## Cabecera

✅ `CADe_SIMU` seguido **inmediatamente del primer registro**, sin campo de versión.

⚠️ Corrección de una hipótesis previa: interpreté `CADe_SIMU*3*10501` como "versión 3, build 10501". **Es falso.** Comparando dos archivos:

| Archivo | Cabecera | Primer registro |
|---|---|---|
| `CADe_S1` | `CADe_SIMU` | `*3*10501` → id 3, código 10501 (configuración de hoja) |
| `arranque-paro-motor-3f.cad` | `CADe_SIMU` | `*0*2001` → id 0, código 2001 (`-KM1`) |

El campo que parecía "versión" es el **id del primer registro**. Los ids **no** son únicos ni están ordenados: CADe repite ids para componentes distintos y hasta escribe uno fuera de orden (`inversion-giro-cej.cade`). No hay versión de formato declarada.

## Delimitadores

✅ Dos, con roles distintos:
- `*` separa campos numéricos.
- `#` cierra/segmenta campos con contenido textual (designadores, bornes) y separa registros.

✅ Sobre `CADe_S1`: 1829 segmentos separados por `#`.

## Registros de componente

✅ Estructura observada: un segmento de cabecera seguido de un segmento de geometría.

Ejemplo (contactor `-KM1`, tipo `2001`):

```
*5*2001#-KM1##1#3#5#2#4#6##
*1*1*1*1*1*1*0*0*39*108*0*0*-12*-3*18*15*0*0*0*1*0*4*5
```

- Cabecera: `*<id>*<tipo>#<designador>#<Función>#<borne>#<borne>...#`
- Geometría: 24 campos numéricos; los primeros suelen ser flags de estado (0/1).

✅ **Campo Función y temporización (verificado en CADe_SIMU V4 con `CADESIMU3.cad`, 2026-12-15).**
El segundo campo textual después del designador es «Función» (el diálogo de propiedades lo muestra y al escribir `FUNC` el registro pasó de `#T1##A1#` a `#T1#FUNC#A1#`). No es un borne y los bornes empiezan en el campo siguiente. En el layout extendido de 11 textos (10500..10550) ese mismo campo sí es un borne y no hay Función. En las bobinas temporizadas 9004-9007 y en los contactos temporizados con tiempo propio 7020/7021 los dos tokens numéricos finales de la cabecera son escala y valor: `0` = x1 s, `1` = x10 s, `2` = x60 s y `3` = x0,1 s; `*69*9004#T1##A1#A2#0#10####` es 10 × 1 s = 10 s. Los contactos 7020/7021 admiten además el valor vacío hasta que se configura su temporización. Los contactos temporizados 7004-7015 **no** guardan esos tokens: heredan el tiempo de la bobina que comparte su designador. El contacto temporizado 7007 usa la numeración `55` (común), `56` (NC) y `58` (NO), con la misma regla `n`/`n+1`/`n+3` que `11/12/14`.

⚠️ Dentro de la geometría, los campos 8-9 son `x,y` y 13-16 son `offset_x, offset_y, ancho, alto`. Consistente en todas las muestras; falta confirmar semántica exacta de los flags.

## Discriminación de registros

✅ Un registro empieza en `*<id>*<código>#`, pero el mismo patrón aparece en la cola de la geometría (`...*4*5#`). Dos invariantes verificadas en las tres muestras:

1. **El primer registro empieza exactamente donde termina el magic** (prefijo de 0 bytes). Anclarlo evita que un `...*0*0#` de la geometría empate en longitud con la cadena real y se lleve el primer lugar — bug real que apareció con `ej0def.cad`, donde el primer id es 25 y la geometría termina en `*0*0#`.
2. **Los ids no discriminan**: CADe los repite (`inversion-giro-cej.cade`: 50, 62, 88, 127 y 154 dos veces) y puede escribirlos fuera de orden. El discriminante es la **longitud del registro**: los falsos positivos de la geometría duran 5-7 caracteres y un registro real, decenas. Se descartan candidatos con código 0 o 5 y span menor que 20 (o menor que la mitad del máximo para ese id).

Implementado en `app/src/format/cade.ts`.

✅ Corrección (2026-12-01): la hipótesis de "ids estrictamente crecientes" era falsa. El parser descartaba por ella 6 registros reales de `inversion-giro-cej.cade` (5 ids repetidos + un 154 fuera de orden), con 6 componentes menos que en CADe. Ahora el archivo parsea 166 registros / 27 componentes y hace round-trip byte a byte.

## Código 8: etiquetas de texto

✅ **Hallazgo nuevo.** El código `8` no es un componente: es una **etiqueta de texto libre**. Su contenido termina pegado al inicio del registro siguiente:

```
*48*8############ 0*0*0*...*700*-29*0#ARRANQUE Y PARO DE UN MOTOR 3F*49*8#...
```

Es la razón por la que un parser que divide por `#` falla: la frontera del registro cae **dentro** de un segmento. Obligó a cambiar el modelo de segmentos a offsets sobre el texto.

## Códigos de tipo observados

✅ Frecuencia real en `CADe_S1`:

| Código | Veces (`CADe_S1`) | Interpretación |
|---|---|---|
| 4000 | 98 | segmento de cable |
| 4001 | 27 | unión / punto de conexión |
| 4009 | 10 | cable de control |
| 4010 | 1 | cable especial |
| 7000 / 7001 | 4 / 3 | bobina / contacto auxiliar |
| 8013 / 8012 / 8000 / 8001 | 3 / 2 / 2 / 1 | llaves y selectores |
| 2001 | 2 | contacto de potencia (bornes 1-3-5 / 2-4-6) |
| 9000 / 9003 | 2 / 2 | bornes de motor |
| 6009 / 6002 | 1 / 1 | fusible |
| 3005 / 3003 | 1 / 1 | desconocido |
| 8016 | 1 | desconocido |
| 20000 | 2 | cabecera de hoja |
| 10501 | 1 | símbolo compuesto del catálogo; **no** es la configuración de hoja |

⚠️ Corrección: la configuración de hoja (formato y tamaño) **no** es un registro:
vive en el trailer `$$$*…&&&` de cada hoja (numéricos 1, 10 y 11). Ver
`docs/reportes/informe-tamano-hoja-cadesimu.md`.

## Códigos nuevos (segundo archivo)

✅ De `arranque-paro-motor-3f.cad`, con designador asociado — evidencia empírica fuerte:

| Código | Designador | Interpretación |
|---|---|---|
| 1000 | `-M1` con bornes `U1 V1 W1 PE` | **motor trifásico** |
| 6003 | `ITM` | interruptor termomagnético |
| 6007 | `RELE` | relé térmico |
| 3005 | `-X` | bornera / borne de paso |

## Códigos nuevos (tercer archivo, `ej0def.cad`)

| Código | Designador | Interpretación |
|---|---|---|
| 4019 | (sin designador) ×8 | **variante de cable**: misma geometría `x1,y1,x2,y2` que 4000, con un flag distinto en el campo 21 |
| 6001 | `-F`, bornes `1 3 2 4` | dispositivo de 4 bornes (contacto o seccionador) |
| 8018 | `-F`, bornes `95 97 96 98` | dispositivo de 4 bornes con numeración de auxiliar |
| 8000 / 8001 | `-S`, bornes `13/14` y `11/12` | pulsadores NA / NC |

✅ Confirmado en este archivo: los designadores son **texto libre**. Aparece `KM1` sin guion y `-M` sin número, lo que rompe cualquier supuesto de etiqueta normalizada.

## Color de la señalización óptica (códigos `9008` / `9009`)

✅ **Resuelto.** El color por componente **sí se guarda**, y vive en la cabecera del registro: un token numérico inmediatamente después de los bornes.

```
*28*9008#-H##X1#X2#0#####*1*1*0*...
                 └── color
```

| Valor | Color |
|---|---|
| `0` | verde |
| `1` | rojo |
| `2` | amarillo |
| `3` | azul |
| `4` | gris |

Evidencia, doble y no redundante:

1. **Diez archivos de una sola lámpara**, guardados desde CADe_SIMU con el color elegido en la app: `data/samples/luces/luz_{verde,roja,amarilla,azul,gris}.cad` (fija) y `luz_intermitente_{verde,rojo,amarillo,azul,gris}.cad`. Cada valor coincide con el color de su nombre, en las dos familias.
2. **El nombre interno de hoja** refuerza la lectura: al guardar como, el bloque de título conserva el nombre anterior. La cadena de guardado fue `luz_roja` → `luz_amarilla` → `luz_azul` → `luz_gris`, con los índices 1 → 2 → 3 → 4; y desde `luz_amarilla` sale una rama a `luz_verde` con índice 0. La familia intermitente repite la misma cadena. Ningún salto contradice el mapeo.

También aparece en archivos reales: en `pr1-rodolfo-giusti.cad`, `-H` = `0` (verde), `H1` = `2` (amarillo), `H2` = `1` (rojo).

⚠️ El slot es **exclusivo de las lámparas**. `8016` (lámpara vieja) usa bornes `97/98` y no lo tiene; tampoco aparece en contactores ni en motores. El token **no es un borne**: si se lo cuenta como tal, el editor dibuja un pin fantasma junto a `X1` y `X2`. Se implementa en `app/src/model/project.ts` (`lampColor`).

## Bloque de hoja


✅ `20000#XXX` + campos de texto libre con fecha (`04-Feb-2024`) y nombre de hoja (`CADe_S1`), delimitados por marcadores `$$$` y `&&&`.

⚠️ **El bloque de título no siempre es el último registro de la hoja.** En `ej0def.cad` está en el registro 14 y hay dieciséis registros dibujados después, sobre la misma página. El bloque se escribe al guardar; seguir dibujando después es lo normal.

Consecuencia para el editor: lo que está después del último bloque de título pertenece a **esa** hoja, no a una hoja nueva. Tratarlo como hoja aparte hacía que cualquier registro agregado quedara fuera de la vista y la edición pareciera no hacer nada.

Una hoja nueva empieza recién después de un bloque de título **cuando hay otro bloque de título más adelante**. `inversion-giro-cej.cade` es el caso: títulos en los registros 114 y 160, dos hojas reales.

## Designadores vistos

✅ `-KM1`, `-KM2`, `-F1`, `-S0`…`-S4`, `-X`, `EV1`, `EV2`, `-M1`, `-S33`, `-S44`, `RELE`, `ITM`.

⚠️ Los designadores no siempre siguen el esquema `-XX`: `RELE` e `ITM` son texto libre escrito por el usuario, no etiquetas normalizadas.

## Archivos analizados

| Archivo | Tamaño | Segmentos `#` | Registros | Origen |
|---|---|---|---|---|
| `CADe_S1` | 12,6 KB | 1829 | 161 | instalación local (inversión de giro con PLC) |
| `arranque-paro-motor-3f.cad` | 3,5 KB | 474 | 43 | repositorio CURSO-CADE-SIMU (arranque-paro 3F) |
| `ej0def.cad` | 2,5 KB | — | 31 | muestra aportada (primer id = 25) |
| `luz_*.cad` (10) | 384–388 B | — | 2 | set de colores: una lámpara 9008/9009 por archivo |

## Nombres de componente en el binario

✅ Extraídos por `strings` desde `CADe_SIMU.exe` (biblioteca del autor, en español):
`Contactor I/II/III/IIII`, `Disyuntor I/II/III`, `Fusible I/II/III/IIIN/IN`, `Motor cc. ex. indepen.`, `Motor cc. iman permanente`, `Motor Dahalander`, `Motor dos velocidades`, `Motor monof`, `Motor neum`, `Bobina biestable`, `Bobina monoestable`, `Final de carrera` (contraido/expandido/mitad/pinza abierta/pinza cerrada).
Recursos gráficos: `CONTACTOR_ON/OFF/SIM_*`, `DISYUNTOR_*`, variantes `_3D_`.

## Decisión de diseño

✅ El parser trata cualquier registro no reconocido como **opaco pero preservado**: se guarda su texto original y se reescribe idéntico. Esto permite abrir, editar cables y guardar sin conocer los 200 códigos.

## Geometría de bornes (derivada de los cables)

✅ El formato **no guarda** coordenadas de borne, sólo sus nombres. Pero los cables sí guardan sus extremos, y esos extremos caen dentro o sobre la caja del componente.

La regla, verificada en tres archivos y en cajas de alturas distintas (15, 24):

- Los bornes viven en una **grilla de 6 unidades**.
- Las **filas** están en `y = 0` y `y = alto - 3` — la fila inferior queda tres unidades adentro del borde.
- Las **columnas** están en `x = 0, 6, 12, 18…` desde el borde izquierdo.
- Los dispositivos de dos bornes los tienen sobre el borde izquierdo, en `y = 0` e `y = 12`.

| Componente | Caja `(x, y, w, h)` | Puntos de conexión (relativos a la caja) |
|---|---|---|
| motor `-M1` (1000) | `(30, 150, 24, 24)` | `(0,0) (6,0) (12,0) (18,0)` — una sola fila |
| contactor `-KM1` (2001) | `(30, 99, 18, 15)` | `(0,0) (6,0) (12,0)` y `(0,12) (6,12) (12,12)` |
| térmico `RELE` (6007) | `(30, 129, 21, 15)` | ídem contactor |
| fusible `Q1` (6009) | `(252, 51, 18, 24)` | filas en `y=0` y `y=21` — confirma `alto-3` |
| pulsador `STAR` (8000) | `(162, 108, 6, 15)` | `(0,0) (0,12)` — borde izquierdo |

⚠️ Se observa en tres esquemas ascendentes (en escalera). Falta un archivo de disposición horizontal para confirmar el patrón en otra orientación. Mientras tanto, la app dibuja **los bornes que el archivo evidencia**: sin cables, no hay bornes.

## Visibilidad de bornes y de sus nombres

✅ Verificado con tres archivos guardados desde CADe_SIMU en `app/samples/bornesocultos/`:

| Dónde | Qué es |
|---|---|
| `geometry[0..n-1]` | flag por borne, en el orden de la cabecera: `1` visible, `0` oculto |
| `geometry[19]` | `1` muestra los nombres de todos los bornes; `0` los oculta |

Los tres casos:

| Archivo | Flags `g0..g5` | `g19` |
|---|---|---|
| `unborneoculto.cad` | `0 1 1 1 1 1` | `1` |
| `tresbornesoculto` | `0 0 0 1 1 1` | `1` |
| `nombreoculto` | `1 1 1 1 1 1` | `0` |

Consecuencia: ocultar un borne y ocultar los nombres son opciones **independientes**. Los flags viven en la geometría, no en la cabecera; un registro sin esos campos se lee todo visible.

### Desviación de la app: qué apaga cada flag

CADe_SIMU y la app leen los mismos bits, pero los usan para cosas distintas. Las
dos diferencias son deliberadas:

| Bit | En CADe_SIMU | En la app |
|---|---|---|
| `geometry[i]` (por borne) | esconde el **borne**: el punto y su nombre | esconde sólo el **nombre** de esa conexión; el punto se dibuja siempre |
| `geometry[19]` | esconde los **nombres de todos los bornes** | esconde el **designador** (`K1`, `M1`) |

Motivos y consecuencias:

- El borne se dibuja siempre porque el punto de conexión es la superficie de
  trabajo: con el punto escondido, el cableado y el clic quedan sin referencia
  visible. El rótulo sí se puede apagar por conexión.
- El designador no tiene slot propio y no se le inventa uno: el repo ya pagó caro
  escribir un slot sin evidencia de CADe (`odd/tasks/orientacion-componentes.md`,
  L9). Se reusa `geometry[19]`, que es el bit de rótulos del registro.
- Consecuencia, elegida a sabiendas: un archivo guardado con el designador oculto
  se ve en CADe_SIMU con los nombres de los bornes ocultos y el designador
  visible, y un borne con el flag apagado se ve escondido allá y visible acá —el
  mismo bit, leído al revés—. Lo que la app nunca hace es cambiar el resto del
  registro: sólo escribe esos bits.

## Modelo de cables: número, tramos y uniones

✅ Tres campos que no estaban identificados y son el corazón de la edición de cables:

| Dónde | Qué es |
|---|---|
| `geometry[21]` | **número de cable**. `0` = sin numerar |
| código `4001` con geometría de longitud cero | **punto de unión**, con su propio número de cable |
| código `4009` | cable de varios tramos: los tramos comparten número |

✅ **Un cable con quiebres son varios registros.** El formato no tiene polilíneas. En `arranque-paro-motor-3f.cad`, los registros 36, 37 y 38 comparten el número `17` y forman una L real:

```
(144,156) → (144,162) → (162,162)
                     ↗
(162,144) → (162,162)
```

✅ **Un cable puede terminar en el medio de otro.** En la unión `(162,105)` hay dos registros `4001` y un cable que va de `(162,102)` a `(162,108)` pasa por ahí sin terminar. La conexión existe sólo por la unión: comparar extremos no alcanza, hay que proyectar el punto sobre el tramo.

⚠️ Hay **dos** registros `4001` en el mismo punto `(162,105)`. La app lo reporta como aviso en vez de normalizarlo: no sabemos si CADe_SIMU lo considera un error o si es intencional.

## Variantes de cable observadas

| Código | Número | Comportamiento |
|---|---|---|
| 4000 | propio, secuencial | conductor simple numerado |
| 4001 | propio | unión (geometría degenerada) |
| 4009 | compartido | cable de varios tramos |
| 4010 | propio | conductor largo (recorrido de varios componentes) |
| 4019 | `0` | conductor sin numerar |

## Cola de geometría que imita una cabecera

⚠️ El registro del motor termina en `...*0*1*0*15*16#`. Esa cola calza con el patrón `*<id>*<código>#` (id 15, código 16). Sólo el orden global de ids desambigua. Consecuencia para el editor: al reconstruir un registro suelto hay que modelar el **raw completo**, no el primer candidato que devuelve el parser.
