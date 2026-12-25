const http = require('node:http');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const files = new Map([
  ['/tests/storage-browser.html', 'text/html; charset=utf-8'],
  ['/browser-platform/local-store.mjs', 'text/javascript; charset=utf-8'],
  ['/browser-platform/local-api.mjs', 'text/javascript; charset=utf-8'],
  ['/tests/local-api-browser.html', 'text/html; charset=utf-8'],
  ['/browser-platform/backup-manager.html', 'text/html; charset=utf-8'],
  ['/browser-platform/backup-manager.mjs', 'text/javascript; charset=utf-8'],
]);
async function main() {
  const server = http.createServer((req, res) => {
    const relative=req.url.replace(/^\/coffee-surviors(?=\/)/,'');
    const type = files.get(relative);
    if (!type) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, {'Content-Type': type});
    fs.createReadStream(path.join(root, relative.slice(1))).pipe(res);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  let browser;
  try {
    browser = await chromium.launch({headless:true});
    const page = await browser.newPage();
    for (const test of ['storage-browser.html','local-api-browser.html']) {
      await page.goto('http://127.0.0.1:' + server.address().port + '/tests/' + test);
      await page.waitForSelector('#result[data-status]', {timeout:20000});
      const result=page.locator('#result');
      console.log(test + ': ' + await result.innerText());
      if (await result.getAttribute('data-status') !== 'passed') throw new Error(test + ' failed');
    }
    await backupManagerTest(browser,'http://127.0.0.1:'+server.address().port);
  } finally {
    try { if (browser) await browser.close(); } finally { server.close(); }
  }
}
async function backupManagerTest(browser,origin){
  const context=await browser.newContext({acceptDownloads:true});
  const page=await context.newPage(),checks=[],network=[];
  page.on('request',request=>network.push(request.url()));
  function checked(name){checks.push(name);}
  async function waitStatus(value){await page.waitForFunction(text=>document.querySelector('#status').textContent.includes(text),value);}
  async function readDownload(id){
    const pending=page.waitForEvent('download');
    await page.locator(id).click();
    const download=await pending;
    return JSON.parse(fs.readFileSync(await download.path(),'utf8'));
  }
  try{
    await page.goto(origin+'/coffee-surviors/browser-platform/backup-manager.html');
    await page.evaluate(async()=>{
      const {createLocalApi}=await import('./local-api.mjs');
      const api=await createLocalApi();
      const req=(action,method,body,token)=>api.handle(new Request(location.origin+'/api/'+action,{method,headers:{'content-type':'application/json',...(token?{'x-session':token}:{})},body:JSON.stringify(body)}),action);
      const reg=await req('register','POST',{name:'backupuser',password:'test-only-password'});
      if(reg.status!==200)throw Error('register fixture');
      const {token}=await reg.json();
      const seeded=await req('save','PUT',{rev:0,wid:'manager-seed-01',doc:{synthetic:'1'}},token);
      if(seeded.status!==200)throw Error('seed fixture');
      api.close();
    });
    await page.locator('#name').fill('backupuser');await page.locator('#password').fill('incorrect-password');
    await page.locator('#sign-in').click();await waitStatus('不正確');checked('manager rejects incorrect local credentials');
    await page.locator('#password').fill('test-only-password');await page.locator('#sign-in').click();await waitStatus('已登入');
    assert.match(await page.locator('#revision').innerText(),/版本：1/);checked('manager loads at project subpath');
    const exported=await readDownload('#export-current');
    assert.deepEqual(exported,{format:'browser-platform-local-save-v1',sourceRev:1,doc:{synthetic:'1'}});checked('browser downloads portable document without profile metadata');
    const fileInput=page.locator('#backup-file');
    await fileInput.setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('not-json')});
    await waitStatus('有效的 JSON');assert.equal(await page.locator('#restore').isDisabled(),true);checked('invalid JSON cannot be restored');
    const imported={...exported,doc:{synthetic:'2'}};
    await fileInput.setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(imported))});
    await waitStatus('尚未還原');assert.equal(await page.locator('#restore').isDisabled(),true);checked('restore requires explicit confirmation');
    await page.locator('#confirm').check();
    // Concurrent document change in a second connection, preserving the current session.
    await page.evaluate(async()=>{
      const {openLocalStore}=await import('./local-store.mjs');
      const store=await openLocalStore();
      const record=await store.read('local-profile');
      await store.write('local-profile',record.revision,{...record.value,rev:record.value.rev+1,doc:{synthetic:'3'}});
      store.close();
    });
    await page.locator('#restore').click();await waitStatus('版本已變更');checked('stale restore is rejected');
    await page.locator('#refresh').click();await waitStatus('已重新讀取存檔。');
    assert.equal(await page.locator('#confirm').isChecked(),false);
    assert.equal(await page.locator('#restore').isDisabled(),true);checked('refresh resets confirmation');
    await page.locator('#confirm').check();await page.locator('#restore').click();await waitStatus('還原成功');
    assert.match(await page.locator('#revision').innerText(),/版本：3/);checked('restore succeeds after explicit refresh and confirmation');
    assert.deepEqual((await readDownload('#export-current')).doc,imported.doc);checked('restored document exported exactly');
    const previous=await readDownload('#export-previous');
    assert.deepEqual(previous,{format:exported.format,sourceRev:2,doc:{synthetic:'3'}});checked('prior snapshot is downloadable');
    await page.locator('#sign-out').click();await waitStatus('已登出');assert.equal(await page.locator('#manager').isHidden(),true);checked('logout hides document controls');
    assert.ok(network.every(url=>url.startsWith(origin+'/coffee-surviors/browser-platform/')||url===origin+'/favicon.ico'||url.startsWith('blob:')));checked('manager uses no remote or HTTP API requests');
    console.log('backup-manager: '+JSON.stringify({passed:checks.length,checks},null,2));
  }finally{await context.close();}
}
main().catch(err => { console.error(err); process.exitCode = 1; });
