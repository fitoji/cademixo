# Paneles opcionales 011 — barrido visual del Slice 3

Barrido manual pedido por `plans/011-optional-simulation-panels.md` sobre el trabajo
del **Slice 3** (`Conexiones en el Inspector`) **sin commitear**, con las otras dos
vistas ya entregadas. Se ejecutó el 2026-12-02 en macOS 27.0.1 (arm64).

Las tres vistas viven en **Ver → Paneles** y arrancan apagadas:

- **Registro de simulación** (franja del borde, debajo del diagrama).
- **Controles fijados** (la misma franja del borde).
- **Conexiones en el Inspector** (sección dentro del Inspector de la derecha).

Este documento es **evidencia, no implementación**: no se modificó nada bajo
`app/src`, `app/test` ni `app/e2e`. Los dos hallazgos de la sección «Hallazgos» quedaron sin
arreglar a propósito.

## Entorno

| Dato | Valor |
| --- | --- |
| Navegador | Google Chrome **158.0.8127.89** (canal `chrome` de Playwright en modo headless, sin `deviceScaleFactor`; el tamaño de ventana es el viewport real) |
| Runtime | Node **v24.22.1** (pin de `.node-version`, activado con `fnm`), pnpm **12.15.0** |
| Servidor | `pnpm --filter electro-simulador dev` sobre `http://127.0.0.1:5191/` (Vite 8.3.8), caché fuera del repo |
| Fixture | `app/test/fixtures/arranque-paro-motor-3f.cad` (una hoja, 43 registros, 12 componentes, 27 cables) |
| Apertura | Flujo normal de la app: `input[type=file]` (el mismo que usa el diálogo **Archivo → Abrir**). El ejemplo de arranque es `motor_con_inversion_giro.cad`, así que el fixture se abrió explícitamente; nunca se inyectó estado |
| Contextos | Un contexto nuevo por combinación: las preferencias arrancan en los valores por defecto y el tema se elige desde el menú |

No hay fixture alternativo: `arranque-paro-motor-3f.cad` cargó en las ocho
combinaciones y no hizo falta caer a `ej0def.cad`.

## Procedimiento por combinación

1. Cargar la app y comprobar el pie (documento de arranque, hoja, zoom).
2. Abrir el fixture por el flujo normal de archivo y esperar el nombre en el pie.
3. Elegir el tema en **Ver → Estilos** y comprobar que se aplicó (clases de
   `document.documentElement` + `simuelectro:estilo` en `localStorage`). Los cuatro
   temas están en el menú: **ninguno depende de una preferencia persistida a mano**.
4. Abrir las tres vistas desde **Ver → Paneles**.
5. Teclado: abrir **Ver → Paneles** con flechas, alternar la casilla con Espacio y
   recorrer con Tab hasta los botones de cerrar.
6. Elegir `STAR` en el lienzo (queda seleccionado y abre el Inspector), fijarlo y
   cerrar el Inspector.
7. **Simulación → Simular**; accionar `STAR` desde el lienzo y desde el panel fijado.
8. Ocultar el registro, accionar con el registro oculto y reabrirlo.
9. Cerrar y volver a abrir `ITM` para dispararlo; usar **Ir** de la fila
   `PROTECCIÓN` con la corrida en marcha.
10. Volver a abrir el Inspector con la sección y capturar.

Las acciones se manejan con el ratón y el teclado reales de Chrome (Playwright); no
se usan atajos internos ni llamadas a la app.

## Combinaciones y resultado

