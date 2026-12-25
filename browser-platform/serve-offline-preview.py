"""Loopback-only static preview server for files already present in a checkout.

Does not build, fetch, copy, publish, or simulate any game content.
"""
import argparse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import json
import subprocess
import sys
from urllib.parse import unquote, urlsplit


def check_runtime_files(client, prefix, report_path=None):
    """Check local file availability only; never fetch, copy or read media."""
    required = {"assets/manifest.json"}
    if report_path is not None:
        report = json.loads(report_path.read_text(encoding="utf-8"))
        if not isinstance(report, dict):
            raise ValueError("Invalid client diagnostic report")
        paths = report.get("blockedLocalFetches")
        if not isinstance(paths, list):
            raise ValueError("Invalid client diagnostic report")
        for url in paths:
            if not isinstance(url, str) or not url.startswith(prefix):
                raise ValueError("Diagnostic path is not in the project")
            relative = url[len(prefix):]
            if not re.fullmatch(r"[A-Za-z0-9_./-]{1,160}", relative) or any(
                part in ("", ".", "..") for part in relative.split("/")
            ):
                raise ValueError("Invalid diagnostic resource path")
            required.add(relative)
    missing = []
    for relative in sorted(required):
        file = (client / relative).resolve()
        if not file.is_relative_to(client) or not file.is_file() or file.stat().st_size == 0:
            missing.append(relative)
    sprites=(client / "assets/sprites").resolve()
    if not sprites.is_relative_to(client) or not sprites.is_dir():
        missing.append("assets/sprites/")
    if missing:
        raise ValueError("Missing local runtime files: " + ", ".join(missing))
    print(f"Checked {len(required)} local runtime resource paths; no media read.", flush=True)




def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--prefix", default="coffee-surviors",
                        help="Simulate a project Pages URL subdirectory")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--prepare", action="store_true",
                      help="Check existing local resources, generate opt-in solo preview, then serve")
    mode.add_argument("--check-runtime", action="store_true",
                      help="Check existing local resource paths without generating or serving")
    parser.add_argument("--diagnostic-report", type=Path,
                        help="Optional JSON report from run-client-entry-smoke.cjs")
    args = parser.parse_args()
    if args.diagnostic_report and not (args.prepare or args.check_runtime):
        parser.error("--diagnostic-report requires --prepare or --check-runtime")
    if not 0 <= args.port <= 65535 or not re.fullmatch(r"[A-Za-z0-9_-]+", args.prefix):
        parser.error("Invalid port or project prefix")
    root = Path(__file__).resolve().parents[1]
    client = (root / "client").resolve()
    prefix = "/" + args.prefix + "/"
    if args.prepare or args.check_runtime:
        try:
            check_runtime_files(client, prefix, args.diagnostic_report)
        except (OSError, ValueError) as error:
            parser.error(str(error))
        if args.check_runtime:
            return
        if not (root / "native-engine.mjs").is_file():
            parser.error("Existing generated engine missing; use the checkout's scripts/prepare-client.py first")
        subprocess.run([sys.executable, str(root / "browser-platform/prepare-offline-entry.py"),
                        "--with-native-worker", "--with-regular-runs"], cwd=root, check=True)
    preview = client / "offline-api-preview.html"
    if not preview.is_file():
        parser.error("Missing generated entry. Prepare the offline entry in your existing checkout first.")
    entry = prefix + preview.name

    class PreviewHandler(SimpleHTTPRequestHandler):
        extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                          ".mjs": "text/javascript", ".js": "text/javascript",
                          ".wasm": "application/wasm"}

        def __init__(self, *a, **kw):
            super().__init__(*a, directory=str(client), **kw)

        def end_headers(self):
            self.send_header("X-Robots-Tag", "noindex, nofollow, noarchive")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            super().end_headers()

        def send_head(self):
            # Loopback bind plus a strict Host check prevents remote DNS rebinding.
            port = self.server.server_address[1]
            if self.headers.get("Host", "") not in (f"127.0.0.1:{port}", f"localhost:{port}"):
                self.send_error(403, "Loopback Host required")
                return None
            url = urlsplit(self.path)
            if url.scheme or url.netloc:
                self.send_error(400)
                return None
            if url.path in ("/", prefix):
                self.send_response(302)
                self.send_header("Location", entry)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return None
            if not url.path.startswith(prefix):
                self.send_error(404)
                return None
            relative = unquote(url.path[len(prefix):])
            pieces = relative.split("/")
            if (not relative or any(p in ("", ".", "..") or p.startswith(".") for p in pieces)
                    or chr(92) in relative or chr(0) in relative):
                self.send_error(404)
                return None
            file = (client / relative).resolve()
            if (not file.is_relative_to(client) or not file.is_file()
                    or relative == "index.html" or file == (client / "index.html").resolve()):
                self.send_error(404)
                return None
            # Reuse the standard static handler for GET/HEAD, MIME and range-independent
            # behavior, but never offer a directory listing or the ordinary online entry.
            original = self.path
            try:
                self.path = "/" + url.path[len(prefix):]
                return super().send_head()
            finally:
                self.path = original

        def list_directory(self, path):
            self.send_error(404)
            return None

    with ThreadingHTTPServer(("127.0.0.1", args.port), PreviewHandler) as server:
        port = server.server_address[1]
        print(f"Preview: http://127.0.0.1:{port}{entry}", flush=True)
        print("Local test only. Keep the same host and port to access the same browser storage.", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
