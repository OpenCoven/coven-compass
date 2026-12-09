mod coven_read;

/// The one command the page may call. It takes no arguments: the page cannot choose a path, a URL
/// or a socket. It returns one read-only snapshot of the owner's local Coven daemon
/// (docs/handoff/17-coven-read-adapter.md).
#[tauri::command]
async fn coven_snapshot() -> serde_json::Value {
    tauri::async_runtime::spawn_blocking(coven_read::snapshot_json)
        .await
        .unwrap_or_else(|_| coven_read::bridge_failure())
}

fn main() {
    // `--coven-snapshot` prints the snapshot the window would receive and exits without opening a
    // window: 0 when the daemon was read, 3 when it was unavailable.
    if std::env::args().nth(1).as_deref() == Some("--coven-snapshot") {
        let snapshot = coven_read::snapshot_json();
        println!("{snapshot}");
        std::process::exit(if snapshot["state"] == "ok" { 0 } else { 3 });
    }
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![coven_snapshot])
        .run(tauri::generate_context!())
        .expect("Coven Compass desktop could not start");
}