| # | Tema | Viewport | Navegador | Fixture | Resultado | Captura |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Clásico | 1440×900 | Chrome 158.0.8127.89 | `arranque-paro-motor-3f.cad` | 18/18 comprobaciones OK; 0 errores de consola; 2 hallazgos de superposición | `clasico-1440x900.png` |
| 2 | Moderno | 1440×900 | Chrome 158.0.8127.89 | `arranque-paro-motor-3f.cad` | 18/18; 0 errores; 2 hallazgos | `moderno-1440x900.png` |
| 3 | Neon | 1440×900 | Chrome 158.0.8127.89 | `arranque-paro-motor-3f.cad` | 18/18; 0 errores; 2 hallazgos | `neon-1440x900.png` |
| 4 | Clara | 1440×900 | Chrome 158.0.8127.89 | `arranque-paro-motor-3f.cad` | 18/18; 0 errores; 2 hallazgos | `clara-1440x900.png` |
| 5 | Clásico | 1024×680 | Chrome 158.0.8127.89 | `arranque-paro-motor-3f.cad` | 18/18; 0 errores; 2 hallazgos | `clasico-1024x680.png` |
| 6 | Moderno | 1024×680 | Chrome 158.0.8127.89 | `arranque-paro-motor-3f.cad` | 18/18; 0 errores; 2 hallazgos | `moderno-1024x680.png` |
| 7 | Neon | 1024×680 | Chrome 158.0.8127.89 | `arranque-paro-motor-3f.cad` | 18/18; 0 errores; 2 hallazgos | `neon-1024x680.png` |
| 8 | Clara | 1024×680 | Chrome 158.0.8127.89 | `arranque-paro-motor-3f.cad` | 18/18; 0 errores; 2 hallazgos | `clara-1024x680.png` |

Tema aplicado (clases observadas en `<html>` y valor guardado):
clásico → `dark`; moderno → `dark moderno`; Neon → `dark neon`; Clara → `clara`
(sin `dark`). Los cuatro coinciden con el tema elegido y sobreviven a la recarga.

El fixture trae **1 aviso preexistente** («Dos uniones superpuestas en 162,105»), que
aparece en el pie y en la pestaña Avisos del Inspector. No es un error de las vistas
nuevas ni del barrido.

## Medidas registradas

Lienzo = `svg[role="application"]`; «franja» = Registro + Controles fijados.
Todos los números salen de la misma corrida que las capturas.

| Tema / viewport | Lienzo sin paneles | Lienzo con las tres vistas (registro vacío) | Lienzo en la captura (5 filas) | Zoom del pie | Registro en la captura (visible/real) | Registro con 17 filas (visible/real) | Inspector (x–x+w) | Franja del registro (y) | Barra flotante (y) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Clásico 1440×900 | 1440×779 | 1440×620 | 1440×540 | 234% | 138/138 px | 313/469 px | 1153–1441 | 635–803 | 710–746 |
| Moderno 1440×900 | 1207×828 | 1207×669 | 1207×589 | 258% | 138/138 px | 313/469 px | 1152–1440 | 635–803 | 710–746 |
| Neon 1440×900 | 1207×828 | 1207×669 | 1207×589 | 258% | 138/138 px | 313/469 px | 1153–1441 | 635–803 | 710–746 |
| Clara 1440×900 | 1207×828 | 1207×669 | 1207×589 | 258% | 138/138 px | 313/469 px | 1152–1440 | 635–803 | 710–746 |
| Clásico 1024×680 | 1024×559 | 1024×381 | 1024×320 | 130% | 138/138 px | 229/469 px | 737–1025 | 415–583 | 490–526 |
| Moderno 1024×680 | 791×608 | 791×430 | 791×369 | 153% | 138/138 px | 229/469 px | 737–1025 | 415–583 | 490–526 |
| Neon 1024×680 | 791×608 | 791×430 | 791×369 | 153% | 138/138 px | 229/469 px | 736–1024 | 415–583 | 490–526 |
| Clara 1024×680 | 791×608 | 791×430 | 791×369 | 153% | 138/138 px | 229/469 px | 737–1025 | 415–583 | 490–526 |

«Registro con 17 filas» es la medición posterior a la captura, con el registro
desbordado a propósito para probar el scroll interno; en la captura había 5 filas y
no desbordaba. El alto del lienzo en la captura es menor que al abrir las vistas
porque el registro vacío ocupa menos que cinco filas (la franja tiene un máximo de
38 vh).

