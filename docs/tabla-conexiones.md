# Tabla de conexiones

`Ver → Tabla de conexiones` muestra la netlist de la hoja abierta como la tabla
que se dibuja a mano en los planos de CADe_SIMU.

## Cómo se lee

- **Una fila por red**: todos los bornes de la fila están unidos eléctricamente.
  No es una fila por cable: una red puede juntar varios cables.
- **Cada celda es `borne + designador`**, sin separador: `95Q1` es el borne 95
  de `Q1`; `A2K1M` es el borne A2 de `K1M`; `X2H2` es el borne X2 de `H2`.
- **El orden es el del plano**, no el id de red que asigna el union-find: las
  filas se ordenan por el primer borne que aparece al recorrer el dibujo de
  arriba hacia abajo (y de izquierda a derecha en el mismo renglón). Los bornes
  de cada fila se ordenan igual.
- **El riel de retorno va al final**: la red que junta las salidas de las cargas
  (`X2` de las lámparas, `A2` de las bobinas) se muestra después del resto,
  aunque su primer borne esté arriba en el dibujo.
- Las celdas vacías al final de una fila significan que esa red tiene menos
  bornes.

## Varios circuitos por plano

El plano puede tener más de un circuito: el de mando (`L…N`) y el de fuerza
(`L1/L2/L3…`). No comparten ningún conductor aunque compartan designadores: el
contactor tiene la bobina y el contacto de potencia en registros distintos.

- Dos redes son del mismo circuito si un mismo aparato las toca a las dos.
- Las alimentaciones y las borneras no puentean: son terminales, no conexiones.
- El circuito de fuerza se reconoce por `L1`/`L2`/`L3` o, si el plano no rotula
  las líneas, porque alimenta un motor o tiene aparatos de tres polos.
- Cada circuito recibe su tabla, y las tablas se ordenan por el primer borne de
  cada una en el plano.

## De dónde sale

No se lee la tabla dibujada en el plano: se proyecta la netlist que ya calcula el
motor. La implementación vive en `app/src/sim/connections.ts` y se exporta por
la frontera `app/src/engine/index.ts`.

- Los bornes declarados por el archivo son los que entran. Los puntos que
  `attachPoints` agrega porque un cable toca la caja pero no un borne (por
  ejemplo, el accionamiento de un pulsador) no son conexiones y se excluyen.
- Los símbolos de alimentación 3000–3004 se rotulan por su código: `L`, `N`,
  `L1 L2 L3`. Los 3005–3007 se rotulan con su designador si lo tienen, porque en
  los planos también se usan como bornera de paso.
- Una red con un solo borne no se muestra: es un extremo suelto, no una
  conexión.

## Por qué no se parsea la tabla del dibujo

La tabla dibujada en el plano es texto y líneas puestos a mano: no tiene
estructura ni orden garantizado. La netlist sí: sale de los cables y los bornes reales, y
sirve para cualquier plano, tenga o no la tabla dibujada.
