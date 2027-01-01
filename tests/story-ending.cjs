// Only used by the opt-in local smoke test, never included in the staged client.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
function host(input){
  return JSON.parse(execFileSync(process.execPath,[path.join(__dirname,'story-ui-host.mjs')],{
    input:JSON.stringify(input),encoding:'utf8',timeout:30000
  }));
}
exports.prepare=async(page,root,stage)=>{
  assert.ok(['sunken_story','prt_castle'].includes(stage));
  const fixture=require('../var/story-fixtures.json').find(f=>f.stage===stage&&f.gender==='f'&&
    f.job===(stage==='prt_castle'?'knight':'swordsman'));
  const journal=await require('./story-durable.cjs')(page,host);
  let id;
  await page.exposeFunction('openStoryTest',async(request,doc,rev)=>{
    assert.equal(request.char,fixture.char);
    assert.equal(request.stage,stage);
    assert.equal(id,undefined);
    assert.ok(Number.isSafeInteger(rev)&&rev>=0);
    const reply=await journal.open(request,doc,rev);
    id=reply.run;
    return reply;
  });
  await page.exposeFunction('recordStoryReport',report=>journal.capture(report));
  const file='main-B5fPZH1M.js';
  const source=fs.readFileSync(path.join(root,'build',file),'utf8');
  // Isolate run opening and final save on the test page. Observe the live game before the original
  // end handler mutates the character, independently of the proposed document.
  const anchor='o=await WR()(JC()+e,';
  assert.equal(source.split(anchor).length,2);
  // Software WebGL can spend several seconds per frame. Keep the fast
  // settlement check by default, with a separate terrain regression mode.
  const render=process.argv.includes('--story-render');
  const geometryErrors=[];
  if(render)page.on('console',message=>{
    if(/BufferGeometry.*NaN/.test(message.text()))geometryErrors.push(message.text().slice(0,160));
  });
  // Flush pending character-selection edits before freezing the test snapshot.
  // The regular autosave can otherwise advance the UI revision after opening.
  const transport=`
    if(e==="run")await Ys();
    if(e==="save"&&t&&window.storyTrace)window.storyTrace.writes.push({final:!!t.run,heartbeat:!!t.rk,patch:!!t.patch});
    o=e==="run"?Response.json(await window.openStoryTest(t,Jc(),Kt(se.id).rev)):
      e==="save"&&t?.run?Response.json(await window.captureSave(t)):
      await WR()(JC()+e,`;
  const draw='this.world3d.render(this.entityLayer)';
  assert.ok(source.includes(draw));
  const renderer=render?source:source.replaceAll(draw,'this.story||'+draw);
  const code=renderer.replace(anchor,transport)+`
    window.captureSave=body=>new Promise(resolve=>{
      window.finalBody=JSON.parse(JSON.stringify(body));
      window.acknowledge=resolve;
    });
    const originalEnd=Pc;
    Pc=function(win,...rest){
      if(W?.story&&!Js){
        const g=W;
        window.storyResult={report:structuredClone({run:Kt(se.id).run,char:Ht.id,stage:g.stageId,
          win,time:g.time,level:g.level,kills:g.kills,killsBy:Object.fromEntries(g.killsBy),
          mvps:g.mvpsKilled,baseExp:g.charExp.base,jobExp:g.charExp.job})};
        window.reportReady=window.recordStoryReport(window.storyResult.report);
        originalEnd(win,...rest);
        window.storyResult.next=Jc();
      }else return originalEnd(win,...rest);
    };
    const save=Ys;
    Ys=function(force=false,periodic=false){
      if(window.storyTrace)window.storyTrace.calls.push({force,periodic,clean:Y4()});
      return save(force,periodic);
    };
    window.storyTest={start:stage=>Zi(js()[0],undefined,undefined,stage),game:()=>W,revision:()=>Kt(se.id).rev,pending:()=>Kt(se.id).claim};
  `;
  await page.route('**/build/'+file+'*',route=>route.fulfill({contentType:'text/javascript',body:code}));
  return {fixture:fixture.before,play:async()=>{
    await page.evaluate(stage=>{void storyTest.start(stage)},stage);
    await page.waitForFunction(()=>!!storyTest.game()?.story,null,{timeout:60000,polling:100});
    console.log('ENTRY: story engine started');
    await page.waitForFunction(()=>{
      const s=storyTest.game().story;
      if(typeof s.sayDone==='function')return true;
      s.update(1);
      return false;
    },null,{timeout:90000,polling:100});
    console.log('ENTRY: opening dialogue ready');
    await page.evaluate(()=>{
      const g=storyTest.game();
      g.state='cutscene';g.time=1;
      const enemy=g.storySpawn(g.script.waves[0].pool[0],g.player.x+100,g.player.y);
      if(!enemy)throw Error('missing story enemy');
      g.killEnemy(enemy);
      // Keep the run open through one genuine autosave interval. Exercise
      // the pagehide handler separately without destroying the test page.
      window.storyTrace={calls:[],writes:[],rev:storyTest.revision()};
      window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
    });
    await page.waitForFunction(()=>storyTrace.calls.some(c=>c.periodic),null,{timeout:45000,polling:200});
    const trace=await page.evaluate(()=>({...storyTrace,current:storyTest.revision()}));
    assert.ok(trace.calls.some(c=>c.force&&!c.periodic),'pagehide save check');
    assert.ok(trace.calls.every(c=>c.clean),'unexpected dirty document after one kill');
    assert.deepEqual(trace.writes,[],'unsettled kill wrote a save');
    assert.equal(trace.current,trace.rev);
    console.log('ENTRY: pagehide and periodic checks left the open run unchanged');
    await page.evaluate(()=>{
      const g=storyTest.game();
      g.story.hush();
      g.story.ending().catch(e=>window.storyFailure=e.message);
    });
    let picks=0;
    for(let i=0;i<400;i++){
      if(i%25===0)console.log('ENTRY: story progress',i,await page.evaluate(()=>[storyTest.game().state,storyTest.game().story?.clock,!!storyTest.game().story?.sayDone]));
      const state=await page.evaluate(()=>({done:!!window.storyResult?.next,error:window.storyFailure}));
      assert.equal(state.error,undefined);
      if(state.done)break;
      if(await page.locator('#picker').isVisible()){
        const cards=page.locator('#pk-cards .pk-card');
        // The native picker ignores inputs during its 380 + 120 ms/card animation.
        const delay=600+120*await cards.count();
        await page.evaluate(ms=>new Promise(resolve=>setTimeout(resolve,ms)),delay);
        // The UI may include a second copy of a card with no click handler.
        // Exercise the live native handler independently of overlay hit testing.
        const promotion=stage==='prt_castle'&&picks===0;
        const choice=await cards.evaluateAll((nodes,promotion)=>{
          const live=nodes.filter(node=>typeof node.onclick==='function');
          const card=promotion?live.find(n=>n.querySelector('.pk-name').textContent==='騎士'):live[0];
          if(!card)throw Error('No matching live card among '+nodes.length+' cards');
          const name=card.querySelector('.pk-name').textContent;
          card.click();
          if(!document.querySelector('#picker.closing'))throw Error('Picker did not accept '+name);
          return name;
        },promotion);
        console.log('ENTRY: choosing',choice);
        picks++;
        await page.waitForFunction(()=>document.querySelector('#picker.hidden')&&
          !document.querySelector('#pk-cards .pk-card'),null,{timeout:15000,polling:100});
      }else{
        await page.evaluate(()=>storyTest.game()?.story.update(5));
        if(await page.locator('#story .story-box').isVisible())await page.keyboard.press('Space');
        await page.waitForTimeout(30);
      }
    }
    const {report,next}=await page.evaluate(()=>window.storyResult);
    assert.deepEqual(report.mvps,[stage==='prt_castle'?'high_orc':'drake']);
    assert.equal(report.killsBy[report.mvps[0]],undefined);
    assert.equal(picks,stage==='prt_castle'?2:1,'promotion and reward picks');
    assert.equal(report.win,true,'native win');
    assert.equal(report.kills,1);
    assert.equal(report.run,id);
    await page.waitForFunction(()=>!!window.finalBody,null,{timeout:15000,polling:100});
    const body=await page.evaluate(()=>window.finalBody);
    assert.equal(body.run,id);
    assert.equal(body.rev,trace.rev);
    const writes=await page.evaluate(()=>storyTrace.writes);
    assert.equal(writes.length,1,'expected exactly one final submission');
    assert.ok(writes[0].final&&!writes[0].patch);
    assert.deepEqual(body.doc,next,'outgoing document matches the original ending');
    await page.evaluate(()=>window.reportReady);
    const {result,paid}=await journal.finish(body);
    await page.evaluate(reply=>window.acknowledge(reply),paid);
    await page.waitForFunction(rev=>storyTest.revision()===rev&&!storyTest.pending(),paid.rev,{timeout:15000,polling:100});
    assert.equal(result.reply.storyItems.length,1);
    const [c]=JSON.parse(result.next.doc['characters.v1']);
    assert.equal(c.job,fixture.job,'chosen job');
    assert.equal(c.record.wins,1);
    assert.ok(c.stagesCleared.includes(stage));
    if(render)assert.deepEqual(geometryErrors,[],'invalid story geometry');
    console.log('PASS: '+stage+' original ending, worker/Node parity, interrupted save, IndexedDB retry and relogin, four altered reports and replay rejected');
  }};
};
