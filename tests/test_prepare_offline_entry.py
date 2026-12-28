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
        (self.client / "build").mkdir()
        (self.client / "build/main-fixture.js").write_text("export {};", encoding="utf-8")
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

    def test_local_transport_copy_preserves_original(self):
        original = self.client / "build/main-fixture.js"
        source = 'function WR(){const a=nd();return a?a.fetch.bind(a):fetch}\nconst splash="/splash/geffen.jpg", mask="/splash/geffen-mask.svg";export {};'
        source += '\nlet $v=false;const $0=()=>$v, placeholder=0;class Fixture{async pickLobby(){if(this.picking||!this.net)return;}firstVisit(){for(const e of Pm){}}}function watch(){!c&&!a.dev&&a.id!=="dev"&&Uc()&&(mu=new HG());}'
        source += ('\nQ7(),ec||v4(),I4();async function Rb(a=!1){'
                   'for(const t of await navigator.serviceWorker.getRegistrations())await t.unregister();'
                   'return location.reload(),!0}async function x4(a){}')
        original.write_text(source, encoding="utf-8")
        result = self.prepare("--with-local-client-transport")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(original.read_text(encoding="utf-8"), source)
        generated = self.client / "build/main-fixture-offline.js"
        self.assertIn("function WR(){return globalThis.fetch.bind(globalThis)}", generated.read_text(encoding="utf-8"))
        self.assertIn('"./splash/geffen.jpg"', generated.read_text(encoding="utf-8"))
        self.assertIn('"./splash/geffen-mask.svg"', generated.read_text(encoding="utf-8"))
        offline = generated.read_text(encoding="utf-8")
        self.assertIn('Q7(),ec||M4(),I4()', offline)
        self.assertIn('async function Rb(){return false}async function x4(a){}', offline)
        self.assertNotIn('getRegistrations()', offline)
        self.assertNotIn('location.reload()', offline)
        self.assertIn('const $0=()=>true,', generated.read_text(encoding="utf-8"))
        self.assertIn('firstVisit(){if($0())return;', generated.read_text(encoding="utf-8"))
        self.assertIn('async pickLobby(){if($0()||', generated.read_text(encoding="utf-8"))
        self.assertIn('await import("./build/main-fixture-offline.js")', self.preview.read_text(encoding="utf-8"))

    def test_changed_worker_recovery_stops_offline_build(self):
        original = self.client / "build/main-fixture.js"
        original.write_text('function WR(){const a=nd();return a?a.fetch.bind(a):fetch}'
                            'Q7(),ec||v4(),I4();async function Rb(a=!1){return true}'
                            'async function x4(a){}', encoding="utf-8")
        result = self.prepare("--with-local-client-transport")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Original worker recovery changed", result.stderr)
        self.assertFalse((self.client / "build/main-fixture-offline.js").exists())

    def test_unknown_local_transport_rejected(self):
        result = self.prepare("--with-local-client-transport")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Original API transport changed", result.stderr)
        self.assert_not_generated()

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


    def test_missing_client_module_rejected_before_worker_or_copy(self):
        (self.client / "build/main-fixture.js").unlink()
        result = self.prepare("--with-native-worker")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Missing files: ./build/main-fixture.js", result.stderr)
        self.assert_not_generated()

    def test_missing_stylesheet_and_preload_reported_together(self):
        extra = '<link rel="stylesheet" href="./build/theme.css"><link rel="modulepreload" href="./build/chunk.js">'
        self.index.write_text(ORIGINAL.replace("</head>", extra + "</head>"), encoding="utf-8")
        result = self.prepare()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("./build/theme.css", result.stderr)
        self.assertIn("./build/chunk.js", result.stderr)
        self.assert_not_generated()

    def test_present_stylesheet_and_preload_allow_generation(self):
        (self.client / "build/theme.css").write_text("", encoding="utf-8")
        (self.client / "build/chunk.js").write_text("export {};", encoding="utf-8")
        extra = '<link rel="stylesheet" href="./build/theme.css?v=1"><link rel="modulepreload" href="./build/chunk.js">'
        self.index.write_text(ORIGINAL.replace("</head>", extra + "</head>"), encoding="utf-8")
        result = self.prepare()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Verified 3 local", result.stdout)

    def test_external_and_root_relative_dependencies_rejected(self):
        extra = '<script src="https://offline.invalid/test.js"></script><link rel="stylesheet" href="/theme.css">'
        self.index.write_text(ORIGINAL.replace("</head>", extra + "</head>"), encoding="utf-8")
        result = self.prepare()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Not project-relative", result.stderr)
        self.assert_not_generated()

    def test_parent_directory_and_base_href_rejected(self):
        for extra in ('<script src="../outside.js"></script>', '<base href="/">'):
            with self.subTest(extra=extra):
                self.index.write_text(ORIGINAL.replace("</head>", extra + "</head>"), encoding="utf-8")
                self.assertNotEqual(self.prepare().returncode, 0)
                self.assert_not_generated()


    def test_check_only_validates_without_generating(self):
        result = self.prepare("--check-only")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("no output generated", result.stdout)
        self.assert_not_generated()

    def test_committed_entry_checked_without_client_checkout(self):
        def git(*args):
            subprocess.run(["git", *args], cwd=self.root, check=True, capture_output=True)
        git("init", "-q")
        git("add", "client")
        git("-c", "user.email=fixture@example.invalid", "-c", "user.name=Fixture", "commit", "-qm", "fixture")
        shutil.rmtree(self.client)
        result = self.prepare("--check-tracked")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse(self.client.exists())
        self.assert_not_generated()

    def test_committed_missing_dependency_is_reported(self):
        def git(*args):
            subprocess.run(["git", *args], cwd=self.root, check=True, capture_output=True)
        git("init", "-q")
        git("add", "client/index.html")
        git("-c", "user.email=fixture@example.invalid", "-c", "user.name=Fixture", "commit", "-qm", "fixture")
        # The file is on disk but not in this commit; the tracked check must reject it.
        result = self.prepare("--check-tracked")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("./build/main-fixture.js", result.stderr)
        self.assert_not_generated()

    def test_check_mode_rejects_worker_generation_flags(self):
        self.assertNotEqual(self.prepare("--check-only", "--with-native-worker").returncode, 0)
        self.assert_not_generated()


if __name__ == "__main__":
    unittest.main(verbosity=2)
