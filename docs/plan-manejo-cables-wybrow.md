# Plan de implementación: manejo de cables al mover componentes

Agregar en **Ver → Configuración → Manejo de cables** dos modos excluyentes: **Actual** (predeterminado) y **Ortogonal (Wybrow)**. El nuevo modo permite cambiar la geometría, no la conectividad. No modificar el archivo de ejemplo para que pase la prueba.

## 1. Fijar el caso de aceptación antes de implementar

- Cargar `app/test/fixtures/motor_con_inversion_giro.cad`. Identificar el contactor K2M por tipo 2001 y registro 55; no confundirlo con su bobina ni sus auxiliares.
- Capturar el resultado del modo actual al desplazarlo 12 unidades a la derecha. Conservar esa prueba de compatibilidad, sin dar por probado un cortocircuito eléctrico solo por observar una superposición.
- Escribir la prueba inicialmente fallida para el modo nuevo: el desplazamiento debe aceptarse, los seis bornes deben conservar sus conexiones y los tramos deben conservar sus carriles escalonados sin superposición entre redes. No alcanza con rechazar todo movimiento.

## 2. Separar preferencia y estrategia

- Localizar la configuración real de Ver y reutilizar su mecanismo de preferencias. Mostrar la elección activa, permitir el cambio por teclado y restaurarla al reabrir. Si el valor falta o es desconocido, usar Actual. No guardar la preferencia dentro del circuito.
- Partir de `moveDelta` en `app/src/editor/state.ts`. Mantener intacta la ruta Actual. La nueva estrategia recibe el circuito original, la selección y el desplazamiento; devuelve una propuesta completa o un rechazo con motivo. Cambiar de modo no modifica ni recablea el documento abierto.
- Aplicar la estrategia a la previsualización y la confirmación de traslados de componentes. Verificar también los movimientos por teclado si existen. No cambiar el dibujo manual de cables, el giro ni el espejo. En selecciones mixtas, respetar la traslación de los cables seleccionados explícitamente.

## 3. Implementar el enrutado ortogonal incremental

Antes de escribir otro buscador, evaluar `app/src/editor/wiring/router.ts`: identificar qué primitivas se pueden reutilizar, qué etapas de Wybrow faltan y cómo aislar el comportamiento existente del dibujo manual.

1. Al iniciar el gesto, registrar los bornes por identidad estable (componente y terminal), las redes, las derivaciones y los recorridos afectados. Mantener fijos los anclajes externos. Revisar también los cables que el componente o las nuevas rutas puedan invadir.
2. Intentar primero una deformación local: trasladar el tramo de salida de cada borne hasta el primer codo móvil y estirar el siguiente tramo. En K2M esto conserva los tres carriles superiores y los tres inferiores. No arrastrar una derivación compartida como si fuera un codo libre.
3. Si esa propuesta no es válida, aplicar el algoritmo de [Wybrow, Marriott y Stuckey](https://people.eng.unimelb.edu.au/pstuckey/papers/gd09.pdf): construir un **grafo de visibilidad ortogonal** entre puertos y obstáculos, buscar con **A\*** considerando longitud y giros, y **ordenar y separar** los tramos paralelos antes de validar. Preferir el trazado previo en empates. Un A* genérico sobre cuadrícula no equivale por sí solo a este algoritmo.
4. Adaptar las rutas a la rejilla y a las reglas de unión del editor. Prohibir tramos compartidos por redes distintas y contactos accidentales con bornes o derivaciones. Un cruce perpendicular solo es admisible si el modelo eléctrico lo interpreta como cruce sin unión. No redibujar el resto del esquema.

## 4. Confirmar sin cambiar el circuito eléctrico

- Reconstruir la conectividad del candidato con las mismas reglas que usa el simulador. Comparar los grupos de **identidades de bornes** antes y después, incluidos los aislados; no comparar números de red, coordenadas ni solo la cantidad de redes. Preservar también las derivaciones y los extremos libres externos al movimiento.
- Confirmar exactamente la propuesta mostrada, como una sola operación deshacible. Si no hay ruta válida, indicar el conflicto y dejar documento e historial intactos. Nunca recurrir silenciosamente al modo Actual.
- Evitar reconstruir todo el circuito en cada evento del puntero: reutilizar los datos del inicio del gesto, actualizar la zona afectada y ejecutar la comprobación definitiva antes de confirmar.

## 5. Evidencia que debe entregar el agente

- **Regresión K2M:** geometría y conectividad antes/después de +12; conservar ambas tras guardar y reabrir. Deshacer restaura el original y rehacer reproduce el resultado.
- **Casos de borde:** movimiento vertical y diagonal, selección múltiple, derivación fija, cruce sin unión, obstáculo con desvío posible y destino sin solución. El caso con obstáculo debe ejercitar el enrutador Wybrow, no solo la deformación local.
- **Interfaz y compatibilidad:** probar selección y persistencia del modo desde Ver → Configuración; verificar que Actual sigue produciendo la geometría de referencia y que la previsualización coincide con el resultado confirmado.
- **Rendimiento:** medir el arrastre en el ejemplo y en un esquema grande, informando latencia de previsualización y confirmación por separado. Entregar pruebas ejecutadas, resultados y limitaciones. No declarar resuelto el problema solo con una captura de pantalla.
