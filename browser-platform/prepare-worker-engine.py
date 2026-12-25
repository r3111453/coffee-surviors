"""Stage a browser Worker host for the already-generated native engine.

The original engine is not rewritten, downloaded, or checked in by this tool.
Run scripts/prepare-client.py first in the existing checkout.
"""
from pathlib import Path
import ast
import json
import math
import re
import shutil

ROOT = Path(__file__).resolve().parents[1]
PLATFORM = ROOT / "browser-platform"
OUT = ROOT / "client" / "offline-api"

# Only configuration required by the isolated operations is exported. Other
# patched configuration may require original server validation and is not silently ignored.
RUN_FIELDS = ("stageMonsters", "difficulty", "stages", "rewardRules", "drops", "cardRates", "equipmentRates")
PATCH_FIELDS = {"refine", "stageMonsters", "difficulty", "stages"}
MAP_FIELDS = set(RUN_FIELDS) - {"difficulty"} | {"refine"}

def read_environment_settings(root=ROOT):
    """Read literal defaults and supported repository patches without executing them."""
    tree = ast.parse((root / "scripts" / "environment.py").read_text("utf-8"))
    defaults = next(node for node in tree.body if isinstance(node, ast.Assign)
                    and any(isinstance(t, ast.Name) and t.id == "DEFAULT" for t in node.targets))
    settings = ast.literal_eval(defaults.value)
    selected = {key: settings[key] for key in (*RUN_FIELDS, "refine")}
    if not (root / "patches").is_dir():
        raise SystemExit("Missing repository environment patches")
    for patch in sorted((root / "patches").glob("*.py")):
        if patch.is_symlink() or not patch.is_file() or not re.fullmatch(r"[0-9]{4}_[a-zA-Z0-9_-]{1,60}\.py", patch.name):
            raise SystemExit("Invalid environment patch: " + patch.name)
        raw = patch.read_bytes()
        if len(raw) > 65536:
            raise SystemExit("Environment patch too large: " + patch.name)
        nodes = ast.parse(raw.decode("utf-8-sig")).body
        if len(nodes) != 1 or not isinstance(nodes[0], ast.Assign) or len(nodes[0].targets) != 1 or not isinstance(nodes[0].targets[0], ast.Name) or nodes[0].targets[0].id != "PATCH":
            raise SystemExit("Invalid literal patch: " + patch.name)
        changes = ast.literal_eval(nodes[0].value)
        if not isinstance(changes, dict):
            raise SystemExit("Invalid patch settings: " + patch.name)
        unsupported = set(changes) - PATCH_FIELDS
        if unsupported:
            raise SystemExit("Unsupported environment patch fields; original validation required: " + ", ".join(sorted(unsupported)))
        for key, value in changes.items():
            if key in MAP_FIELDS:
                if not isinstance(value, dict) or any(not isinstance(k, str) for k in value):
                    raise SystemExit("Invalid patch mapping: " + key)
                merged = {**selected[key], **value}
                selected[key] = {k: v for k, v in merged.items() if v is not None}
            else:
                selected[key] = value
    # Structural checks only; the original rule registry remains authoritative.
    for key in MAP_FIELDS:
        if not isinstance(selected[key], dict) or any(not isinstance(k, str) for k in selected[key]):
            raise SystemExit("Invalid repository environment mapping: " + key)
    for key, value in selected["refine"].items():
        if key not in {str(i) for i in range(1, 11)} or type(value) not in (int, float) or not math.isfinite(value) or not 0 <= value <= 100:
            raise SystemExit("Invalid repository refine setting")
    for key in ("difficulty",):
        value = selected[key]
        if value is not None and (type(value) not in (int, float) or not math.isfinite(value)):
            raise SystemExit("Invalid repository scalar: " + key)
    for stage, value in selected["stages"].items():
        if type(value) not in (int, float) or not math.isfinite(value):
            raise SystemExit("Invalid repository stage setting")
    for stage, value in selected["stageMonsters"].items():
        if not isinstance(value, list) or any(not isinstance(item, str) for item in value):
            raise SystemExit("Invalid repository stage monster list")
    return selected

def read_refine_settings():
    return read_environment_settings()["refine"]

def prepare():
    engine_path = ROOT / "native-engine.mjs"
    if not engine_path.is_file():
        raise SystemExit("Run python scripts/prepare-client.py first")
    native = engine_path.read_text("utf-8")
    # Only adapt the generated module's import path to its new directory.
    native, n = re.subn(r'(?<=[\'"])\./client/build/', '../build/', native)
    if not n:
        raise SystemExit("No generated native-engine build imports found")
    host = (ROOT / "scripts/native-host.mjs").read_text("utf-8")
    # WorkerLocation and WorkerNavigator belong to the browser. Keep those intact.
    host, n_location = re.subn(r'^globalThis\.location=.*;\s*$', '', host, flags=re.M)
    host, n_navigator = re.subn(r'^Object\.defineProperty\(globalThis,\'navigator\'.*;\s*$', '', host, flags=re.M)
    if n_location != 1 or n_navigator != 1:
        raise SystemExit("Original host changed; review worker compatibility")
    settings = read_environment_settings()
    rates = settings.pop('refine')
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "refine-settings.mjs").write_text("export default " + json.dumps(rates, allow_nan=False) + ";\n", encoding="utf-8")
    (OUT / "run-environment.mjs").write_text("export default " + json.dumps(settings, allow_nan=False) + ";\n", encoding="utf-8")
    (OUT / "native-engine.mjs").write_text(native, encoding="utf-8")
    (OUT / "native-worker-host.mjs").write_text(host, encoding="utf-8")
    for name in ("native-worker.mjs", "native-worker-client.mjs"):
        shutil.copyfile(PLATFORM / name, OUT / name)
    print("Prepared an isolated worker for existing native-engine.mjs; no assets copied")

if __name__ == "__main__":
    prepare()
