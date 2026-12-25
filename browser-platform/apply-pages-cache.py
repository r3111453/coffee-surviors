"""Generate a content-addressed offline cache for the staged Pages site."""
import argparse
import hashlib
import json
import mimetypes
from pathlib import Path

HOOK = '''<script>
window.addEventListener('DOMContentLoaded',()=>{
 const panel=document.createElement('aside');
 panel.id='coffee-offline-panel';
 panel.style.cssText='position:fixed;right:12px;bottom:12px;z-index:2147483646;background:#242933;color:white;padding:10px;border-radius:8px;font:14px system-ui;max-width:300px';
 panel.innerHTML='<button type="button">完整下載離線遊戲</button> <button type="button" aria-label="關閉">×</button><div role="status"></div>';
 const [download,close]=panel.querySelectorAll('button'), status=panel.querySelector('[role=status]');
 close.onclick=()=>panel.remove();
 download.onclick=async()=>{
  download.disabled=true;
  try{
   if(!navigator.serviceWorker.controller)throw Error('請重新整理後再試');
   const persistent=await navigator.storage?.persist?.().catch(()=>false);
   const channel=new MessageChannel();
   channel.port1.onmessage=({data})=>{
    if(data.error){status.textContent='下載中斷，可重試：'+data.error;download.disabled=false;channel.port1.close();}
    else if(data.complete){status.textContent='完整下載完成。'+(persistent?'已取得持久化儲存。':'瀏覽器仍可能清除快取。');download.disabled=false;channel.port1.close();}
    else status.textContent='下載及驗證 '+data.done+' / '+data.total;
   };
   navigator.serviceWorker.controller.postMessage({type:'coffee-download-all'},[channel.port2]);
  }catch(e){status.textContent=e.message;download.disabled=false;}
 };
 if(!('serviceWorker' in navigator))return;
 document.body.append(panel);
});
</script>
<script>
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
        files[rel] = {'hash': digest, 'size': path.stat().st_size, 'type': mimetypes.guess_type(rel)[0] or 'application/octet-stream'}
    manifest = json.dumps(files, ensure_ascii=True, separators=(',', ':'))
    (root / 'cache-manifest.json').write_text(manifest, encoding='utf-8')
    worker = Path(__file__).with_name('pages-cache-worker.js').read_text(encoding='utf-8')
    (root / 'sw.js').write_text('const FILES='+manifest+';\n'+worker, encoding='utf-8')
    print('Generated cache manifest:', len(files), 'files')

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('root', type=Path)
    apply(parser.parse_args().root)
