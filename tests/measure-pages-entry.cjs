// Local locked build only. No passwords, player data, or synthetic speed targets.
// node tests/measure-pages-entry.cjs PATH_TO_STAGED_SITE
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

async function main(){
  assert.ok(process.argv[2],'Supply the staged Pages directory after cache generation');
  const root=fs.realpathSync(process.argv[2]);
  const files=JSON.parse(fs.readFileSync(path.join(root,'cache-manifest.json'),'utf8'));
  const prefix='/coffee-surviors/';
  let bytes=0;
  const server=http.createServer((req,res)=>{
    const url=new URL(req.url,'http://localhost');
    if(!url.pathname.startsWith(prefix)){res.writeHead(404).end();return}
    const name=url.pathname.slice(prefix.length)||'index.html';
    if(!Object.hasOwn(files,name)&&name!=='sw.js'){res.writeHead(404).end();return}
    const file=fs.realpathSync(path.join(root,name));
    if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return}
    const body=fs.readFileSync(file);
    bytes+=body.length;
    res.writeHead(200,{'Content-Type':files[name]?.type||'application/javascript','Cache-Control':'max-age=600'});
    res.end(body);
  });
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',resolve);
  });
  let browser;
  try{
    browser=await chromium.launch();
    const context=await browser.newContext();
    const page=await context.newPage();
    const client=await context.newCDPSession(page);
    const url='http://127.0.0.1:'+server.address().port+prefix;
    for(const mode of ['cold','warm','offline','backup']){
      if(mode==='offline')await context.setOffline(true);
      const backup=mode==='backup';
      bytes=0;
      const start=performance.now();
      const [moduleResponse]=await Promise.all([
        backup&&page.waitForResponse(url+'offline-api/backup-manager.mjs'),
        page.goto(url+(backup?'offline-api/backup-manager.html':''),{waitUntil:'commit'})
      ]);
      await page.waitForSelector(backup?'#sign-in:enabled':'#pages-password-lock');
      const visibleMs=Math.round(performance.now()-start);
      await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:45000});
      const controlledMs=Math.round(performance.now()-start);
      const heapBytes=(await client.send('Runtime.getHeapUsage')).usedSize;
      console.log({mode,visibleMs,controlledMs,serverBodyBytes:bytes,heapBytes});
      if(backup){
        assert.ok(moduleResponse.fromServiceWorker());
        const manager=await moduleResponse.text();
        assert.equal(manager,fs.readFileSync(path.join(__dirname,'../browser-platform/backup-manager.mjs'),'utf8'),
          'Offline backup module differs from the source under test');
        for(const label of ['倉庫寶石','裝備品質降低','裝備階級降低','物品等級降低','無法完整比對裝備成長','角色外觀不同','無法完整比對角色外觀','基本素質降低','無法完整比對基本素質','同級經驗值降低','無法完整比對等級或經驗值','缺少寵物','失去寵物飾品','缺少通關紀錄','缺少 MVP 擊敗紀錄','專精不同','天賦降低或移除','精煉等級降低','插卡','寶石','附加屬性'])assert.ok(manager.includes(label),label);
        await page.waitForSelector('#progress-review',{state:'attached'});
      }
      if(backup||mode==='offline')assert.equal(bytes,0);
    }
  }finally{
    await browser?.close();
    server.close();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
