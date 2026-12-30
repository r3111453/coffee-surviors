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
 // A waiting release may have installed before the first full download.
 // Ask each worker for its own manifest without activating it or reloading.
 function fill(worker,label,type='coffee-download-all'){
  return new Promise((resolve,reject)=>{
   const channel=new MessageChannel();
   // A worker may stop without becoming redundant. Bound silence only,
   // never total download time. A retry joins any ongoing shared pass.
   let timer,finished=false;
   function watch(){
    clearTimeout(timer);
    timer=setTimeout(()=>finish(Error('3 分鐘未收到進度，背景下載可能仍在進行。')),180000);
   }
   function finish(error,data){
    if(finished)return;
    finished=true;
    clearTimeout(timer);
    worker.removeEventListener('statechange',changed);
    channel.port1.close();
    if(error)reject(error);
    else resolve(data);
   }
   function changed(){
    if(worker.state==='redundant')finish(Error('版本已變更'));
   }
   worker.addEventListener('statechange',changed);
   channel.port1.onmessage=({data})=>{
    if(finished)return;
    if(data.error)finish(Error(data.error));
    else if(data.complete)finish(null,data);
    else{
     watch();
     status.textContent=label+data.done+' / '+data.total;
    }
   };
   channel.port1.onmessageerror=()=>finish(Error('無法讀取下載進度'));
   if(worker.state==='redundant')return changed();
   watch();
   try{worker.postMessage({type},[channel.port2]);}
   catch(e){finish(e);}
  });
 }
 download.onclick=async()=>{
  download.disabled=true;
  try{
   const current=navigator.serviceWorker.controller;
   if(!current)throw Error('離線功能尚未就緒，請稍後再試。');
   const persistent=await navigator.storage?.persist?.().catch(()=>false);
   const result=await fill(current,'下載及驗證 ');
   const registration=await navigator.serviceWorker.getRegistration();
   if(!registration||registration.active!==current)throw Error('版本已變更');
   const next=registration.waiting;
   if(next){
    await fill(next,'準備下次啟動的版本 ');
    // A waiting release can evict files needed by this running version.
    // Older controllers do not understand the read-only audit message.
    if(!result.canAudit)throw Error('目前版本無法確認雙版本快取，請在下次啟動時重試');
    status.textContent='確認目前版本的離線檔案…';
    await fill(current,'','coffee-audit-download');
   }
   if(registration.installing||registration.waiting!==next)throw Error('版本更新中，請稍後重試');
   status.textContent='完整下載完成。'+(persistent?'已取得持久化儲存。':'瀏覽器仍可能清除快取。');
  }catch(e){status.textContent='下載中斷，可重試：'+e.message;}
  finally{download.disabled=false;}
 };
 if(!('serviceWorker' in navigator))return;
 document.body.append(panel);
});
</script>
<script>
if ('serviceWorker' in navigator) {
 // Activation can finish during a battle. Never navigate a running client.
 navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'}).catch(console.warn);
}
</script>'''

def apply(root):
    root = root.resolve()
    if not (root / '.nojekyll').is_file():
        raise ValueError('Expected staged Pages directory')
    preview = root / 'offline-api-preview.html'
    html = preview.read_text(encoding='utf-8')
    if html.count('</head>') != 1 or 'coffee-offline-panel' in html:
        raise ValueError('Unexpected preview')
    preview.write_text(html.replace('</head>', HOOK + '</head>'), encoding='utf-8')
    files = {}
    for path in sorted(root.rglob('*')):
        if path.is_symlink():
            raise ValueError('Unexpected symlink')
        if not path.is_file():
            continue
        rel = path.relative_to(root).as_posix()
        # Crawler instructions are host metadata, never part of the game shell.
        if rel in ('sw.js', 'cache-manifest.json', 'robots.txt') or rel.startswith('.'):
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