El ancho del lienzo no cambia al abrir las vistas en Clásico (la franja ocupa alto,
no ancho); en los otros estilos la paleta lateral ya lo reduce. El alto baja por
diseño: la franja es parte del layout, no una capa sobre el diagrama. El pie sigue
midiendo 26 px y reporta hoja, documento y zoom en las ocho combinaciones
(`1 hoja`, `234%`…`153%`).

## Comprobaciones por combinación

Las 18 comprobaciones dieron OK en las 8 combinaciones:

| Comprobación | Resultado observado |
| --- | --- |
| Carga limpia | Sin errores de consola ni `pageerror`; pie con documento, hoja y zoom |
| Fixture | Abierto por el flujo normal; pie con `arranque-paro-motor-3f.cad` |
| Tema | Clase y preferencia coinciden con el tema elegido |
| Tres vistas juntas | Registro, Controles fijados y Conexiones visibles a la vez; diagrama visible; pie intacto |
| Cerrar el Inspector | Se cierra con su equis y la sección sigue elegida (se comprueba al recargar) |
| Teclado: submenú | `Ver` → flecha hasta `Paneles` → `→` → casilla `Registro de simulación` con foco |
| Teclado: casilla | Espacio la apaga y la vuelve a encender (reabriendo el menú); el panel responde |
| Teclado: cerrar | Tab llega a las dos X (`Cerrar registro…`, `Cerrar controles…`) con `:focus-visible` y anillo de 3 px |
| Selección en el lienzo | Clic en `STAR` selecciona (Inspector con propiedades y sección; pie «1 seleccionados») |
| Fijar | `Fijar control STAR` deja `STAR · sin corrida` en Controles fijados |
| Simulación | Arranca; fila `INICIO · Simulación iniciada`; pie «simulación estable · 1» |
| Accionar desde el lienzo | Con las tres vistas abiertas, el clic en `STAR` energiza (el registro pasa de 1 a 2 filas) |
| Ocultar → cambiar → reabrir | Oculto: `PARO` desenergiza y el fijado vuelve a energizar; al reabrir hay 4 filas (antes 2) |
| Locate en marcha | `Ir a ITM, hoja 1`: aro neutro sobre el aparato, `pointer-events: none`, estado `tripped` sin cambios, sin marca de cambios y el registro queda en las mismas 5 filas que dejó el disparo |
| Reabrir el Inspector | Destildar y volver a marcar la casilla abre el Inspector con la sección de `STAR` (2 redes · 4 pares) |
| Compacto | Cada franja conserva su contenedor de scroll; nada se superpone al pie (0 solapamientos) |
| Desborde del registro | Con 17 filas: `overflow-y: auto`, 313/469 px a 1440 y 229/469 px a 1024, y `scrollTop` se mueve |
| Persistencia | Tras recargar, las tres casillas siguen marcadas y `Controles fijados` muestra su estado vacío |

### Locate en marcha (detalle)

- Aparato ubicado: `ITM` (disyuntor, registro `#3`), destino `Ir a ITM, hoja 1`.
- Marca: `rect` con `stroke="var(--select)"`, `stroke-dasharray="2 1.5"`,
  `pointer-events: none`, sin animación.
- Antes/después del clic: `data-state` sigue en `tripped`; el pie no gana la marca de
  cambios (`0`); el registro queda en las 5 filas que dejó el disparo; ningún grupo
  queda con `data-bad`.
- No se produjo ninguna marca roja de Avisos en la misma corrida (ver «No verificado»).

### Errores de consola

**Ninguno.** En las ocho combinaciones no hubo mensajes `console.error`,
`pageerror` ni pedidos fallidos en ninguna fase: carga, apertura del fixture, cambio
de tema, apertura/cierre de las tres vistas, teclado, simulación, ocultar/reabrir,
Locate, captura y recarga.

## Hallazgos

Ninguno de los dos es un fallo de las comprobaciones pedidas: las 18 pasaron. Son
superposiciones de layout reproducibles que conviene decidir antes de cerrar el plan.
**No se corrigieron** (fuera del alcance de este barrido).

### H1 — La barra flotante de inserción tapa filas del Registro

