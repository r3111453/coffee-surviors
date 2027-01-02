// Asset-free diagnostic for the existing generated client entry.
// No images, fonts, media, external connections, service workers or audio
// playback are permitted. This is NOT a playable-game verification.
const http=require('node:http');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const waitForLocalRead=require('./wait-for-local-read.cjs');
const {chromium}=require('playwright');
const full=process.argv[2]==='--pages';
const root=path.resolve(full?process.argv[3]:path.resolve(__dirname,'../client'));
if(full&&!process.argv[3])throw Error('Staged Pages path required');
const story=process.argv.find(arg=>arg.startsWith('--story='))?.slice(8);
if(story&&(!full||process.argv.includes('--legacy-hair')))throw Error('Use a staged build and a separate story fixture');
const legacy=process.argv.includes('--legacy-hair');
if(legacy&&!full)throw Error('Legacy appearance needs staged Pages');
const talentArg=process.argv.find(arg=>arg.startsWith('--talent-ui='));
if(talentArg&&(!full||legacy||story))throw Error('Use a separate staged talent fixture');
const talent=talentArg&&require('./talent-ui.cjs')(talentArg.slice(12));
const prefix='/coffee-surviors/';
const entry='offline-api-preview.html';
const allowed=relative=>relative===entry||relative==='training.css'||relative==='rules.json'||relative==='status.json'||
  /^(build|offline-api)\/[A-Za-z0-9_.-]+\.(js|mjs|css)$/.test(relative);
const type=relative=>relative.endsWith('.html')?'text/html; charset=utf-8':
  relative.endsWith('.css')?'text/css; charset=utf-8':
  relative.endsWith('.json')?'application/json':'text/javascript; charset=utf-8';

function safeFile(relative){
 if(!relative||relative.split('/').some(p=>!p||p==='.'||p==='..'||p.startsWith('.')))return false;
 const file=path.join(root,relative);
 return fs.existsSync(file)&&fs.statSync(file).isFile()&&fs.realpathSync(file).startsWith(root+path.sep);
}
const mime={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp',
 '.gif':'image/gif','.svg':'image/svg+xml','.ico':'image/x-icon','.ogg':'audio/ogg',
 '.mp3':'audio/mpeg','.wav':'audio/wav','.m4a':'audio/mp4','.woff2':'font/woff2',
 '.woff':'font/woff','.wasm':'application/wasm','.webm':'video/webm','.mp4':'video/mp4'};
function responseType(relative){
 if(/\.(html|css|json|js|mjs)$/.test(relative))return type(relative);
 return mime[path.extname(relative).toLowerCase()]??'application/octet-stream';
}

