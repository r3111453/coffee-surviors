"""Infrastructure tests for literal repository configuration extraction."""
from pathlib import Path
import runpy
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[1]
read=runpy.run_path(str(ROOT/"browser-platform"/"prepare-worker-engine.py"))["read_environment_settings"]

class EnvironmentExtraction(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        (self.root/"scripts").mkdir()
        (self.root/"patches").mkdir()
        defaults={"stageMonsters":{},"difficulty":None,"stages":{},"rewardRules":{},"drops":{},"cardRates":{},"equipmentRates":{},"refine":{}}
        (self.root/"scripts"/"environment.py").write_text("DEFAULT = "+repr(defaults),encoding="utf-8")

    def patch(self,filename,data):
        (self.root/"patches"/filename).write_text(data,encoding="utf-8")

    def test_order_and_null_removal(self):
        self.patch("0002_next.py","PATCH = {'stageMonsters': {'fixture': None}, 'stages': {'fixture': 3}, 'difficulty': None}")
        self.patch("0001_first.py","PATCH = {'stageMonsters': {'fixture': ['sample']}, 'stages': {'fixture': 2}, 'difficulty': 4}")
        result=read(self.root)
        self.assertEqual(result["stageMonsters"],{})
        self.assertEqual(result["stages"],{"fixture":3})
        self.assertIsNone(result["difficulty"])

    def test_unsupported_settings_fail_closed(self):
        self.patch("0001_first.py","PATCH = {'talents': {'sample': 1}}")
        with self.assertRaises(SystemExit):
            read(self.root)

    def test_nonliteral_is_not_executed(self):
        self.patch("0001_first.py","PATCH = __import__('os').getcwd()")
        with self.assertRaises((ValueError,SystemExit)):
            read(self.root)

    def test_invalid_mapping_fails_closed(self):
        self.patch("0001_first.py","PATCH = {'stageMonsters': []}")
        with self.assertRaises(SystemExit):
            read(self.root)

    def test_current_checkout_has_required_snapshot(self):
        result=read(ROOT)
        self.assertTrue(all(k in result for k in ("drops","cardRates","equipmentRates","stageMonsters","refine")))

if __name__=="__main__":
    unittest.main()