- **Reproducción:** abrir `arranque-paro-motor-3f.cad` → **Ver → Paneles →
  Registro de simulación** (y Controles fijados) → **Simulación → Simular** →
  accionar `STAR`/`PARO` hasta tener 4–5 filas.
- **Observado:** la barra flotante «Insertar: nombre o código…»
  (`[data-component-insertion-bar]`, `z-30`) queda encima de la franja: a 1440×900
  ocupa y 710–746 dentro del registro (y 635–803) y tapa parte de las filas 3–4; a
  1024×680 ocupa y 490–526 dentro del registro (y 415–583) y tapa las filas 2–4.
  El texto de esas filas no se puede leer con la barra en su posición de flote.
- **Capturas:** se ve en las ocho; las más claras son `clasico-1440x900.png` y
  `clara-1024x680.png`.
- **Alcance:** la barra es preexistente y está pensada para flotar sobre el lienzo;
  la franja nueva ocupa ese alto. No se midió si además bloquea gestos del lienzo en
  esa banda (ver «No verificado»).

### H2 — El Inspector abierto tapa el extremo derecho de la franja

- **Reproducción:** abrir las tres vistas → seleccionar `STAR` en el lienzo →
  **Fijar** → dejar el Inspector abierto → intentar con el puntero el «Accionar» de
  Controles fijados, la X del Registro o el «Ir» de una fila.
- **Observado:** el panel lateral (drawer, 288 px) se dibuja encima del extremo
  derecho del borde. A 1440×900 ocupa x 1153–1441 y los controles caen en
  x 1339–1428; a 1024×680 ocupa x 737–1025 y los controles caen en x 923–1012.
  Los cinco controles medidos (`Cerrar registro`, `Ir a ITM`, `Cerrar controles`,
  `Accionar STAR`, `Soltar STAR`) devuelven «no alcanzable» en `elementFromPoint`, y
  Playwright informa `subtree intercepts pointer events` al intentar el clic.
- **Lo que sí funciona:** con el Inspector cerrado todos se accionan con el ratón;
  con el Inspector abierto siguen siendo alcanzables por teclado (Tab + Enter) y la
  app no pierde estado. El «Ir» de la propia sección de conexiones (dentro del
  drawer) sí se puede usar.
- **Capturas:** las ocho; por ejemplo `neon-1440x900.png` (el «Ir» de la fila
  `PROTECCIÓN` no se ve) y `clasico-1024x680.png`.

## Evidencia fuera de las ocho capturas

Dos corridas auxiliares, sin captura propia, con el mismo entorno:

1. **«Ir» de un par, con la corrida en marcha** (Clásico 1440×900): en la sección de
   `STAR`, `Ir a 12PARO, hoja 1` dejó el aro neutro sobre el registro `#22` con
   `pointer-events: none`, sin cambiar su estado (`closed`), sin filas nuevas y sin
   marca de cambios. Es el mismo camino que el «Ir» del registro.
2. **Comparación con la marca roja de Avisos** (`short-nc-test.cad`, cortocircuito):
   la marca de Avisos es un `circle.mark` con `stroke: rgb(255, 107, 107)`
   (`--destructive`) y `animation: mark-pulse`, sobre un único `g[data-bad]`; no hay
   ningún aro de selección. En la corrida de Locate es al revés: un `rect` con
   `stroke: rgb(91, 157, 255)` (`--select`), `stroke-dasharray="2 1.5"`, sin
   animación y con `pointer-events: none`, y ningún `circle.mark`. Son marcas
   distintas en elemento, token, forma y comportamiento.

## No verificado

Nada de esta lista se puede leer como aprobado:

- **Scroll interno de Controles fijados con varios fijados.** Se usó un solo fijado:
  el contenedor es `overflow-y: auto` (42/42 px) y su `Accionar` está habilitado, pero
  nunca desbordó.
- **Varias hojas.** El fixture tiene una sola hoja: no se probó ubicar un aparato en
  otra hoja, ni cambiar de hoja a mano para ver si la marca se retira.
