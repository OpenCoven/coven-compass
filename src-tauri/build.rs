fn main() {
    // Declaring the command here makes the runtime require a capability for it
    // (capabilities/main.json grants it to the main window and grants nothing else).
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["coven_snapshot"])),
    )
    .expect("failed to run tauri-build");
}
