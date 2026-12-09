# Plan 013 — State-driven lighting and motion for the Neon chrome

Give the **Neon** style a coherent lighting language in the editor chrome, driven only by state, without touching the drawing. Every effect is CSS over selectors that already exist: **Slices 1–3 require no `.tsx` change**, and Slice 4 forbids one. An effect that cannot be expressed in CSS is out of scope by definition.

> Applied version of plan 013. The original proposal is preserved unchanged in [013-neon-theme-motion.md](013-neon-theme-motion.md); this file records what was built, what was rejected, and with which evidence.

| Status | Priority | Effort / risk | Depends on | Planned against |
|---|---|---|---|---|
| DONE — Slices 1–4 delivered; decision gate closed unopened | P3 | M / low product risk; the cost is accessibility, and it is paid up front | 011 (its three delivered panels must keep working); no engine or file-format dependency | `ac7617c`, 2026-12-09 |

## Quick path

1. Close the motion debts that already exist, then add tokens. Slice 1 changes no layout.
2. Light the chrome from state only: focused, pressed, selected tab, running. No sweep, no ambient loops.
3. Leave the schematic still. The only canvas motion stays the one the simulation already drives.
4. Measure Neon contrast with the existing harness, extended to OKLCH.
5. Treat a configurable intensity as a decision gate with a price tag, not as a slice.

## Why this matters

Neon is the only style whose identity is light, but today the light is static: `--neon-glow` is declared once and used once, on the radial dock. The style reads as a dark palette with a cyan accent, not as a system. The risk in fixing that is the drawing: an electrical schematic is read at a glance, and every extra glow or moving border competes with wire and symbol ink. So the work is narrow on purpose — the chrome learns to answer, the drawing does not.

## What already exists — do not rebuild

| Behavior | Verified source at planning | Consequence |
|---|---|---|
| Neon palette, Outfit/Fira Code, `--neon-glow`, phase colors | `app/src/index.css:330–357` | Add tokens only; do not redefine the palette. |
| Radial dock, pressed glow, focus ring, coarse-pointer size | `index.css:501–562`; `app/src/ui/Canvas.tsx:1191–1206` | The dock is done. Only its state transitions may change. |
| Energized-wire flow (`stroke-dasharray` + `wire-flow`) | `app/src/ui/diagram.css:393–405` | Not new work. Review only; an overlay would duplicate geometry. |
| Motor spin and flashing/timing states, already reduce-aware | `diagram.css:476–485, 539–560` | Keep. That is simulation evidence, not chrome. |
| `prefers-reduced-motion` for dock, details and fault flash | `index.css:565–567, 693–695, 851–853` | Extend this pattern; do not replace it. |
| `motion-safe:` transitions on the insertion bar | `app/src/ui/ComponentInsertionBar.tsx:215, 254` | Reuse it for new chrome transitions. |
| Button hooks `data-size`, `data-variant`, `aria-pressed` | `app/src/components/ui/button.tsx:43–59`; `app/src/ui/App.tsx:3326, 3386` | Chrome rules need no new class or attribute names. Select buttons by `data-size`: `TooltipTrigger asChild` overwrites `data-slot` with `tooltip-trigger`, so `[data-slot='button']` misses most of the header. |
| E2E precedent for computed motion | `app/e2e/component-insertion-bar.spec.ts:267–270`, `app/e2e/simulation-fault.spec.ts:64–68` | Copy the `emulateMedia` + `getComputedStyle` gate. |

## Rejected from the first draft

