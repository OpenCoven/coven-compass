"""Serve the experimental Compass inspection page against one owner-local Coven socket."""
import argparse
import base64
import hashlib
import hmac
import http.client
import json
import mimetypes
import os
from pathlib import Path
import re
import secrets
import socket
import stat
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlsplit

ASSETS = Path(__file__).resolve().parents[1] / "experimental" / "mission-attempt"
DIST = ASSETS.parents[1] / "dist"
FILES = {"/attempt.html": "text/html", "/attempt.js": "application/javascript", "/attempt.css": "text/css"}


def read_action(endpoint, payload, *, missing_ok=False):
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
        if response.status == 404 and missing_ok:
            return None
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
    return json.dumps({
        "missionId": mission_id,
        "principalId": principal_id,
        "statement": result["task"]["statement"],
        "state": result["state"],
        "submittedAt": result["submittedAt"],
        "attempts": [attempt["attemptId"] for attempt in result["attempts"]],
    }).encode()


def read_attempt(endpoint, selection):
    payload = {"action": "coven.automations.psyche.inspectMissionAttempt.v1", "profile": "coven.psyche.invocation.v1", "expectedPrincipalId": selection["principalId"], "missionId": selection["missionId"], "attemptId": selection["attemptId"]}
    result = read_action(endpoint, payload)
    if not isinstance(result, dict) or any(result.get(k) != v for k, v in selection.items()):
        raise ValueError("selection changed")
    view = dict(selection, verdict=result["verdict"])
    if view["verdict"] == "verified":
        report, digest = result.get("report"), result.get("receiptDigest")
        if not isinstance(report, str) or not isinstance(digest, str) or not re.fullmatch(r"sha256:[0-9a-f]{64}", digest):
            raise ValueError("invalid receipt view")
        view.update(report=report, receiptDigest=digest)
        receipt_id = result.get("receiptId")
        if receipt_id is not None:
            if not isinstance(receipt_id, str) or not re.fullmatch(r"receipt-[0-9a-f]{32}", receipt_id):
                raise ValueError("invalid retained receipt id")
            mission_report = read_action(endpoint, {
                "action": "coven.automations.mission.report.v1",
                "expectedPrincipalId": selection["principalId"],
                "missionId": selection["missionId"],
            }, missing_ok=True)
            if mission_report is not None:
                artifact = mission_report["artifact"]
                canonical = json.dumps(report, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
                if (mission_report["missionId"] != selection["missionId"]
                        or mission_report["principalId"] != selection["principalId"]
                        or mission_report["content"] != report
                        or artifact["kind"] != "report"
                        or artifact["ref"] != f"psyche:receipt:{receipt_id}"
                        or artifact["mediaType"] != "text/markdown"
                        or artifact["bytes"] != len(report.encode("utf-8"))
                        or artifact["digest"] != {"algorithm": "sha256", "canonicalization": "jcs-rfc8785",
                                                  "value": hashlib.sha256(canonical).hexdigest()}):
                    raise ValueError("mission report differs from verified receipt")
                view.update(report=mission_report["content"], reportSource="mission-report")
    elif view["verdict"] != "unresolved":
        raise ValueError("unknown verdict")
    return json.dumps(view).encode()


def serve(endpoint, port, mission_id=None, principal_id=None):
    access = secrets.token_urlsafe(32)
    authorization = ("Bearer " + access).encode("ascii")
    files = {}
    if mission_id:
        # Use only assets in this checkout. The existing Compass renderer uses one
        # inline script and sets presentation styles dynamically.
        files = {
            "/" + item.relative_to(DIST).as_posix(): (item, mimetypes.guess_type(item.name)[0] or "application/octet-stream")
            for item in DIST.rglob("*") if item.is_file() and not item.is_symlink()
        }
        index = (DIST / "index.html").read_bytes()
        sources = re.findall(rb"<script>(.*?)</script>", index, re.DOTALL)
        hashes = [base64.b64encode(hashlib.sha256(source).digest()).decode() for source in sources]
        mission_policy = "script-src 'self'" + "".join(f" 'sha256-{digest}'" for digest in hashes) + "; style-src 'self' 'unsafe-inline';"

    class Handler(BaseHTTPRequestHandler):
        timeout = 15

        def log_message(self, *_args):
            pass  # Request targets can contain owner-local identifiers.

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

        def do_GET(self):
            uri = urlsplit(self.path)
            if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}" or self.headers.get("Sec-Fetch-Site") == "cross-site":
                return self.reply(403)
            if uri.path in FILES:
                return self.reply(200, (ASSETS / uri.path[1:]).read_bytes(), FILES[uri.path])
            if mission_id and (uri.path == "/" or uri.path == "/index.html"):
                return self.reply(200, index, "text/html", policy=mission_policy)
            if uri.path in files:
                path, kind = files[uri.path]
                return self.reply(200, path.read_bytes(), kind)
            mission_view = mission_id and uri.path == "/api/retained-mission" and not uri.query
            if uri.path != "/api/mission-attempt" and not mission_view:
                return self.reply(404)
            credential = self.headers.get("Authorization", "").encode("latin-1")
            if not hmac.compare_digest(credential, authorization):
                return self.reply(403)
            try:
                if mission_view:
                    body = read_mission(endpoint, mission_id, principal_id)
                else:
                    fields = parse_qs(uri.query, strict_parsing=True, max_num_fields=3)
                    if fields.keys() != {"principalId", "missionId", "attemptId"} or any(len(v) != 1 or not re.fullmatch(r"[!-~]{1,255}", v[0]) for v in fields.values()):
                        raise ValueError("invalid inspection selection")
                    selection = {key: value[0] for key, value in fields.items()}
                    if mission_id and (selection["missionId"] != mission_id or selection["principalId"] != principal_id):
                        raise ValueError("selection outside the retained mission")
                    body = read_attempt(endpoint, selection)
            except (ValueError, KeyError, TypeError, OSError, http.client.HTTPException):
                return self.reply(403)
            self.reply(200, body, "application/json")

    with HTTPServer(("127.0.0.1", port), Handler) as server:
        entry = "/?source=retained" if mission_id else "/attempt.html"
        print(f"http://127.0.0.1:{server.server_port}{entry}#access={access}", flush=True)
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
