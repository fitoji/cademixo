# Rotación de componentes y conexiones

`Editar → Girar / Espejar` escribe la orientación en el registro del componente:
el slot `geometry[17]` y las métricas `geometry[12..15]`, con las fórmulas
verificadas contra CADe_SIMU (`app/src/model/orientation.ts`).

## Por qué no se puede girar un componente conectado

Los bornes de esta app **no se guardan en el símbolo**: se derivan de los
extremos de cable que tocan la caja del componente (`app/src/editor/pins.ts`).
Al girar cambia la caja de conexión y los cables quedan en la posición anterior.
Algunos extremos dejan de caer dentro de la caja: `attachPoints` pierde o
reasigna el borne, y con eso cambian la tabla de conexiones y el netlist.

No es un problema sólo visual. Sobre los fixtures del repo, al girar un
componente conectado **la tabla cambia en 40 de 206 casos** (6009, 6002, 6001,
3005, 7000/7001, 8013, etc.). Por eso la rotación se bloquea cuando hay cables.

## Regla actual

- Un componente **sin cables** se gira o se espeja normal; el slot queda
  guardado en `geometry[17]` y no hay bornes que mover.
- Si **al menos uno** de los componentes seleccionados tiene cables, no se
  orienta **ninguno**. La acción es atómica: no se gira unos sí y otros no.
- La UI muestra el motivo: «No se puede girar -KM1: tiene cables conectados.
  Desconectá los cables primero.»
- La regla cubre el menú `Editar`, los atajos `R`/`Shift+R` y el botón del
  inspector. El guardia es `orientationBlock(state)` en
  `app/src/editor/state.ts`; `App` lo aplica desde `orientSelection`.

«Conectado» significa que al menos un extremo de cable cae dentro o sobre la
caja del componente según `attachPoints`. Un cable suelto que no toca la caja
no cuenta.

## Cómo girar un componente conectado

Hoy hay que desconectar los cables primero, girar y volver a cablear. El
escritor de orientación (`applyOrientation`) sigue disponible para una
herramienta que mueva los cables; la UI no lo llama con componentes conectados.

## El fix pendiente

La solución completa es llevar cada extremo de cable a la ranura rotada del
modelo del símbolo. Se probó emparejando por ranura (no por una matriz de
delta) y funciona para un componente aislado: los bornes rotan, la tabla se
conserva y cuatro giros vuelven al texto original.

No quedó aplicado porque hay dos casos que el formato no permite resolver sin
una política explícita:

- un extremo suelto que, después de girar, coincide con la posición de un
  borne (por ejemplo, el 6002);
- un borne compartido entre dos componentes, uno de los cuales no se mueve
  (por ejemplo, una lámpara conectada directo a un pulsador).

Además, mover cables cambia la geometría de los registros 4xxx, así que el
guard de `app/test/compat.test.ts` («cuatro giros restauran el archivo byte a
byte») tendría que pasar a verificar conectividad, no igualdad de bytes.

## Dónde está

- `app/src/editor/state.ts` — `orientationBlock` y `applyOrientation`.
- `app/src/ui/App.tsx` — `orientSelection` y los tres caminos de UI.
- `app/src/editor/pins.ts` — `attachPoints`, que define qué es un borne.
- `app/test/rotation-block.test.ts` y `app/e2e/rotation-block.spec.ts` — la
  regla y el aviso.
