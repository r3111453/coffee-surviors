"""Stage the authorized existing client from this checkout for GitHub Pages.

No new artwork, music, or gameplay is generated; no external asset source is
consulted. The original online index is never copied to the output.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import struct
import subprocess
import sys

JOB_CATALOG = Path(__file__).resolve().parents[1] / "admin/talents.json"
DIRS = ("app-icons", "assets", "build", "splash", "offline-api")
FILES = ("app-manifest.json", "credits.html", "favicon.ico", "legal.html",
         "rules.json", "status.json", "sw.js", "talents.html", "training.css",
         "offline-api-preview.html")
ROBOTS = '<meta name="robots" content="noindex, nofollow, noarchive">'


def copy_checked(source, target, root):
    if source.is_symlink() or not source.resolve().is_relative_to(root):
        raise SystemExit("Unsafe staged source: " + str(source))
    if source.is_dir():
        target.mkdir()
        for child in sorted(source.iterdir()):
            if child.name.startswith("."):
                continue
            copy_checked(child, target / child.name, root)
    elif source.is_file():
        # LFS pointers are not valid browser files. Read only a small header of
        # the checkout's existing file to detect incomplete materialization.
        with source.open("rb") as stream:
            if stream.read(43).startswith(b"version https://git-lfs.github.com/spec/v1"):
                raise SystemExit("Git LFS object missing: " + str(source.relative_to(root)))
        shutil.copyfile(source, target)
        if target.suffix.lower() == ".html":
            html = target.read_text(encoding="utf-8")
            html, count = re.subn(r"(<head\b[^>]*>)",
                                  lambda m: m.group(0) + "\n" + ROBOTS,
                                  html, count=1, flags=re.I)
            if not count:
                raise SystemExit("HTML missing head: " + str(target.name))
            target.write_text(html, encoding="utf-8")
    else:
        raise SystemExit("Missing staged source: " + str(source))


# Each wall quad contains four XYZ vertices and four UV pairs. Only the
# audited originals below have corrupt records. Never apply old offsets
# to a replacement map or edit the checkout, walk grid or altitude data.
WALL_QUAD = struct.Struct("<20f")
WALL_REPAIRS = {
    "sunken": ("437a50abef4ccd16ac157addeb0c2c8d9ddc0ca693c6de76e9e074caaee919bd", 2788, 3467),
    "prt_throne": ("b1c1244a83306d1ca6f9e598048b05db26fe6835cd7f28e5fd6a70f395de552a", 177, 178),
}


def repair_staged_walls(output):
    for name, (digest, start, stop) in WALL_REPAIRS.items():
        path = output / "assets" / "maps" / name / "walls.bin"
        if not path.is_file():
            continue
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() == digest:
            path.write_bytes(data[:start * WALL_QUAD.size] + data[stop * WALL_QUAD.size:])
            print(f"Excluded {stop - start} invalid wall quads from staged {name}")


def body_fallbacks(characters):
    # Use the original promotion tree, including dismounting mounted knights.
    jobs = json.loads(JOB_CATALOG.read_text(encoding="utf-8"))["jobs"]
    bases = {job["id"]: job["base"] for job in jobs if job.get("base")}
    bases.update(knight_peco="knight", crusader_peco="crusader")
    bodies = characters["bodies"]
    for job in set(bases.values()) | {"swordsman", "mage"}:
        for gender in ("m", "f"):
            expected = f"parts/body_{job}_{gender}.json"
            if bodies.get(job, {}).get(gender, {}).get("json") != expected:
                raise SystemExit("Unexpected fallback body path: " + expected)
    return json.dumps(bases, separators=(",", ":"))


def protect_legacy_hair(output):
    """Limit the fallback to rendering. Editors and save validators need the real ID."""
    chunks = list((output / "build").glob("soul_linker-*.js"))
    if len(chunks) != 1:
        raise SystemExit("Review the shared character renderer before staging")
    chunk = chunks[0]
    source = chunk.read_text(encoding="utf-8")
    lookup = "const o=_1(t,e.gender),s=lV(e.gender,e.hair);"
    if source.count(lookup) != 1:
        raise SystemExit("Unexpected character renderer lookup")
    assets = output / "assets"
    characters = json.loads((assets / "manifest.json").read_text(encoding="utf-8"))["characters"]
    bases = body_fallbacks(characters)
    heads = characters["heads"]
    for gender, style in (("m", "1"), ("f", "1"), ("m", "2"), ("f", "2")):
        name = f"head_{style}_{gender}"
        part = heads[gender].get(style, {})
        if part.get("json") != f"parts/{name}.json":
            raise SystemExit("Unexpected fallback head path")
        atlas = json.loads((assets / part["json"]).read_text(encoding="utf-8"))
        for key, suffix in (("image", ".png"), ("palette", ".pal.png")):
            image = assets / "parts" / (name + suffix)
            if atlas[key] != image.name or not image.is_file() or not image.stat().st_size:
                raise SystemExit("Missing fallback head asset: " + image.name)
    # A legacy ID can be absent or even resolve to an inherited object member.
    render = ("const o=_1(t,e.gender),requestedHead=lV(e.gender,e.hair),"
              "s=requestedHead?.json?requestedHead:lV(e.gender,1);")
    # A rejected optional layer must not reject the whole character. Keep
    # the native loader's retry/eviction and never cache a substitute under
    # the requested ID. Try at most two distinct alternatives, only on
    # failure. A knight's parent is already the usual starter substitute.
    # Weapon and shield layers require the original body alignment.
    body = ("C0(o.json,e.cloth).catch(async err=>{"
            "const parent=" + bases + "[t]??(t==='swordsman'?'mage':'swordsman');"
            "substituted=true;"
            "for(const job of [parent,parent==='swordsman'?'mage':'swordsman']){"
            "const alt=_1(job,r);if(!alt?.json||alt.json===o.json)continue;"
            "try{return await C0(alt.json,0)}catch(failure){err=failure}}throw err}),")
    head = ("C0(s.json,e.hairColor).catch(async err=>{"
            "for(const style of [1,2]){const alt=lV(r,style);"
            "if(!alt?.json||alt.json===s.json)continue;"
            "try{return await C0(alt.json,e.hairColor)}catch(failure){err=failure}}throw err}),")
    patches = (
        (lookup, "let substituted=false;" + render),
        ("body:c,head:u,weapon:m,shield:h,cart:p",
         "body:c,head:u,weapon:substituted?void 0:m,shield:substituted?void 0:h,cart:p"),
        ("i=b=>b?C0(b,0):Promise.resolve(void 0),l=[a.headLow,a.headMid,a.headTop]",
         "i=b=>b?C0(b,0).catch(()=>void 0):Promise.resolve(void 0),l=[a.headLow,a.headMid,a.headTop]"),
        ("C0(o.json,e.cloth),C0(s.json,e.hairColor),",
         body + head),
    )
    for original, replacement in patches:
        if source.count(original) != 1:
            raise SystemExit("Unexpected character renderer layer")
        source = source.replace(original, replacement)
    chunk.write_text(source, encoding="utf-8")


def unify_offline_module(output):
    """Use one canonical entry URL in the deployed tree.

    Other original chunks can dynamically import the original entry by name.
    Publishing both names can execute the main module twice, duplicating its
    renderer extensions and startup hooks. Replace only the staged source.
    """
    preview = output / "offline-api-preview.html"
    html = preview.read_text(encoding="utf-8")
    matches = re.findall(r'await import\("\./build/(main-[A-Za-z0-9_-]+)-offline\.js"\)', html)
    if not matches:
        return
    if len(matches) != 1:
        raise SystemExit("Ambiguous generated offline client entry")
    stem = matches[0]
    original = output / "build" / (stem + ".js")
    standalone = output / "build" / (stem + "-offline.js")
    if not original.is_file() or not standalone.is_file():
        raise SystemExit("Missing generated offline client transport")
    protect_legacy_hair(output)
    standalone.replace(original)
    html = html.replace(f'await import("./build/{stem}-offline.js")',
                        f'await import("./build/{stem}.js")', 1)
    preview.write_text(html, encoding="utf-8")
    print("Staged one canonical client module; checkout unchanged")


def stage(client, output, root_helper):
    client = client.resolve()
    output = output.resolve()
    if output.exists() or output.is_relative_to(client):
        raise SystemExit("Choose a new output directory outside the original client")
    missing = [name for name in (*DIRS, *FILES) if not (client / name).exists()]
    if missing:
        raise SystemExit("Missing prepared client files: " + ", ".join(missing))
    output.mkdir(parents=True)
    try:
        for name in (*DIRS, *FILES):
            copy_checked(client / name, output / name, client)
        platform = Path(__file__).resolve().parent
        copy_checked(platform / "robots.txt", output / "robots.txt", platform)
        repair_staged_walls(output)
        unify_offline_module(output)
        subprocess.run([sys.executable, str(root_helper), str(output)], check=True)
    except BaseException:
        shutil.rmtree(output, ignore_errors=True)
        raise
    print("Staged existing authorized client; original index untouched")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    platform = Path(__file__).resolve().parent
    stage(platform.parent / "client", args.output, platform / "prepare-pages-root.py")


if __name__ == "__main__":
    main()
