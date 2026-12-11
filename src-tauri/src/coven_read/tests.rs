//! Tests against a fake daemon on a private Unix socket in a temporary Coven home.
//! No test reads the developer's own Coven home.

use super::*;

use std::io::{Read, Write};
use std::os::unix::fs::PermissionsExt;
use std::os::unix::net::{UnixListener, UnixStream};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

/// A reason and the reply that must produce it.
type Case = (&'static str, fn() -> Reply);

enum Reply {
    Json(u16, String),
    Raw(Vec<u8>),
    /// Accept the request and never answer.
    Stall,
    /// Wait, then answer.
    Slow(Duration, Box<Reply>),
}

struct TestHome {
    path: PathBuf,
}

impl TestHome {
    fn new() -> Self {
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        // Short names keep the socket path inside the platform's sun_path limit.
        let path = loop {
            let candidate = std::env::temp_dir().join(format!(
                "k{:x}{:x}",
                std::process::id(),
                NEXT.fetch_add(1, Ordering::Relaxed)
            ));
            match std::fs::create_dir(&candidate) {
                Ok(()) => break candidate,
                Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {}
                Err(error) => panic!("create test Coven home: {error}"),
            }
        };
        let path = std::fs::canonicalize(path).expect("canonicalize test Coven home");
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700))
            .expect("make test Coven home private");
        Self { path }
    }

    fn socket(&self) -> PathBuf {
        self.path.join("coven.sock")
    }
}

impl Drop for TestHome {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.path);
    }
}

struct FakeDaemon {
    home: TestHome,
    requests: Arc<Mutex<Vec<String>>>,
    stop: Arc<AtomicBool>,
    thread: Option<std::thread::JoinHandle<()>>,
}

impl FakeDaemon {
    fn start(handler: impl Fn(&str) -> Reply + Send + 'static) -> Self {
        let home = TestHome::new();
        let listener = UnixListener::bind(home.socket()).expect("bind fake daemon socket");
        std::fs::set_permissions(home.socket(), std::fs::Permissions::from_mode(0o600))
            .expect("make fake daemon socket private");
        let requests = Arc::new(Mutex::new(Vec::new()));
        let stop = Arc::new(AtomicBool::new(false));
        let (seen, stopping) = (Arc::clone(&requests), Arc::clone(&stop));
        let thread = std::thread::spawn(move || {
            let mut held = Vec::new();
            for stream in listener.incoming() {
                if stopping.load(Ordering::SeqCst) {
                    break;
                }
                let Ok(mut stream) = stream else { continue };
                let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
                let mut request = Vec::new();
                // The client half-closes once its request is written.
                let _ = stream.read_to_end(&mut request);
                if request.is_empty() {
                    // A connection that carried no request: the client checks the peer before it
                    // refuses an operation the daemon does not advertise.
                    continue;
                }
                let request = String::from_utf8_lossy(&request).into_owned();
                let line = request.lines().next().unwrap_or_default().to_owned();
                let target = line.split(' ').nth(1).unwrap_or_default().to_owned();
                seen.lock().expect("request log").push(line);
                let mut reply = handler(&target);
                while let Reply::Slow(wait, inner) = reply {
                    std::thread::sleep(wait);
                    reply = *inner;
                }
                match reply {
                    Reply::Slow(..) => unreachable!(),
                    Reply::Json(status, body) => {
                        let _ = write!(
                            stream,
                            "HTTP/1.1 {status} test\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}",
                            body.len()
                        );
                    }
                    Reply::Raw(bytes) => {
                        let _ = stream.write_all(&bytes);
                    }
                    Reply::Stall => held.push(stream),
                }
            }
        });
        Self {
            home,
            requests,
            stop,
            thread: Some(thread),
        }
    }

    fn snapshot(&self) -> Snapshot {
        snapshot(&self.home.path)
    }

