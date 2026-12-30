import importlib.util
import json
import runpy
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("stage", ROOT / "browser-platform/stage-pages.py")
stage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stage)


class StageTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.client = self.root / "client"
        self.client.mkdir()
        self.output = self.root / "site"
        for name in stage.DIRS:
            (self.client / name).mkdir()
        html = '<html><head></head><body><script type="module">await import("./offline-api/offline-bootstrap.mjs")</script></body></html>'
        for name in stage.FILES:
            (self.client / name).write_text(html if name.endswith(".html") else "fixture")
        (self.client / "index.html").write_text("original")
        (self.client / "offline-api/backup-manager.html").write_text(html)
        for name in ("offline-bootstrap.mjs", "local-api.mjs", "local-store.mjs", "backup-manager.mjs"):
            (self.client / "offline-api" / name).write_text("export {};")
        (self.client / "assets/fixture.json").write_text("{}")

    def run_stage(self):
        stage.stage(self.client, self.output, ROOT / "browser-platform/prepare-pages-root.py")

    def test_stage_preserves_original_and_adds_noindex(self):
        self.run_stage()
        self.assertEqual((self.client / "index.html").read_text(), "original")
        self.assertTrue((self.output / ".nojekyll").is_file())
        self.assertEqual((self.output / "robots.txt").read_text().splitlines(),
                         ["User-agent: *", "Disallow: /"])
        for file in self.output.rglob("*.html"):
            self.assertIn(stage.ROBOTS, file.read_text())
        self.assertEqual((self.output / "assets/fixture.json").read_text(), "{}")

    def test_crawler_file_stays_out_of_offline_shell(self):
        self.run_stage()
        apply_cache = runpy.run_path(str(ROOT / "browser-platform/apply-pages-cache.py"))["apply"]
        apply_cache(self.output)
        manifest = json.loads((self.output / "cache-manifest.json").read_text())
        self.assertIn("index.html", manifest)
        self.assertNotIn("robots.txt", manifest)
        self.assertTrue((self.output / "robots.txt").is_file())

    def test_offline_module_uses_canonical_url_without_changing_checkout(self):
        original = self.client / "build/main-fixture.js"
        standalone = self.client / "build/main-fixture-offline.js"
        original.write_text('export const transport="online";')
        standalone.write_text('export const transport="offline";')
        preview = self.client / "offline-api-preview.html"
        preview.write_text('<html><head></head><body><script type="module">await import("./offline-api/offline-bootstrap.mjs");await import("./build/main-fixture-offline.js")</script></body></html>')
        self.run_stage()
        self.assertEqual(original.read_text(), 'export const transport="online";')
        self.assertEqual(standalone.read_text(), 'export const transport="offline";')
        self.assertEqual((self.output / "build/main-fixture.js").read_text(), standalone.read_text())
        self.assertFalse((self.output / "build/main-fixture-offline.js").exists())
        self.assertIn('await import("./build/main-fixture.js")', (self.output / "offline-api-preview.html").read_text())

    def test_missing_offline_module_fails_closed(self):
        preview = self.client / "offline-api-preview.html"
        preview.write_text('<html><head></head><body><script type="module">await import("./offline-api/offline-bootstrap.mjs");await import("./build/main-fixture-offline.js")</script></body></html>')
        with self.assertRaises(SystemExit):
            self.run_stage()
        self.assertFalse(self.output.exists())

    def test_lfs_pointer_fails_closed_and_cleans_output(self):
        (self.client / "assets/fixture.json").write_text("version https://git-lfs.github.com/spec/v1\noid sha256:abc\nsize 123")
        with self.assertRaises(SystemExit):
            self.run_stage()
        self.assertFalse(self.output.exists())

    def test_refuses_existing_output(self):
        self.output.mkdir()
        (self.output / "keep").write_text("keep")
        with self.assertRaises(SystemExit):
            self.run_stage()
        self.assertEqual((self.output / "keep").read_text(), "keep")


if __name__ == "__main__":
    unittest.main(verbosity=2)