- **Filas de aparato con destino verificado.** En este fixture `-KM1` es ambiguo, así
  que `ENERGIZADO`/`DESENERGIZADO` quedan informativas («sin rótulo verificado»); el
  «Ir» se ejercitó sólo con la protección `ITM`. Tampoco se probó el caso de destino
  ambiguo o faltante.
- **Marca de Avisos y aro de Locate en la misma pantalla.** No se logró con este
  fixture (su único aviso no dibuja marca de componente). La distinción se validó por
  token y comportamiento en la corrida auxiliar, no en una captura lado a lado.
- **Enter en la casilla del submenú.** Se alternó con Espacio; Enter sobre la casilla,
  sobre `Ir` o sobre las X no se probó.
- **Teclado dentro del Inspector compacto.** Se llegó a la sección y se vio el aro de
  foco de las X de la franja, pero no se recorrió el ciclo de Tab del drawer ni se
  activó `Ocultar conexiones del Inspector` con el teclado.
- **Tope de 200 filas y aviso de eventos omitidos.** No se llegó (máximo 17 filas).
- **Estado de la casilla justo después de cerrar un panel con su X.** El panel se
  ocultó y volvió a abrirse desde el menú, pero no se releyó la casilla en ese
  momento (la convergencia está cubierta por `app/e2e/simulation-panels.spec.ts`).
- **Recarga en otro perfil o en modo privado.** La persistencia se verificó con una
  recarga dentro del mismo contexto.
- **Firefox, Safari y Windows.** Sólo Chrome 158 en macOS arm64.
- **Contraste y legibilidad por tema.** El tema se verificó por clase de `<html>` y
  por captura; no se midió contraste de texto ni de focos.
- **Stop y fila de fin.** El barrido no detuvo la simulación, así que la fila `Fin`
  no se observó aquí.
- **Impacto de la barra de inserción sobre gestos del lienzo** en la banda que ocupa.
- **Costo del memo de topología.** No se midió tiempo ni cantidad de recálculos (ver
  abajo).

## Lo que este barrido no prueba

1. **Que la topología no se recalcule al cambiar de selección.** Es una propiedad del
   código, no algo observable en pantalla: en `app/src/ui/Inspector.tsx` el `useMemo`
   que arma `buildComponentConnections` depende de `mostrarConexiones`, `records` y
   `props.network`; la selección queda deliberadamente afuera y `ComponentConnectionsPanel`
   sólo filtra la proyección ya calculada. El barrido muestra que la sección enseña los
   pares correctos del componente elegido, no cuántas veces se recalculó la netlist.
2. **Que los fijados se vacíen al recargar y al desmontar.** Los fijados son
   `useState` en `App` (`pinnedBoard`); en el almacenamiento sólo viven los tres
   booleanos de visibilidad. La observación de la recarga (Controles fijados vacío)
   es consistente, pero el ciclo de vida de un estado de React no se demuestra con una
   captura, y el desmontaje sin recargar no se ejercitó.

## Comandos usados

Desde la raíz del workspace, con el pin de Node activado en la misma shell:

```sh
eval "$(fnm env)" && fnm use            # v24.22.1
VITE_CACHE_DIR=/tmp/cademixo-sweep.USJgpm/vite-cache \
  nohup fnm exec --using=v24.22.1 -- pnpm --filter electro-simulador dev \
  --host 127.0.0.1 --port 5191 --strictPort > /tmp/cademixo-sweep.USJgpm/vite.log 2>&1 &
fnm exec --using=v24.22.1 -- node /tmp/cademixo-sweep.USJgpm/sweep.mjs
```

El script vive fuera del repo (directorio temporal), importa `playwright` del
`node_modules` del workspace y por cada combinación hace
`chromium.launch({ channel: 'chrome', headless: true })` +
`newContext({ viewport: { width, height } })`. El servidor de desarrollo se detuvo al
terminar; el script y su caché quedaron en un directorio temporal fuera del repo
(`/tmp/cademixo-sweep.USJgpm/`) y no forman parte del cambio.
