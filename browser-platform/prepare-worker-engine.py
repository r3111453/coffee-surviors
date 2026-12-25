"""Stage a browser Worker host for the already-generated native engine.

The original engine is not rewritten, downloaded, or checked in by this tool.
Run scripts/prepare-client.py first in the existing checkout.
"""
from pathlib import Path
import re
import shutil

ROOT = Path(__file__).resolve().parents[1]
PLATFORM = ROOT / "browser-platform"
OUT = ROOT / "client" / "offline-api"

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
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "native-engine.mjs").write_text(native, encoding="utf-8")
    (OUT / "native-worker-host.mjs").write_text(host, encoding="utf-8")
    for name in ("native-worker.mjs", "native-worker-client.mjs"):
        shutil.copyfile(PLATFORM / name, OUT / name)
    print("Prepared an isolated worker for existing native-engine.mjs; no assets copied")

if __name__ == "__main__":
    prepare()