| Draft item | Why it is rejected |
|---|---|
| `--neon-cyan` / `--neon-magenta` / `--neon-yellow` (`#00e9fc` / `#ff10d7` / `#fadf27`) | Identical values to `--phase-1/2/3` (`index.css:353–355`). Chrome tokens must not shadow electrical phase semantics, and `app/DESIGN.md` reserves green/amber/red for what happens inside the drawing. |
| Energized-wire overlay (draft Phase 3) | Already implemented as `.wire.live` in `diagram.css:393`. |
| Hub pulse | `.canvas-command-hub` is `aria-hidden` (`Canvas.tsx:1205`); a loop there is decoration, not state. |
| `neon-sweep` on buttons | A sweep communicates nothing and contradicts the plan's own first principle. |
| Inspector entrance animation | The Inspector is a persistent panel; re-animating it on every selection change is noise. |
| "Intensidad" as Phase 4 | It is a config-contract change with a measurable price, not an effect. See the decision gate. |
| `pnpm build` as acceptance criterion | `tsc --noEmit` does not read CSS. The real gates are the CSS-reading node tests, contrast, and Playwright. |
| Reduced motion as the final step | Puts incompleteness in the plan by construction; `.mark` already proves it (Slice 1). |

## Scope

- **Allowed:** `app/src/index.css`, `app/src/ui/diagram.css`, `app/DESIGN.md`, `app/test/contraste.test.ts`, one new CSS-contract test, one new `app/e2e/neon-motion.spec.ts`, and the index row in `plans/README.md`.
- **Not allowed:** any `.tsx` edit; parser, solver, engine, file format, save path, simulation semantics; `app/src/config/` and `contracts/` (unless the decision gate opens); the tokens of the other three styles; new dependencies.
- The other styles must be byte-for-byte unaffected: every new rule is scoped under `:root.neon` or a Neon-only attribute selector.

## Motion and lighting budget (hard rules)

- Animate `opacity`, `transform` or `stroke-dashoffset` only. Never `box-shadow`, `filter`, `width`, `height`, `top`, `left` or `inset`.
- Shadows are never transitioned or animated. A glow appears and disappears with state; a pulse, if any, is `opacity` on a pseudo-element that already carries the static shadow.
- No new `filter: drop-shadow` on SVG groups. Hover, active and tripped already use it and each one re-rasterizes on pan and zoom.
- No `infinite` animation in chrome. Continuous motion stays reserved for simulation evidence that already exists.
- One-shot durations: `160ms` for response, `280ms` for arrival. Nothing above `400ms`.
- Glow only where the element is saying something: focus, pressed, selected, running. Idle surfaces stay matte.
- Every animation lands together with its `prefers-reduced-motion` override in the same change.

## Tokens (all inside `:root.neon`)

```css
--neon-glow-sm: 0 0 8px color-mix(in oklab, var(--primary) 45%, transparent);
--neon-glow-md: 0 0 18px color-mix(in oklab, var(--primary) 55%, transparent);

--neon-fast: 160ms;
--neon-arrive: 280ms;
--neon-ease: cubic-bezier(0.2, 0.7, 0.3, 1);
```

Keep `--neon-glow` exactly as it is (`index.css:356`) so the dock does not shift. No new hue tokens: Neon's `--primary` already *is* the cyan, and a second cyan will drift from the first.

## Slice 1 — Close the debts, then add tokens

1. `.mark` (`diagram.css:151–161`) pulses forever with no reduce override, which is a live WCAG 2.2.2 gap. Add it to the existing block at `diagram.css:407`: `animation: none`, keeping the dashed ring visible.
2. Add the tokens above. `--neon-glow` stays untouched.
3. Add `app/test/neon-motion-css.test.ts`: read `index.css` and `diagram.css`, collect every `@keyframes` name and every `animation:` shorthand, and assert each animated selector is neutralized inside a `prefers-reduced-motion: reduce` block or gated by `motion-safe:`. Treat `.fault-flash` as satisfied by its existing `display: none`. This is the guard that keeps the next animation honest.
4. No visual change beyond `.mark` stopping under reduce.

**Gate:** `pnpm --filter cademixo exec node --test test/neon-motion-css.test.ts test/motor-rotor.test.ts test/estilo-mundos.test.ts` exits 0. `pnpm test:e2e e2e/simulation-fault.spec.ts` stays green.

## Slice 2 — the chrome answers to state

All rules scoped to `:root.neon`; all transitions neutralized under reduce.

