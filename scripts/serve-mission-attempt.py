"""Serve the experimental Compass inspection page against one owner-local Coven socket."""
import argparse
import base64
import hashlib
import hmac
import http.client
import json
import mimetypes
import os
import re
from pathlib import Path
import secrets
import socket
import stat
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlsplit

DIST = Path(__file__).resolve().parents[1] / "dist"
FILES = {"/attempt.html": "text/html", "/attempt.js": "application/javascript", "/attempt.css": "text/css"}


def read_action(endpoint, payload):
    for path, kind in [(endpoint.parent, stat.S_ISDIR), (endpoint, stat.S_ISSOCK)]:
        info = path.lstat()
        if info.st_uid != os.getuid() or info.st_mode & 0o022 or not kind(info.st_mode):
            raise ValueError("owner socket unavailable")
    connection = http.client.HTTPConnection("localhost", timeout=15)
    try:
        connection.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        connection.sock.settimeout(15)
        connection.sock.connect(str(endpoint))
        connection.request("POST", "/api/v1/actions", json.dumps(payload), {"Content-Type": "application/json"})
        response = connection.getresponse()
        if response.status != 200:
            raise ValueError("inspection unavailable")
        raw = response.read(16385)
        if len(raw) > 16384:
            raise ValueError("inspection too large")
        return json.loads(raw)["result"]
    finally:
        connection.close()


def read_mission(endpoint, mission_id, principal_id):
    result = read_action(endpoint, {
        "action": "coven.automations.mission.get.v1",
        "missionId": mission_id,
        "expectedPrincipalId": principal_id,
    })
    if (result["missionId"] != mission_id or result["principal"]["principalId"] != principal_id
            or result["envelope"]["id"] != "retention-report.1"):
        raise ValueError("mission unavailable")
    attempts = [attempt["attemptId"] for attempt in result["attempts"]]
    return {
        "missionId": mission_id,
        "principalId": principal_id,
        "statement": result["task"]["statement"],
        "state": result["state"],
        "submittedAt": result["submittedAt"],
        "attempts": attempts,
    }


def read_attempt(endpoint, selection):
    result = read_action(endpoint, {
        "action": "coven.automations.psyche.inspectMissionAttempt.v1",
        "profile": "coven.psyche.invocation.v1",
        "expectedPrincipalId": selection["principalId"],
        "missionId": selection["missionId"],
        "attemptId": selection["attemptId"],
    })
    if any(result.get(k) != v for k, v in selection.items()):
        raise ValueError("selection changed")
    view = dict(selection, verdict=result["verdict"])
    if view["verdict"] == "verified":
        view.update(report=result["report"], receiptDigest=result["receiptDigest"])
    elif view["verdict"] != "unresolved":
        raise ValueError("unknown verdict")
    return view


def serve(endpoint, port, mission_id=None, principal_id=None):
    files = dict(FILES)
    mission_policy = None
    if mission_id:
        # Only paths from this checkout are served. The app uses one inline script
        # and sets presentation styles dynamically.
        files.update({
            "/" + item.relative_to(DIST).as_posix(): mimetypes.guess_type(item.name)[0] or "application/octet-stream"
            for item in DIST.rglob("*") if item.is_file() and not item.is_symlink()
        })
        index = (DIST / "index.html").read_bytes()
        sources = re.findall(rb"<script>(.*?)</script>", index, re.DOTALL)
        hashes = [base64.b64encode(hashlib.sha256(source).digest()).decode() for source in sources]
        mission_policy = "script-src 'self'" + "".join(f" 'sha256-{digest}'" for digest in hashes) + "; style-src 'self' 'unsafe-inline';"
    unlock = secrets.token_urlsafe(32)
    session = secrets.token_urlsafe(32)

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_args):
            pass  # Request targets can contain owner-local identifiers or the bootstrap token.

        def reply(self, status, body=b"", kind="text/plain", headers=(), policy=""):
            self.send_response(status)
            for name, value in headers:
                self.send_header(name, value)
            self.send_header("Content-Type", kind)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; " + policy)
            self.end_headers()
            self.wfile.write(body)

        def attempt_selection(self, query):
            fields = parse_qs(query, strict_parsing=True, max_num_fields=3)
            if fields.keys() != {"principalId", "missionId", "attemptId"} or any(len(v) != 1 or not 0 < len(v[0]) <= 255 for v in fields.values()):
                raise ValueError("invalid inspection selection")
            selection = {key: value[0] for key, value in fields.items()}
            if mission_id and (selection["missionId"] != mission_id or selection["principalId"] != principal_id):
                raise ValueError("selection outside the retained mission")
            return selection

        def do_GET(self):
            uri = urlsplit(self.path)
            if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}" or self.headers.get("Sec-Fetch-Site") == "cross-site":
                return self.reply(403)
            if hmac.compare_digest(uri.path.encode(), ("/open/" + unlock).encode()):
                location = "/?source=retained" if mission_id else "/attempt.html"
                return self.reply(303, headers=[("Location", location), ("Set-Cookie", f"compass_attempt={session}; HttpOnly; SameSite=Strict; Path=/")])
            cookies = SimpleCookie(self.headers.get("Cookie", ""))
            credential = cookies.get("compass_attempt")
            if credential is None or not hmac.compare_digest(credential.value.encode(), session.encode()):
                return self.reply(403)
            if mission_id and (uri.path == "/" or uri.path == "/index.html"):
                return self.reply(200, index, "text/html", policy=mission_policy)
            if uri.path in files:
                return self.reply(200, (DIST / uri.path[1:]).read_bytes(), files[uri.path])
            try:
                if mission_id and uri.path == "/api/retained-mission" and not uri.query:
                    body = read_mission(endpoint, mission_id, principal_id)
                elif uri.path == "/api/mission-attempt":
                    body = read_attempt(endpoint, self.attempt_selection(uri.query))
                else:
                    return self.reply(404)
            except (ValueError, KeyError, TypeError, OSError, http.client.HTTPException):
                return self.reply(403)
            self.reply(200, json.dumps(body).encode(), "application/json")

    with HTTPServer(("127.0.0.1", port), Handler) as server:
        print(f"http://127.0.0.1:{server.server_port}/open/{unlock}", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--socket", type=Path, required=True)
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--mission", help="Retained Coven mission ID to open in Compass")
    parser.add_argument("--principal", help="Expected owner principal for that mission")
    args = parser.parse_args()
    if bool(args.mission) != bool(args.principal):
        parser.error("--mission and --principal are required together")
    serve(args.socket.absolute(), args.port, args.mission, args.principal)
