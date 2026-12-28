"""Prepare an opt-in client entry without changing the regular online entry.

This does not copy or distribute game assets. Run in an existing checkout.
"""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote
import argparse
import posixpath
import re
import subprocess
import sys
import shutil

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--with-native-worker', action='store_true', help='Use generated native document migration worker')
parser.add_argument('--with-local-client-transport', action='store_true', help='Generate an offline-only copy of the client using the local fetch adapter')
parser.add_argument('--with-regular-runs', action='store_true', help='Enable limited regular-run lifecycle experiment; requires native worker')
mode = parser.add_mutually_exclusive_group()
mode.add_argument('--check-only', action='store_true', help='Validate the working tree without generating files')
mode.add_argument('--check-tracked', action='store_true', help='Validate committed entry and file names without checking out client assets')
args = parser.parse_args()
if (args.check_only or args.check_tracked) and (args.with_native_worker or args.with_regular_runs or args.with_local_client_transport):
    parser.error('Check modes do not generate workers; omit worker flags')
if args.with_regular_runs and not args.with_native_worker:
    parser.error('--with-regular-runs requires --with-native-worker')
root = Path(__file__).resolve().parent.parent
client = root / "client"
tracked_files = None
if args.check_tracked:
    # Only read the original entry HTML and the Git tree's file names.
    # Do not read, copy, or serve any referenced JS, CSS, images or audio.
    html = subprocess.check_output(["git", "show", "HEAD:client/index.html"], cwd=root).decode("utf-8")
    raw = subprocess.check_output(["git", "ls-tree", "-r", "-z", "HEAD", "--", "client"], cwd=root)
    tracked_files = set()
    for record in raw.split(b"\0"):
        if not record:
            continue
        metadata, path = record.split(b"\t", 1)
        if metadata.split()[0] in (b"100644", b"100755"):
            tracked_files.add(path.decode("utf-8"))
else:
    html = (client / "index.html").read_text(encoding="utf-8")

class EntrypointDependencies(HTMLParser):
    """Read entrypoint scripts and styles without loading their contents."""
    def __init__(self):
        super().__init__()
        self.references = []
        self.has_base = False

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == "base" and "href" in attributes:
            self.has_base = True
        if tag == "script" and "src" in attributes:
            self.references.append(attributes["src"])
        if tag == "link":
            rel = (attributes.get("rel") or "").lower().split()
            if {"modulepreload", "stylesheet"}.intersection(rel):
                self.references.append(attributes.get("href"))


def verify_dependencies(entry_html, client_dir, tracked=None):
    """Reject missing or non-project entry resources before generating output."""
    dependencies = EntrypointDependencies()
    dependencies.feed(entry_html)
    dependencies.close()
    if dependencies.has_base:
        raise SystemExit("HTML base href is unsupported by the project-relative preview")
    missing = []
    invalid = []
    root_dir = client_dir.resolve()
    for reference in dict.fromkeys(dependencies.references):
        if not reference:
            invalid.append(repr(reference))
            continue
        url = urlsplit(reference)
        local = unquote(url.path)
        if (url.scheme or url.netloc or not local or local.startswith("/")
                or chr(92) in local or chr(0) in local):
            invalid.append(reference)
            continue
        if tracked is not None:
            normalized = posixpath.normpath(local)
            if normalized == ".." or normalized.startswith("../"):
                invalid.append(reference)
            elif "client/" + normalized not in tracked:
                missing.append(reference)
        else:
            candidate = (root_dir / local).resolve()
            if not candidate.is_relative_to(root_dir):
                invalid.append(reference)
            elif not candidate.is_file():
                missing.append(reference)
    if invalid or missing:
        messages = ["Offline entry dependency check failed; no new files written"]
        if invalid:
            messages.append("Not project-relative: " + ", ".join(invalid))
        if missing:
            messages.append("Missing files: " + ", ".join(missing))
        raise SystemExit("\n".join(messages))
    print(f"Verified {len(dependencies.references)} local script/style references")


