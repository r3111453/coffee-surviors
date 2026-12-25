"""Loopback-only static preview server for files already present in a checkout.

Does not build, fetch, copy, publish, or simulate any game content.
"""
import argparse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
from urllib.parse import unquote, urlsplit


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--prefix", default="coffee-surviors",
                        help="Simulate a project Pages URL subdirectory")
    args = parser.parse_args()
    if not 0 <= args.port <= 65535 or not re.fullmatch(r"[A-Za-z0-9_-]+", args.prefix):
        parser.error("Invalid port or project prefix")
    client = (Path(__file__).resolve().parents[1] / "client").resolve()
    preview = client / "offline-api-preview.html"
    if not preview.is_file():
        parser.error("Missing generated entry. Prepare the offline entry in your existing checkout first.")
    prefix = "/" + args.prefix + "/"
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