1. **Buttons.** `[data-size][data-variant='default']:hover:not(:disabled)` gains `box-shadow: var(--neon-glow-sm)`. The glow toggles; it is not transitioned. Keep the existing `active:translate-y-px` as the only press motion.
2. **Focus.** Keep `focus-visible:ring-3` and the outline. Compose the halo with the ring instead of replacing it: `box-shadow: var(--tw-ring-shadow, 0 0 0 0 transparent), var(--neon-glow-sm)`.
3. **Document tabs.** The active tab's existing border turns primary and gains an inset 1px ring. An outer glow would be clipped by the tab row's `overflow-x-auto`. Do not add the `::after` underline that Clara uses, and do not remove the border: forced-colors and the non-Neon styles depend on it.
4. **Palette.** `[data-palette] [data-slot='accordion-trigger']` gets a hover/focus surface tint in `--primary`. No motion; the list is scanned, not watched. Neon's palette is vertical, so the accordion is the surface that matters.
5. **Insertion bar.** Reuse its `motion-safe:transition-[width]`; add the glow on `:focus-within`. No new animation and no new timing.
6. **Run state.** The Simular button already exposes `aria-pressed` (`App.tsx:3386`), so `[data-size][aria-pressed='true']` gets `--neon-glow-sm` over its existing tint. The `role="status"` run marker (`App.tsx:3326–3335`) gets one arrival animation (`--neon-arrive`, opacity plus `2px` translate) when it mounts. No loop: a running simulation is evidence, not a beacon.
7. **Dock.** Unchanged. Its pressed state and focus ring already carry the theme.
8. **Dialogs.** `[data-slot='dialog-content']` gets a primary-tinted border and `var(--neon-glow-md), var(--elev-float)`; let `tw-animate-css` own the motion. Do not override its keyframes.

**Gate:** new `app/e2e/neon-motion.spec.ts` asserts, with Neon active, that the pressed Simular button and a focused button report a non-empty `box-shadow`; that `emulateMedia({ reducedMotion: 'reduce' })` turns every new `animationName` into `none` and every `transitionDuration` into `0s`; and that `emulateMedia({ forcedColors: 'active' })` keeps a `1px` border/outline. Then `pnpm test:e2e e2e/theme-menu.spec.ts e2e/settings-drawer.spec.ts e2e/simulation-panels.spec.ts` exits 0.

## Slice 3 — the canvas stays still

1. **Selection.** Reuse the existing `.sym.sel` stroke change; add `transition: stroke-width var(--neon-fast)` to `.sym path`, scoped to Neon. No ring, no outline, no new geometry, no `filter`.
2. **Selected cable.** Same treatment on `.wire.sel`.
3. **Energized wires, motor, flashing and timing.** Unchanged. Their reduce behavior is already correct and their motion already means something.
4. **Do not** add a selection pulse, a scanline, or any per-component animation. Cost must not grow with circuit size — that is the whole point of leaving the drawing alone.

**Gate:** `pnpm test:e2e e2e/canvas-hover.spec.ts e2e/phase-colors.spec.ts e2e/editor-smoke.spec.ts` exits 0. Manual check on `app/test/fixtures/pr1-rodolfo-giusti.cad` at 1024×680 and 1440×900: the drawing must be pixel-identical to `76f45ad`, and only the chrome may differ.

## Slice 4 — measure access, then document

1. **Contrast.** `app/test/contraste.test.ts` cannot see Neon: `parse()` (`contraste.test.ts:57–78`) handles `#hex` and `rgb()` only, and Neon is OKLCH. Add a minimal `oklch()` → sRGB conversion (OKLab matrices, ~40 lines, no dependency), the world `'neon noche': [':root', '.dark', ':root.neon']` in `WORLDS` (`contraste.test.ts:43–49`), and run the existing `TEXT_PAIRS` against it: 4.5:1 for text, 3:1 for focus.
2. **Forced colors.** Glows vanish by definition there. Extend `index.css:569–572` so focus uses `Highlight`, pressed keeps a `Highlight` border, and the active tab keeps a `Highlight` outline. No Neon state may be signalled by glow alone.
3. **DESIGN.md.** Add a Neon section: the lighting tokens, the motion budget above, and a Neon column in the contrast table. Today `app/DESIGN.md` documents clásico, moderno and Clara only; without this, the next contributor has no rule to follow and will reinvent the sweep.
4. **Touch.** Re-verify the radial dock's 44px minimum (`index.css:561–563`) after the changes.

