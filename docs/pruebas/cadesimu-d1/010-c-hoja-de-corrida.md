# Hoja de corrida 010-C — validación D1 en Windows

Checklist autosuficiente para ejecutar el gate D1 en la máquina Windows con CADe_SIMU, sin tener que leer el plan completo. Procede de `plans/010-coordinate-open-document-simulation.md` (secciones «Closure handoff», 010-C y «Windows D1 run sheet»). El índice de evidencia sigue siendo [`README.md`](README.md): allá se anotan los resultados.

**Este gate bloquea sólo «Simular todos los documentos» (010-D).** Las pestañas, la navegación de hojas, el guardado por documento y la simulación del documento activo ya están implementados y no dependen de esto.

## Antes de empezar

- CADe_SIMU V4 sobre Windows, trabajando **sobre copias** de los fixtures de [`README.md`](README.md): `D0-control.cad`, `D0-control-renombrado.cad`, `D1-A.cad`, `D1-B.cad`, `D1-B-renombrado.cad`, `D1-B-control-local.cad`.
- Anotar por cada corrida: versión exacta de CADe, nombres y hashes de los archivos, documento activo, modo (activo / todos), estado de la alimentación, estado de Run en cada dibujo y el nombre del archivo de evidencia.
- Repetir cualquier resultado que se vaya a usar como regla. Una sola observación no alcanza.

## Corridas requeridas

| Corrida | Preparación | Pasa si |
|---|---|---|
| **Controles locales** | D0 igual y renombrado, por separado, con alimentación verificada (`F0` y `Q1` cerrados donde existan). Después `D1-B-control-local.cad` solo, accionando la bobina local de B. | D0 igual enciende el piloto al pasar a ON; el renombrado lo deja apagado. En B, la bobina local cierra su contacto y enciende el piloto. D0 enclava: reiniciar entre corridas y **no** exigir que el piloto se apague al abrir `S_TEST`. |
| **A/B aislados, ambos modos** | Abrir **sólo** `D1-A.cad` y `D1-B.cad`, con foco en A. Correr en modo activo, detener, y después en modo todos. `Q1` cerrado en cada dibujo que lo tenga. Capturar OFF → ON → OFF incluyendo la bobina de A y el contacto/piloto de B. Repetir «todos» reemplazando B por `D1-B-renombrado.cad`. | El modo activo corre sólo A; «todos» corre ambos; un único Stop termina los dos. Con la bobina de A visiblemente energizada, el contacto/piloto de B **no** la siguen, ni siquiera con rótulo coincidente. |
| **Acciones directas** | Par aislado aparte, con un `S_TEST` y un `Q1` representativos en **ambos** archivos. Si hacen falta copias nuevas, listarlas con sus hashes. Accionar cada mando en modo todos. | Ambos controles compatibles con el mismo rótulo literal siguen la acción manual. Esto es separado de la prueba bobina/contacto: una salida de contacto o lámpara no es una acción de operador. |

## Cómo se registra

- Añadir a [`README.md`](README.md) las capturas y resultados con nombre, igual que las filas existentes.
- Nombrar las capturas por caso y paso: por ejemplo `010C-local-B-01.png`, `010C-AB-activo-ON.png`, `010C-AB-todos-OFF.png`, `010C-directa-S-test-ON.png`.
- Marcar cada fila como ejecutada sólo cuando el caso **discrimine**: el positivo enciende, el negativo no, el aislado no se acopla.

## Lo que invalida una corrida

- La bobina de A recortada o fuera de cuadro.
- Un archivo de control abierto de más (el caso histórico de D0 abierto por error en la corrida D1).
- Un `F0` abierto donde el caso lo requiere cerrado.
- Presentar un test omitido por defecto como si hubiera pasado.

Si las observaciones contradicen la tabla de decisión del plan, o un control no logra discriminar, **010-D se detiene** y se revisa la política de compatibilidad. No se convierten H1/H2 ni los resultados pendientes en expectativas del producto.

## Qué queda habilitado al aprobar

Con las tres corridas aprobadas y revisadas, 010-D puede implementarse: coordinador todo-o-nada sobre sesiones independientes por archivo, membresía de la corrida congelada al arrancar, un Stop para el conjunto, fallos por documento y —sólo si las acciones directas discriminaron— una asignación de estado por designador literal compatible. Los circuitos **no** se conectan eléctricamente entre archivos: los resultados del solver siguen siendo de cada documento.