pattern = r'<script\s+type="module"\s+crossorigin\s+src="(\./build/main-[A-Za-z0-9_-]+\.js)"></script>'
offline_bundle = None
def replace(match):
    global offline_bundle
    module = match.group(1)
    if args.with_local_client_transport:
        original = client / module
        source = original.read_text(encoding="utf-8")
        # The original API transport obtains fetch from a fresh iframe.
        # In the standalone build, select the already-installed local adapter
        # for that transport only. Keep the online bundle and all game rules.
        transport = 'function WR(){const a=nd();return a?a.fetch.bind(a):fetch}'
        if source.count(transport) != 1:
            raise SystemExit("Original API transport changed; review offline integration")
        module = module.removesuffix(".js") + "-offline.js"
        source = source.replace(transport, "function WR(){return globalThis.fetch.bind(globalThis)}", 1)
        # Pages owns the worker. Keep install prompts (M4) without the legacy
        # updater's second registration, startup wait or controller reload.
        startup = 'Q7(),ec||v4(),I4()'
        repair = 'async function Rb(a=!1){'
        following = 'async function x4(a){'
        if any(source.count(marker) != 1 for marker in (startup, repair, following)):
            raise SystemExit("Original worker lifecycle changed; review offline build")
        start, end = source.index(repair), source.index(following)
        body = source[start:end]
        if not (body.endswith('location.reload(),!0}') and
                'navigator.serviceWorker.getRegistrations()' in body and
                't.unregister()' in body and 'async function ' not in body[len(repair):]):
            raise SystemExit("Original worker recovery changed; review offline build")
        # A false result leaves the existing loading error and user retry path
        # in charge. Never unregister other apps or reload on an asset timeout.
        source = source[:start] + 'async function Rb(){return false}' + source[end:]
        source = source.replace(startup, 'Q7(),ec||M4(),I4()', 1)
        # Use the original city's built-in solo mode, and leave multiplayer
        # chat onboarding/lobby selection out of this standalone deployment.
        solo_patches = (
            ('const $0=()=>$v,', 'const $0=()=>true,'),
            ('async pickLobby(){if(this.picking||!this.net)return;', 'async pickLobby(){if($0()||this.picking||!this.net)return;'),
            ('firstVisit(){for(const e of Pm)', 'firstVisit(){if($0())return;for(const e of Pm)'),
            ('!c&&!a.dev&&a.id!=="dev"&&Uc()&&(mu=new HG', '!$0()&&!c&&!a.dev&&a.id!=="dev"&&Uc()&&(mu=new HG'),
        )
        for before, after in solo_patches:
            if source.count(before) != 1:
                raise SystemExit("Original solo lobby integration changed; review offline build")
            source = source.replace(before, after, 1)
        # Existing splash resources must resolve inside the repository subpath,
        # not the github.io host root. Only rewrite known static path literals.
        for asset in ("geffen.jpg", "geffen-mask.svg"):
            source = source.replace(f'"/splash/{asset}"', f'"./splash/{asset}"')
        offline_bundle = (client / module, source)
    # Catch bootstrap AND client module loading failures, including failed imports.
    # The online entry remains untouched; the status is for the preview only.
    return (
        '<script type="module">\n'
        'const root = document.documentElement;\n'
        'root.dataset.offlineStartup = "bootstrapping";\n'
        'try {\n'
        '  const {enableOfflineApiPreview} = await import("./offline-api/offline-bootstrap.mjs");\n'
        f'  await enableOfflineApiPreview({{nativeWorker:{str(args.with_native_worker).lower()},regularRuns:{str(args.with_regular_runs).lower()}}});\n'
        '  root.dataset.offlineStartup = "loading-client";\n'
        f'  await import("{module}");\n'
        '  root.dataset.offlineStartup = "module-loaded";\n'
        '} catch (error) {\n'
        '  const stage = root.dataset.offlineStartup;\n'
        '  root.dataset.offlineStartup = "failed";\n'
        '  console.error("Offline preview startup failed", stage, error);\n'
        '  const panel = document.createElement("main");\n'
        '  panel.id = "offline-startup-error";\n'
        '  panel.setAttribute("role", "alert");\n'
        '  const heading = document.createElement("h1");\n'
        '  heading.textContent = "單機預覽無法啟動";\n'
        '  const message = document.createElement("p");\n'
        '  message.textContent = stage === "bootstrapping" ? "無法開啟本機服務。請確認使用支援 IndexedDB 的瀏覽器及 HTTPS 或 localhost 網址。" : "無法載入客戶端模組。請確認網站檔案已完整部署。";\n'
        '  const advice = document.createElement("p");\n'
        '  advice.textContent = "請勿清除網站資料。若已有存檔，可先嘗試匯出備份。";\n'
        '  const retry = document.createElement("button");\n'
        '  retry.textContent = "重新載入";\n'
        '  retry.addEventListener("click", () => location.reload());\n'
        '  const backup = document.createElement("a");\n'
        '  backup.href = "./offline-api/backup-manager.html";\n'
        '  backup.textContent = "開啟本機存檔管理";\n'
        '  panel.append(heading, message, advice, retry, document.createTextNode(" "), backup);\n'
        '  document.body.replaceChildren(panel);\n'
        '}\n'
        '</script>')
verify_dependencies(html, client, tracked_files)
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
if args.check_only or args.check_tracked:
    print("Entry preflight passed; no output generated")
    raise SystemExit(0)
if args.with_native_worker:
    subprocess.run([sys.executable, str(platform / "prepare-worker-engine.py")], check=True)
target = client / "offline-api"
target.mkdir(exist_ok=True)
for file in utilities:
    shutil.copyfile(platform / file, target / file)
if offline_bundle:
    filename, content = offline_bundle
    filename.write_text(content, encoding="utf-8")
    print("Generated offline-only client transport; online client untouched")
(client / "offline-api-preview.html").write_text(html, encoding="utf-8")
print("Generated client/offline-api-preview.html (API preview, NOT a playable offline game)")
print("Generated client/offline-api/backup-manager.html (same-origin local backup utility)")
