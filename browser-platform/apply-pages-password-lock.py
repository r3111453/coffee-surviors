"""Temporarily gate the staged playable page without modifying original assets."""
import argparse
from pathlib import Path
import re
import shutil

ANCHOR = '  const {enableOfflineApiPreview} = await import("./offline-api/offline-bootstrap.mjs");'
GATE = '  const {requestPlayPassword} = await import("./offline-api/pages-password-lock.mjs");\n  await requestPlayPassword();\n'
RESUME_PRELOADS = """  for (const link of document.querySelectorAll('link[data-coffee-preload]')) {
    link.rel = 'modulepreload';
    link.removeAttribute('data-coffee-preload');
  }
"""
STYLE = """<style id="pages-password-lock-style">
html[data-pages-locked] body > :not(#pages-password-lock):not(#offline-startup-error) { display: none !important; }
html[data-pages-locked], html[data-pages-locked] body { background: #171a20 !important; }
#pages-password-lock { position: fixed; inset: 0; z-index: 2147483647; display: grid; place-items: center; background: #171a20; color: #f0f1f4; color-scheme: dark; font: 16px/1.5 system-ui, sans-serif; }
#pages-password-lock form { display: grid; gap: 12px; padding: 24px; width: min(340px, 90vw); box-sizing: border-box; border: 1px solid #454d5a; border-radius: 12px; background: #242933; }
#pages-password-lock h1, #pages-password-lock p { margin: 0; }
#pages-password-lock input, #pages-password-lock button { min-height: 44px; box-sizing: border-box; padding: 10px; border: 1px solid #727d90; border-radius: 6px; font: inherit; }
#pages-password-lock input { background: #14171c; color: white; }
#pages-password-lock button { background: #465c82; color: white; cursor: pointer; }
#pages-password-lock button:disabled { opacity: .65; cursor: wait; }
#pages-password-lock [role="status"] { min-height: 1.5em; }
</style>"""


def apply(staging):
    staging = staging.resolve()
    preview = staging / "offline-api-preview.html"
    module = staging / "offline-api/pages-password-lock.mjs"
    if (not (staging / ".nojekyll").is_file() or not preview.is_file()
            or preview.is_symlink() or module.parent.is_symlink()
            or not module.parent.is_dir() or module.exists() or module.is_symlink()):
        raise SystemExit("Require fresh Pages staging directory")
    html = preview.read_text(encoding="utf-8")
    if html.count(ANCHOR) != 1 or "data-pages-locked" in html:
        raise SystemExit("Unexpected preview bootstrap; refusing unlocked deploy")
    html, head_count = re.subn(r"(<head\b[^>]*>)", lambda m: m.group(0) + "\n" + STYLE, html, count=1, flags=re.I)
    html, root_count = re.subn(r"<html\b", "<html data-pages-locked", html, count=1, flags=re.I)
    if head_count != 1 or root_count != 1:
        raise SystemExit("Unexpected preview structure")
    # Avoid parsing game modules while locked. Leave href and crossorigin
    # intact so the same hints resume before bootstrap on every valid login.
    html = re.sub(r'<link rel="modulepreload"(?= crossorigin href="\./build/[A-Za-z0-9_-]+\.js")',
                  '<link data-coffee-preload', html)
    html = html.replace(ANCHOR, GATE + RESUME_PRELOADS + ANCHOR, 1)
    shutil.copyfile(Path(__file__).with_name("pages-password-lock.mjs"), module)
    preview.write_text(html, encoding="utf-8")
    print("Applied temporary Pages gate before original game initialization")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("staging", type=Path)
    apply(parser.parse_args().staging)
