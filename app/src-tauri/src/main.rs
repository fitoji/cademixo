#![forbid(unsafe_code)]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("failed to run cadeMixo desktop preview");
}

#[cfg(test)]
mod tests {
    #[test]
    fn main_window_leaves_file_drops_to_the_webview() {
        let context: tauri::Context<tauri::Wry> = tauri::generate_context!();
        let main = context
            .config()
            .app
            .windows
            .iter()
            .find(|window| window.label == "main")
            .expect("main preview window");
        assert!(
            !main.drag_drop_enabled,
            "file drops must reach the HTML editor handler"
        );
    }

    #[test]
    fn context_contains_the_production_editor_and_its_entry_module() {
        let context: tauri::Context<tauri::Wry> = tauri::generate_context!();
        let assets = context.assets();
        let index = assets.get(&"index.html".into()).expect("embedded index");
        let index = std::str::from_utf8(index.as_ref()).expect("UTF-8 index");
        assert!(index.contains("id=\"root\""), "existing React mount point");
        let entry = index
            .split_once("src=\"/assets/")
            .and_then(|(_, tail)| tail.split_once('"'))
            .map(|(name, _)| format!("/assets/{name}"))
            .expect("built Vite entry module");
        assert!(entry.ends_with(".js"));
        assert!(assets.get(&entry.into()).is_some(), "embedded entry module");
    }
}
