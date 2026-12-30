const {chromium} = require('playwright');
const {pbkdf2Sync,randomBytes} = require('node:crypto');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const {mkdtempSync,rmSync} = fs;
const {tmpdir} = require('node:os');
const {execFileSync} = require('node:child_process');
const root = mkdtempSync(path.join(tmpdir(),'coffee-gate-test-'));
const platform = path.resolve(__dirname,'../browser-platform');
const password = 'fixture-only-測試';
const salt = randomBytes(16);
const verifier = {salt:salt.toString('hex'),digest:pbkdf2Sync(password,salt,210000,32,'sha256').toString('hex'),iterations:210000};
fs.mkdirSync(path.join(root,'offline-api'));
fs.writeFileSync(path.join(root,'.nojekyll'),'');
fs.writeFileSync(path.join(root,'offline-api-preview.html'),`<!doctype html><html><head><meta name="robots" content="noindex, nofollow, noarchive"><link rel="modulepreload" crossorigin href="./build/fixture-A_b.js"></head><body><div id="game">game</div><script type="module">
  const {enableOfflineApiPreview} = await import("./offline-api/offline-bootstrap.mjs");
  await enableOfflineApiPreview();
</script></body></html>`);
execFileSync('python3',[path.join(platform,'apply-pages-password-lock.py'),root]);
const modulePath=path.join(root,'offline-api/pages-password-lock.mjs');
// Only the isolated test fixture uses a test verifier. Production source stays untouched.
fs.writeFileSync(modulePath,fs.readFileSync(modulePath,'utf8').replace(/const VERIFIER = Object\.freeze\(\{[\s\S]*?\}\);/, 'const VERIFIER = Object.freeze('+JSON.stringify(verifier)+');'));
fs.writeFileSync(path.join(root,'offline-api/offline-bootstrap.mjs'),'export async function enableOfflineApiPreview(){document.body.dataset.gameLoaded="yes";}');
let preloads=0;
const server=http.createServer((req,res)=>{
  const relative=req.url==='/'?'offline-api-preview.html':req.url.slice(1);
  if(relative==='build/fixture-A_b.js'){
    preloads++;
    res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'});
    res.end('export const fixture=true;');
    return;
  }
  if(!['offline-api-preview.html','offline-api/pages-password-lock.mjs','offline-api/offline-bootstrap.mjs'].includes(relative)){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':relative.endsWith('.mjs')?'application/javascript':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(fs.readFileSync(path.join(root,relative)));
});
(async()=>{
  let browser;
  try{
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const url='http://127.0.0.1:'+server.address().port+'/';
    browser=await chromium.launch({headless:true, executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
    const context=await browser.newContext();
    const page=await context.newPage();
    const gate=page.locator('#pages-password-lock');
    const game=page.locator('#game');
    await page.goto(url);
    await gate.waitFor();
    const hint=page.locator('link[href="./build/fixture-A_b.js"]');
    assert.equal(await hint.getAttribute('rel'),null);
    assert.equal(preloads,0);
    assert.equal(await game.isVisible(),false);
    assert.equal(await page.locator('body').getAttribute('data-game-loaded'),null);
    await page.evaluate(()=>localStorage.setItem('save-fixture','preserved'));
    await page.locator('#pages-play-password').fill('incorrect');
    await gate.getByRole('button').click();
    await gate.getByRole('status').filter({hasText:'密碼不正確，請重試。'}).waitFor();
    assert.equal(await game.isVisible(),false);
    assert.equal(await page.locator('body').getAttribute('data-game-loaded'),null);
    await page.locator('#pages-play-password').fill(password);
    assert.equal(preloads,0);
    await gate.getByRole('button').click();
    await page.locator('body[data-game-loaded="yes"]').waitFor();
    await game.waitFor();
    assert.equal(await hint.getAttribute('rel'),'modulepreload');
    await page.waitForFunction(()=>performance.getEntriesByName(new URL('./build/fixture-A_b.js',location.href).href).length>0);
    assert.equal(preloads,1);
    assert.equal(await page.evaluate(()=>localStorage.getItem('save-fixture')),'preserved');
    await page.reload();
    await page.locator('body[data-game-loaded="yes"]').waitFor();
    assert.equal(await gate.count(),0);
    assert.equal(await hint.getAttribute('rel'),'modulepreload');
    const other=await browser.newContext();
    const visitor=await other.newPage();
    await visitor.goto(url+'offline-api-preview.html');
    await visitor.locator('#pages-password-lock').waitFor();
    assert.equal(await visitor.locator('#game').isVisible(),false);
    console.log('PASS: wrong password blocks startup, correct unlocks, refresh remembers, new visitor locks, saves preserved.');
  }finally{
    if(browser) await browser.close();
    await new Promise(resolve=>server.close(resolve));
    rmSync(root,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
