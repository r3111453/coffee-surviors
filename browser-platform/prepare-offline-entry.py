"""Prepare an opt-in client entry without changing the regular online entry.

This does not copy or distribute game assets. Run in an existing checkout.
"""
from pathlib import Path
import argparse
import re
import subprocess
import sys
import shutil

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--with-native-worker', action='store_true', help='Use generated native document migration worker')
parser.add_argument('--with-regular-runs', action='store_true', help='Enable limited regular-run lifecycle experiment; requires native worker')
args = parser.parse_args()
if args.with_regular_runs and not args.with_native_worker:
    parser.error('--with-regular-runs requires --with-native-worker')
root = Path(__file__).resolve().parent.parent
client = root / "client"
html = (client / "index.html").read_text(encoding="utf-8")
pattern = r'<script\s+type="module"\s+crossorigin\s+src="(\./build/main-[^"]+\.js)"></script>'
def replace(match):
    return ('<script type="module">\n'
            'import {enableOfflineApiPreview} from "./offline-api/offline-bootstrap.mjs";\n'
            f'await enableOfflineApiPreview({{nativeWorker:{str(args.with_native_worker).lower()},regularRuns:{str(args.with_regular_runs).lower()}}});\n'
            f'await import("{match.group(1)}");\n'
            '</script>')
html, count = re.subn(pattern, replace, html)
if count != 1:
    raise SystemExit("Expected exactly one original client module entry; no files written")
# Validate the original entry and all utility inputs before writing generated files.
# Keep the original online entry unchanged; mark only the offline preview.
html, head_count = re.subn(r'(<head\b[^>]*>)',
    r'\1\n<meta name="robots" content="noindex, nofollow, noarchive">',
    html, count=1, flags=re.IGNORECASE)
if head_count != 1:
    raise SystemExit("Missing HTML head; refusing to generate indexable preview")
platform = root / "browser-platform"
utilities = ("local-store.mjs", "local-api.mjs", "offline-bootstrap.mjs",
             "backup-manager.html", "backup-manager.mjs")
for file in utilities:
    if not (platform / file).is_file():
        raise SystemExit(f"Missing required offline utility: {file}")
if args.with_native_worker:
    subprocess.run([sys.executable, str(platform / "prepare-worker-engine.py")], check=True)
target = client / "offline-api"
target.mkdir(exist_ok=True)
for file in utilities:
    shutil.copyfile(platform / file, target / file)
(client / "offline-api-preview.html").write_text(html, encoding="utf-8")
print("Generated client/offline-api-preview.html (API preview, NOT a playable offline game)")
print("Generated client/offline-api/backup-manager.html (same-origin local backup utility)")