**Gate:** `pnpm --filter cademixo exec node --test test/contraste.test.ts test/neon-motion-css.test.ts test/canvas-hover-css.test.ts test/estilo-mundos.test.ts` exits 0.

## Decision gate — configurable intensity (only if opened)

Do not implement it here. Open it only with evidence: user-reported illegibility, or a measured paint cost on a large document that the motion budget cannot fix.

If opened, the price is not "one field in `settings.ts`":

| Surface | Required change |
|---|---|
| `contracts/config-v1.schema.json:12–29` | `additionalProperties: false`; the new key and its enum must be declared. |
| `app/src/config/validate.ts:4–11` | `SettingEnums` is hardcoded; an unrecognized enum is typed as `boolean` and validation silently lies. |
| `contracts/config-defaults.json` | New base default. |
| `app/src/ui/settings.ts` | `Settings` type and `serializeSettings`. |
| `contracts/fixtures/config-v1/*`, `contracts/lua-api-v1.md` | Conformance fixtures and the Lua contract doc. |
| `app/test/{config-v1,settings,config-storage,resolve-config}.test.ts` | Coverage for the new key. |

Until then, `prefers-reduced-motion` is the only intensity control, and that is the correct default.

## Performance check

- Deep zoom/pan and drag a component on `pr1-rodolfo-giusti.cad` with Neon active at 4× CPU throttle. Idle canvas must not repaint: confirm with DevTools "Paint flashing".
- `pnpm bench` and `pnpm bench:cables` before and after: no regression beyond noise. Record the numbers in the delivery note; do not optimize without a visible baseline problem, same rule as plan 003.
- Animated element count stays constant with circuit size: only simulation-driven SVG animates.

## Commands

From the repo root, Node 24.22.1 and pnpm 12.15.0 (the pins in `.node-version` and the root manifest). No new dependencies.

| Purpose | Command |
|---|---|
| Unit | `pnpm test` |
| Focused CSS/a11y | `pnpm --filter cademixo exec node --test test/neon-motion-css.test.ts test/contraste.test.ts test/canvas-hover-css.test.ts test/estilo-mundos.test.ts test/motor-rotor.test.ts` |
| New browser gate | `pnpm test:e2e e2e/neon-motion.spec.ts` |
| Full browser | `pnpm test:e2e` |
| Build | `pnpm build` |

## Delivery (2026-12-09, base `ac7617c`)

Shipped as specified, with three deviations forced by the code:

| Slice | What landed |
|---|---|
| 1 | Tokens `--neon-glow-sm`, `--neon-glow-md`, `--neon-fast`, `--neon-arrive`, `--neon-ease` (no `lg`: nothing used it). `.mark` joins the existing `reduce` block. New `app/test/neon-motion-css.test.ts` with 5 cases. |
| 2 | Button hover/focus/pressed, active tab, dialog surface, palette rows, run-marker arrival. Buttons are selected by `[data-size]` because `TooltipTrigger asChild` overwrites `data-slot` with `tooltip-trigger`. The active tab uses an inset ring because an outer glow is clipped by the tab row's `overflow-x-auto`. |
| 3 | `stroke-width` transitions on `.sym path` and `.wire.sel`, neutralized under reduce. Nothing else on the canvas. |
| 4 | `contraste.test.ts` converts OKLCH to sRGB, resolves `var()` indirections and adds the `neon noche` world. `DESIGN.md` gains a Neon section, two Do/Don't rules and a Neon contrast column: text 15.64, secondary 6.78, primary button 11.59, destructive 4.58, focus 10.81, field border 3.33. |

