# macOS desktop preview

This standalone Tauri v2 shell embeds the existing production React/SVG editor. It keeps the TypeScript simulator and does not start a development server. It does not add native file commands or plugins. The main window [disables Tauri’s native drop handler](https://v2.tauri.app/reference/config/#dragdropenabled) so the editor can receive the WebView’s HTML file-drop events.

## Build and open

Use an Apple Silicon Mac with Node 24.22.1 or later, pnpm 12.15.0, a native Rust toolchain, and Apple's Xcode command-line tools. From the repository root:

```sh
pnpm install --frozen-lockfile
cd app
pnpm dlx @tauri-apps/cli@2.13.0 build --bundles app --ci --no-sign --no-binary-patching -- --locked
bundle="${CARGO_TARGET_DIR:-src-tauri/target}/release/bundle/macos/cadeMixo.app"
codesign --force --sign - "$bundle"
open "$bundle"
```

The CLI runs the existing `pnpm run build` automatically. The `codesign` command applies an ad-hoc signature to the generated bundle for local Apple Silicon testing. It uses no certificate and does not notarize the app; do not distribute this bundle as a release.

After the build, verify the embedded editor without launching a browser:

```sh
cargo test --locked --manifest-path src-tauri/Cargo.toml --features custom-protocol
```

## Smoke test

1. With no Vite server running, open the `.app` and confirm the editor and its bundled sample render.
2. Start and stop simulation using the bundled sample. The editor must still use the TypeScript engine.
3. Quit any earlier preview and launch the new `.app`. Drag `app/test/fixtures/marcha_motor.cad` from Finder onto the editor canvas. Confirm it opens as a document tab and does not replace the editor window. Check **Archivo → Abrir…** still opens the same fixture.
4. For the next cut, use a throwaway `.cad` to prove open, simulate, Save As, and reopen through a narrow native file adapter. The bundle build and asset test do not verify that workflow.

Windows installers, Finder file associations, the Rust engine, and production signing are outside this preview.
