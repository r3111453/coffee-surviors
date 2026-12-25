const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const files = new Map([
  ['/tests/storage-browser.html', 'text/html; charset=utf-8'],
  ['/browser-platform/local-store.mjs', 'text/javascript; charset=utf-8'],
]);
async function main() {
  const server = http.createServer((req, res) => {
    const type = files.get(req.url);
    if (!type) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, {'Content-Type': type});
    fs.createReadStream(path.join(root, req.url.slice(1))).pipe(res);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  let browser;
  try {
    browser = await chromium.launch({headless:true});
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:' + server.address().port + '/tests/storage-browser.html');
    await page.waitForSelector('#result[data-status]', {timeout:20000});
    const result = page.locator('#result');
    console.log(await result.innerText());
    if (await result.getAttribute('data-status') !== 'passed') throw new Error('Browser persistence test failed');
  } finally {
    try { if (browser) await browser.close(); } finally { server.close(); }
  }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
