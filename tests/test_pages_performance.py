import importlib.util
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("performance", ROOT / "browser-platform/apply-pages-performance.py")
performance = importlib.util.module_from_spec(spec)
spec.loader.exec_module(performance)


class PerformanceTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / ".nojekyll").touch()
        (self.root / "build").mkdir()
        (self.root / "offline-api").mkdir()
        self.preview = self.root / "offline-api-preview.html"
        self.preview.write_text('<html><head></head><body><script type="module">\n  await enableOfflineApiPreview();\n  await import("./build/main-fixture.js");\n</script></body></html>')
        (self.root / "build/main-fixture.js").write_text('import{e as settings}from"./soul_linker-fixture.js";')
        self.settings = self.root / "build/soul_linker-fixture.js"
        self.settings.write_text('const key="ro-survivors:settings";const defaults={' + performance.DEFAULTS + '};')

    def test_only_supported_defaults_and_entry_modified(self):
        performance.apply(self.root)
        self.assertIn(performance.LOW_DEFAULTS, self.settings.read_text())
        self.assertNotIn(performance.DEFAULTS, self.settings.read_text())
        html = self.preview.read_text()
        self.assertLess(html.index('await enableOfflineApiPreview()'), html.index('applyLowResourceProfile();'))
        self.assertLess(html.index('applyLowResourceProfile();'), html.index('await import("./build/main-'))
        self.assertTrue((self.root / "offline-api/pages-performance.mjs").is_file())
        self.assertEqual((self.root / "build/main-fixture.js").read_text(), 'import{e as settings}from"./soul_linker-fixture.js";')

    def test_changed_defaults_rejected_before_writes(self):
        self.settings.write_text('unknown')
        old = self.preview.read_text()
        with self.assertRaises(SystemExit):
            performance.apply(self.root)
        self.assertEqual(self.preview.read_text(), old)
        self.assertFalse((self.root / "offline-api/pages-performance.mjs").exists())

    def test_double_application_rejected(self):
        performance.apply(self.root)
        with self.assertRaises(SystemExit):
            performance.apply(self.root)
