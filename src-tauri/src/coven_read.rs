//! Read-only view of the owner's local Coven daemon for the Compass desktop app.
//!
//! Val's scoped D03 decision (OpenCoven/coven-compass#203) allows exactly this: the desktop app may
//! read the owner's local daemon, read-only, over the owner-private socket, through Coven's own
//! client crate and its health negotiation. The contract, the field map and the states are in
//! `docs/handoff/17-coven-read-adapter.md`.
//!
//! Rules this module keeps by construction:
//!
//! - Every request goes through [`get_raw`] or [`get_sessions_page`]. Both send `GET` and only to a
//!   target in [`READS`]. Nothing here can build another method or another target.
//! - The endpoint comes from `coven_client`'s discovery of a Coven home. No URL and no socket path
//!   is accepted, and nothing from the page reaches this module: [`snapshot`] takes only the home.
//! - A failure is reported as `unavailable` with a reason. There is no fallback and no cached data.
//! - Only the fields the page shows leave this module. Transcript paths, workspace paths,
//!   conversation IDs and binding contents are dropped here.

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use coven_client::{ClientError, DaemonClient, DaemonEndpoint, ReadEndpoint};
use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};

pub const SCHEMA: &str = "coven-compass.daemon-snapshot/1";

/// Every request target this module can send. All are sent with [`METHOD`].
pub const READS: [&str; 4] = [
    "/api/v1/health",
    "/api/v1/sessions",
    "/api/v1/familiars",
    "/api/v1/overview",
];
const METHOD: &str = "GET";

const PAGE_LIMIT: u16 = 200;
const MAX_PAGES: usize = 25;
const MAX_FAMILIARS: usize = 1000;
const TITLE_MAX_CHARS: usize = 512;
/// One budget for the reads that follow negotiation. Each request also keeps the client's own
/// response deadline.
const READ_BUDGET: Duration = Duration::from_secs(12);

/// How [`READ_BUDGET`] is spent. A typed session page takes no deadline of its own, only the
/// client's fixed response timeout, so the session read starts a page only when that whole
/// timeout still fits, and stops early enough to leave `reserve` for familiars and overview.
#[derive(Clone, Copy, Debug)]
struct Budget {
    total: Duration,
    /// Kept back from the session read for the familiars and overview reads.
    reserve: Duration,
    /// The longest one session page can take: the client's response timeout (5 s on Unix at
    /// the pinned revision, `transport/unix.rs`).
    page: Duration,
}

