# Plan 013 — Animaciones y efectos para el theme Neon

## Estado

- Propuesto
- Alcance: capa visual de la aplicación
- Repositorio: `fitoji/cademixo`
- No modifica el parser, el modelo eléctrico, el solver ni el formato de archivos

## Contexto

Cademixo ya cuenta con un modo `neon` en `app/src/index.css`, además de:

- paleta OKLCH;
- tipografías Outfit y Fira Code;
- variable `--neon-glow`;
- dock radial en el lienzo;
- colores de fase para Neon y Clara;
- focus rings y adaptación para dispositivos táctiles;
- soporte inicial para `prefers-reduced-motion`.

El theme todavía es principalmente estático. Este plan incorpora movimiento y efectos de iluminación sin sacrificar la legibilidad del esquema eléctrico ni el rendimiento del editor.

## Objetivos

1. Convertir Neon en un sistema visual coherente de iluminación y movimiento.
2. Añadir feedback claro para hover, focus, selección, simulación y estados activos.
3. Mantener intacta la semántica visual de cables, símbolos y fases.
4. Respetar accesibilidad, reduced motion y forced colors.
5. Evitar animaciones costosas sobre el lienzo y los SVG del circuito.

## No objetivos

- Rediseñar los cuatro estilos existentes.
- Cambiar el motor de simulación o el modelo de cables.
- Animar todos los símbolos del circuito.
- Añadir partículas o canvas WebGL antes de validar que los efectos CSS no sean suficientes.
- Cambiar la persistencia de preferencias visuales salvo que sea necesario para una intensidad neon configurable.

## Archivos principales

| Archivo | Responsabilidad |
|---|---|
| `app/src/index.css` | tokens, keyframes, efectos globales y media queries |
| `app/src/ui/App.tsx` | selección del estilo, estados globales y composición del chrome |
| `app/src/ui/Canvas.tsx` | dock radial, lienzo y feedback visual del circuito |
| `app/src/ui/Palette.tsx` | búsqueda, grupos y selección de componentes |
| `app/src/ui/Inspector.tsx` | panel de propiedades y estados de selección |
| `app/src/ui/DocumentTabs.tsx` | documentos abiertos y pestaña activa |
| `app/src/ui/ComponentInsertionBar.tsx` | barra flotante y estados de aparición/focus |
| `app/src/ui/SettingsDrawer.tsx` | configuración y posible preview de intensidad |
| `app/src/ui/settings.ts` | preferencias persistidas, solo si se añade intensidad configurable |

## Principios visuales

- El brillo debe indicar estado, no decorar cada píxel.
- Las superficies permanecen oscuras y estables; el neon aparece en bordes, focus y elementos activos.
- Los efectos ambientales son lentos y de baja amplitud.
- Los efectos de interacción son breves y responden inmediatamente.
- La información eléctrica mantiene prioridad sobre el chrome.
- Un circuito grande debe seguir siendo legible con Neon activado.

## Tokens propuestos

Añadir a `:root.neon`:

```css
--neon-cyan: #00e9fc;
--neon-magenta: #ff10d7;
--neon-yellow: #fadf27;

--neon-glow-sm: 0 0 8px color-mix(in oklab, var(--primary) 55%, transparent);
--neon-glow-md: 0 0 18px color-mix(in oklab, var(--primary) 60%, transparent);
--neon-glow-lg: 0 0 32px color-mix(in oklab, var(--primary) 42%, transparent);

--neon-duration-fast: 160ms;
--neon-duration-normal: 280ms;
--neon-duration-slow: 2.4s;
```

Los tokens deben reutilizar `--primary`, `--ring`, `--border` y `--card` cuando sea posible.

## Fases de implementación

### Fase 1 — Primitivas de movimiento

Crear en `app/src/index.css`:

- `neon-pulse`: variación suave del glow.
- `neon-sweep`: barrido horizontal para botones y tabs.
- `neon-border-flow`: gradiente animado en elementos destacados.
- `neon-ambient`: desplazamiento lento de halos ambientales.
- `neon-state-flash`: feedback breve al cambiar un estado.
- `neon-scanline`: opcional, solo si no perjudica la lectura del lienzo.

Reglas:

- Preferir `transform`, `opacity` y pseudo-elementos.
- No animar `width`, `height`, `top`, `left` ni layouts completos.
- Mantener la cantidad de elementos animados limitada.
- Colocar todos los selectores bajo `:root.neon` o un atributo específico de chrome neon.

### Fase 2 — Chrome de la aplicación

Aplicar progresivamente:

