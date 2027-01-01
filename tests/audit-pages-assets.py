"""Check the complete staged Pages download after apply-pages-cache.py."""
import argparse
import hashlib
import json
import struct
from pathlib import Path


def equipment_paths(value):
    if isinstance(value, dict):
        for child in value.values():
            yield from equipment_paths(child)
    elif isinstance(value, str):
        yield value
    else:
        raise ValueError('Invalid equipment reference')


def audit_art(root, found, jobs):
    assets = json.loads((root / 'assets/manifest.json').read_bytes())
    for group in ('icons', 'sounds', 'bgm', 'maps', 'str', 'fxTextures'):
        for key, name in assets[group].items():
            if 'assets/' + name not in found:
                raise ValueError(f'Missing {group} entry {key}: {name}')
    for group, field in [('items', 'icon'), ('cards', 'image')]:
        for key, row in assets[group].items():
            if 'assets/' + row[field] not in found:
                raise ValueError(f'Missing {group} image {key}: {row[field]}')

    characters = assets['characters']
    parts = [characters['bodies'][job['id']][gender] for job in jobs for gender in ('m', 'f')]
    for gender in ('m', 'f'):
        heads = characters['heads'][gender]
        if '1' not in heads:
            raise ValueError(f'Missing fallback head for {gender}')
        parts.extend(heads.values())

    def dimensions(path):
        if path not in found:
            raise ValueError(f'Missing offline atlas image: {path}')
        with (root / path).open('rb') as image:
            header = image.read(24)
        if len(header) != 24 or header[:16] != b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR':
            raise ValueError(f'Invalid PNG header: {path}')
        return struct.unpack('>II', header[16:])

    # Some classes have different item IDs by gender (e.g. bard).
    # Require both mappings, without imposing identical keys.
    for group in ('headgear', 'weapons', 'shields', 'dual'):
        entries = assets['equipment'][group]
        if not entries:
            raise ValueError(f'Empty equipment group: {group}')
        for key, variants in entries.items():
            if not variants.get('m') or not variants.get('f'):
                raise ValueError(f'Missing equipment variant: {group}/{key}')

    # Weapons can share the same atlas across many item IDs.
    equipment = sorted(set(equipment_paths(assets['equipment'])))
    groups = {
        'character': [(part['json'], part['palettes']) for part in parts],
        'equipment': [(name, None) for name in equipment],
        'cart': [(name, None) for name in assets['carts']],
        'sprite': [(name, None) for name in assets['sprites'].values()],
    }
    for kind, entries in groups.items():
        frames = references = hidden = 0
        for name, expected in entries:
            path = 'assets/' + name
            if path not in found:
                raise ValueError(f'Missing offline {kind} metadata: {path}')
            atlas = json.loads((root / path).read_bytes())
            prefix = path.rsplit('/', 1)[0] + '/'
            width, height = dimensions(prefix + atlas['image'])
            if kind != 'sprite':
                colors, rows = dimensions(prefix + atlas['palette'])
                count = atlas['palettes']
                if colors != 256 or not 0 < count <= rows or (kind == 'character' and count != expected):
                    raise ValueError(f'Invalid palette: {path}')
            for index, (x, y, w, h, *_) in enumerate(atlas['frames']):
                if min(x, y) < 0 or min(w, h) <= 0 or x+w > width or y+h > height:
                    raise ValueError(f'Out-of-bounds frame {index}: {path}')
                frames += 1
            actions = atlas['actions']
            if not actions or not atlas['frames']:
                raise ValueError(f'Empty atlas: {path}')
            if kind == 'character':
                for action in ('idle', 'walk', 'attack', 'cast', 'hurt', 'dead'):
                    if action not in actions:
                        raise ValueError(f'Missing action {action}: {path}')
            for action, data in actions.items():
                dirs = data['dirs']
                if len(dirs) not in ((1, 8) if kind == 'sprite' else (8,)) or not all(dirs):
                    raise ValueError(f'Missing directions for {action}: {path}')
                for direction in dirs:
                    for frame in direction:
                        index = frame if kind == 'sprite' else frame[0]
                        # An equipment layer can be invisible for part of an action.
                        if kind == 'equipment' and type(index) is int and index == -1:
                            hidden += 1
                            continue
                        if type(index) is not int or not 0 <= index < len(atlas['frames']):
                            raise ValueError(f'Invalid {action} frame {index}: {path}')
                        references += 1
        print(f'PASS: {len(entries)} {kind} atlases, {frames} frames, {references} references, {hidden} hidden')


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
    audit_art(root, found, catalog['jobs'])
    print(f'PASS: {len(found)} files, {total} bytes, {len(refs)} job and talent references, {len(icons)} icon paths')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    catalog = Path(__file__).resolve().parents[1] / 'admin' / 'talents.json'
    audit(parser.parse_args().root, json.loads(catalog.read_text(encoding='utf-8')))
