"""Use the original client's power-saving options in the staged Pages copy."""
import argparse
from pathlib import Path
import re
import shutil

DEFAULTS = 'damageNumbers:!0,straightNumbers:!1,screenShake:!0,autoPause:!0,fxOpacity:1,fxQuality:"high",resolution:"high",fpsCap:!1,fpsLimit:60,weatherFx:!0'
LOW_DEFAULTS = 'damageNumbers:!1,straightNumbers:!1,screenShake:!1,autoPause:!0,fxOpacity:1,fxQuality:"low",resolution:"low",fpsCap:!0,fpsLimit:30,weatherFx:!1'
HOOK = '  const {applyLowResourceProfile} = await import("./offline-api/pages-performance.mjs");\n  applyLowResourceProfile();\n'


def apply(staging):
    staging = staging.resolve()
    preview = staging / "offline-api-preview.html"
    module = staging / "offline-api/pages-performance.mjs"
    if (not (staging / ".nojekyll").is_file() or not preview.is_file()
            or preview.is_symlink() or not module.parent.is_dir()
            or module.parent.is_symlink() or module.exists() or module.is_symlink()):
        raise SystemExit("Require fresh Pages staging directory")
    html = preview.read_text(encoding="utf-8")
    # This hook executes after the password gate and local bootstrap, but
    # before importing the game, whose preferences are read at module load.
    entries = re.findall(r'  await import\("\./build/(main-[A-Za-z0-9_-]+\.js)"\);', html)
    if len(entries) != 1 or "pages-performance.mjs" in html:
        raise SystemExit("Unexpected generated game entry")
    main = staging / "build" / entries[0]
    if not main.is_file() or main.is_symlink() or main.parent.is_symlink():
        raise SystemExit("Unsafe staged main module")
    source = main.read_text(encoding="utf-8")
    settings_modules = set(re.findall(r'from\s*"\./(soul_linker-[A-Za-z0-9_-]+\.js)"', source))
    if len(settings_modules) != 1:
        raise SystemExit("Unexpected original settings module import")
    settings = main.parent / settings_modules.pop()
    if not settings.is_file() or settings.is_symlink():
        raise SystemExit("Unsafe staged settings module")
    bundle = settings.read_text(encoding="utf-8")
    if bundle.count(DEFAULTS) != 1 or 'ro-survivors:settings' not in bundle:
        raise SystemExit("Original graphics defaults changed; review before deployment")
    anchor = f'  await import("./build/{entries[0]}");'
    # Only the staged client defaults change. Existing original UI remains
    # responsible for applying and saving any later player changes.
    settings.write_text(bundle.replace(DEFAULTS, LOW_DEFAULTS, 1), encoding="utf-8")
    shutil.copyfile(Path(__file__).with_name("pages-performance.mjs"), module)
    preview.write_text(html.replace(anchor, HOOK + anchor, 1), encoding="utf-8")
    print("Applied original low graphics defaults (30 FPS, low resolution and effects)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("staging", type=Path)
    apply(parser.parse_args().staging)
