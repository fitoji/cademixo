# Informe: `inversion-giro-cej.cade` en CADe_SIMU vs cadeMixo

**Fecha**: 2026-12-01
**Archivo**: `app/test/fixtures/inversion-giro-cej.cade` (idéntico a `CADe_S1`)
**Alcance**: comparar render y simulación; documentar la diferencia antes de seguir.

## Resumen

El archivo se veía distinto y la simulación no equivalía. La causa principal ya
está corregida: **el parser descartaba registros con id repetido**. CADe no exige
ids únicos ni ordenados, y este archivo tiene seis registros que la app tiraba.
Con el fix, cadeMixo pasa de **160 registros / 21 componentes** a **166 / 27**, y
los avisos bajan de **59 a 36**. Sigue habiendo una diferencia de simulación: el
solver de la app no energiza nada con S1/S2/S3/S4 apretados.

## 1. Componentes faltantes (resuelto)

Evidencia del archivo:

| Id | Código | Designadores | Aparición |
| ---: | ---: | --- | --- |
| 50 | 9000 | `-KM1`, `-KM2` | dos veces |
| 62 | 7000 | `-KM1`, `-KM2` | dos veces |
| 88 | 8012 | `-S4`, `-S3` | dos veces |
| 127 | 7001 | `-KM2`, `-KM1` | dos veces |
| 154 | 7000 | `-KM2`, `-KM2` | dos veces, la segunda **después** del id 194 |

El parser (`app/src/format/cade.ts`) agrupaba candidatos por id y conservaba
sólo el mejor, y luego aplicaba una subsecuencia **creciente**. Con ids
repetidos y fuera de orden, eso eliminaba seis registros reales: cinco
duplicados y el `154` tardío. La hipótesis del formato («ids estrictamente
crecientes», documentada en `docs/cade-format.md`) era falsa, igual que la del
registro `10501` como «configuración de hoja».

Fix implementado:

- descartar candidatos con código 0/5 (colas de geometría);
- conservar todo candidato con `span >= 20` y al menos la mitad del `span`
  máximo de su id (los falsos positivos duran 5-7 caracteres, los reales 70-80);
- no usar los ids para ordenar ni deduplicar.

Verificado:

- `node --test app/test/cade.test.ts`: 91/91, incluido un test nuevo que exige
  los 166 registros, los cinco ids repetidos y los dos contactos `7000` del id 62.
- Suite completa: 1028/1029 (sólo falla el umbral preexistente de
  `wiring-performance.test.ts`).
- Round-trip byte a byte conservado en todos los fixtures.
- En el navegador: el estado pasa de `160 registros / 21 componentes / 59 avisos`
  a `166 registros / 27 componentes / 36 avisos`.

Commit: `9b56918 fix(parser): keep CADe records with duplicate ids`.

## 2. Diferencia de simulación (abierta)

Con el circuito completo, el solver de cadeMixo no energiza ningún dispositivo:

| Entrada | Energizados (`simulate`) |
| --- | --- |
| ninguna | ninguno |
| `-S1` / `48:0-1` | ninguno |
| `-S2` / `49:0-1` | ninguno |
| `-S3` / `88:0-2` | ninguno |
| `-S4` / `88:0-3` | ninguno |

El circuito sí arma: 48 dispositivos, supply `[0, 9]`. Las bobinas `-KM1`, `-KM2`,
`EV1`, `EV2` y los contactos auxiliares aparecen en el modelo, pero la rama de
mando no llega a las barras de alimentación: los 36 avisos restantes son
principalmente `orphan-end` (extremos de cable suelto) y uniones sin punto.

CADe, en cambio, corre la simulación del documento (verificado en
`informe-simulacion-multiple-cadesimu.md`: barra `Simulación / Run` y el dibujo
pasa al render de simulación). No se logró capturar el estado de la bobina al
apretar S1 por un problema de foco de la automatización: los clics iban a la
ventana de OpenCode en vez de CADe. **No afirmo haber observado** qué contacto
cierra en CADe con S1; eso sigue pendiente.

### Hipótesis a verificar

1. El registro `10501#Simu` (designador `Simu`, pines `10,10,-S33,-S44,-S3,-S4,EV1`)
   es un bloque de configuración de E/S de CADe. cadeMixo lo cataloga como
   «actuador de doble efecto» y podría no participar en la red como CADe.
2. Los extremos sueltos de la rama de mando son pines reales de CADe que el
   modelo de cajas de cadeMixo no reconoce (los bornes se derivan de cables que
   caen dentro de la caja del componente).
3. Los ids duplicados siguen colisionando en mapas indexados por id (pines,
   selección, rotación). El parser ya los conserva, pero el modelo sigue
   usando `id` como clave única en varios lugares.

## 3. Avance sobre el bloque `Simu` (10501)

CADe lo dibuja como un bloque con bornes de E/S (`-S3`, `-S4`, `EV1`, `EV2`,
etc.). cadeMixo lo clasificaba como `config` (`app/src/model/project.ts`), por lo
que no aparecía en el lienzo ni entraba en la red. Ya corregido (commit
`d758cfe`):

- `classify(10501)` → `component`.
- Símbolo nuevo en `library.ts`: caja rotulada `Simu` con los siete bornes del
  registro. La caja y el rótulo salen del archivo, no se inventan.
- Layout extendido: en 10501 las posiciones `x/y` y `w/h` van un índice después
  que en un componente normal; `boxOf`/`declaredBoxOf` y el slot de orientación
  ya lo tienen en cuenta. La caja resultante es `(267, 54, 69, 57)`.
- En el navegador: el archivo ahora muestra **28 componentes** (27 + Simu) y el
  texto `Simu` aparece en el SVG.

Sigue sin energizarse: el solver no modela el rol del bloque Simu (en CADe es un
actuador de doble efecto con entradas/salidas de simulación, no una fuente).

## 4. Pendiente inmediato

Seguir con la simulación: trazar la red de mando desde la barra de alimentación
hasta las bobinas, identificar qué salto falta y decidir si se corrige en la
geometría de símbolos, en la construcción de red o en el rol del bloque `Simu`.
No tocar el solver sin esa evidencia.

## 5. Estado

| Ítem | Estado |
| --- | --- |
| Componentes perdidos por ids repetidos | Corregido y verificado |
| Bloque `Simu` invisible | Corregido y verificado en el navegador |
| Rotación visual de 8012/8013 | Observada por el usuario; pendiente de medir contra CADe |
| Simulación (nada se energiza en cadeMixo) | Abierta |
