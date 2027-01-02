import hashlib
import importlib.util
from unittest.mock import patch
import json
import runpy
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("stage", ROOT / "browser-platform/stage-pages.py")
stage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stage)


class JobArtTest(unittest.TestCase):
    def test_performer_lookups(self):
        check = runpy.run_path(str(ROOT / "tests/audit-pages-assets.py"))["check_job_art"]
        catalog = {"jobs": [{"id": "bard", "icon": "job_bard"}],
                   "nodes": {"skill": {"icon": "cg_arrowvulcan"}}}
        icons = {key: f"icons/{key}.png" for key in ("job_bard", "job_dancer", "cg_arrowvulcan")}
        body = {g: {"json": f"parts/body_bard_{g}.json"} for g in ("m", "f")}
        assets = {"icons": icons, "characters": {"bodies": {"bard": body}}}
        self.assertEqual(check(assets, catalog), {"assets/" + path for path in icons.values()})
        for key in icons:
            with self.subTest(missing=key), patch.dict(icons):
                del icons[key]
                with self.assertRaisesRegex(ValueError, key):
                    check(assets, catalog)
        with patch.dict(icons, job_dancer=icons["job_bard"]):
            with self.assertRaisesRegex(ValueError, "job_dancer"):
                check(assets, catalog)
        with patch.dict(body, f=body["m"]):
            with self.assertRaisesRegex(ValueError, "bard/f"):
                check(assets, catalog)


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

    def test_wall_repair_is_specific_to_staged_source_bytes(self):
        maps = self.client / "assets/maps"
        quad = stage.WALL_QUAD
        left = quad.pack(*range(20))
        right = quad.pack(*reversed(range(20)))
        broken = quad.pack(*([float("nan")] * 20))
        source = left + broken + broken + right
        digest = hashlib.sha256(source).hexdigest()
        for name in ("ship", "other", "replaced"):
            folder = maps / name
            folder.mkdir(parents=True)
            (folder / "walls.bin").write_bytes(source if name != "replaced" else right * 4)
            (folder / "walk.bin").write_bytes(source)
        repairs = {"ship": (digest, 1, 3), "replaced": (digest, 1, 3)}
        with patch.object(stage, "WALL_REPAIRS", repairs):
            self.run_stage()
            stage.repair_staged_walls(self.output)
        staged = self.output / "assets/maps"
        self.assertEqual((staged / "ship/walls.bin").read_bytes(), left + right)
        self.assertEqual((staged / "replaced/walls.bin").read_bytes(), right * 4)
        self.assertEqual((staged / "other/walls.bin").read_bytes(), source)
        self.assertEqual((staged / "ship/walk.bin").read_bytes(), source)
        self.assertEqual((maps / "ship/walls.bin").read_bytes(), source)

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

    def add_renderer(self):
        chunk = self.client / "build/soul_linker-fixture.js"
        chunk.write_text("const o=_1(t,e.gender),s=lV(e.gender,e.hair);"
                         "const i=b=>b?C0(b,0):Promise.resolve(void 0),l=[a.headLow,a.headMid,a.headTop];"
                         "Promise.all([C0(o.json,e.cloth),C0(s.json,e.hairColor),i(a.weapon)]);"
                         "const result={body:c,head:u,weapon:m,shield:h,cart:p}")
        parts = self.client / "assets/parts"
        parts.mkdir()
        heads = {}
        for gender in ("m", "f"):
            heads[gender] = {}
            for style in ("1", "2"):
                name = f"head_{style}_{gender}"
                heads[gender][style] = {"json": "parts/" + name + ".json"}
                atlas = {"image": name + ".png", "palette": name + ".pal.png"}
                (parts / (name + ".json")).write_text(json.dumps(atlas))
                for filename in atlas.values():
                    (parts / filename).write_bytes(b"fixture")
        # Storage CI checks out only browser-platform and tests.
        jobs = [{"id": job} for job in ("swordsman", "mage", "knight", "crusader", "thief")]
        jobs.append({"id": "rogue", "base": "thief"})
        catalog = self.root / "talents.json"
        catalog.write_text(json.dumps({"jobs": jobs}))
        override = patch.object(stage, "JOB_CATALOG", catalog)
        override.start()
        self.addCleanup(override.stop)
        bodies = {job["id"]: {g: {"json": f"parts/body_{job['id']}_{g}.json"} for g in "mf"}
                  for job in jobs}
        (self.client / "assets/manifest.json").write_text(json.dumps(
            {"characters": {"heads": heads, "bodies": bodies}}))
        return chunk

    def test_wrong_gender_fallback_body_blocks_publication(self):
        self.add_renderer()
        manifest = self.client / "assets/manifest.json"
        manifest.write_text(manifest.read_text().replace("body_thief_f.json", "body_thief_m.json"))
        with self.assertRaisesRegex(SystemExit, "Unexpected fallback body"):
            stage.protect_legacy_hair(self.client)

    def test_missing_fallback_palette_blocks_publication(self):
        self.add_renderer()
        (self.client / "assets/parts/head_1_m.pal.png").unlink()
        with self.assertRaisesRegex(SystemExit, "Missing fallback"):
            stage.protect_legacy_hair(self.client)

    def test_missing_second_head_blocks_publication(self):
        self.add_renderer()
        (self.client / "assets/parts/head_2_f.png").unlink()
        with self.assertRaisesRegex(SystemExit, "Missing fallback head asset"):
            stage.protect_legacy_hair(self.client)

    def test_changed_equipment_loader_blocks_publication(self):
        chunk = self.add_renderer()
        chunk.write_text(chunk.read_text().replace("C0(b,0)", "newLoader(b)"))
        with self.assertRaisesRegex(SystemExit, "Unexpected character renderer layer"):
            stage.protect_legacy_hair(self.client)

    def test_changed_renderer_blocks_publication(self):
        self.add_renderer().write_text("new renderer")
        with self.assertRaisesRegex(SystemExit, "Unexpected character renderer"):
            stage.protect_legacy_hair(self.client)

    def test_offline_module_uses_canonical_url_without_changing_checkout(self):
        chunk = self.add_renderer()
        original = self.client / "build/main-fixture.js"
        standalone = self.client / "build/main-fixture-offline.js"
        original.write_text('export const transport="online";')
        standalone.write_text('export const transport="offline";')
        preview = self.client / "offline-api-preview.html"
        preview.write_text('<html><head></head><body><script type="module">await import("./offline-api/offline-bootstrap.mjs");await import("./build/main-fixture-offline.js")</script></body></html>')
        self.run_stage()
        self.assertNotIn("requestedHead", chunk.read_text())
        self.assertIn("requestedHead?.json?requestedHead:lV(e.gender,1)",
                      (self.output / "build" / chunk.name).read_text())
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
