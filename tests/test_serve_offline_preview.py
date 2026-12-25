"""Synthetic-file tests; no game files or media are served."""
import http.client
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]


class LocalPreviewServerTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        platform = root / "browser-platform"
        platform.mkdir()
        self.client = root / "client"
        self.client.mkdir()
        self.script = platform / "serve-offline-preview.py"
        shutil.copyfile(ROOT / "browser-platform" / self.script.name, self.script)
        (self.client / "offline-api-preview.html").write_text("<html>fixture</html>")
        (self.client / "index.html").write_text("online entry")
        (self.client / "offline-api").mkdir()
        (self.client / "offline-api" / "test.mjs").write_text("export {};")
        (self.client / ".hidden").write_text("private")
        outside = root / "outside.txt"
        outside.write_text("outside")
        (self.client / "outside.txt").symlink_to(outside)
        self.server = subprocess.Popen([sys.executable, str(self.script), "--port", "0"],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
        self.addCleanup(self.stop)
        line = self.server.stdout.readline().strip()
        self.assertTrue(line.startswith("Preview: "), line)
        self.url = urlsplit(line.removeprefix("Preview: "))

    def stop(self):
        self.server.terminate()
        self.server.wait(timeout=5)
        self.server.stdout.close()

    def request(self, path, method="GET", headers=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.url.port, timeout=5)
        try:
            connection.request(method, path, headers=headers or {})
            response = connection.getresponse()
            return response.status, dict(response.getheaders()), response.read()
        finally:
            connection.close()

    def test_root_redirect_and_preview(self):
        status, headers, _ = self.request("/")
        self.assertEqual(status, 302)
        self.assertEqual(headers["Location"], self.url.path)
        status, headers, body = self.request(self.url.path)
        self.assertEqual(status, 200)
        self.assertEqual(body, b"<html>fixture</html>")
        self.assertEqual(headers["X-Robots-Tag"], "noindex, nofollow, noarchive")
        self.assertEqual(headers["Cache-Control"], "no-store")

    def test_module_mime_and_head(self):
        status, headers, body = self.request("/coffee-surviors/offline-api/test.mjs", "HEAD")
        self.assertEqual(status, 200)
        self.assertEqual(headers["Content-type"], "text/javascript")
        self.assertEqual(body, b"")

    def test_online_entry_listing_hidden_files_escape_and_writes_denied(self):
        for path in ("/coffee-surviors/index.html", "/coffee-surviors/offline-api/",
                     "/coffee-surviors/.hidden", "/coffee-surviors/outside.txt",
                     "/coffee-surviors/%2e%2e/outside.txt", "/api/health"):
            with self.subTest(path=path):
                self.assertEqual(self.request(path)[0], 404)
        self.assertEqual(self.request(self.url.path, "POST")[0], 501)

    def test_non_loopback_host_denied(self):
        self.assertEqual(self.request(self.url.path, headers={"Host": "example.invalid"})[0], 403)


if __name__ == "__main__":
    unittest.main(verbosity=2)
