// Compare an existing native-engine operation in Node and Chromium.
// No media files or actual player saves are used or served.
const {spawnSync} = require('node:child_process');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const root=path.resolve(__dirname,'..');
function run(command,args,input){
  const result=spawnSync(command,args,{cwd:root,input,encoding:'utf8',maxBuffer:20*1024*1024,timeout:60000});
  if(result.error)throw result.error;
  if(result.status!==0)throw new Error(command+' failed: '+result.stderr);
  return result.stdout;
}
const fixtureCode="import json,runpy;fixture=runpy.run_path('scripts/test-native-pipe.py');print(json.dumps([fixture['document'](True),fixture['document'](False)]))";
const fixtures=JSON.parse(run('python',['-c',fixtureCode]));
async function main(){
 const server=http.createServer((req,res)=>{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html'});res.end('<!doctype html><title>Worker parity test</title>');return;}
   // Restrict the test host to existing/generated JavaScript source.
   if(!/^\/client\/(build|offline-api)\/[a-zA-Z0-9_.-]+\.(mjs|js)$/.test(url.pathname)){res.writeHead(404);res.end();return;}
   const source=path.join(root,url.pathname.slice(1));
   if(!fs.existsSync(source)){res.writeHead(404);res.end();return;}
   res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});
   fs.createReadStream(source).pipe(res);
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 let browser;
 try{
   browser=await chromium.launch({headless:true});
   const page=await browser.newPage();
   page.on('pageerror',e=>console.error('page:',e.message));
   await page.goto('http://127.0.0.1:'+server.address().port);
   const checks=[];
   for(let i=0;i<fixtures.length;i++){
     const payload={doc:fixtures[i],body:{op:'secondJobsMigrate'}};
     const expected=JSON.parse(run('node',['scripts/native-ledger.mjs'],JSON.stringify(payload)));
     const actual=await page.evaluate(async payload=>{
       const {runNativeWorker}=await import('/client/offline-api/native-worker-client.mjs');
       return runNativeWorker(payload,{timeoutMs:30000});
     },payload);
     assert.deepEqual(actual,expected);
     checks.push(i===0?'existing 13-character migration matches Node':'unchanged large document matches Node');
   }
   const rejected=await page.evaluate(async ()=>{
     const {runNativeWorker}=await import('/client/offline-api/native-worker-client.mjs');
     try {await runNativeWorker({doc:{},body:{op:'not-an-operation'}});return false;}
     catch(e){return e.message==='unsupported';}
   });
   assert.equal(rejected,true);checks.push('unsupported operation fails closed');
   console.log(JSON.stringify({passed:checks.length,checks},null,2));
 }finally{try{if(browser)await browser.close();}finally{server.close();}}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
