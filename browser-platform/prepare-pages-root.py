"""Prepare only the GitHub Pages root handoff in an existing staging directory.

This tool does not collect, copy, publish, or download client files or media.
Populate staging using your own authorized files before invoking it.
"""
import argparse
from html.parser import HTMLParser
from pathlib import Path

ROOT_HTML = """<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow, noarchive">
<meta http-equiv="refresh" content="0; url=./offline-api-preview.html">
<title>單機預覽</title>
</head>
<body>
<p><a href="./offline-api-preview.html">開啟單機預覽</a></p>
</body>
</html>
"""
MODULES = ("offline-api/offline-bootstrap.mjs", "offline-api/local-api.mjs",
           "offline-api/local-store.mjs", "offline-api/backup-manager.mjs")


class PreviewMeta(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.robots = set()
        self.has_base = False
        self.feed(source)
        self.close()

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "meta" and (values.get("name") or "").lower() == "robots":
            self.robots.update((values.get("content") or "").lower().replace(",", " ").split())
        if tag == "base" and "href" in values:
            self.has_base = True


def safe_file(root, relative):
    candidate = root / relative
    return candidate.is_file() and candidate.resolve().is_relative_to(root) and not candidate.is_symlink()


def prepare(root):
    root = root.resolve()
    if not root.is_dir():
        raise SystemExit("Staging directory must already exist")
    for relative in ("offline-api-preview.html", "offline-api/backup-manager.html", *MODULES):
        if not safe_file(root, relative):
            raise SystemExit("Missing or unsafe staging file: " + relative)
    for relative in ("offline-api-preview.html", "offline-api/backup-manager.html"):
        meta = PreviewMeta((root / relative).read_text(encoding="utf-8"))
        if meta.has_base or not {"noindex", "nofollow", "noarchive"}.issubset(meta.robots):
            raise SystemExit("Missing noindex or unsupported base href: " + relative)
    preview = (root / "offline-api-preview.html").read_text(encoding="utf-8")
    if "./offline-api/offline-bootstrap.mjs" not in preview:
        raise SystemExit("Staged preview does not reference the local bootstrap")
    index = root / "index.html"
    marker = root / ".nojekyll"
    # Never overwrite an original or unrelated index. Allow idempotent reruns.
    if index.is_symlink() or (index.exists() and (not index.is_file() or index.read_text(encoding="utf-8") != ROOT_HTML)):
        raise SystemExit("Refusing to replace an existing index.html; use a separate staging directory")
    if marker.is_symlink() or (marker.exists() and not marker.is_file()):
        raise SystemExit("Unsafe .nojekyll path")
    index.write_text(ROOT_HTML, encoding="utf-8")
    marker.touch()
    print("Prepared Pages root handoff and .nojekyll; no files published or assets copied")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("staging", type=Path)
    args = parser.parse_args()
    prepare(args.staging)


if __name__ == "__main__":
    main()
