"""Regression tests for generated entries using synthetic HTML only."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
UTILITIES = ("local-store.mjs", "local-api.mjs", "offline-bootstrap.mjs",
             "backup-manager.html", "backup-manager.mjs")
ENTRY = '<script type="module" crossorigin src="./build/main-fixture.js"></script>'
ORIGINAL = '<!doctype html><html><head><title>Fixture</title></head><body>' + ENTRY + '</body></html>'
ROBOTS = '<meta name="robots" content="noindex, nofollow, noarchive">'


class OfflineEntryTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.client = self.root / "client"
        self.platform = self.root / "browser-platform"
        self.client.mkdir()
        self.platform.mkdir()
        self.index = self.client / "index.html"
        self.index.write_text(ORIGINAL, encoding="utf-8")
        for name in (*UTILITIES, "prepare-offline-entry.py"):
            shutil.copyfile(ROOT / "browser-platform" / name, self.platform / name)
        # A stub records invocation without building or fetching any game content.
        (self.platform / "prepare-worker-engine.py").write_text(
            "from pathlib import Path\n"
            "Path(__file__).with_name('worker-called').touch()\n", encoding="utf-8")
        self.preview = self.client / "offline-api-preview.html"
        self.output = self.client / "offline-api"

    def prepare(self, *flags):
        return subprocess.run([sys.executable, str(self.platform / "prepare-offline-entry.py"),
                               *flags], capture_output=True, text=True, cwd=self.root)

    def assert_not_generated(self):
        self.assertFalse(self.preview.exists())
        self.assertFalse(self.output.exists())
        self.assertFalse((self.platform / "worker-called").exists())

    def test_preview_stages_backup_tools_without_mutating_original(self):
        result = self.prepare()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.index.read_text(encoding="utf-8"), ORIGINAL)
        html = self.preview.read_text(encoding="utf-8")
        self.assertIn(ROBOTS, html)
        self.assertIn('await import("./offline-api/offline-bootstrap.mjs")', html)
        self.assertIn('nativeWorker:false,regularRuns:false', html)
        self.assertIn('await import("./build/main-fixture.js")', html)
        self.assertIn('root.dataset.offlineStartup = "module-loaded"', html)
        self.assertIn('root.dataset.offlineStartup = "failed"', html)
        self.assertIn('backup.href = "./offline-api/backup-manager.html"', html)
        self.assertNotIn(ENTRY, html)
        self.assertEqual({p.name for p in self.output.iterdir()}, set(UTILITIES))
        for name in UTILITIES:
            self.assertEqual((self.output / name).read_bytes(),
                             (self.platform / name).read_bytes())
        backup = (self.output / "backup-manager.html").read_text(encoding="utf-8")
        self.assertIn(ROBOTS, backup)
        self.assertIn('src="./backup-manager.mjs"', backup)
        self.assertIn("'./local-api.mjs'", (self.output / "backup-manager.mjs").read_text(encoding="utf-8"))
        self.assertFalse((self.platform / "worker-called").exists())

    def test_native_worker_flags(self):
        result = self.prepare("--with-native-worker", "--with-regular-runs")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('nativeWorker:true,regularRuns:true', self.preview.read_text(encoding="utf-8"))
        self.assertTrue((self.platform / "worker-called").is_file())

    def test_regular_runs_requires_worker(self):
        self.assertNotEqual(self.prepare("--with-regular-runs").returncode, 0)
        self.assert_not_generated()

    def test_missing_head_rejected_before_worker_or_copy(self):
        self.index.write_text('<html><body>' + ENTRY + '</body></html>', encoding="utf-8")
        self.assertNotEqual(self.prepare("--with-native-worker").returncode, 0)
        self.assert_not_generated()

    def test_duplicate_entry_rejected(self):
        self.index.write_text(ORIGINAL.replace(ENTRY, ENTRY + ENTRY), encoding="utf-8")
        self.assertNotEqual(self.prepare().returncode, 0)
        self.assert_not_generated()

    def test_missing_utility_rejected_before_worker_or_copy(self):
        (self.platform / "backup-manager.mjs").unlink()
        self.assertNotEqual(self.prepare("--with-native-worker").returncode, 0)
        self.assert_not_generated()


if __name__ == "__main__":
    unittest.main(verbosity=2)
