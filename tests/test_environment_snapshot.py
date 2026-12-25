import importlib.util
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("prepare", ROOT / "browser-platform/prepare-worker-engine.py")
prepare = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prepare)


class EnvironmentSnapshotTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        (self.root / "scripts").mkdir()
        (self.root / "patches").mkdir()
        defaults = {key: {} for key in (*prepare.RUN_FIELDS, "refine")}
        defaults["difficulty"] = None
        defaults["synthetic"] = {"enabled": True}
        (self.root / "scripts/environment.py").write_text("DEFAULT = " + repr(defaults))

    def patch(self, name, settings):
        (self.root / "patches" / name).write_text("PATCH = " + repr(settings))

    def test_default_snapshot_and_selected_subset(self):
        snapshot = prepare.read_environment_snapshot(self.root)
        self.assertEqual(snapshot["revision"], 0)
        self.assertEqual(snapshot["talentVersions"], {})
        self.assertEqual(snapshot["settings"]["synthetic"], {"enabled": True})
        self.assertNotIn("synthetic", prepare.read_environment_settings(self.root))

    def test_effective_patch_revision_and_noop(self):
        self.patch("0001_fixture.py", {"difficulty": 2})
        self.patch("0002_same.py", {"difficulty": 2})
        self.patch("0003_remove.py", {"difficulty": None})
        snapshot = prepare.read_environment_snapshot(self.root)
        self.assertEqual(snapshot["revision"], 2)
        self.assertIsNone(snapshot["settings"]["difficulty"])

    def test_unsupported_override_is_not_silently_exported(self):
        self.patch("0001_unsupported.py", {"synthetic": {"enabled": False}})
        with self.assertRaises(SystemExit):
            prepare.read_environment_snapshot(self.root)


    def test_uses_existing_talent_projection_without_importing_module(self):
        path = self.root / "scripts/environment.py"
        with path.open("a") as stream:
            stream.write("\nraise RuntimeError('must not import original module')\n"
                         "def talent_snapshot(settings, job=None):\n"
                         "    return {'fixture': settings['synthetic']}\n")
        settings = prepare.read_environment_snapshot(self.root)["settings"]
        self.assertEqual(prepare.read_native_talent_snapshot(settings, self.root),
                         {"fixture": {"enabled": True}})


if __name__ == "__main__":
    unittest.main(verbosity=2)