const BUDGET: Budget = Budget {
    total: READ_BUDGET,
    reserve: Duration::from_secs(2),
    page: Duration::from_secs(5),
};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub schema: &'static str,
    pub observed_at: String,
    /// `ok` when health negotiation succeeded, otherwise `unavailable`.
    pub state: &'static str,
    pub reason: Option<&'static str>,
    pub detail: Option<String>,
    pub daemon: Option<DaemonInfo>,
    pub sessions: Option<SessionsRead>,
    pub familiars: Option<FamiliarsRead>,
    pub overview: Option<OverviewRead>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DaemonInfo {
    pub api_version: String,
    pub coven_version: Option<String>,
    pub started_at: Option<String>,
    /// A digest of the daemon's pid and start time. It only tells one daemon run from the next.
    pub instance: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionsRead {
    pub status: &'static str,
    pub reason: Option<&'static str>,
    pub detail: Option<String>,
    /// Every page was read. False when the read stopped early or failed.
    pub complete: bool,
    pub items: Vec<Session>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub id: String,
    pub title: Option<String>,
    pub project_root: String,
    pub harness: String,
    pub status: String,
    pub exit_code: Option<i64>,
    pub familiar_id: Option<String>,
    pub external: Option<bool>,
    /// Whether the session carries a Psyche execution binding. The binding itself stays here.
    pub bound: bool,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FamiliarsRead {
    pub status: &'static str,
    pub reason: Option<&'static str>,
    pub detail: Option<String>,
    pub items: Vec<Familiar>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Familiar {
    pub id: String,
    pub display_name: Option<String>,
    pub role: Option<String>,
    pub status: Option<String>,
    pub active_sessions: Option<u64>,
    pub last_seen: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OverviewRead {
    pub status: &'static str,
    pub reason: Option<&'static str>,
    pub detail: Option<String>,
    pub value: Option<Overview>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    pub open_sessions: Option<u64>,
    pub active_familiars: Option<u64>,
    pub total_familiars: Option<u64>,
}

impl Snapshot {
    fn unavailable(reason: &'static str, detail: Option<String>) -> Self {
        Self {
            schema: SCHEMA,
            observed_at: rfc3339_millis(SystemTime::now()),
            state: "unavailable",
            reason: Some(reason),
            detail,
            daemon: None,
            sessions: None,
            familiars: None,
            overview: None,
        }
    }
}

/// The daemon behind the socket changed during the read. Nothing read so far may be shown.
struct Changed;

/// The Coven home: `COVEN_HOME` when it is set, `~/.coven` otherwise. Never chosen by the page.
pub fn coven_home() -> Option<PathBuf> {
    resolve_home(std::env::var_os("COVEN_HOME"), std::env::var_os("HOME"))
}

fn resolve_home(coven_home: Option<OsString>, home: Option<OsString>) -> Option<PathBuf> {
    match coven_home {
        Some(value) if !value.is_empty() => Some(PathBuf::from(value)),
        _ => home
            .filter(|value| !value.is_empty())
            .map(|value| PathBuf::from(value).join(".coven")),
    }
}

/// Read the daemon selected by the process environment and return the snapshot as JSON.
pub fn snapshot_json() -> Value {
    let snapshot = match coven_home() {
        Some(home) => snapshot(&home),
        None => Snapshot::unavailable(
            "home_unavailable",
            Some("Neither COVEN_HOME nor HOME is set.".to_owned()),
        ),
    };
    serde_json::to_value(snapshot).unwrap_or_else(|_| bridge_failure())
}

/// What the page gets when the snapshot itself could not be produced.
pub fn bridge_failure() -> Value {
    serde_json::json!({
        "schema": SCHEMA,
        "observedAt": rfc3339_millis(SystemTime::now()),
        "state": "unavailable",
        "reason": "bridge_failed",
        "detail": "The desktop app could not produce a snapshot.",
        "daemon": null,
        "sessions": null,
        "familiars": null,
        "overview": null,
    })
}

/// One complete read of the daemon under `coven_home`: negotiate, then the three reads.
pub fn snapshot(coven_home: &Path) -> Snapshot {
    snapshot_within(coven_home, BUDGET)
}

fn snapshot_within(coven_home: &Path, budget: Budget) -> Snapshot {
    let redactor = Redactor::new(coven_home);
    if !coven_home.exists() {
        return Snapshot::unavailable(
            "daemon_not_running",
            Some("The Coven home does not exist.".to_owned()),
        );
    }
    let endpoint = match DaemonEndpoint::discover(coven_home) {
        Ok(endpoint) => endpoint,
        Err(error) => return Snapshot::unavailable(reason_of(&error), redactor.error(&error)),
    };
    let mut client = DaemonClient::new(endpoint);
    let health = match client.health() {
        Ok(health) => health,
        Err(error) => return Snapshot::unavailable(reason_of(&error), redactor.error(&error)),
    };
    let deadline = Instant::now() + budget.total;
    let sessions_deadline = deadline.checked_sub(budget.reserve).unwrap_or(deadline);
    let changed = || {
        Snapshot::unavailable(
            "daemon_changed",
            Some("The daemon behind the socket changed during the read.".to_owned()),
        )
    };

    let mut daemon = DaemonInfo {
        api_version: health.api_version.clone(),
        coven_version: non_empty(Some(health.coven_version.clone())),
        started_at: None,
        instance: None,
    };
    // The typed health record omits the daemon's pid and start time, so read them once more.
    match get_raw(&mut client, "/api/v1/health", deadline) {
        Ok((200, body)) => {
            if let Ok(value) = serde_json::from_slice::<Value>(&body) {
                let pid = value.pointer("/daemon/pid").and_then(Value::as_u64);
                let started = value
                    .pointer("/daemon/startedAt")
                    .and_then(Value::as_str)
                    .map(str::to_owned);
                if let (Some(pid), Some(started)) = (pid, started.as_deref()) {
                    daemon.instance = Some(instance_digest(pid, started));
                }
                daemon.started_at = started;
            }
        }
        Err(ClientError::DaemonInstanceChanged) => return changed(),
        Ok(_) | Err(_) => {}
    }

    let Ok(sessions) = read_sessions(&mut client, sessions_deadline, budget.page, &redactor) else {
        return changed();
    };
    let Ok(familiars) = read_familiars(&mut client, deadline, &redactor) else {
        return changed();
    };
    let Ok(overview) = read_overview(&mut client, deadline, &redactor) else {
        return changed();
    };

    Snapshot {
        schema: SCHEMA,
        observed_at: rfc3339_millis(SystemTime::now()),
        state: "ok",
        reason: None,
        detail: None,
        daemon: Some(daemon),
        sessions: Some(sessions),
        familiars: Some(familiars),
        overview: Some(overview),
    }
}

/// The only raw request in this module: `GET` to an exact target in [`READS`].
fn get_raw(
    client: &mut DaemonClient,
    target: &'static str,
    deadline: Instant,
) -> Result<(u16, Vec<u8>), ClientError> {
    if !READS.contains(&target) {
        return Err(ClientError::InvalidRouteParameter(
            "request target outside the Compass read list",
        ));
    }
    let response = client.request_json_until(METHOD, target, None, deadline)?;
    Ok((response.status, response.body))
}

/// The only typed request in this module: one page of the session list. The client checks the
/// `sessions` capability and the cursor's alphabet before it sends anything.
fn get_sessions_page(
    client: &mut DaemonClient,
    cursor: Option<String>,
) -> Result<Value, ClientError> {
    client.get_json(ReadEndpoint::Sessions {
        limit: Some(PAGE_LIMIT),
        cursor,
        include_archived: false,
    })
}

fn read_sessions(
    client: &mut DaemonClient,
    deadline: Instant,
    page_timeout: Duration,
    redactor: &Redactor,
) -> Result<SessionsRead, Changed> {
    let failed = |reason, detail| SessionsRead {
        status: "unavailable",
        reason: Some(reason),
        detail,
        complete: false,
        items: Vec::new(),
    };
    let mut items = Vec::new();
    let mut cursor = None;
    for _ in 0..MAX_PAGES {
        // Start a page only if it can finish inside the budget even at the client's timeout.
        if Instant::now() + page_timeout > deadline {
            return Ok(SessionsRead {
                status: "ok",
                reason: Some("timeout"),
                detail: Some("The read budget ran out before the last page.".to_owned()),
                complete: false,
                items,
            });
        }
        let page = match get_sessions_page(client, cursor.take()) {
            Ok(page) => page,
            Err(ClientError::DaemonInstanceChanged) => return Err(Changed),
            Err(error) => return Ok(failed(reason_of(&error), redactor.error(&error))),
        };
        match parse_sessions_page(&page) {
            Ok((rows, next)) => {
                items.extend(rows);
                match next {
                    Some(next) => cursor = Some(next),
                    None => {
                        return Ok(SessionsRead {
                            status: "ok",
                            reason: None,
                            detail: None,
                            complete: true,
                            items,
                        })
                    }
                }
            }
            Err((reason, detail)) => return Ok(failed(reason, Some(detail.to_owned()))),
        }
    }
    Ok(SessionsRead {
        status: "ok",
        reason: Some("too_many_sessions"),
        detail: Some(format!(
            "Stopped after {MAX_PAGES} pages of {PAGE_LIMIT} sessions."
        )),
        complete: false,
        items,
    })
}

type PageError = (&'static str, &'static str);

fn parse_sessions_page(page: &Value) -> Result<(Vec<Session>, Option<String>), PageError> {
    let Some(object) = page.as_object() else {
        // A daemon that predates the paginated envelope answers with a plain array. Coven's
        // contract says to treat that as a version mismatch, not as an empty page.
        return Err((
            "unsupported_shape",
            "The daemon answered the paginated session read without the session envelope.",
        ));
    };
    let rows = object.get("sessions").and_then(Value::as_array).ok_or((
        "invalid_response",
        "The session envelope has no sessions array.",
    ))?;
    let next = match object.get("next_cursor") {
        Some(Value::Null) => None,
        Some(Value::String(cursor)) if !cursor.is_empty() => Some(cursor.clone()),
        _ => {
            return Err((
                "invalid_response",
                "The session envelope has no next_cursor.",
            ))
        }
    };
    let mut sessions = Vec::with_capacity(rows.len());
    for row in rows {
        let required = |key: &str| {
            row.get(key)
                .and_then(Value::as_str)
                .filter(|text| !text.is_empty())
                .map(str::to_owned)
                .ok_or((
                    "invalid_response",
                    "A session lacks its id, project_root, harness or status.",
                ))
        };
        sessions.push(Session {
            id: required("id")?,
            title: non_empty(text(row, "title")).map(|title| truncate(&title, TITLE_MAX_CHARS)),
            project_root: required("project_root")?,
            harness: required("harness")?,
            status: required("status")?,
            exit_code: row.get("exit_code").and_then(Value::as_i64),
            familiar_id: non_empty(text(row, "familiar_id")),
            external: row.get("external").and_then(Value::as_bool),
            bound: row.get("execution_binding").is_some_and(Value::is_object),
            created_at: non_empty(text(row, "created_at")),
            updated_at: non_empty(text(row, "updated_at")),
        });
    }
    Ok((sessions, next))
}

fn read_familiars(
    client: &mut DaemonClient,
    deadline: Instant,
    redactor: &Redactor,
) -> Result<FamiliarsRead, Changed> {
    let failed = |reason, detail| FamiliarsRead {
        status: "unavailable",
        reason: Some(reason),
        detail,
        items: Vec::new(),
    };
    let body = match raw_body(client, "/api/v1/familiars", deadline, redactor)? {
        Ok(body) => body,
        Err((reason, detail)) => return Ok(failed(reason, detail)),
    };
    let Ok(Value::Array(rows)) = serde_json::from_slice::<Value>(&body) else {
        return Ok(failed(
            "invalid_response",
            Some("The familiar roster is not a JSON array.".to_owned()),
        ));
    };
    if rows.len() > MAX_FAMILIARS {
        return Ok(failed(
            "response_too_large",
            Some(format!("The roster has more than {MAX_FAMILIARS} entries.")),
        ));
    }
    let mut items = Vec::with_capacity(rows.len());
    for row in &rows {
        let Some(id) = non_empty(text(row, "id")) else {
            return Ok(failed(
                "invalid_response",
                Some("A familiar lacks its id.".to_owned()),
            ));
        };
        items.push(Familiar {
            id,
            display_name: non_empty(text(row, "display_name")),
            role: non_empty(text(row, "role")),
            status: non_empty(text(row, "status")),
            active_sessions: row.get("active_sessions").and_then(Value::as_u64),
            last_seen: non_empty(text(row, "last_seen")),
        });
    }
    Ok(FamiliarsRead {
        status: "ok",
        reason: None,
        detail: None,
        items,
    })
}

fn read_overview(
    client: &mut DaemonClient,
    deadline: Instant,
    redactor: &Redactor,
) -> Result<OverviewRead, Changed> {
    let failed = |reason, detail| OverviewRead {
        status: "unavailable",
        reason: Some(reason),
        detail,
        value: None,
    };
    let body = match raw_body(client, "/api/v1/overview", deadline, redactor)? {
        Ok(body) => body,
        Err((reason, detail)) => return Ok(failed(reason, detail)),
    };
    let Ok(value @ Value::Object(_)) = serde_json::from_slice::<Value>(&body) else {
        return Ok(failed(
            "invalid_response",
            Some("The overview is not a JSON object.".to_owned()),
        ));
    };
    let count = |key: &str| value.get(key).and_then(Value::as_u64);
    Ok(OverviewRead {
        status: "ok",
        reason: None,
        detail: None,
        value: Some(Overview {
            open_sessions: count("open_sessions"),
            active_familiars: count("active_familiars"),
            total_familiars: count("total_familiars"),
        }),
    })
}

type RouteError = (&'static str, Option<String>);

/// A `200` body, or why the read is unavailable. `Err(Changed)` when the daemon was replaced.
fn raw_body(
    client: &mut DaemonClient,
    target: &'static str,
    deadline: Instant,
    redactor: &Redactor,
) -> Result<Result<Vec<u8>, RouteError>, Changed> {
    match get_raw(client, target, deadline) {
        Ok((200, body)) => Ok(Ok(body)),
        Ok((404, body)) => Ok(Err((
            "not_available",
            Some(format!("HTTP 404{}", error_code(&body))),
        ))),
        Ok((status, body)) => Ok(Err((
            "daemon_error",
            Some(format!("HTTP {status}{}", error_code(&body))),
        ))),
        Err(ClientError::DaemonInstanceChanged) => Err(Changed),
        Err(error) => Ok(Err((reason_of(&error), redactor.error(&error)))),
    }
}

/// The `error.code` of a structured daemon error, for a diagnostic. Never the message.
fn error_code(body: &[u8]) -> String {
    serde_json::from_slice::<Value>(body)
        .ok()
        .and_then(|value| {
            value
                .pointer("/error/code")
                .and_then(Value::as_str)
                .map(code_suffix)
        })
        .unwrap_or_default()
}

/// ` <code>` for a daemon error code made of letters, digits and underscores, else nothing.
fn code_suffix(code: &str) -> String {
    if !code.is_empty()
        && code.len() <= 64
        && code
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_')
    {
        format!(" {code}")
    } else {
        String::new()
    }
}

/// The state table of chapter 17, section 7.
pub fn reason_of(error: &ClientError) -> &'static str {
    use std::io::ErrorKind;
    match error {
        ClientError::Discovery(_) => "endpoint_refused",
        ClientError::Io { source, .. } => match source.kind() {
            ErrorKind::NotFound | ErrorKind::ConnectionRefused => "daemon_not_running",
            ErrorKind::TimedOut | ErrorKind::WouldBlock => "timeout",
            _ => "transport_failed",
        },
        ClientError::ResponseTooLarge { .. } => "response_too_large",
        ClientError::InvalidHttpResponse(_)
            if coven_client::is_response_deadline_timeout(error) =>
        {
            "timeout"
        }
        ClientError::InvalidHttpResponse(_)
        | ClientError::InvalidUtf8(_)
        | ClientError::InvalidJson(_) => "invalid_response",
        ClientError::ProtocolVersion { .. } => "unsupported_api_version",
        ClientError::StructuredErrorsUnavailable | ClientError::CapabilityUnavailable { .. } => {
            "capability_missing"
        }
        ClientError::HealthNotReady => "health_not_ready",
        ClientError::DaemonInstanceChanged => "daemon_changed",
        ClientError::Daemon { .. } | ClientError::HttpStatus(_) => "daemon_error",
        _ => "client_refused",
    }
}

/// Replaces the Coven home in a diagnostic, so a snapshot carries no local path.
struct Redactor {
    needles: Vec<String>,
}

impl Redactor {
    fn new(coven_home: &Path) -> Self {
        let mut needles = vec![coven_home.display().to_string()];
        if let Ok(canonical) = std::fs::canonicalize(coven_home) {
            needles.push(canonical.display().to_string());
        }
        needles.retain(|needle| needle.len() > 1);
        needles.sort_by_key(|needle| std::cmp::Reverse(needle.len()));
        needles.dedup();
        Self { needles }
    }

    fn text(&self, text: &str) -> String {
        let mut text = text.to_owned();
        for needle in &self.needles {
            text = text.replace(needle, "<COVEN_HOME>");
        }
        truncate(&text, 400)
    }

    /// A diagnostic for a client error. Text that came from the daemon (an error message, a
    /// response line, a value a JSON parser quotes) never reaches it: those variants get a fixed
    /// description, the status and code, or a position. Local text, such as the paths discovery
    /// names, is kept with the Coven home replaced.
    fn error(&self, error: &ClientError) -> Option<String> {
        let text = match error {
            ClientError::Daemon { status, error } => {
                format!("HTTP {status}{}", code_suffix(&error.code))
            }
            ClientError::InvalidHttpResponse(_) => {
                "The daemon's answer was not a valid HTTP response.".to_owned()
            }
            ClientError::InvalidJson(parse) => format!(
                "The daemon's answer was not valid JSON (line {}, column {}).",
                parse.line(),
                parse.column()
            ),
            ClientError::ProtocolVersion { expected, actual } => {
                let safe = actual.len() <= 64
                    && actual
                        .bytes()
                        .all(|byte| byte.is_ascii_alphanumeric() || b"._-".contains(&byte));
                let actual = if safe {
                    actual.as_str()
                } else {
                    "an unrecognized version"
                };
                format!("The daemon speaks {actual}, not {expected}.")
            }
            other => other.to_string(),
        };
        Some(self.text(&text))
    }
}

fn text(row: &Value, key: &str) -> Option<String> {
    row.get(key).and_then(Value::as_str).map(str::to_owned)
}

fn non_empty(text: Option<String>) -> Option<String> {
    text.filter(|text| !text.trim().is_empty())
}

fn truncate(text: &str, max_chars: usize) -> String {
    if text.chars().count() <= max_chars {
        return text.to_owned();
    }
    let mut cut: String = text.chars().take(max_chars.saturating_sub(1)).collect();
    cut.push('…');
    cut
}

fn instance_digest(pid: u64, started_at: &str) -> String {
    let digest = Sha256::digest(format!("{pid}\n{started_at}").as_bytes());
    digest
        .iter()
        .take(8)
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

/// UTC time as `YYYY-MM-DDTHH:MM:SS.mmmZ`.
fn rfc3339_millis(time: SystemTime) -> String {
    let since_epoch = time.duration_since(UNIX_EPOCH).unwrap_or_default();
    let seconds = since_epoch.as_secs();
    let (days, rest) = (seconds / 86_400, seconds % 86_400);
    // Civil date from a day count (Howard Hinnant's algorithm), valid for every time after 1970.
    let z = days as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let day_of_era = z.rem_euclid(146_097);
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_index = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * month_index + 2) / 5 + 1;
    let month = if month_index < 10 {
        month_index + 3
    } else {
        month_index - 9
    };
    let year = year_of_era + era * 400 + i64::from(month <= 2);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{:03}Z",
        rest / 3_600,
        rest % 3_600 / 60,
        rest % 60,
        since_epoch.subsec_millis()
    )
}

#[cfg(test)]
mod tests;
