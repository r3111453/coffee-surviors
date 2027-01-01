"""Check the complete staged Pages download after apply-pages-cache.py."""
import argparse
import hashlib
import json
from pathlib import Path


def audit(root, catalog):
    manifest = (root / 'cache-manifest.json').read_bytes()
    with (root / 'sw.js').open('rb') as worker:
        if worker.readline() != b'const FILES=' + manifest + b';\n':
            raise ValueError('Service worker and download manifest disagree')
    files = json.loads(manifest)
    found = set()
    total = 0
    for path in root.rglob('*'):
        if path.is_symlink():
            raise ValueError('Unexpected symlink in Pages output')
        if not path.is_file():
            continue
        name = path.relative_to(root).as_posix()
        if name in {'.nojekyll', 'robots.txt', 'sw.js', 'cache-manifest.json'}:
            continue
        if name not in files:
            raise ValueError(f'Absent from offline download: {name}')
        entry = files[name]
        if path.stat().st_size != entry['size']:
            raise ValueError(f'Incorrect size: {name}')
        with path.open('rb') as stream:
            if hashlib.file_digest(stream, 'sha256').hexdigest() != entry['hash']:
                raise ValueError(f'Incorrect SHA-256: {name}')
        found.add(name)
        total += entry['size']
    missing = files.keys() - found
    if missing:
        raise ValueError(f'Missing staged file: {min(missing)}')

    # Check references even when both manifest and disk omit the same icon.
    refs = [*catalog['jobs'], *catalog['nodes'].values()]
    icons = {f"assets/icons/{row['icon']}.png" for row in refs}
    if icons - found:
        raise ValueError(f'Missing job or talent icon: {min(icons - found)}')
    print(f'PASS: {len(found)} files, {total} bytes, {len(refs)} job and talent references, {len(icons)} icon paths')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    catalog = Path(__file__).resolve().parents[1] / 'admin' / 'talents.json'
    audit(parser.parse_args().root, json.loads(catalog.read_text(encoding='utf-8')))