async function main(){
 const server=http.createServer((req,res)=>{
   const url=new URL(req.url,'http://localhost');
   if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end();return;}
   if(url.pathname===prefix+'qa-seed.html'){
     res.writeHead(200,{'Content-Type':'text/html'});res.end('<!doctype html><title>Test account fixture</title>');return;
   }
   if(!url.pathname.startsWith(prefix)){res.writeHead(404);res.end();return;}
   const rel=url.pathname===prefix?'index.html':decodeURIComponent(url.pathname.slice(prefix.length));
   if(!(full?safeFile(rel):allowed(rel))){res.writeHead(404);res.end();return;}
   const file=path.join(root,rel);
   if(!fs.existsSync(file)||!fs.statSync(file).isFile()||!fs.realpathSync(file).startsWith(root+path.sep)){
     res.writeHead(404);res.end();return;
   }
   res.writeHead(200,{'Content-Type':responseType(rel),'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow, noarchive'});
   if(req.method==='HEAD'){res.end();return;}
   fs.createReadStream(file).pipe(res);
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 let browser;
 const report={scope:full?'staged authorized client UI; first-stage readiness':'asset-free original entry; not a playable game',stages:[],blocked:{},blockedLocalFetches:[],blockedTransport:[],startupNotices:[],clickObstructions:[],errors:[],consoleErrors:[],httpErrors:[],uiState:null,diagnostics:null};
 let page;
 const mark=stage=>{report.stages.push(stage);console.log('ENTRY: '+stage);};
 try{
   browser=await chromium.launch({headless:true,args:['--mute-audio']});
   const context=await browser.newContext({serviceWorkers:'block',locale:'zh-TW',reducedMotion:'reduce',viewport:{width:1480,height:1050}});
   const origin='http://127.0.0.1:'+server.address().port;
   await context.route('**/*',route=>{
     const request=route.request(),url=new URL(request.url());
     // Blob resources originate in the browser, not an external service.
     if(full&&url.protocol==='blob:'&&url.origin===origin)return route.continue();
     const rel=url.pathname.startsWith(prefix)?decodeURIComponent(url.pathname.slice(prefix.length)):'';
     if(url.origin===origin&&(rel==='qa-seed.html'||(full?safeFile(rel||'index.html'):allowed(rel)))&&
       (full||!['image','media','font'].includes(request.resourceType())))return route.continue();
     const key=url.origin===origin?request.resourceType():'external';
     if(report.blockedTransport.length<12){
       const item={protocol:url.protocol,kind:request.resourceType(),local:url.origin===origin};
       if(item.local&&/^\/[A-Za-z0-9_./-]{0,160}$/.test(url.pathname))item.path=url.pathname;
       report.blockedTransport.push(item);
     }
     report.blocked[key]=(report.blocked[key]??0)+1;
     // Record only plain local resource path names, not queries, domains,
     // request bodies, or arbitrary user data. Bound the diagnostic output.
     if(url.origin===origin&&request.resourceType()==='fetch'&&
       /^\/[A-Za-z0-9_./-]{1,160}$/.test(url.pathname)&&
       !url.pathname.includes('/api/')&&!report.blockedLocalFetches.includes(url.pathname)&&
       report.blockedLocalFetches.length<24)report.blockedLocalFetches.push(url.pathname);
     return route.abort();
   });
   if(!full)await context.addInitScript(()=>{
     // Do not instantiate playback or audio synthesis in this code-only check.
     const deny=()=>{throw new DOMException('Audio unavailable in asset-free diagnostic','NotSupportedError');};
     if(globalThis.AudioContext)globalThis.AudioContext=deny;
     if(globalThis.webkitAudioContext)globalThis.webkitAudioContext=deny;
     if(globalThis.OfflineAudioContext)globalThis.OfflineAudioContext=deny;
     if(globalThis.webkitOfflineAudioContext)globalThis.webkitOfflineAudioContext=deny;
     if(globalThis.Audio)globalThis.Audio=deny;
     if(globalThis.HTMLMediaElement)HTMLMediaElement.prototype.play=()=>Promise.reject(new DOMException('Media unavailable','NotSupportedError'));
   });
   page=await context.newPage();
   page.on('dialog',dialog=>dialog.accept());
   await page.addLocatorHandler(page.locator('#acc-decline'),button=>button.click());
   // A diagnostic-only DOM click may distinguish an asset-loading overlay
   // from a missing event handler. Never dispatch on a disabled/hidden control.
   // Such a fallback is recorded explicitly and is NOT normal UI playability.
   async function clickControl(selector){
     const locator=page.locator(selector);
     try{await locator.waitFor({state:'visible',timeout:12000});}catch(error){throw Error('Control not visible: '+selector,{cause:error});}
     try{await locator.click({timeout:full?15000:5000});return;}
     catch(error){
       const info=await locator.evaluate(el=>{
         const rect=el.getBoundingClientRect();
         const hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
         const describe=node=>node?{tag:node.tagName,id:node.id||null,
           classes:[...node.classList].slice(0,8),pointerEvents:getComputedStyle(node).pointerEvents}:null;
         return {disabled:el.matches(':disabled,[aria-disabled="true"]'),
           target:describe(el),top:describe(hit),hitTarget:!!hit&&(hit===el||el.contains(hit))};
       });
       report.clickObstructions.push({selector,...info,fallback:false});
       if(full||info.disabled||info.hitTarget)throw error;
       await locator.dispatchEvent('click');
       report.clickObstructions.at(-1).fallback=true;
       console.log('DIAGNOSTIC DOM click only: '+selector);
     }
   }
   async function acknowledgeStartupNotice(){
     const modal=page.locator('#npc-dialog:not(.hidden)');
     if(!await modal.isVisible())return;
     const notice=await modal.evaluate(el=>({
       heading:el.querySelector('#npc-name')?.textContent?.trim().slice(0,100)??'',
       message:el.querySelector('#npc-text')?.innerText?.trim().slice(0,320)??'',
       buttons:[...el.querySelectorAll('#npc-options button')].map(b=>b.innerText.trim().slice(0,80))
     }));
     report.startupNotices.push(notice);
     // This is the original account-selection prompt. The disposable test
     // account already exists, so follow the normal existing-account action.
     if(notice.heading==='現在需要帳號'&&notice.buttons.includes('我已有帳號')&&
       notice.buttons.includes('建立帳號')){
       await modal.getByRole('button',{name:'我已有帳號',exact:true}).click({timeout:8000});
       await modal.waitFor({state:'hidden',timeout:8000});
       mark('existing account path selected through original prompt');
       return;
     }
     // The isolated test may acknowledge an ordinary one-button notice.
     // Do not accept unknown choices, legal consent, reload or recovery prompts.
     const simple=/^(ok|okay|close|accept|aceptar|cerrar|關閉|关闭|確定|确定|知道了|好|了解|好的|確認|确认|ok[.!]?)$/i;
     if(notice.buttons.length===1&&simple.test(notice.buttons[0])&&
       !/privacy|terms|consent|legal|privacidad|términos|aviso legal|隱私|隐私|條款|条款|授權|授权/i.test(notice.heading+' '+notice.message)){
       await modal.locator('#npc-options button').click({timeout:8000});
       await modal.waitFor({state:'hidden',timeout:8000});
       mark('existing startup notice acknowledged using its normal control');
     }else if(full){
       throw Error('Unresolved startup notice; review diagnostic heading and buttons');
     }
   }
   page.on('response',response=>{
     if(response.status()<400||report.httpErrors.length>=12)return;
     const url=new URL(response.url());
     if(url.origin===origin&&/^\/[A-Za-z0-9_./-]{1,180}$/.test(url.pathname))
       report.httpErrors.push({status:response.status(),path:url.pathname});
   });
   page.on('console',message=>{
     if(message.type()!=='error'||report.consoleErrors.length>=8)return;
     // Only error text from this disposable, synthetic browser session; no
     // console arguments, request headers, or request bodies are collected.
     const location=message.location();
     let source=null;
     try{const url=new URL(location.url);if(url.origin===origin&&/^\/[A-Za-z0-9_./-]{1,180}$/.test(url.pathname))source={path:url.pathname,line:location.lineNumber};}catch{}
     report.consoleErrors.push({message:message.text().replace(/https?:\/\/[^\s]+/g,'[url]').slice(0,240),source});
   });
   page.on('pageerror',error=>{if(report.errors.length<10)report.errors.push(error.name+': '+String(error.message).slice(0,180));});
   await page.goto(origin+prefix+'qa-seed.html');
   // Exercise cold caches before town has a chance to preload either
   // default. Drop the promoted body, its parent and head 1 together.
   if(full&&!story&&!talent&&!legacy){
     await page.evaluate(async()=>{
       const {d4:render,gA:load,cL:assets}=await import('./build/soul_linker-JI7_ZzFw.js');
       assets.manifest=await (await fetch('./assets/manifest.json')).json();
       for(const [job,parent,gender,hair] of [['alchemist','merchant','f',1],['knight','swordsman','m',99999]]){
         const look=Object.freeze({gender,hair,hairColor:1,cloth:1});
         const body=id=>'parts/body_'+id+'_'+gender+'.json';
         const head=id=>'parts/head_'+id+'_'+gender+'.json';
         const missing=[body(job),body(parent),head(1)];
         const attempts=[];
         const original=window.fetch;
         let result;
         try{
           window.fetch=function(url,...args){
             const part=missing.find(path=>String(url).endsWith('/'+path));
             if(!part)return original.call(window,url,...args);
             attempts.push(part);
             return Promise.reject(new TypeError('Unavailable '+part));
           };
           result=await render(job,look);
         }finally{window.fetch=original}
         if(attempts.length!==3||new Set(attempts).size!==3||
            result.head!==await load(head(2),1)||
            result.body!==await load(body(parent==='swordsman'?'mage':'swordsman'),0))
           throw Error('Unexpected substitute or duplicate fetch for '+job);
         const recovered=await render(job,look);
         if(recovered.head!==await load(head(1),1)||recovered.body!==await load(body(job),1))
           throw Error('Appearance failed to recover for '+job);
       }
     });
     mark('simultaneous head, body and parent outage and recovery');
   }
   // Use a disposable local profile, initialized through the actual bootstrap.
   const ending=story?await require('./story-ending.cjs').prepare(page,root,story):null;
   const fixture=talent?.fixture??ending?.fixture??(legacy?JSON.parse(fs.readFileSync(path.join(__dirname,'../var/story-fixtures.json')))
     .find(row=>row.job==='knight'&&row.gender==='f').before:null);
   const initialSession=await page.evaluate(async ({fixture,legacy})=>{
     const {enableOfflineApiPreview}=await import('./offline-api/offline-bootstrap.mjs');
     await enableOfflineApiPreview({nativeWorker:true,regularRuns:true});
     const response=await fetch('./api/register',{method:'POST',headers:{'content-type':'application/json'},
       body:JSON.stringify({name:'ui_smoke',password:'test-only-password',doc:{}})});
     if(!response.ok)throw Error('fixture registration '+response.status);
     const {openLocalStore}=await import('./offline-api/local-store.mjs');
     const store=await openLocalStore();
     try{
       const {value,revision}=await store.read('local-profile');
       if(fixture){
         const [c]=JSON.parse(fixture['characters.v1']);
         if(!c.look)throw Error("Missing fixture appearance");
         if(legacy)c.look.hair=0;
         value.doc={...fixture,'characters.v1':JSON.stringify([c])};
         await store.write('local-profile',revision,value);
       }
       return value.session;
     }finally{store.close();}
   },{fixture,legacy});
   mark('disposable profile created');
   await page.goto(origin+prefix+(full?'':entry),{waitUntil:'domcontentloaded',timeout:30000});
   if(full)await page.waitForURL(origin+prefix+entry,{timeout:15000});
   await page.waitForFunction(()=>['module-loaded','failed'].includes(document.documentElement.dataset.offlineStartup),null,{timeout:40000});
   if(await page.locator('html').getAttribute('data-offline-startup')!=='module-loaded')
     throw Error('existing entry did not finish module import');
   mark('original entry module imported');
   if(process.argv.includes('--expect-low-resource')){
     const prefs=await page.evaluate(()=>JSON.parse(localStorage.getItem('ro-survivors:settings')??'{}'));
     if(prefs.fpsCap!==true||prefs.fpsLimit!==30||prefs.resolution!=='low'||prefs.fxQuality!=='low'||prefs.weatherFx!==false||prefs.damageNumbers!==false||prefs.autoPause!==true||prefs.muteHidden!==true)
       throw Error('Original game did not receive low-resource preferences');
     mark('original 30 FPS / low graphics settings applied');
   }
   await acknowledgeStartupNotice();
   if(!await page.locator('#sp-login').isVisible())await clickControl('[data-sp-tab="login"]');
   await page.locator('#sp-login [name=username]').fill('ui_smoke',{timeout:10000});
   await page.locator('#sp-login [name=password]').fill('test-only-password',{timeout:10000});
   await clickControl('#sp-login button[type=submit]');
   // Verify the actual UI request caused a new local session, without logging it.
   await waitForLocalRead(page,async previous=>{
     const {openLocalStore}=await import('./offline-api/local-store.mjs');
     const store=await openLocalStore();
     try{const record=await store.read('local-profile');return !!record?.value.session&&record.value.session!==previous;}
     finally{store.close();}
   },initialSession,{timeout:35000,polling:500});
   mark('original login controls authenticated through local API');
   await acknowledgeStartupNotice();
   if(!await page.locator('#charselect').isVisible()){
     let lastProgress='';
     const progressTimer=setInterval(async()=>{
       try{const label=(await page.locator('#sp-play span').textContent({timeout:1000}))?.trim();
         if(label&&label!==lastProgress){lastProgress=label;console.log('ENTRY loading: '+label.slice(0,90));}
       }catch{}
     },5000);
     // Login can automatically invoke the splash's ready action. Don't click
     // its loading or retry state, and don't click after the splash is gone.
     try{await page.waitForFunction(()=>document.querySelector('#charselect:not(.hidden)')||
       document.querySelector('#sp-play.ready:not(:disabled)'),null,{timeout:full?150000:40000});}
     finally{clearInterval(progressTimer);}
     if(!await page.locator('#charselect').isVisible()&&await page.locator('#sp-play').isVisible()){
       await clickControl('#sp-play.ready');
       mark('original ready play button clicked');
     }
   }
   await page.locator('#charselect').waitFor({state:'visible',timeout:40000});
   mark(full?'original character selection visible in staged Pages build':'original character selection visible without serving media');
   if(ending){
     await ending.play();
     assert.deepEqual(report.errors,[]);
     return;
   }
   if(!legacy&&!talent){
     await clickControl('#btn-create');
     await page.locator('#cc-name').fill('EntrySmoke',{timeout:12000});
     await clickControl('#cc-ok');
     await waitForLocalRead(page,async()=>{
       const {openLocalStore}=await import('./offline-api/local-store.mjs');
       const store=await openLocalStore();
       try{
         const record=await store.read('local-profile');
         const list=JSON.parse(record?.value.doc?.['characters.v1']??'[]');
         return list.some(character=>character?.name==='EntrySmoke');
       }finally{store.close();}
     },null,{timeout:35000,polling:500});
     mark('original character creation control committed its local document');
   }
   if(report.clickObstructions.length)throw Error('UI event handlers reached but normal click was obstructed');
   if(full){
     // IndexedDB can commit before the creation dialog returns to the
     // character list. A one-shot visibility check can miss the only click.
     await clickControl('#btn-play');
     mark('selected the saved character through the original play button');
     // Wait for the original town renderer, then use normal movement and NPC
     // interaction. Clicking the captain can either show a prompt or directly
     // open the expedition list after the character walks into range.
     await page.locator('body.in-lobby').waitFor({state:'attached',timeout:35000});
     await page.locator('#loading').waitFor({state:'hidden',timeout:35000});
     mark('original town entered');
     if(talent){
       await talent.check(page);
       assert.deepEqual(report.errors,[]);
       assert.deepEqual(report.httpErrors,[]);
       assert.deepEqual(report.blockedTransport,[]);
       return;
     }
     // Resolve the same cached atlas as the explicit catalog selection.
     // Frozen input catches any attempt to normalize the character in place.
     await page.evaluate(async()=>{
       const {d4:render,gA:load,gC:lookup}=await import('./build/soul_linker-JI7_ZzFw.js');
       for(const gender of ['m','f']){
         for(const [hair,id] of [[0,1],[99999,1],['constructor',1],[2,2]]){
           const look=Object.freeze({gender,hair,hairColor:1,cloth:0});
           const expected=await load(lookup(gender,id).json,1);
           for(const job of ['swordsman','knight']){
             const result=await render(job,look);
             if(!result.body||result.head!==expected)throw Error('Unexpected atlas for '+job+'/'+gender+'/'+hair);
           }
         }
       }
     });
     mark('first and second job male/female head fallback and valid selection');
     // Simulate two unavailable parts without disabling transport checks
     // or changing the real catalog, the player's gear or the artist's files.
     await page.evaluate(async()=>{
       const {d4:render,gA:load,gC:lookup}=await import('./build/soul_linker-JI7_ZzFw.js');
       const look=Object.freeze({gender:'f',hair:72,hairColor:0,cloth:0});
       const gear=Object.freeze({weapon:1501,headTop:2201});
       const missing=new Set([lookup('f',72).json,'parts/equip/wpn_priest_f_mace.json']);
       const original=window.fetch;
       let partial;
       try{
         window.fetch=function(url,...args){
           for(const file of missing)if(String(url).endsWith('/'+file)){
             missing.delete(file);
             return Promise.reject(new TypeError('Simulated offline part '+file));
           }
           return original.call(window,url,...args);
         };
         partial=await render('priest',look,gear);
       }finally{window.fetch=original}
       if(missing.size||!partial.body||partial.head!==await load(lookup('f',1).json,0)||
          partial.weapon||partial.headgear.length!==1)throw Error('Missing part broke character fallback');
       const complete=await render('priest',look,gear);
       if(complete.body!==partial.body||complete.head!==await load(lookup('f',72).json,0)||
          !complete.weapon||complete.headgear[0]!==partial.headgear[0])
         throw Error('Requested parts failed to recover');
     });
     mark('missing head and weapon isolated, original appearance restored on retry');
     // Body fetch rejection must not poison the native atlas cache. Use
     // distinct jobs here so the earlier head and weapon probes stay cold.
     await page.evaluate(async()=>{
       const {d4:render,gA:load}=await import('./build/soul_linker-JI7_ZzFw.js');
       for(const [job,gender,base] of [['monk','f','acolyte'],['blacksmith','m','merchant'],['ninja','f','swordsman']]){
         const look=Object.freeze({gender,hair:1,hairColor:0,cloth:1});
         const gear=Object.freeze({weapon:1501,headTop:2201});
         const file='parts/body_'+job+'_'+gender+'.json';
         const original=window.fetch;
         let partial,failures=0;
         try{
           window.fetch=function(url,...args){
             if(String(url).endsWith('/'+file)){
               failures++;
               return Promise.reject(new TypeError('Simulated offline body '+file));
             }
             return original.call(window,url,...args);
           };
           partial=await render(job,look,gear);
         }finally{window.fetch=original}
         if(!failures||partial.body!==await load('parts/body_'+base+'_'+gender+'.json',0)||
            partial.weapon||partial.shield||partial.headgear.length!==1)
           throw Error('Unexpected fallback body or layers for '+job);
         const recovered=await render(job,look,gear);
         if(recovered.body!==await load(file,1)||recovered.body===partial.body||
            recovered.head!==partial.head||recovered.headgear[0]!==partial.headgear[0])
           throw Error('Body or dye did not recover for '+job);
       }
     });
     mark('body fallback by gender and job, original atlas and dye restored on retry');
     if(legacy){
       const look=await page.evaluate(async()=>{
         const {openLocalStore}=await import('./offline-api/local-store.mjs');
         const store=await openLocalStore();
         try{return JSON.parse((await store.read('local-profile')).value.doc['characters.v1'])[0].look;}
         finally{store.close();}
       });
       assert.deepEqual(look,{...JSON.parse(fixture['characters.v1'])[0].look,hair:0});
       assert.deepEqual(report.errors,[]);
       assert.deepEqual(report.httpErrors,[]);
       mark('legacy hair preserved on town entry');
       return;
     }
     if(process.argv.includes('--presets')){
       const marker=page.locator('#lobby-labels .lobby-name.npc').filter({hasText:'預設組合卡普拉'});
       const talk=page.getByRole('button',{name:/與卡普拉交談/});
       const save=page.locator('#ps-list [data-save="0"]:enabled');
       const load=page.locator('#ps-list [data-load="0"]:enabled');
       const open=async()=>{
         if(!await talk.isVisible()){
           await marker.waitFor({state:'visible'});
           // Approach across the plaza first. At spawn the label can be
           // partly offscreen behind the bottom-left controls.
           let box=await marker.boundingBox();
           if(box.x<180){
             await page.mouse.click(403,750);
             await page.waitForFunction(()=>Array.from(document.querySelectorAll('#lobby-labels .npc'))
               .some(n=>n.textContent.includes('預設組合卡普拉')&&n.getBoundingClientRect().x>180));
             let previous;
             for(let step=0;step<40;step++){
               box=await marker.boundingBox();
               if(previous&&Math.hypot(box.x-previous.x,box.y-previous.y)<1)break;
               previous=box;
               await page.waitForTimeout(250);
             }
           }
           await page.mouse.click(box.x+box.width/2,box.y+box.height+12);
         }
         await talk.or(save).first().waitFor({timeout:40000});
         if(!await save.isVisible())await talk.click();
         await save.waitFor({timeout:20000});
       };
       await open();
       assert.equal(await page.locator('#ps-list [data-save]').count(),3);
       await save.click();
       await load.waitFor();
       mark('saved current character through preset Kafra');
       await page.locator('#ps-list [data-name="0"]').click();
       await page.locator('#ps-name-input').fill('單人練功');
       await page.locator('#ps-name-input').press('Enter');
       const title=page.locator('#ps-list b').filter({hasText:'單人練功'});
       await title.waitFor();
       await page.locator('#ps-close').click();
       await page.locator('#presets').waitFor({state:'hidden'});
       await open();
       await title.waitFor();
       await load.click();
       await page.locator('#ps-note').filter({hasText:'已套用預設組合 1。'}).waitFor();
       mark('renamed, reopened and applied preset in town');
       await page.locator('#ps-list [data-clear="0"]').click();
       await page.locator('#npc-options button.primary').click();
       await page.locator('#ps-list [data-load="0"]').waitFor({state:'detached'});
       await save.waitFor();
       mark('cleared only the selected preset');
       return;
     }
     const captain=page.locator('#lobby-labels .lobby-name.npc').filter({hasText:'遠征隊長'});
     const firstStage=page.locator('#stg-list .stg-card:visible').filter({hasText:'普隆德拉原野'});
     const talk=page.getByRole('button',{name:/與隊長交談/});
     await captain.waitFor({timeout:25000});
     // The proximity button is reused for different NPCs while the avatar walks.
     // Wait for the town camera to settle before targeting or talking.
     const challenge=page.locator('#npc-dialog:visible').filter({
       has:page.locator('#npc-name').filter({hasText:/^Ms008\s*的挑戰$/})
     });
     const closeChallenge=async()=>{
       // Only close this known optional encounter. Never accept an unrelated prompt.
       await challenge.locator('#npc-options button:not(.primary)').filter({hasText:/^關閉$/}).click({timeout:5000});
       await challenge.waitFor({state:'hidden',timeout:5000});
       mark('closed adjacent Ms008 encounter through normal control');
     };
     const stableMarker=async()=>{
       let last,stable=0;
       // On software rendering the avatar can still be walking after 8 s.
       // Use the town navigation budget and require the same three stable samples.
       const until=Date.now()+25000;
       while(Date.now()<until){
         const box=await captain.boundingBox();
         if(box&&last&&Math.hypot(box.x-last.x,box.y-last.y)<1){
           if(++stable>=3)return box;
         }else stable=0;
         last=box;
         await page.waitForTimeout(150);
       }
       throw Error('Expedition captain marker did not settle');
     };
     for(const offset of [12,24,6]){
       if(await firstStage.isVisible())break;
       const marker=await stableMarker();
       if(!await talk.isVisible()&&!await firstStage.isVisible()&&!await challenge.isVisible()){
         await page.mouse.click(marker.x+marker.width/2,marker.y+marker.height+offset);
       }
       await firstStage.or(talk).or(challenge).first().waitFor({state:'visible',timeout:25000});
       let menuTimeout=25000;
       if(!await firstStage.isVisible()&&!await challenge.isVisible()){
         await stableMarker();
         if(!await firstStage.isVisible()&&!await challenge.isVisible()){
           // The avatar can briefly cross the captain's proximity while walking.
           // Without a click there is no dialog to await. Re-aim on the next pass.
           if(!await talk.isVisible()){
             mark('captain prompt moved before interaction, retargeting');
             continue;
           }
           // Software rendering can delay Playwright's post-click navigation
           // check after the menu is already open. Share the existing 10 + 25 s
           // budget, retaining the full actionability and destination checks.
           const started=performance.now();
           await talk.click({timeout:25000});
           menuTimeout=Math.max(1,Math.min(25000,35000-(performance.now()-started)));
         }
       }
       await firstStage.or(challenge).first().waitFor({state:'visible',timeout:menuTimeout});
       if(await challenge.isVisible()){
         await closeChallenge();
       }
     }
     await firstStage.waitFor({state:'visible',timeout:10000});
     // The adjacent encounter can appear after the card is visible but
     // before a normal click reaches it. Handle that exact overlay once.
     await page.addLocatorHandler(challenge,closeChallenge,{times:1});
     if(process.argv.includes('--training')){
       const snapshot=()=>page.evaluate(async()=>{
         const {openLocalStore}=await import('./offline-api/local-store.mjs');
         const store=await openLocalStore();
         try{
           const {rev,doc,runs}=(await store.read('local-profile')).value;
           return {rev,doc,runs};
         }finally{store.close();}
       });
       const before=await snapshot();
       await clickControl('#coffee-training-entry');
       const hud=page.locator('.coffee-training-hud');
       await hud.waitFor({state:'visible',timeout:45000});
       // The original client flushes the first stage menu visit before opening.
       // Account for that exact write only, then require an unchanged profile.
       const entered=await snapshot();
       const [hero]=JSON.parse(before.doc['characters.v1']);
       const seen='stages-seen.v1.'+hero.id;
       if(!Object.hasOwn(before.doc,seen)){
         before.doc[seen]=JSON.stringify(['prontera']);
         before.rev++;
       }
       assert.deepEqual(entered,before,'Unexpected change during training admission');
       mark('original training room entered');
       const press=(area,name)=>area.getByRole('button',{name,exact:true}).click({timeout:15000});
       await press(hud,'模擬受擊');
       await press(hud,'副本等級與選擇');
       const dialog=page.locator('.coffee-training-dialog');
       const level=dialog.locator('input[type=number]');
       const target=Number(await level.inputValue())+1;
       await level.fill(String(target));
       await press(dialog,'套用等級');
       await press(dialog,'返回測試');
       await hud.getByText('Lv.'+target,{exact:true}).waitFor({timeout:15000});
       await press(hud,'離開副本');
       await press(dialog,'不儲存離開');
       await hud.waitFor({state:'detached'});
       await page.locator('body.in-lobby').waitFor({state:'attached',timeout:35000});
       await page.locator('#loading').waitFor({state:'hidden',timeout:35000});
       assert.deepEqual(await snapshot(),entered,'Training changed saved progress or run journal');
       if(report.clickObstructions.length||report.errors.length||report.httpErrors.length||
          report.blockedTransport.some(event=>event.local&&event.path?.includes('/api/')))
         throw Error('Training encountered a UI or transport failure');
       mark('training hit and level change discarded on return to town');
       return;
     }
     await firstStage.click({timeout:15000});
     mark('original first stage selected');
     await clickControl('#stg-go');
     await page.getByRole('button',{name:'前往野外',exact:true}).click({timeout:15000});
     await page.removeLocatorHandler(challenge);
     mark('original solo difficulty confirmed');
     await page.locator('#hud').waitFor({state:'visible',timeout:25000});
     await waitForLocalRead(page,async()=>{
       const {openLocalStore}=await import('./offline-api/local-store.mjs');
       const store=await openLocalStore();
       try{return (await store.read('local-profile'))?.value?.runs?.some(run=>run.state==='open')===true;}
       finally{store.close();}
     },null,{timeout:15000});
     mark('ordinary first stage opened through original interface and local journal');
     if(report.blockedTransport.some(event=>event.local&&event.path?.includes('/api/')))throw Error('Original local API request bypassed the offline transport');
   }
 }catch(error){
   report.blocker=String(error.message).split('\n')[0].slice(0,200);
   process.exitCode=1;
 }finally{
   if(page)try{
     report.diagnostics=await page.evaluate(()=>globalThis.offlinePreviewDiagnostics?.()??null);
     report.uiState=await page.evaluate(()=>Object.fromEntries(['splash','sp-play','sp-login','charselect','npc-dialog','loading','stages','hud','lobby-ui'].map(id=>{
       const node=document.getElementById(id);
       return [id,node?{hidden:node.classList.contains('hidden'),classes:[...node.classList].slice(0,8),
       disabled:node.matches(':disabled'),...(['sp-play','loading','npc-dialog'].includes(id)?{label:(id==='npc-dialog'?node.querySelector('#npc-name')?.textContent:node.innerText)?.trim().slice(0,120)}:{})}:null];
     })));
   }catch{}
   console.log(JSON.stringify(report,null,2));
   try{if(browser)await browser.close();}finally{server.close();}
 }
}
main().catch(error=>{console.error(String(error.message));process.exitCode=1;});