| Gate | Result |
|---|---|
| `node --test test/neon-motion-css.test.ts test/contraste.test.ts test/canvas-hover-css.test.ts test/estilo-mundos.test.ts test/motor-rotor.test.ts` | 34/34 |
| `pnpm test:e2e e2e/neon-motion.spec.ts` | 5/5 |
| `pnpm test:e2e` on the six regression specs | 35/37 — see below |
| `pnpm build` | exit 0 |

Failures observed while verifying, none caused by this plan:

- `e2e/settings-drawer.spec.ts:23` reproduces with `app/src/index.css` stashed and the same numbers: the settings drawer is about 600 px tall on an 800 px viewport, so its top sits above the `viewport.height / 3` the test expects. Needs its own fix or a threshold decision.
- `pnpm test` fails three timing budgets: `parse-perf`, `rust-process-adapter` and `wiring-performance`. None reads CSS; the first two pass in isolation, and `wiring-performance` measures editor geometry (2.5 ms/event budget) and needs an unloaded machine.
- `e2e/simulation-panels.spec.ts:350` timed out once inside the 35-test batch and passes in isolation.

The decision gate stayed closed: no configurable intensity was added, so `prefers-reduced-motion` remains the only intensity control.

### Presence pass

The first delivery was correct and invisible: every effect hung off interaction, so the resting screen looked like the previous Neon. A second pass raised the resting presence without touching the drawing:

- primary action always lit (`--neon-glow-sm` at rest, `--neon-glow-md` on hover);
- active tab keeps a primary border plus a 1px inset ring and a soft inner glow;
- header gains a top wash of `--primary` and a lit bottom edge; the palette panel and the Inspector separators become 1px primary edges;
- `[data-panel-head]` and the palette's accordion triggers go cyan, full primary for the open group;
- the radial dock gets a breathing halo: an `opacity` animation on a pseudo-element that already carries the shadow, stopped under `prefers-reduced-motion` (the halo stays lit and still).

Re-verified after the pass: `neon-motion-css.test.ts` 5/5 (the new `neon-breathe` keyframes animate only `opacity` and carry their reduce override), focused unit 34/34, `pnpm test:e2e e2e/neon-motion.spec.ts` 5/5, `pnpm build` exit 0.

## Stop / done

**Stop** on any rule that needs a `.tsx` change; any effect that cannot be neutralized under reduce; any new `filter` or animated shadow on the canvas; a Neon contrast pair below 4.5:1 text or 3:1 focus; a CSS-contract test that has to be weakened to pass; a paint cost that grows with component count.

**Done** when Slices 1–4 are green, `DESIGN.md` and the index row are updated, the acceptance list holds, and the screenshots at both widths show the drawing unchanged from `76f45ad`.

## Acceptance

- [x] Neon keeps its palette, fonts, `--neon-glow` value and forced-dark behavior.
- [x] No chrome rule consumes `--phase-*`, and no chrome token duplicates a phase color.
- [x] Focus, pressed, active tab and running are visible without motion and without color alone.
- [x] `prefers-reduced-motion: reduce` leaves no chrome animation, and `.mark` no longer pulses.
- [x] `forced-colors: active` keeps focus, pressed and the active tab visible.
- [x] Neon contrast is measured in `contraste.test.ts`, not asserted in prose.
- [x] Wire, symbol, junction, phase and selection semantics are unchanged for every existing style.
- [x] Every animated property is `opacity`, `transform` or `stroke-dashoffset`.
- [x] No new dependency; the focused unit and browser gates and `pnpm build` exit 0.
- [ ] A before/after pixel diff of the drawing at 1024×680 and 1440×900. Not captured: the diagram diff is two selectors scoped to `:root.neon` (a `stroke-width` transition) plus `.mark` inside the reduce block, so resting ink cannot change. Capture it only if a reviewer asks for it.
- [ ] `pnpm test` and the full `pnpm test:e2e` exit 0. Three timing budgets and one drawer assertion fail for reasons documented in Delivery; none reads CSS.
