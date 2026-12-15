# Notas operativas — correr y capturar CADe_SIMU

Lo aprendido ejecutando el gate D1 el 2026-12-09 sobre **CADe_SIMU 1.0.0.1** (Windows, ventana
maximizada 1366×768). Sirve para repetir la corrida sin volver a tropezar con lo mismo.

## Captura y verificación

- Capturar con `PrintWindow` sobre la ventana de CADe: la imagen es válida aunque otra ventana esté al
  frente. Nunca capturar la pantalla completa esperando que CADe sea lo visible.
- **Verificar por píxeles, no por vista.** Para cada estado conviene medir histogramas de dos zonas:
  el rectángulo de la bobina y el círculo del piloto. La inspección visual confundió estados más de una
  vez en sesiones anteriores.
- Semántica de colores observada:
  - cable `#FF0000` = energizado con corriente; `#800000` = vivo sin corriente; `#808080` = sin tensión;
    `#0000FF` = neutro.
  - bobina energizada = **borde rojo** + relleno gris; desenergizada = borde gris + relleno blanco.
  - piloto encendido = **relleno verde**; apagado = blanco (u otro color de reposo según el símbolo).
  - un contacto cerrado se dibuja con el codo recto y rojo; abierto, con la cuchilla diagonal y gris.

## Foco: el problema número uno

- Cualquier clic inyectado se pierde si otra ventana toma el foco entre la verificación y el clic
  (típico: el chat del agente). Verificar el foco **por PID del proceso**, no por handle: el foreground
  puede ser una ventana hija de CADe y la comparación por handle da falso negativo.
- Activar con `SwitchToThisWindow` + `SetForegroundWindow` + `AttachThreadInput` y esperar ~800 ms.
  Esperas de 350 ms pierden carreras.
- Para teclas (Ctrl+O, Ctrl+F6) conviene un helper que reenvíe con `SendKeys` sólo si el foreground
  pertenece a CADe; los diálogos modales son ventanas del mismo proceso.

## Documentos y ventanas

- Los documentos son **ventanas MDI hijo**, no pestañas. `Ctrl+F6` rota al siguiente documento; el
  título del proceso puede tardar en actualizarse, así que confirmar con una captura.
- Se pueden enumerar y cerrar sin clics: buscar el hijo `MDIClient` del frame y mandar `WM_CLOSE`
  (0x0010) a cada ventana de documento. Es la forma fiable de dejar "sólo A y B abiertos".
- Abrir desde el diálogo: doble clic sobre la fila. El botón "Abrir" a veces no responde a un clic
  sintético; el doble clic en la lista sí.
- Reenfocar la ventana principal **cierra los menús desplegables**, así que no se pueden capturar: el
  menú desaparece antes de la foto. Para cambiar de modo de simulación usar los **botones de la barra**
  (monitor = documento activo, puntero+documentos = todos), que sí conservan su estado.
- La barra de herramientas puede tener una o dos filas según el momento; las coordenadas de Play/Stop
  cambian. Confirmar la posición con un zoom de la franja antes de accionar.

## Símbolos y comportamiento

| Tipo | Qué es | Cómo se acciona |
| --- | --- | --- |
| `8008` | interruptor NA mantenido (p. ej. `S_TEST`) | un clic lo deja en ON, otro en OFF |
| `8000` | pulsador momentáneo (p. ej. `S1`, `S2`) | hay que **mantener** el botón ~900 ms; un clic rápido no registra |
| `8001` | paro NC (`S0`), cerrado en reposo | clic lo abre |
| `6002` | fusible/seccionador bipolar (`F0`) | clic sobre una cuchilla |
| `6009` + `8018` | breaker trifásico + auxiliar 95/96/97/98 (`Q1`) | clic sobre una cuchilla del breaker; el auxiliar sigue por nombre |
| `9000` | bobina (contactor/relé) | **no es clickeable**: se energiza por el circuito |
| `7000`, `2006`, `2001` | contactos de relé / auxiliares | siguen a la bobina del mismo designador |
| `9008` | piloto | no clickeable; el relleno indica estado |

- Un clic sobre un elemento en **Edición** lo *selecciona* (recuadro punteado); en **Run** lo *acciona*.
  Es el discriminador más rápido para saber si un documento está simulado.
- Los estados de las llaves se **resetean** al detener y volver a arrancar la simulación. Por eso, entre
  corridas: Stop → Play → cerrar `F0`/`Q1` de nuevo.
- Un circuito con enclave (contacto en paralelo con el selector) sigue energizado al abrir el selector:
  para soltarlo hay que quitar la alimentación (Stop/Play o el paro `S0`).
- La vista (scroll y zoom) es **por documento** y persiste mientras el documento está abierto; al
  reabrir un archivo vuelve arriba. Desplazar con la rueda sobre el lienzo, no con la barra.

## Generar fixtures por reemplazo de bytes

- El `.cad` es texto separado por `*` y `#`; no hay checksum ni longitud de registro. Se puede cambiar
  la longitud de un campo (se probó `8000#S1` → `8008#S_TEST`, 5158 → 5162 bytes) y CADe lo carga bien.
- Regla: localizar la ocurrencia **una sola vez**, reemplazar, y verificar con un dump que el resto del
  archivo no cambió. Registrar el SHA-256 de la copia en el índice de evidencia.
- Nunca sobrescribir el fixture original: trabajar sobre copias y borrarlas al terminar (las de
  `app/test/fixtures` se borran; si un test recorre ese directorio, dejarlas contamina la suite).

## Recuperación y repetición (2026-12-15)

- Las copias `d1run-*.cad` de `app/test/fixtures` son untracked: pueden desaparecer sin dejar rastro
  en git. Las originales canónicas viven en `docs/pruebas/cadesimu-d1/`; copiarlas de ahí y comparar
  los SHA-256 de 16 caracteres con la tabla del README antes de medir. Borrar las copias al terminar.
- Abrir CADe pasando el `.cad` como argumento de línea de comando muestra un diálogo espurio
  «No se puede abrir el archivo» y puede dejar el documento con la vista en blanco (sólo el marco de
  la hoja). Abrir siempre por **Archivo → Abrir…** y doble clic en la fila. Antes de clickear,
  confirmar que haya tinta con un histograma: una captura sin símbolos no es evidencia.
- Repetición del caso renombrado: PID 9968, ventana 1366×768,
  `d1run-D0-control-renombrado.cad`, hash `3A8352E9BF7A4E6F`. Baseline estable: bobina rojo=7,
  piloto verde=0. Con `F0` y `Q1` cerrados, `S_TEST` OFF → ON dio bobina rojo 7→87 y piloto verde
  0→231; al volver a OFF, rojo 7 y verde 0. `-K_OTRO` sigue abierto durante el ON: el piloto cuelga
  del mismo nodo que `S_TEST`, así que lo que discrimina es el **enclave**, no el encendido.
