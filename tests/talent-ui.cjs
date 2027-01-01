// Run scripts/test-story-rules.mjs first. Start with an actual projected
// castle settlement, without enabling story stages in the shipped worker.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const waitForLocalRead=require('./wait-for-local-read.cjs');
module.exports=function talentUI(arg){
  const [,job,gender,index]=/^([a-z_]+):([mf]):([012])$/.exec(arg)??[];
  assert.ok(job,'Expected --talent-ui=job:m|f:branch');
  const branch=Number(index);
  const fixture=require('../var/story-reports.json').find(({saved})=>{
    const [hero]=JSON.parse(saved['characters.v1']);
    return hero.job===job&&hero.look.gender===gender&&hero.localSecondJob;
  })?.saved;
  assert.ok(fixture,'Missing promoted character');
  const [hero]=JSON.parse(fixture['characters.v1']);
  const roots=Object.entries(require('../admin/talents.json').nodes).filter(([,n])=>
    n.job===job&&n.branch===branch&&n.learn&&!n.points&&!n.requires.length);
  assert.equal(roots.length,1);
  const [[talent,{learn:skill,icon}]]=roots;
  return {fixture,async check(page){
    const later=page.getByRole('button',{name:'現在不要',exact:true});
    if(await later.isVisible())await later.click();
    await page.locator('#lobby-char').click();
    await page.locator('#charpanel [data-tab="talents"]').click();
    const tree=page.locator('#cp-trees');
    await tree.locator('.spec-btn[data-spec="'+branch+'"]').click({timeout:5000});
    await page.locator('#npc-options button.primary').click({timeout:5000});
    const node=tree.locator('.talent[data-t="'+talent+'"]');
    const src='assets/'+require('../client/assets/manifest.json').icons[icon];
    await page.waitForFunction(({talent,src})=>{
      const img=document.querySelector('#cp-trees .talent.can[data-t="'+talent+'"] img');
      return img?.getAttribute('src')===src&&img.complete&&img.naturalWidth>0;
    },{talent,src},{timeout:10000});
    assert.equal(await node.locator('.rank').innerText(),'0/1');
    await node.click();
    await page.locator('#cp-trees .talent[data-t="'+talent+'"] .rank')
      .filter({hasText:/^1\/1$/}).waitFor({state:'visible',timeout:6000});
    await page.keyboard.press('Escape');
    const saved=await waitForLocalRead(page,async({branch,talent})=>{
      const {openLocalStore}=await import('./offline-api/local-store.mjs');
      const db=await openLocalStore();
      try{
        const {doc}= (await db.read('local-profile')).value;
        const [c]=JSON.parse(doc['characters.v1']);
        if(c.spec===branch&&c.talents[talent]===1)return doc;
      }finally{db.close()}
    },{branch,talent},{timeout:20000});
    assert.deepEqual(JSON.parse(saved['characters.v1']),[{...hero,spec:branch,
      talents:{...hero.talents,[talent]:1}}]);
    // Restart the bootstrap in a new document. Use the normal login reply
    // as the only source of the combat loadout, never the original fixture.
    await page.goto(new URL('qa-seed.html',page.url()).href);
    const worker=fs.readFileSync(require.resolve('./wizard-combat.mjs'),'utf8')
      .replaceAll("'/client/","'./");
    await page.context().route('**/qa-talent.mjs',route=>route.fulfill({
      contentType:'text/javascript',body:worker
    }));
    const {doc,result}=await page.evaluate(async input=>{
      const {enableOfflineApiPreview}=await import('./offline-api/offline-bootstrap.mjs');
      await enableOfflineApiPreview({nativeWorker:true,regularRuns:true});
      const response=await fetch('./api/login',{method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({name:'ui_smoke',password:'test-only-password'})});
      if(!response.ok)throw Error('Talent login '+response.status);
      const {doc}=await response.json();
      const {runNativeWorker}=await import('./offline-api/native-worker-client.mjs');
      const result=await runNativeWorker({...input,doc},{workerUrl:'./qa-talent.mjs'});
      return {doc,result};
    },{job,branch,talent,skill,char:hero.id});
    assert.deepEqual(doc,saved);
    assert.deepEqual(result,{skill,chosen:skill,verified:true});
    console.log('PASS: town specialization, point, icon, login and combat effect',arg,skill);
  }};
};