1. Botones primarios: glow en hover, sweep y active breve.
2. Focus rings: halo más visible, sin reemplazar el outline.
3. Document tabs: línea luminosa en la pestaña activa.
4. Palette: borde y fondo sutil en hover/focus.
5. Inspector: entrada corta con fade/translate.
6. Dialogs: borde luminoso tenue y apertura breve.
7. ComponentInsertionBar: aparición con glow y feedback de focus.
8. Dock radial: pulso del botón central y halo del botón activo.

No introducir movimiento continuo en paneles que el usuario consulta durante mucho tiempo.

### Fase 3 — Canvas y simulación

Aplicar efectos al canvas con mucha moderación:

- halo ambiental estático o casi estático alrededor del dock;
- resaltado de selección con glow controlado;
- anillo breve en componentes seleccionados;
- feedback puntual al iniciar, detener o reiniciar la simulación;
- overlay de flujo únicamente para cables con tensión, si la representación actual lo permite;
- mantener el cable base y sus colores semánticos sin alterarlos.

La animación de corriente deberá implementarse como overlay SVG o `stroke-dashoffset`, nunca duplicando o reemplazando la geometría persistida del cable.

### Fase 4 — Intensidad y preferencias

Evaluar una preferencia de intensidad:

- `Neon`: efectos completos;
- `Neon suave`: mismos colores, menor glow y sin efectos ambientales continuos;
- `Neon reducido`: solo estados, focus y selección.

Si se añade, persistirla junto a las preferencias existentes en `app/src/ui/settings.ts`. No crear una preferencia nueva si basta con `prefers-reduced-motion`.

### Fase 5 — Accesibilidad y rendimiento

Verificar:

- `:root.neon` con `prefers-reduced-motion: reduce`;
- navegación completa por teclado;
- focus visible en todos los controles;
- contraste de textos y controles;
- `forced-colors: active`;
- touch targets de al menos 44px donde corresponda;
- ausencia de flashes repetitivos;
- rendimiento con documentos grandes y zoom/pan.

Con reduced motion:

- desactivar pulsos, flicker, sweep y desplazamientos ambientales;
- conservar cambios de color, borde y focus;
- mantener las transiciones solo si son instantáneas y no generan movimiento perceptible.

## Criterios de aceptación

- [ ] Neon conserva el comportamiento actual de selección de estilo.
- [ ] La paleta, el inspector, los tabs, el dock y la barra de inserción tienen estados neon consistentes.
- [ ] Los efectos no cambian la semántica de cables, símbolos ni fases.
- [ ] No hay animación continua intensa en cada componente del circuito.
- [ ] `prefers-reduced-motion` elimina los movimientos no esenciales.
- [ ] `forced-colors` mantiene focus y selección visibles.
- [ ] El build de producción finaliza correctamente.
- [ ] La suite existente de tests y E2E no introduce regresiones.
- [ ] Un circuito grande sigue siendo legible y usable con Neon activado.

## Validación

Ejecutar desde la raíz:

```bash
pnpm build
pnpm test
pnpm test:e2e
```

Validar manualmente:

- Neon en ventana grande y pequeña.
- Dock radial en mouse y touch.
- Palette, inspector y dialogs abiertos al mismo tiempo.
- Selección y movimiento de componentes.
- Simulación activa, parada y fallo.
- Documentos con muchos cables y símbolos.
- `prefers-reduced-motion`.
- `forced-colors`.

## Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| Exceso de glow reduce la legibilidad | limitar el glow a estados activos y usar niveles de intensidad |
| Blur y sombras degradan el rendimiento | preferir bordes, pseudo-elementos, opacity y transform |
| El movimiento distrae del circuito | mantener el canvas estable y animar solo feedback puntual |
| El color pierde significado eléctrico | no reutilizar los colores de fase para chrome |
| Estados accesibles poco visibles | conservar outline, contraste y reglas de forced colors |
| Cambios dispersos entre componentes | centralizar tokens y keyframes en `index.css` |

## Orden recomendado

1. Tokens y keyframes.
2. Botones, focus rings y tabs.
3. Dock radial y barra de inserción.
4. Palette, inspector y dialogs.
5. Feedback de selección y simulación.
6. Overlay opcional para cables energizados.
7. Reduced motion, forced colors y rendimiento.
8. Tests E2E y revisión visual final.

## Resultado esperado

El theme Neon debe sentirse vivo y tecnológico en el chrome de Cademixo, pero el esquema eléctrico debe seguir siendo el elemento principal: claro, preciso y estable.
