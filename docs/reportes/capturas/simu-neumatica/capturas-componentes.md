# Capturas de componentes — escena neumática del bloque Simu

Inventario de capturas guardadas y de los componentes que se ven en cada una,
con el nombre/designador tal como aparece en la imagen. Sirve de base para el
pulido posterior de formas (`app/src/symbols/library.ts`).

Origen de las capturas: sesión de calibración del registro `10501`
(fixture `app/test/fixtures/inversion-giro-cej.cade`, hoja `CADe_S1`).

Mapeo px→unidades de archivo usado en las mediciones de `cej-simu-grid2.png`:

```
x_px = u*4 + 33      y_px = v*4 + 101      (S=4, OX=33, OY=101)
registro 10501 en (267, 54), caja 69×57 → esquina sup-izq px (1101, 317)
```

## Capturas

| Archivo | Qué muestra |
|---|---|
| `cej-fresh.png` | Hoja completa de CADe (1382×784), referencia de página entera |
| `cej-cad-now.png` | CADe con la escena en el estado actual de la sesión |
| `cej-simu-grid.png` | Primer recorte del bloque Simu (grid con bug de OY; obsoleto, queda como histórico) |
| `cej-simu-grid2.png` | **Recorte corregido con grilla en unidades** — medición principal de la escena neumática |
| `cej-app-fit2.png` | Render actual de cadeMixo del mismo fixture (bloque Simu sin dibujo interno) |
| `cej-app-neumatica.png` | cadeMixo, vista acercada a la zona neumática |
| `cej-z-neumatica.png` | Zoom de CADe sobre la zona neumática |
| `cej-z-mando.png` | Zoom de CADe sobre el mando |
| `cej-z-motor.png` | Zoom de CADe sobre el motor |
| `cej-z-8016.png` | Zoom de CADe sobre el componente `8016` (`-F1`) |
| `cej-z-rojo.png` | Zoom de CADe sobre un estado pintado en rojo |

## Componentes en `cej-simu-grid2.png` (bloque Simu, origen (267,54))

Nombres tal como los pinta CADe, con su posición en unidades relativas al
origen del registro (medidas de la sonda de tinta, tolerancia ±0.5 u):

| Nombre en captura | Qué es | Posición relativa (u) | Estado |
|---|---|---|---|
| `Simu` | Rótulo del bloque, FUERA del marco a la izquierda | (~-16, ~12) respecto del origen | lo pinta el lienzo (designador); el def hoy lo centra — pendiente |
| (sin rótulo) | Cilindro de doble efecto con varilla y vástago | cuerpo (0,0)–(36,12), varilla hasta x≈42 | pendiente de dibujar en `simuBlock.shapes()` |
| `-S3` | Sensor de proximidad (cuadrado + círculo), en rojo | cuadrado (~39,−3), encima del extremo del vástago | pendiente; **rojo = color, hoy `Shape` no tiene campo de color** |
| `10%` | Válvula reguladora de caudal (izquierda) | caja (0,18)–(9,27) | pendiente |
| `10%` | Válvula reguladora de caudal (derecha) | caja (30,18)–(39,27) | pendiente |
| `4` `2` | Puertos altos de la válvula 5/2 (rótulos junto a los bornes) | sobre la válvula, y≈39 | probablemente rótulos de borne del lienzo — verificar |
| `3` `1` `5` | Puertos bajos de la válvula 5/2 | bajo la válvula, y≈46 | ídem |
| `EV1` | Solenoide izquierdo de la válvula 5/2 | (~5,~48) | nombre de borne del registro (slot `EV1`) |
| `EV2` | Solenoide derecho de la válvula 5/2 | (~25,~48) | nombre de borne (slot `EV2`, field 12 del registro) |
| (sin rótulo) | Válvula 5/2 de 5 vías con caja partida y bobinas a los lados | caja (9,39)–(21,45), bobinas ±4 u | pendiente de dibujar |
| (sin rótulo) | Tuberías neumáticas (azules) conectando cilindro → reguladores → válvula 5/2 → exhausto | verticales en x≈3 y x≈33, horizontal en y≈33 | pendiente; **azul = color, limitación de `Shape`** |
| (sin rótulo) | Triángulos de exhausto/suministro bajo la válvula | y≈46–54, centro x≈15 | pendiente |

Datos crudos del registro `10501` (13 fields):

```
*3*10501 # Simu # (vacío) # 10 # 10 # -S33 # (vacío) # -S44 # -S3 # (vacío) # -S4
# EV1*1*1*0*0*0*1*0*1*0*267*54*0*0*-18*-9*69*57*6*0*0*1*0*0*0 # EV2
```

- Bornes actuales del def: `['10','10','-S33','-S44','-S3','-S4','EV1']`
  (`genericPins`). El `10`/`10` coincide con los rótulos `10%` de los
  reguladores; `-S33`/`-S44` y `-S3`/`-S4` son pares de sensor.
- La escena interna (cilindro, válvulas, tuberías) **no está en ningún
  registro del archivo**: sólo viven en el dibujo que CADe hace para el
  código `10501`. Por eso hay que escribirla en `simuBlock.shapes()`.

## Otros componentes con captura de zoom

| Captura | Componente | Código / designador en archivo |
|---|---|---|
| `cej-z-motor.png` | Motor | `1000` / `-M1` |
| `cej-z-mando.png` | Mando (pulsador/seletor de la escena) | ver fixture: `3003`/`3005` (`-X`) |
| `cej-z-8016.png` | Componente `8016` | `8016` / `-F1` (pins `97`,`98`) |
| `cej-z-rojo.png` | Estado en rojo de CADe | — (referencia de color, no de forma) |
| `cej-z-neumatica.png` | Zona neumática completa | agrupación de los anteriores |

## Pendientes de pulido (formas)

1. `simuBlock.shapes()`: cilindro, dos reguladores `10%`, válvula 5/2 con
   bobinas, tuberías, triángulos — todo en unidades relativas a (267,54),
   anclado con `anchor: 'origin'`.
2. Rótulo `Simu` fuera del marco a la izquierda (hoy centrado en el def).
3. Colores: neumática en azul y `-S3` en rojo — requiere extender `Shape`
   con campo de color (hoy sólo `fill/thin/dashed/lamp/blade`).
4. Tests RED→GREEN en `app/test/symbol-anchors.test.ts` y verificación con
   `overlay-diff.ts` antes de declarar fidelidad.
