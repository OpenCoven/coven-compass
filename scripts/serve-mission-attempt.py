"""Serve the experimental Compass inspection page against one owner-local Coven socket."""
import argparse
import hmac
import http.client
import json
import os
from pathlib import Path
import secrets
import socket
import stat
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlsplit

DIST = Path(__file__).resolve().parents[1] / "dist"
FILES = {"/attempt.html": "text/html", "/attempt.js": "application/javascript", "/attempt.css": "text/css"}


def read_attempt(endpoint, selection):
    for path, kind in [(endpoint.parent, stat.S_ISDIR), (endpoint, stat.S_ISSOCK)]:
        info = path.lstat()
        if info.st_uid != os.getuid() or info.st_mode & 0o022 or not kind(info.st_mode):
            raise ValueError("owner socket unavailable")
    payload = {"action": "coven.automations.psyche.inspectMissionAttempt.v1", "profile": "coven.psyche.invocation.v1", "expectedPrincipalId": selection["principalId"], "missionId": selection["missionId"], "attemptId": selection["attemptId"]}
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
        result = json.loads(raw)["result"]
        if any(result.get(k) != v for k, v in selection.items()):
            raise ValueError("selection changed")
        view = dict(selection, verdict=result["verdict"])
        if view["verdict"] == "verified":
            view.update(report=result["report"], receiptDigest=result["receiptDigest"])
        elif view["verdict"] != "unresolved":
            raise ValueError("unknown verdict")
        return json.dumps(view).encode()
    finally:
        connection.close()


def serve(endpoint, port):
    unlock = secrets.token_urlsafe(32)
    session = secrets.token_urlsafe(32)

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_args):
            pass  # Request targets can contain owner-local identifiers or the bootstrap token.

        def reply(self, status, body=b"", kind="text/plain", headers=()):
            self.send_response(status)
            for name, value in headers:
                self.send_header(name, value)
            self.send_header("Content-Type", kind)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            uri = urlsplit(self.path)
            if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}" or self.headers.get("Sec-Fetch-Site") == "cross-site":
                return self.reply(403)
            if hmac.compare_digest(uri.path, "/open/" + unlock):
                return self.reply(303, headers=[("Location", "/attempt.html"), ("Set-Cookie", f"compass_attempt={session}; HttpOnly; SameSite=Strict; Path=/")])
            cookies = SimpleCookie(self.headers.get("Cookie", ""))
            credential = cookies.get("compass_attempt")
            if credential is None or not hmac.compare_digest(credential.value, session):
                return self.reply(403)
            if uri.path in FILES:
                return self.reply(200, (DIST / uri.path[1:]).read_bytes(), FILES[uri.path])
            if uri.path != "/api/mission-attempt":
                return self.reply(404)
            try:
                fields = parse_qs(uri.query, strict_parsing=True, max_num_fields=3)
                if fields.keys() != {"principalId", "missionId", "attemptId"} or any(len(v) != 1 or not 0 < len(v[0]) <= 255 for v in fields.values()):
                    raise ValueError("invalid inspection selection")
                body = read_attempt(endpoint, {k: v[0] for k, v in fields.items()})
            except (ValueError, KeyError, TypeError, OSError, http.client.HTTPException):
                return self.reply(403)
            self.reply(200, body, "application/json")

    with HTTPServer(("127.0.0.1", port), Handler) as server:
        print(f"http://127.0.0.1:{server.server_port}/open/{unlock}", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--socket", type=Path, required=True)
    parser.add_argument("--port", type=int, default=0)
    args = parser.parse_args()
    serve(args.socket.absolute(), args.port)
