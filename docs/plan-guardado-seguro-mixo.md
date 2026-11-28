# Plan de implementación: guardado seguro de proyectos .mixo

**Estado:** propuesta para implementar por fases. **Primera entrega:** proteger los archivos v1 actuales, sin esperar a Rust ni cambiar su formato. La referencia es el [análisis del informe de CADe_SIMU](reportes/analisis-informe-cade-simu-v4-ampliado.md): la pérdida al guardar archivos grandes es un riesgo que debemos probar, no un fallo reproducido en cadeMixo.

## Garantía buscada

Si se interrumpe un guardado, debe poder recuperarse la última revisión completa confirmada o la nueva revisión completa. Nunca presentar un archivo parcial como válido, ni una descarga iniciada como escritura verificada. Esta garantía aplica dentro de las capacidades del almacenamiento disponible; no cubre la pérdida simultánea del archivo y de todas sus copias.

## Punto de partida

- [Formato v1](../app/src/format/mixo.ts): contiene manifiesto, dibujo CADe y atajos. Las longitudes detectan truncamientos, pero no alteraciones que conserven la longitud.
- [Flujo de apertura y guardado](../app/src/ui/App.tsx): revisar `openLoaded`, `saveDocument`, `writeDocument` y el camino alternativo de descarga. Hoy se comprueba `roundTrips` sobre el dibujo; si `parseSidecar` rechaza los atajos al abrir, se usan bindings vacíos. Al concluir la escritura se compara el texto del dibujo, no toda la revisión del proyecto.
- [Pruebas existentes](../app/test/mixo.test.ts): ampliarlas sin romper la lectura de archivos v1 ni la exportación de un dibujo CADe independiente. No rediseñar el solver ni el modelo eléctrico como parte de este trabajo.

## Fase 1 — Cerrar las pérdidas silenciosas en v1

1. Añadir primero una prueba con un dibujo válido y una sección de atajos inválida que conserve la longitud esperada. La apertura normal debe rechazar el proyecto sin reemplazar el documento actual. Ofrecer recuperar el dibujo **como copia**, sin reutilizar el destino original; nunca sustituir silenciosamente los atajos por un conjunto vacío.
2. Capturar una revisión inmutable con identidad del documento, dibujo, atajos y metadatos persistentes. Codificarla a los bytes que realmente se van a escribir, volver a leer esos bytes y comparar el contenido con la revisión de entrada. Incluir caracteres fuera de ASCII para detectar conversiones con pérdida.
3. Distinguir cancelación, fallo, descarga iniciada y escritura confirmada. Solo limpiar los cambios pendientes de la revisión confirmada. Si el usuario edita los atajos mientras se guarda, cambia de documento o dispara dos guardados seguidos, una finalización anterior no debe marcar como guardado el documento equivocado ni sobrescribir una revisión posterior.

## Fase 2 — Publicar y recuperar sin destruir la copia buena

Separar tres responsabilidades: **códec** (revisión ↔ bytes), **coordinador** (validación, revisiones y orden de guardado) y **adaptador de almacenamiento** (escritura y confirmación). La interfaz debe comunicar qué garantías ofrece cada destino.

| Destino | Protocolo propuesto |
|---|---|
| Navegador con acceso al archivo | Antes de reemplazarlo, conservar una generación previa verificada. Validar la candidata, escribir mediante el flujo del navegador, esperar el cierre y comprobar el resultado por relectura si el destino lo permite. Un fallo de cierre o verificación no es éxito. |
| Navegador con descarga | Validar los bytes antes de descargar e informar «descarga iniciada». No asumir que terminó ni descartar la única copia recuperable. |
| Escritorio Rust, cuando exista | Escribir un temporal en el mismo directorio, vaciar búferes, sincronizar, reabrir y validar. Reemplazar el destino con la operación apropiada del sistema y sincronizar el directorio donde corresponda. No borrar el original como paso previo. Probar por separado cada plataforma soportada. |

La recuperación debe ser independiente del archivo candidato. Identificar cada copia por proyecto y revisión, conservar al menos la última generación buena y rotarla solo después de verificar su sucesora. Si no hay espacio o permiso para preservar el original, no sobrescribirlo: ofrecer guardar como archivo nuevo. Al reabrir, mostrar qué versión se puede recuperar y no reparar sobre el original sin intervención del usuario.

## Fase 3 — Especificar v2 antes de portar a Rust

Definir un contrato de bytes independiente del lenguaje: cabecera y versión, orden de secciones, longitudes en **bytes**, codificación explícita y suma de verificación por sección (propuesta: SHA-256). Especificar exactamente qué bytes se verifican y cómo se valida el manifiesto. Preservar los bytes del dibujo CADe, incluidos registros no interpretados; usar UTF-8 para metadatos. Definir límites de tamaño, tratamiento de secciones desconocidas y errores de lectura antes de reservar memoria.

Seguir leyendo v1; abrirlo no debe migrarlo ni modificarlo. Ofrecer la primera conversión como copia. Mantener archivos de referencia independientes con contenido esperado: el futuro lector Rust deberá abrir los emitidos por TypeScript y viceversa. Una suma correcta prueba integridad de bytes, no que el editor haya incluido todos los componentes.

## Pruebas de salida

| Escenario | Condición de aceptación |
|---|---|
| Proyecto grande real y proyecto sintético creciente | Comparar tras la reapertura símbolos, conexiones, atajos y registros no interpretados contra la entrada, no solo el número de elementos. Registrar tamaño, tiempo y pico de memoria; definir el tamaño soportado a partir de mediciones. Si se alcanza un límite, fallar antes de tocar el destino. |
| Truncamiento, longitud inválida o alteración de un byte del mismo tamaño | No abrir silenciosamente un proyecto dañado. En v2, identificar la sección que no verifica; en v1, documentar las alteraciones que el formato no puede detectar. |
| Disco lleno, permiso revocado, cancelación o cierre inesperado | Inyectar el fallo antes, durante y después de escribir, cerrar y reemplazar. Reiniciar y abrir el resultado: debe quedar una revisión completa identificable, nunca una mezcla. |
| Edición durante la escritura, guardados solapados o cambio de documento | Verificar tanto el contenido final como el indicador de cambios pendientes. Una revisión antigua no gana por terminar más tarde. |
| Compatibilidad | Ejecutar los mismos archivos de referencia válidos e inválidos en TypeScript y Rust cuando ambos existan; no retirar el lector v1. |

**Entrega del agente:** empezar por la fase 1 con una prueba de regresión que falle antes de la corrección. Informar qué escenarios se ejecutaron en navegador o disco real y cuáles solo con fallos simulados. No declarar resistencia a cortes de energía basándose únicamente en pruebas simuladas.
