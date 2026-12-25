"""Prepare an opt-in client entry without changing the regular online entry.

This does not copy or distribute game assets. Run in an existing checkout.
"""
from pathlib import Path
import re
import shutil

root = Path(__file__).resolve().parent.parent
client = root / "client"
html = (client / "index.html").read_text(encoding="utf-8")
pattern = r'<script\s+type="module"\s+crossorigin\s+src="(\./build/main-[^"]+\.js)"></script>'
def replace(match):
    return ('<script type="module">\n'
            'import {enableOfflineApiPreview} from "./offline-api/offline-bootstrap.mjs";\n'
            'await enableOfflineApiPreview();\n'
            f'await import("{match.group(1)}");\n'
            '</script>')
html, count = re.subn(pattern, replace, html)
if count != 1:
    raise SystemExit("Expected exactly one original client module entry; no files written")
target = client / "offline-api"
target.mkdir(exist_ok=True)
for file in ("local-store.mjs", "local-api.mjs", "offline-bootstrap.mjs"):
    shutil.copyfile(root / "browser-platform" / file, target / file)
(client / "offline-api-preview.html").write_text(html, encoding="utf-8")
print("Generated client/offline-api-preview.html (API preview, NOT a playable offline game)")
