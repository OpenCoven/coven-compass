mod coven_read;

use tauri::menu::{Menu, MenuItem, Submenu};
use tauri::Manager;

/// The one command the page may call. It takes no arguments: the page cannot choose a path, a URL
/// or a socket. It returns one read-only snapshot of the owner's local Coven daemon
/// (docs/handoff/17-coven-read-adapter.md).
#[tauri::command]
async fn coven_snapshot() -> serde_json::Value {
    tauri::async_runtime::spawn_blocking(coven_read::snapshot_json)
        .await
        .unwrap_or_else(|_| coven_read::bridge_failure())
}

/// The pages the shell itself can open in its window. The list is fixed: the query comes from here
/// and never from the page, a file or an argument.
#[derive(Clone, Copy)]
enum Source {
    Simulation,
    Coven,
}

const MENU_SIMULATION: &str = "source-simulation";
const MENU_COVEN: &str = "source-coven";

impl Source {
    fn query(self) -> Option<&'static str> {
        match self {
            Source::Simulation => None,
            Source::Coven => Some("source=coven"),
        }
    }
}

/// Point the main window at one of the shell's pages. Only the query changes.
fn open_source(app: &tauri::AppHandle, source: Source) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let Ok(mut url) = window.url() else {
        return;
    };
    url.set_query(source.query());
    url.set_fragment(None);
    let _ = window.navigate(url);
}

/// The default menu plus a Source menu with the two pages.
fn menu(app: &tauri::AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::default(app)?;
    let simulation = MenuItem::with_id(app, MENU_SIMULATION, "Simulation", true, None::<&str>)?;
    let coven = MenuItem::with_id(
        app,
        MENU_COVEN,
        "Local Coven Daemon (Read-Only)",
        true,
        None::<&str>,
    )?;
    menu.append(&Submenu::with_items(
        app,
        "Source",
        true,
        &[&simulation, &coven],
    )?)?;
    Ok(menu)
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
        .menu(menu)
        .on_menu_event(|app, event| match event.id().as_ref() {
            MENU_SIMULATION => open_source(app, Source::Simulation),
            MENU_COVEN => open_source(app, Source::Coven),
            _ => {}
        })
        .setup(|app| {
            // `COMPASS_SOURCE=coven` opens the daemon read at launch. Any other value is ignored.
            if std::env::var("COMPASS_SOURCE").as_deref() == Ok("coven") {
                open_source(app.handle(), Source::Coven);
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Coven Compass desktop could not start");
}
