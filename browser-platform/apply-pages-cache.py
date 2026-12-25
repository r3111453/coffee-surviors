"""Generate a content-addressed offline cache for the staged Pages site."""
import argparse
import hashlib
import json
from pathlib import Path

HOOK = '''<script>
if ('serviceWorker' in navigator) {
 navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'}).then(async registration => {
  if (!navigator.serviceWorker.controller && !sessionStorage.getItem('coffee-cache-reload')) {
   await navigator.serviceWorker.ready;
   if (!navigator.serviceWorker.controller) await new Promise(resolve => {
    navigator.serviceWorker.addEventListener('controllerchange', resolve, {once:true});
    setTimeout(resolve, 5000);
   });
   if (navigator.serviceWorker.controller) {
    sessionStorage.setItem('coffee-cache-reload','1');
    location.reload();
   }
  }
 }).catch(console.warn);
}
</script>'''

def apply(root):
    root = root.resolve()
    if not (root / '.nojekyll').is_file():
        raise ValueError('Expected staged Pages directory')
    preview = root / 'offline-api-preview.html'
    html = preview.read_text(encoding='utf-8')
    if html.count('</head>') != 1 or 'coffee-cache-reload' in html:
        raise ValueError('Unexpected preview')
    preview.write_text(html.replace('</head>', HOOK + '</head>'), encoding='utf-8')
    files = {}
    for path in sorted(root.rglob('*')):
        if path.is_symlink():
            raise ValueError('Unexpected symlink')
        if not path.is_file():
            continue
        rel = path.relative_to(root).as_posix()
        if rel in ('sw.js', 'cache-manifest.json') or rel.startswith('.'):
            continue
        with path.open('rb') as stream:
            digest = hashlib.file_digest(stream, 'sha256').hexdigest()
        files[rel] = {'hash': digest, 'size': path.stat().st_size}
    manifest = json.dumps(files, ensure_ascii=True, separators=(',', ':'))
    (root / 'cache-manifest.json').write_text(manifest, encoding='utf-8')
    worker = Path(__file__).with_name('pages-cache-worker.js').read_text(encoding='utf-8')
    (root / 'sw.js').write_text('const FILES='+manifest+';\n'+worker, encoding='utf-8')
    print('Generated cache manifest:', len(files), 'files')

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('root', type=Path)
    apply(parser.parse_args().root)
