import importlib.util
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("pages_root", ROOT / "browser-platform/prepare-pages-root.py")
pages = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pages)
META = '<meta name="robots" content="noindex, nofollow, noarchive">'


class PagesRootTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / "offline-api").mkdir()
        (self.root / "offline-api-preview.html").write_text(
            META + '<script type="module">await import("./offline-api/offline-bootstrap.mjs")</script>')
        (self.root / "offline-api/backup-manager.html").write_text(META)
        for file in pages.MODULES:
            (self.root / file).write_text("export {};")

    def test_pages_redirect_is_relative_noindex_and_idempotent(self):
        preview = (self.root / "offline-api-preview.html").read_bytes()
        pages.prepare(self.root)
        pages.prepare(self.root)
        index = (self.root / "index.html").read_text()
        self.assertIn("url=./offline-api-preview.html", index)
        self.assertIn(META, index)
        self.assertTrue((self.root / ".nojekyll").is_file())
        self.assertEqual((self.root / "offline-api-preview.html").read_bytes(), preview)
        self.assertFalse((self.root / "assets").exists())

    def test_original_index_not_overwritten(self):
        index = self.root / "index.html"
        index.write_text("existing original entry")
        with self.assertRaises(SystemExit):
            pages.prepare(self.root)
        self.assertEqual(index.read_text(), "existing original entry")
        self.assertFalse((self.root / ".nojekyll").exists())

    def test_missing_module_stops_before_writing(self):
        (self.root / pages.MODULES[0]).unlink()
        with self.assertRaises(SystemExit):
            pages.prepare(self.root)
        self.assertFalse((self.root / "index.html").exists())

    def test_missing_noindex_stops_before_writing(self):
        (self.root / "offline-api/backup-manager.html").write_text("<html></html>")
        with self.assertRaises(SystemExit):
            pages.prepare(self.root)
        self.assertFalse((self.root / "index.html").exists())


if __name__ == "__main__":
    unittest.main(verbosity=2)