    /// Every request the fake daemon received, after checking each one is an allowed `GET`.
    fn requests(&self) -> Vec<String> {
        let requests = self.requests.lock().expect("request log").clone();
        for line in &requests {
            let mut parts = line.split(' ');
            assert_eq!(parts.next(), Some("GET"), "only GET may be sent: {line}");
            let target = parts.next().unwrap_or_default();
            let path = target.split('?').next().unwrap_or_default();
            assert!(
                READS.contains(&path),
                "target outside the read list: {line}"
            );
            assert_eq!(
                parts.next(),
                Some("HTTP/1.1"),
                "malformed request line: {line}"
            );
        }
        requests
    }
}

impl Drop for FakeDaemon {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        let _ = UnixStream::connect(self.home.socket());
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

fn health(change: impl FnOnce(&mut Value)) -> Reply {
    let mut body = serde_json::json!({
        "ok": true,
        "apiVersion": "coven.daemon.v1",
        "covenVersion": "0.5.2",
        "capabilities": {
            "sessions": true, "events": true, "eventCursor": "sequence", "structuredErrors": true
        },
        "daemon": { "pid": 4242, "startedAt": "2026-12-09T09:12:48.420141000Z", "socket": "/somewhere/coven.sock" }
    });
    change(&mut body);
    Reply::Json(200, body.to_string())
}

fn session(id: &str, root: &str, status: &str) -> Value {
    serde_json::json!({
        "id": id, "project_root": root, "harness": "coven-code", "title": format!("Title of {id}"),
        "status": status, "exit_code": null, "archived_at": null,
        "created_at": "2026-12-09T09:13:05.440083000Z", "updated_at": "2026-12-09T09:13:05.440083000Z",
        "conversation_id": "conversation-secret", "familiar_id": null, "execution_binding": null,
        "labels": ["label-secret"], "visibility": "private", "external": true,
        "transcript_path": "/secret/transcript.jsonl"
    })
}

fn not_found() -> Reply {
    Reply::Json(
        404,
        r#"{"error":{"code":"not_found","message":"Route not found."}}"#.to_owned(),
    )
}

/// A healthy daemon with two session pages, a roster and totals.
fn standard(target: &str) -> Reply {
    match target {
        "/api/v1/health" => health(|_| {}),
        "/api/v1/sessions?limit=200" => {
            let mut bound = session("s-2", "/qual/checkout-a", "failed");
            bound["exit_code"] = 3.into();
            bound["familiar_id"] = "ember".into();
            bound["execution_binding"] = serde_json::json!({"contract": "psyche.execution_binding.v1", "secret": "binding-secret"});
            bound["external"] = false.into();
            Reply::Json(
                200,
                serde_json::json!({
                    "sessions": [session("s-3", "/qual/checkout-b", "running"), bound],
                    "next_cursor": "abc123"
                })
                .to_string(),
            )
        }
        "/api/v1/sessions?limit=200&cursor=abc123" => Reply::Json(
            200,
            serde_json::json!({"sessions": [session("s-1", "/qual/checkout-a", "running")], "next_cursor": null})
                .to_string(),
        ),
        "/api/v1/familiars" => Reply::Json(
            200,
            serde_json::json!([
                {"id": "ember", "name": "ember", "display_name": "Ember", "emoji": "", "role": "Implementation",
                 "description": "description-secret", "status": "offline", "last_seen": "—", "active_sessions": 0,
                 "memory_freshness": "—", "workspace": "/secret/workspace"},
                {"id": "wren", "name": "wren", "display_name": "wren", "emoji": "", "role": "", "description": "",
                 "status": "offline", "last_seen": "—", "active_sessions": 0, "memory_freshness": "—"}
            ])
            .to_string(),
        ),
        "/api/v1/overview" => Reply::Json(
            200,
            r#"{"active_familiars":0,"total_familiars":2,"open_sessions":2,"skills_count":7,"average_skill_score":0,"research_iterations":0,"last_research_delta":0}"#.to_owned(),
        ),
        _ => not_found(),
    }
}

/// `standard`, with one target answered differently.
fn standard_except(target: &'static str, reply: impl Fn() -> Reply + Send + 'static) -> FakeDaemon {
    FakeDaemon::start(move |asked| {
        if asked == target {
            reply()
        } else {
            standard(asked)
        }
    })
}

fn json(snapshot: &Snapshot) -> Value {
    serde_json::to_value(snapshot).expect("serialize snapshot")
}

#[test]
fn reads_health_sessions_familiars_and_overview() {
    let daemon = FakeDaemon::start(standard);
    let snapshot = daemon.snapshot();
    let value = json(&snapshot);

    assert_eq!(value["schema"], SCHEMA);
    assert_eq!(value["state"], "ok");
    assert_eq!(value["reason"], Value::Null);
    assert_eq!(value["daemon"]["apiVersion"], "coven.daemon.v1");
    assert_eq!(value["daemon"]["covenVersion"], "0.5.2");
    assert_eq!(
        value["daemon"]["startedAt"],
        "2026-12-09T09:12:48.420141000Z"
    );
    assert_eq!(
        value["daemon"]["instance"],
        instance_digest(4242, "2026-12-09T09:12:48.420141000Z")
    );

    let sessions = &value["sessions"];
    assert_eq!(sessions["status"], "ok");
    assert_eq!(sessions["complete"], true);
    let ids: Vec<_> = sessions["items"]
        .as_array()
        .expect("session items")
        .iter()
        .map(|item| item["id"].as_str().expect("id"))
        .collect();
    assert_eq!(
        ids,
        ["s-3", "s-2", "s-1"],
        "both pages, in the daemon's order"
    );
    let bound = &sessions["items"][1];
    assert_eq!(bound["projectRoot"], "/qual/checkout-a");
    assert_eq!(bound["status"], "failed");
    assert_eq!(bound["exitCode"], 3);
    assert_eq!(bound["familiarId"], "ember");
    assert_eq!(bound["external"], false);
    assert_eq!(bound["bound"], true);
    assert_eq!(sessions["items"][0]["bound"], false);
    assert_eq!(sessions["items"][0]["exitCode"], Value::Null);

    assert_eq!(value["familiars"]["status"], "ok");
    assert_eq!(value["familiars"]["items"][0]["displayName"], "Ember");
    assert_eq!(value["familiars"]["items"][0]["lastSeen"], "—");
    assert_eq!(value["familiars"]["items"][1]["role"], Value::Null);
    assert_eq!(value["overview"]["value"]["openSessions"], 2);
    assert_eq!(value["overview"]["value"]["totalFamiliars"], 2);

    assert_eq!(
        daemon.requests(),
        [
            "GET /api/v1/health HTTP/1.1",
            "GET /api/v1/health HTTP/1.1",
            "GET /api/v1/sessions?limit=200 HTTP/1.1",
            "GET /api/v1/sessions?limit=200&cursor=abc123 HTTP/1.1",
            "GET /api/v1/familiars HTTP/1.1",
            "GET /api/v1/overview HTTP/1.1",
        ]
    );
}

#[test]
fn drops_everything_the_page_does_not_show() {
    let daemon = FakeDaemon::start(standard);
    let text = json(&daemon.snapshot()).to_string();
    for dropped in [
        "transcript",
        "conversation",
        "label-secret",
        "visibility",
        "archived",
        "binding-secret",
        "psyche.execution_binding",
        "description-secret",
        "/secret/",
        "workspace",
        "memory",
        "emoji",
        "skills",
        "socket",
        "4242",
    ] {
        assert!(
            !text.contains(dropped),
            "{dropped} reached the page: {text}"
        );
    }
    let home = daemon.home.path.display().to_string();
    assert!(!text.contains(&home), "the Coven home reached the page");
}

#[test]
fn a_missing_home_or_socket_means_the_daemon_is_not_running() {
    let home = TestHome::new();
    let no_socket = snapshot(&home.path);
    assert_eq!(no_socket.state, "unavailable");
    assert_eq!(no_socket.reason, Some("daemon_not_running"));
    assert!(no_socket.daemon.is_none() && no_socket.sessions.is_none());

    let missing = snapshot(&home.path.join("absent"));
    assert_eq!(missing.reason, Some("daemon_not_running"));

    // A socket file nobody listens on: a daemon that exited without cleaning up.
    drop(UnixListener::bind(home.socket()).expect("bind"));
    std::fs::set_permissions(home.socket(), std::fs::Permissions::from_mode(0o600)).expect("chmod");
    let stale = snapshot(&home.path);
    assert_eq!(stale.reason, Some("daemon_not_running"));
    assert_eq!(stale.state, "unavailable");
}

#[test]
fn the_client_refuses_a_home_or_socket_open_to_other_users() {
    let daemon = FakeDaemon::start(standard);
    std::fs::set_permissions(daemon.home.socket(), std::fs::Permissions::from_mode(0o666))
        .expect("open the socket to others");
    let open_socket = daemon.snapshot();
    assert_eq!(open_socket.reason, Some("endpoint_refused"));
    let detail = open_socket.detail.expect("detail");
    assert!(detail.contains("<COVEN_HOME>"), "{detail}");
    assert!(
        !detail.contains(&daemon.home.path.display().to_string()),
        "{detail}"
    );

    std::fs::set_permissions(daemon.home.socket(), std::fs::Permissions::from_mode(0o600))
        .expect("close the socket");
    std::fs::set_permissions(&daemon.home.path, std::fs::Permissions::from_mode(0o755))
        .expect("open the home to others");
    assert_eq!(daemon.snapshot().reason, Some("endpoint_refused"));

    let file = TestHome::new();
    std::fs::write(file.socket(), b"not a socket").expect("write file");
    assert_eq!(snapshot(&file.path).reason, Some("endpoint_refused"));

    assert!(
        daemon.requests().is_empty(),
        "a refused endpoint is never contacted"
    );
}

#[test]
fn health_decides_whether_anything_else_is_read() {
    let cases: [Case; 5] = [
        ("unsupported_api_version", || {
            health(|body| body["apiVersion"] = "coven.daemon.v2".into())
        }),
        ("health_not_ready", || {
            health(|body| body["ok"] = false.into())
        }),
        ("capability_missing", || {
            health(|body| body["capabilities"]["structuredErrors"] = false.into())
        }),
        ("invalid_response", || {
            Reply::Json(200, "{not json".to_owned())
        }),
        ("daemon_error", || {
            Reply::Json(
                503,
                r#"{"error":{"code":"starting","message":"Daemon is starting."}}"#.to_owned(),
            )
        }),
    ];
    for (reason, reply) in cases {
        let daemon = standard_except("/api/v1/health", reply);
        let snapshot = daemon.snapshot();
        assert_eq!(snapshot.state, "unavailable", "{reason}");
        assert_eq!(snapshot.reason, Some(reason));
        assert!(
            snapshot.daemon.is_none()
                && snapshot.sessions.is_none()
                && snapshot.familiars.is_none()
        );
        assert_eq!(
            daemon.requests(),
            ["GET /api/v1/health HTTP/1.1"],
            "{reason}: nothing is read after a failed negotiation"
        );
    }
}

#[test]
fn a_garbled_or_silent_daemon_is_unavailable() {
    let garbled = standard_except("/api/v1/health", || {
        Reply::Raw(b"NOT HTTP\r\n\r\n".to_vec())
    });
    assert_eq!(garbled.snapshot().reason, Some("invalid_response"));

    // The client's own response deadline ends this read.
    let silent = standard_except("/api/v1/health", || Reply::Stall);
    let started = Instant::now();
    let snapshot = silent.snapshot();
    assert_eq!(snapshot.reason, Some("timeout"), "{:?}", snapshot.detail);
    assert!(started.elapsed() < Duration::from_secs(20));
    assert_eq!(silent.requests().len(), 1);
}

#[test]
fn a_missing_sessions_capability_fails_only_the_session_read() {
    let daemon = standard_except("/api/v1/health", || {
        health(|body| body["capabilities"]["sessions"] = false.into())
    });
    let value = json(&daemon.snapshot());
    assert_eq!(value["state"], "ok");
    assert_eq!(value["sessions"]["status"], "unavailable");
    assert_eq!(value["sessions"]["reason"], "capability_missing");
    assert_eq!(value["sessions"]["complete"], false);
    assert_eq!(value["sessions"]["items"], serde_json::json!([]));
    assert_eq!(value["familiars"]["status"], "ok");
    assert_eq!(value["overview"]["status"], "ok");
    assert!(
        daemon
            .requests()
            .iter()
            .all(|line| !line.contains("/sessions")),
        "the client refuses the session read before sending it"
    );
}

#[test]
fn a_bad_session_envelope_is_not_an_empty_list() {
    let cases: [Case; 5] = [
        // A daemon older than the envelope answers with the plain array.
        ("unsupported_shape", || Reply::Json(200, "[]".to_owned())),
        ("invalid_response", || {
            Reply::Json(200, r#"{"sessions":[]}"#.to_owned())
        }),
        ("invalid_response", || {
            Reply::Json(200, r#"{"sessions":[],"nextCursor":null}"#.to_owned())
        }),
        ("invalid_response", || {
            Reply::Json(
                200,
                r#"{"sessions":[{"project_root":"/r","harness":"h","status":"running"}],"next_cursor":null}"#.to_owned(),
            )
        }),
        ("daemon_error", || {
            Reply::Json(
                500,
                r#"{"error":{"code":"store_unavailable","message":"Store failed."}}"#.to_owned(),
            )
        }),
    ];
    for (reason, reply) in cases {
        let daemon = standard_except("/api/v1/sessions?limit=200", reply);
        let value = json(&daemon.snapshot());
        assert_eq!(value["state"], "ok", "{reason}");
        assert_eq!(value["sessions"]["status"], "unavailable", "{reason}");
        assert_eq!(value["sessions"]["reason"], reason);
        assert_eq!(value["sessions"]["complete"], false);
        assert_eq!(
            value["familiars"]["status"], "ok",
            "the other reads still happen"
        );
        daemon.requests();
    }
}

#[test]
fn a_failed_later_page_discards_the_earlier_rows() {
    let daemon = standard_except("/api/v1/sessions?limit=200&cursor=abc123", || {
        Reply::Json(200, "{broken".to_owned())
    });
    let value = json(&daemon.snapshot());
    assert_eq!(value["sessions"]["status"], "unavailable");
    assert_eq!(value["sessions"]["reason"], "invalid_response");
    assert_eq!(value["sessions"]["items"], serde_json::json!([]));
    assert_eq!(value["sessions"]["complete"], false);
}

#[test]
fn an_endless_session_list_stops_and_says_it_is_incomplete() {
    let daemon = FakeDaemon::start(|target| {
        if target.starts_with("/api/v1/sessions") {
            Reply::Json(
                200,
                serde_json::json!({"sessions": [session("again", "/r", "running")], "next_cursor": "abc123"})
                    .to_string(),
            )
        } else {
            standard(target)
        }
    });
    let value = json(&daemon.snapshot());
    assert_eq!(value["sessions"]["status"], "ok");
    assert_eq!(value["sessions"]["complete"], false);
    assert_eq!(value["sessions"]["reason"], "too_many_sessions");
    assert_eq!(
        value["sessions"]["items"].as_array().expect("items").len(),
        MAX_PAGES
    );
    let pages = daemon
        .requests()
        .iter()
        .filter(|line| line.contains("/sessions"))
        .count();
    assert_eq!(pages, MAX_PAGES);
}

#[test]
fn familiars_and_overview_fail_on_their_own() {
    let daemon = FakeDaemon::start(|target| match target {
        "/api/v1/familiars" => not_found(),
        "/api/v1/overview" => Reply::Json(200, "[1,2,3]".to_owned()),
        _ => standard(target),
    });
    let value = json(&daemon.snapshot());
    assert_eq!(value["state"], "ok");
    assert_eq!(value["sessions"]["status"], "ok");
    assert_eq!(value["familiars"]["status"], "unavailable");
    assert_eq!(value["familiars"]["reason"], "not_available");
    assert_eq!(value["familiars"]["detail"], "HTTP 404 not_found");
    assert_eq!(value["overview"]["status"], "unavailable");
    assert_eq!(value["overview"]["reason"], "invalid_response");
    assert_eq!(value["overview"]["value"], Value::Null);

    let no_id = standard_except("/api/v1/familiars", || {
        Reply::Json(200, r#"[{"display_name":"Nobody"}]"#.to_owned())
    });
    assert_eq!(
        json(&no_id.snapshot())["familiars"]["reason"],
        "invalid_response"
    );

    let huge = standard_except("/api/v1/familiars", || {
        let filler = "x".repeat(5 * 1024 * 1024);
        Reply::Json(200, format!(r#"[{{"id":"a","role":"{filler}"}}]"#))
    });
    let value = json(&huge.snapshot());
    assert_eq!(value["familiars"]["reason"], "response_too_large");
    assert_eq!(value["overview"]["status"], "ok");
}

#[test]
fn a_missing_count_is_null_and_never_zero() {
    let daemon = standard_except("/api/v1/overview", || {
        Reply::Json(
            200,
            r#"{"open_sessions":0,"total_familiars":"two"}"#.to_owned(),
        )
    });
    let value = json(&daemon.snapshot());
    assert_eq!(
        value["overview"]["value"]["openSessions"], 0,
        "a reported zero stays zero"
    );
    assert_eq!(value["overview"]["value"]["totalFamiliars"], Value::Null);
    assert_eq!(value["overview"]["value"]["activeFamiliars"], Value::Null);
}

#[test]
fn every_client_error_has_a_reason() {
    use std::io::{Error, ErrorKind};
    let io = |kind| ClientError::Io {
        operation: "test",
        source: Error::from(kind),
    };
    assert_eq!(
        reason_of(&ClientError::DaemonInstanceChanged),
        "daemon_changed"
    );
    assert_eq!(reason_of(&io(ErrorKind::NotFound)), "daemon_not_running");
    assert_eq!(
        reason_of(&io(ErrorKind::ConnectionRefused)),
        "daemon_not_running"
    );
    assert_eq!(reason_of(&io(ErrorKind::TimedOut)), "timeout");
    assert_eq!(reason_of(&io(ErrorKind::BrokenPipe)), "transport_failed");
    assert_eq!(
        reason_of(&ClientError::Discovery(String::new())),
        "endpoint_refused"
    );
    assert_eq!(reason_of(&ClientError::HttpStatus(500)), "daemon_error");
    assert_eq!(reason_of(&ClientError::HealthNotReady), "health_not_ready");
    assert_eq!(
        reason_of(&ClientError::ResponseTooLarge { max_bytes: 1 }),
        "response_too_large"
    );
    assert_eq!(
        reason_of(&ClientError::UnsupportedPlatform),
        "client_refused"
    );
    assert_eq!(
        reason_of(&ClientError::InvalidRouteParameter("x")),
        "client_refused"
    );
}

#[test]
fn only_listed_targets_can_be_requested() {
    let daemon = FakeDaemon::start(standard);
    let endpoint = DaemonEndpoint::discover(&daemon.home.path).expect("discover");
    let mut client = DaemonClient::new(endpoint);
    let deadline = Instant::now() + Duration::from_secs(5);
    for target in [
        "/api/v1/actions",
        "/api/v1/sessions/external",
        "/api/v1/projects",
        "/api/v1/health?x=1",
        "/health",
    ] {
        assert!(
            matches!(
                get_raw(&mut client, target, deadline),
                Err(ClientError::InvalidRouteParameter(_))
            ),
            "{target} must be refused before any byte is sent"
        );
    }
    assert!(daemon.requests().is_empty());
    assert_eq!(METHOD, "GET");
}

#[test]
fn the_home_comes_from_the_environment() {
    let os = |text: &str| Some(OsString::from(text));
    assert_eq!(
        resolve_home(os("/x/coven"), os("/home/u")),
        Some(PathBuf::from("/x/coven"))
    );
    assert_eq!(
        resolve_home(None, os("/home/u")),
        Some(PathBuf::from("/home/u/.coven"))
    );
    assert_eq!(
        resolve_home(os(""), os("/home/u")),
        Some(PathBuf::from("/home/u/.coven"))
    );
    assert_eq!(resolve_home(None, None), None);
    assert_eq!(resolve_home(os(""), os("")), None);
}

#[test]
fn diagnostics_carry_no_home_path_and_stay_short() {
    let home = TestHome::new();
    let redactor = Redactor::new(&home.path);
    let text = redactor.text(&format!("{}/coven.sock is not owned", home.path.display()));
    assert_eq!(text, "<COVEN_HOME>/coven.sock is not owned");
    assert_eq!(redactor.text(&"y".repeat(900)).chars().count(), 400);
    assert_eq!(truncate("abc", 3), "abc");
    assert_eq!(truncate("abcd", 3), "ab…");
}

#[test]
fn times_and_instances_are_formatted_deterministically() {
    let at =
        |seconds, millis| UNIX_EPOCH + Duration::from_secs(seconds) + Duration::from_millis(millis);
    assert_eq!(rfc3339_millis(at(0, 0)), "1970-01-01T00:00:00.000Z");
    assert_eq!(
        rfc3339_millis(at(951_782_400, 7)),
        "2000-02-29T00:00:00.007Z"
    );
    assert_eq!(
        rfc3339_millis(at(1_796_807_585, 530)),
        "2026-12-09T09:13:05.530Z"
    );
    assert_eq!(
        rfc3339_millis(at(4_102_444_799, 999)),
        "2099-12-31T23:59:59.999Z"
    );
    assert_eq!(instance_digest(1, "a"), instance_digest(1, "a"));
    assert_ne!(instance_digest(1, "a"), instance_digest(2, "a"));
    assert_ne!(instance_digest(1, "a"), instance_digest(1, "b"));
    assert_eq!(instance_digest(1, "a").len(), 16);
}

#[test]
fn a_long_title_is_cut() {
    let daemon = standard_except("/api/v1/sessions?limit=200", || {
        let mut long = session("long", "/r", "running");
        long["title"] = "t".repeat(2000).into();
        let mut blank = session("blank", "/r", "idle");
        blank["title"] = "  ".into();
        Reply::Json(
            200,
            serde_json::json!({"sessions": [long, blank], "next_cursor": null}).to_string(),
        )
    });
    let value = json(&daemon.snapshot());
    let title = value["sessions"]["items"][0]["title"]
        .as_str()
        .expect("title");
    assert_eq!(title.chars().count(), TITLE_MAX_CHARS);
    assert_eq!(value["sessions"]["items"][1]["title"], Value::Null);
}

#[test]
fn a_daemon_error_message_never_reaches_a_diagnostic() {
    // A daemon's message may name a checkout or a session title. Only the status and code pass.
    let private = r#"{"error":{"code":"store_unavailable","message":"cannot open /Users/someone/clients/acme/session 'Draft memo'"}}"#;
    let leaks = |text: &str| {
        text.contains("someone") || text.contains("Draft memo") || text.contains("acme")
    };

    let health = standard_except("/api/v1/health", move || {
        Reply::Json(503, private.to_owned())
    });
    let snapshot = health.snapshot();
    assert_eq!(snapshot.reason, Some("daemon_error"));
    let detail = snapshot.detail.expect("detail");
    assert!(!leaks(&detail), "{detail}");
    assert_eq!(detail, "HTTP 503 store_unavailable");

    let sessions = standard_except("/api/v1/sessions?limit=200", move || {
        Reply::Json(500, private.to_owned())
    });
    let value = json(&sessions.snapshot());
    assert_eq!(value["sessions"]["status"], "unavailable");
    let detail = value["sessions"]["detail"].as_str().expect("detail");
    assert!(!leaks(detail), "{detail}");
    assert_eq!(detail, "HTTP 500 store_unavailable");

    // A code outside the safe alphabet is left out rather than quoted.
    let odd = standard_except("/api/v1/health", || {
        Reply::Json(
            503,
            r#"{"error":{"code":"Draft memo","message":"x"}}"#.to_owned(),
        )
    });
    assert_eq!(odd.snapshot().detail.as_deref(), Some("HTTP 503"));

    // A body the parser cannot read is described by position, never quoted.
    let garbled = standard_except("/api/v1/sessions?limit=200", || {
        Reply::Json(200, r#"{"sessions":[{"title":"Draft memo""#.to_owned())
    });
    let value = json(&garbled.snapshot());
    let detail = value["sessions"]["detail"].as_str().expect("detail");
    assert!(!leaks(detail), "{detail}");
}

#[test]
fn slow_session_pages_stop_inside_the_budget_and_leave_room_for_the_rest() {
    // Every page answers after 700 ms and points to another. With a 3 s budget, 1 s kept back
    // and a 1 s page allowance, the read must stop paging in time for familiars and overview.
    let daemon = FakeDaemon::start(|target| {
        if target.starts_with("/api/v1/sessions") {
            Reply::Slow(
                Duration::from_millis(700),
                Box::new(Reply::Json(
                    200,
                    serde_json::json!({"sessions": [session("again", "/r", "running")], "next_cursor": "abc123"})
                        .to_string(),
                )),
            )
        } else {
            standard(target)
        }
    });
    let budget = Budget {
        total: Duration::from_secs(3),
        reserve: Duration::from_secs(1),
        page: Duration::from_secs(1),
    };
    let started = Instant::now();
    let value = json(&snapshot_within(&daemon.home.path, budget));
    let elapsed = started.elapsed();
    assert!(elapsed < Duration::from_secs(3), "{elapsed:?}");
    assert_eq!(value["sessions"]["status"], "ok");
    assert_eq!(value["sessions"]["reason"], "timeout");
    assert_eq!(value["sessions"]["complete"], false);
    let pages = value["sessions"]["items"].as_array().expect("items").len();
    assert!((1..=2).contains(&pages), "{pages} pages");
    assert_eq!(value["familiars"]["status"], "ok");
    assert_eq!(value["overview"]["status"], "ok");
}

#[test]
fn a_roster_over_the_cap_is_refused() {
    let daemon = standard_except("/api/v1/familiars", || {
        let rows: Vec<Value> = (0..=MAX_FAMILIARS)
            .map(|n| serde_json::json!({"id": format!("f{n}"), "display_name": "F"}))
            .collect();
        Reply::Json(200, Value::Array(rows).to_string())
    });
    let value = json(&daemon.snapshot());
    assert_eq!(value["familiars"]["status"], "unavailable");
    assert_eq!(value["familiars"]["reason"], "response_too_large");
    assert_eq!(value["sessions"]["status"], "ok");
}
