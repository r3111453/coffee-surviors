"""Check the complete staged Pages download after apply-pages-cache.py."""
import argparse
import hashlib
import json
import struct
from pathlib import Path


def audit_characters(root, found, jobs):
    characters = json.loads((root / 'assets/manifest.json').read_bytes())['characters']
    parts = [characters['bodies'][job['id']][gender] for job in jobs for gender in ('m', 'f')]
    for gender in ('m', 'f'):
        heads = characters['heads'][gender]
        if '1' not in heads:
            raise ValueError(f'Missing fallback head for {gender}')
        parts.extend(heads.values())

    def dimensions(path):
        if path not in found:
            raise ValueError(f'Missing offline character image: {path}')
        with (root / path).open('rb') as image:
            header = image.read(24)
        if len(header) != 24 or header[:16] != b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR':
            raise ValueError(f'Invalid PNG header: {path}')
        return struct.unpack('>II', header[16:])

    frames = references = 0
    for part in parts:
        path = 'assets/' + part['json']
        if path not in found:
            raise ValueError(f'Missing offline character metadata: {path}')
        atlas = json.loads((root / path).read_bytes())
        prefix = path.rsplit('/', 1)[0] + '/'
        width, height = dimensions(prefix + atlas['image'])
        colors, rows = dimensions(prefix + atlas['palette'])
        if colors != 256 or not 0 < atlas['palettes'] == part['palettes'] <= rows:
            raise ValueError(f'Invalid palette: {path}')
        for index, (x, y, w, h, *_) in enumerate(atlas['frames']):
            if min(x, y) < 0 or min(w, h) <= 0 or x+w > width or y+h > height:
                raise ValueError(f'Out-of-bounds frame {index}: {path}')
            frames += 1
        actions = atlas['actions']
        for name in ('idle', 'walk', 'attack', 'cast', 'hurt', 'dead'):
            if name not in actions or len(actions[name]['dirs']) != 8 or not all(actions[name]['dirs']):
                raise ValueError(f'Missing directions for {name}: {path}')
        for name, action in actions.items():
            for direction in action['dirs']:
                for index, *_ in direction:
                    if type(index) is not int or not 0 <= index < len(atlas['frames']):
                        raise ValueError(f'Invalid {name} frame {index}: {path}')
                    references += 1
    print(f'PASS: {len(parts)} character parts, {frames} frames, {references} animation references')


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
    audit_characters(root, found, catalog['jobs'])
    print(f'PASS: {len(found)} files, {total} bytes, {len(refs)} job and talent references, {len(icons)} icon paths')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    catalog = Path(__file__).resolve().parents[1] / 'admin' / 'talents.json'
    audit(parser.parse_args().root, json.loads(catalog.read_text(encoding='utf-8')))
