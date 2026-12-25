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

def read_refine_settings():
    """Read literal repository defaults/patches, never execute a patch file."""
    tree = ast.parse((ROOT / "scripts" / "environment.py").read_text("utf-8"))
    defaults = next(node for node in tree.body if isinstance(node, ast.Assign)
                    and any(isinstance(t, ast.Name) and t.id == "DEFAULT" for t in node.targets))
    settings = ast.literal_eval(defaults.value)
    rates = dict(settings["refine"])
    if not (ROOT / "patches").is_dir():
        raise SystemExit("Missing repository environment patches")
    for patch in sorted((ROOT / "patches").glob("*.py")):
        if patch.is_symlink() or not re.fullmatch(r"[0-9]{4}_[a-zA-Z0-9_-]{1,60}\.py", patch.name):
            raise SystemExit("Invalid environment patch: " + patch.name)
        nodes = ast.parse(patch.read_text("utf-8-sig")).body
        if len(nodes) != 1 or not isinstance(nodes[0], ast.Assign) or len(nodes[0].targets) != 1 or not isinstance(nodes[0].targets[0], ast.Name) or nodes[0].targets[0].id != "PATCH":
            raise SystemExit("Invalid literal patch: " + patch.name)
        changes = ast.literal_eval(nodes[0].value)
        if not isinstance(changes, dict):
            raise SystemExit("Invalid patch settings: " + patch.name)
        for key, value in changes.get("refine", {}).items():
            if key not in {str(i) for i in range(1,11)}:
                raise SystemExit("Invalid refine level in " + patch.name)
            if value is None:
                rates.pop(key, None)
            elif type(value) not in (int,float) or not math.isfinite(value) or not 0 <= value <= 100:
                raise SystemExit("Invalid refine rate in " + patch.name)
            else:
                rates[key] = value
    return rates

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
    rates = read_refine_settings()
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "refine-settings.mjs").write_text("export default " + json.dumps(rates, allow_nan=False) + ";\n", encoding="utf-8")
    (OUT / "native-engine.mjs").write_text(native, encoding="utf-8")
    (OUT / "native-worker-host.mjs").write_text(host, encoding="utf-8")
    for name in ("native-worker.mjs", "native-worker-client.mjs"):
        shutil.copyfile(PLATFORM / name, OUT / name)
    print("Prepared an isolated worker for existing native-engine.mjs; no assets copied")

if __name__ == "__main__":
    prepare()
