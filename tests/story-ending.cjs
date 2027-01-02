// Only used by the opt-in local smoke test, never included in the staged client.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const waitForLocalRead=require('./wait-for-local-read.cjs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
function host(input){
  return JSON.parse(execFileSync(process.execPath,[path.join(__dirname,'story-ui-host.mjs')],{
    input:JSON.stringify(input),encoding:'utf8',timeout:30000
  }));
}
// The client unlocks input after 380 + 120 ms per card. A fixed
// 1100 ms can expire before a large skill deity hand is ready.
async function pickCard(page,timeout,level=false){
  const cards=page.locator('#picker:not(.hidden):not(.closing) #pk-cards .pk-card');
  await cards.first().waitFor({state:'attached',timeout});
  const count=await cards.count();
  assert.ok(count>0);
  await page.waitForTimeout(600+120*count);
  let index=0;
  if(level&&process.argv.includes('--holy-defence')){
    // Read the actual translated labels. Ignore the hidden sizing clone and
    // leave the engine in charge of the hand, rolls and skill application.
    const pick=await cards.evaluateAll(nodes=>{
      const g=storyTest.game();
      const live=nodes.filter(n=>typeof n.onclick==='function');
      const names=live.map(n=>n.querySelector('.pk-name').textContent);
      for(const id of ['heal','signum_crucis','holy_light','ruwach','decrease_agi','aqua_benedicta','blessing']){
        const pos=names.indexOf(g.skillDef(id).name);
        if(pos>=0)return {names,id,index:Number(live[pos].dataset.i)};
      }
      return {names,index:0};
    });
    index=pick.index;
    assert.ok(Number.isInteger(index)&&index>=0&&index<pick.names.length&&index<9);
    console.log('ENTRY: holy draft',pick);
  }
  await page.keyboard.press(String(index+1));
  assert.ok(await page.locator(`#picker.closing .pk-slot.chosen .pk-card[data-i="${index}"]`).count(),
    'Card '+index+' input not accepted among '+count+' cards');
  return count;
}
// Follow the clear central aisle in the throne room with normal movement
// keys. Leave combat, XP, time and the high orc trigger to the engine.
async function siege(page){
  const route=[[62,39],[62,59],[78,59],[78,36],[62,36]];
  const held=new Set();
  async function steer(keys){
    for(const key of held)if(!keys.includes(key)){
      await page.keyboard.up(key);
      held.delete(key);
    }
    for(const key of keys)if(!held.has(key)){
      await page.keyboard.down(key);
      held.add(key);
    }
  }
  let target=0,levels=0,logAt=0,start;
  const until=Date.now()+300000;
  try{
    while(Date.now()<until){
      const s=await page.evaluate(()=>{
        const g=storyTest.game(),p=g.player;
        return {state:g.state,phase:g.story.phase,t:g.time,kills:g.kills,dead:!!p.dead,
          hp:g.hp,maxHp:g.stats.maxHp,hits:g.siegeHits??0,damage:g.siegeDamage??0,
          x:p.x/storyTest.cell-.5,y:p.y/storyTest.cell-.5,left:g.pendingLevelUps,level:g.level};
      });
      assert.ok(Number.isFinite(s.hp)&&s.maxHp>0&&Number.isFinite(s.damage)&&s.damage>=0);
      if(s.dead||s.phase==='highorc')console.log('ENTRY: defence outcome',JSON.stringify(s));
      if(s.t>=logAt){console.log('ENTRY: siege',JSON.stringify(s));logAt+=5}
      start??=s;
      if(s.dead){
        assert.ok(target>0||Math.hypot(s.x-start.x,s.y-start.y)>3,'expected movement before defeat');
        assert.ok(s.kills>0&&levels>0&&s.level>=11+levels);
        console.log('ENTRY: mobile defence defeat',s.t,s.kills,levels);
        return true;
      }
      if(s.phase==='highorc'){
        assert.ok(s.t>=90&&s.kills>0&&levels>0&&s.level>=11+levels);
        console.log('ENTRY: natural high orc trigger',s.t,s.kills,levels);
        return false;
      }
      assert.equal(s.phase,'defend');

      if(s.state==='levelup'){
        await steer([]);
        // The native skill deity picker shares the level-up state but
        // consumes no level. Verify the chosen skill instead of expecting -1.
        console.log('ENTRY: siege picker',s.t,s.level,s.left);
        if(s.left===0){
          const skills=await page.evaluate(()=>{
            const g=storyTest.game();
            if(!g.skillDeityPending||!g.needsSkillDeity())throw Error('Unexpected picker');
            return g.skillDeitySkills().map(id=>storyTest.deityBase(id));
          });
          assert.ok(skills.length>0);
          console.log('ENTRY: accepted hand size',await pickCard(page,10000));
          try{
            await page.waitForFunction(id=>{
              const g=storyTest.game();
              return !g.skillDeityPending&&g.pendingLevelUps===0&&g.runItems.skillDeity()?.item===id;
            },skills[0],{timeout:5000});
          }catch(error){
            const actual=await page.evaluate(()=>{
              const g=storyTest.game();
              return {state:g.state,pending:g.skillDeityPending,left:g.pendingLevelUps,
                level:g.level,selected:g.runItems.skillDeity()?.item??null};
            });
            console.error('ENTRY: deity check failed',{expected:skills[0],actual});
            throw error;
          }
          console.log('ENTRY: verified skill deity',skills[0],s.level);
        }else{
          assert.ok(s.left>0);
          // Snapshot the native decrement synchronously. On a slow frame
          // fresh XP may queue another level before Playwright polls again.
          await page.evaluate(()=>{
            const g=storyTest.game(),choose=g.choose;
            storyTest.choice=null;
            g.choose=function(...args){
              g.choose=choose;
              const before=this.pendingLevelUps,level=this.level;
              const result=choose.apply(this,args);
              storyTest.choice={before,level,after:this.pendingLevelUps};
              return result;
            };
          });
          console.log('ENTRY: accepted hand size',await pickCard(page,10000,true));
          try{
            await page.waitForFunction(()=>!!storyTest.choice,null,{timeout:5000});
            const actual=await page.evaluate(()=>{
              const g=storyTest.game();
              return {choice:storyTest.choice,level:g.level,left:g.pendingLevelUps};
            });
            assert.deepEqual(actual.choice,{level:s.level,before:s.left,after:s.left-1});
            const earned=actual.level-s.level;
            assert.ok(Number.isSafeInteger(earned)&&earned>=0);
            assert.equal(actual.left,s.left-1+earned);
            if(earned)console.log('ENTRY: new levels after verified choice',actual);
          }catch(error){
            console.error('ENTRY: level check failed',await page.evaluate(()=>{
              const g=storyTest.game();
              return {choice:storyTest.choice,state:g.state,level:g.level,left:g.pendingLevelUps};
            }));
            throw error;
          }
          levels++;
        }
        continue;
      }
      assert.equal(s.state,'playing');
      // Let the opening wave enter melee range before circling the hall.
      if(!s.kills&&s.t<7.5){await page.waitForTimeout(65);continue}
      const [x,y]=route[target],dx=x-s.x,dy=y-s.y;
      if(Math.max(Math.abs(dx),Math.abs(dy))<1.2)target=target===route.length-1?1:target+1;
      await steer([...(Math.abs(dx)>.8?[dx>0?'d':'a']:[]),...(Math.abs(dy)>.8?[dy>0?'s':'w']:[])]);
      await page.waitForTimeout(65);
    }
    throw Error('Castle defence timed out');
  }finally{await steer([])}
}
// Drive the original wedding, level cards and item roulette. Only dialogue
// and camera waits are accelerated. Never set levels, inventory or kills.
async function castleOpening(page,loss,fullSiege){
  await page.evaluate(()=>{
    window.storyTrace={calls:[],writes:[],rev:storyTest.revision()};
  });
  await page.waitForFunction(()=>{
    const g=storyTest.game();
    if(g.state==='levelup')return true;
    if(g.story.sayDone)g.story.advance();
    else g.story.update(1);
    return false;
  },null,{timeout:90000,polling:fullSiege?30:100});
  assert.deepEqual(await page.evaluate(()=>{
    const g=storyTest.game();
    return [g.story.phase,g.level,g.pendingLevelUps,g.time,g.kills];
  }),['defend',11,10,0,0]);
  for(let left=10;left>0;left--){
    // Wait for the next animation to unlock. A key ignored during a
    // transition must never count as an accepted choice.
    await pickCard(page,15000,true);
    await page.waitForFunction(n=>storyTest.game().pendingLevelUps===n,left-1,{timeout:12000});
    if(left===6)await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  }
  await page.locator('#pk-hint').filter({hasText:'點擊或按空白鍵繼續'}).waitFor({timeout:20000});
  assert.deepEqual(await page.evaluate(()=>[...storyTest.game().runItems.slots.keys()].sort()),
    ['blessing','deity','dish','elixir','potion']);
  console.log('ENTRY: ten castle choices and five story items');
  await page.keyboard.press('Space');
  await page.waitForFunction(()=>storyTest.game().state==='playing',null,{timeout:15000});
  if(fullSiege||loss)return; // The caller handles movement or waits for defeat.
  await page.waitForFunction(()=>{
    const g=storyTest.game();
    if(g.story.phase!=='defend'||g.player.dead)throw Error('defence ended before first kill');
    if(!g.kills)return false;
    // Stop the encounter here so additional levels cannot obscure the ending.
    g.story.begin();
    return true;
  },null,{timeout:60000,polling:100});
  console.log('ENTRY: castle defence',await page.evaluate(()=>{
    const g=storyTest.game();
    return {kills:g.kills,time:g.time,level:g.level};
  }));
}
exports.prepare=async(page,root,stage)=>{
  assert.ok(['sunken_story','prt_castle'].includes(stage));
  const target=process.argv.find(arg=>arg.startsWith('--story-job='))?.slice(12);
  if(target!==undefined)assert.equal(stage,'prt_castle');
  const job=target??(stage==='prt_castle'?'knight':'swordsman');
  const gender=process.argv.find(arg=>arg.startsWith('--story-gender='))?.slice(15)??'f';
  assert.ok(['m','f'].includes(gender),'Expected --story-gender=m or f');
  const fixture=require('../var/story-fixtures.json').find(f=>f.stage===stage&&f.gender===gender&&f.job===job);
  assert.ok(fixture,'Missing story fixture for '+job);
  // The original game saves both performers as bard, but the picker
  // uses the gender-specific label and icon, not the catalog default.
  const entry=require('../admin/talents.json').jobs.find(j=>j.id===job);
  const dancer=job==='bard'&&gender==='f';
  const title=dancer?'舞孃':entry.name;
  const icon=dancer?'job_dancer':entry.icon;
  const sockets=process.argv.includes('--story-sockets');
  const staff=process.argv.includes('--story-staff');
  const armor=process.argv.includes('--story-armor');
  if(armor)assert.ok(staff,'Use --story-armor with --story-staff');
  const coat=require('./story-coat.cjs')(fixture.char);
  if(staff)assert.ok(!sockets&&process.argv.includes('--holy-defence')&&['priest','monk'].includes(job));
  const swap=staff||sockets||process.argv.includes('--story-equip');
  const weapon='castle-spare';
  let opening,spare;
  if(swap){
    assert.equal(stage,'prt_castle');
    const account=JSON.parse(fixture.before['account.v1']);
    const [c]=JSON.parse(fixture.before['characters.v1']);
    const starter=account.inventory.find(x=>x.uid===c.equipped.weapon);
    assert.equal(starter.itemId,staff?1501:1101);
    // Weapon 1104 at quality 2 has two card slots. Tier 3 adds
    // one jewel. Use distinct weapon cards to detect slot reordering.
    spare={...starter,uid:weapon,refine:3};
    // Equip the acolyte Wisdom Rod in this synthetic profile before
    // opening the journal so both settlement and relogin must preserve it.
    if(staff)Object.assign(spare,{itemId:1607,tier:1,quality:2,ilvl:15,cards:[null,null],
      affixes:[{stat:'int',value:1},{stat:'cd',value:0.01}]});
    if(sockets)Object.assign(spare,{itemId:1104,tier:3,quality:2,ilvl:70,
      cards:[4019,4017],jewels:['g.str.2'],affixes:[{stat:'dex',value:2}]});
    if(staff){
      if(armor){
        assert.equal(account.inventory.find(x=>x.uid===c.equipped.armor).itemId,2301);
        account.inventory.push(coat);
        c.equipped.armor=coat.uid;
      }
      c.equipped.weapon=weapon;
      fixture.before['characters.v1']=JSON.stringify([c]);
    }
    account.inventory.push(spare);
    fixture.before['account.v1']=JSON.stringify(account);
  }
  const journal=await require('./story-durable.cjs')(page,host);
  let id;
  async function openStory(request,doc,rev){
    assert.equal(request.char,fixture.char);
    assert.equal(request.stage,stage);
    assert.equal(id,undefined);
    assert.ok(Number.isSafeInteger(rev)&&rev>=0);
    if(swap){
      assert.equal(JSON.parse(doc['characters.v1'])[0].equipped.weapon,weapon);
      assert.deepEqual(JSON.parse(doc['account.v1']).inventory.filter(x=>x.uid===weapon),[spare]);
      if(armor){
        assert.equal(JSON.parse(doc['characters.v1'])[0].equipped.armor,coat.uid);
        assert.deepEqual(JSON.parse(doc['account.v1']).inventory.filter(x=>x.uid===coat.uid),[coat]);
      }
      opening=structuredClone(doc);
    }
    const reply=await journal.open(request,doc,rev);
    id=reply.run;
    return reply;
  }
  // The UI handles run errors internally. Surface a fixture mismatch
  // instead of reporting only the subsequent engine timeout.
  let openingError;
  await page.exposeFunction('openStoryTest',async(...args)=>{
    try{return await openStory(...args)}
    catch(error){openingError=error;throw error}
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
  const active=process.argv.includes('--story-settings');

  let loss=process.argv.includes('--story-defeat');
  const mobileLoss=process.argv.includes('--story-siege-defeat');
  const defender=process.argv.includes('--story-siege');
  assert.ok(!(mobileLoss&&defender));
  const fullSiege=defender||mobileLoss;
  if(fullSiege)assert.ok(!loss&&!process.argv.includes('--story-defence'));
  const draft=fullSiege||loss||process.argv.includes('--story-defence');
  if(draft)assert.ok(stage==='prt_castle'&&!active,'Use --story-defence with castle alone');
  const holy=process.argv.includes('--holy-defence');
  if(holy)assert.ok(defender,'Holy defence requires --story-siege');
  if(fullSiege){
    fixture.before['characters.v1']=execFileSync(process.execPath,[path.join(__dirname,'story-ui-host.mjs'),mobileLoss?'--attacker':'--defender',...(holy?['--holy-defence']:[])],{
      input:fixture.before['characters.v1'],encoding:'utf8',timeout:30000
    });
  }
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
  // Observe damage after mitigation and shield absorption, before healing
  // or revival. Only instrument the test page, leaving the native hit intact.
  const hit='this.hp-=l,';
  if(fullSiege)assert.equal(renderer.split(hit).length,2);
  const observed=fullSiege?renderer.replace(hit,
    'this.siegeHits=(this.siegeHits??0)+1,this.siegeDamage=(this.siegeDamage??0)+l,'+hit):renderer;
  const code=observed.replace(anchor,transport)+`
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
      if(window.storyTrace)window.storyTrace.calls.push({force,periodic,clean:Y4(),afterResume:!!window.storyTrace.resumed&&W?.state==="playing"});
      return save(force,periodic);
    };
    window.storyTest={icon:key=>re.icons.get(key),deityBase:id=>id.startsWith('coffee_deity_')?we[id].coffeeBase:id,cell:ie,start:stage=>Zi(js()[0],undefined,undefined,stage),game:()=>W,revision:()=>Kt(se.id).rev,pending:()=>Kt(se.id).claim};
  `;
  await page.route('**/build/'+file+'*',route=>route.fulfill({contentType:'text/javascript',body:code}));
  return {fixture:fixture.before,play:async()=>{
    if(swap&&!staff){
      await page.locator('#btn-play').click();
      await page.locator('body.in-lobby').waitFor({state:'attached',timeout:35000});
      await page.locator('#loading').waitFor({state:'hidden',timeout:35000});
      const later=page.getByRole('button',{name:'現在不要',exact:true});
      if(await later.isVisible())await later.click();
      await page.locator('#lobby-char').click();
      await page.locator('#charpanel [data-slot="weapon"]').click();
      await page.locator(`#cp-eq-list .cand[data-uid="${weapon}"] button`).filter({hasText:'裝備'}).click();
      await page.locator('#cp-back').click();
      const stored=await waitForLocalRead(page,async uid=>{
        const {openLocalStore}=await import('./offline-api/local-store.mjs');
        const store=await openLocalStore();
        try{
          const {value}=await store.read('local-profile');
          if(JSON.parse(value.doc['characters.v1'])[0].equipped.weapon!==uid)return false;
          return JSON.parse(value.doc['account.v1']).inventory.filter(x=>x.uid===uid);
        }finally{store.close()}
      },weapon,{timeout:15000});
      assert.deepEqual(stored,[spare],'expected persisted town weapon before story');
      console.log('ENTRY: equipped refined spare through town and verified IndexedDB');
    }
    await page.evaluate(stage=>{void storyTest.start(stage)},stage);
    try{
      await page.waitForFunction(()=>!!storyTest.game()?.story,null,{timeout:60000,polling:100});
    }catch(error){throw openingError??error}
    console.log('ENTRY: story engine started');
    await page.waitForFunction(()=>{
      const s=storyTest.game().story;
      if(typeof s.sayDone==='function')return true;
      s.update(1);
      return false;
    },null,{timeout:90000,polling:100});
    console.log('ENTRY: opening dialogue ready');
    if(draft)await castleOpening(page,loss,fullSiege);
    if(active){
      // Keep the castle intro pending. Isolate one encounter from the
      // ten-level draft and timed assault. Ship follows its own opening.
      if(stage==='prt_castle')await page.evaluate(()=>{
        const g=storyTest.game();
        g.spawnHold=true;
        g.story.hush();
        g.story.end();
      });
      await page.waitForFunction(()=>{
        const g=storyTest.game();
        if(g.state==='playing')return true;
        if(g.story.sayDone)g.story.advance();
        else g.story.update(1);
        return false;
      },null,{timeout:90000,polling:100});
      console.log('ENTRY: free play started');
    }
    if(!draft)await page.evaluate(active=>{
      const g=storyTest.game();
      if(!active){g.state='cutscene';g.time=1}
      else if(g.state!=='playing')throw Error('expected active play');
      window.storyTrace={calls:[],writes:[],rev:storyTest.revision(),time:g.time};
      const enemy=g.storySpawn(g.script.waves[0].pool[0],g.player.x+100,g.player.y);
      if(!enemy)throw Error('missing story enemy');
      g.killEnemy(enemy);
    },active);
    const damageNumbers=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('ro-survivors:settings')).damageNumbers);
    if(active){
      assert.equal(await damageNumbers(),false);
      await page.keyboard.press('Escape');
      await page.locator('#btn-pause-options').click();
      await page.locator('[data-opt-tab="game"]').click();
      await page.locator('label:has([data-check="damageNumbers"]) .opt-switch').click();
      await page.locator('#opt-close').click();
      await page.locator('#btn-resume').click();
      assert.equal(await damageNumbers(),true);
      await page.waitForFunction(()=>storyTest.game().state==='playing'&&storyTest.game().time>storyTrace.time);
      console.log('ENTRY: resumed with damage numbers enabled');
    }
    await page.evaluate(()=>{
      // Require a new periodic check after returning from the menu.
      storyTrace.resumed=true;
      window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
    });
    if(fullSiege)loss=await siege(page);
    if(mobileLoss)assert.ok(loss,'attacker survived, mobile defeat was not tested');
    if(active&&stage==='prt_castle'){
      // XP from this enemy can open a level picker. Let the native UI
      // consume it before checking the next active-play autosave.
      await page.waitForFunction(()=>storyTest.game().state==='levelup',null,{timeout:15000});
      for(let i=0;i<12;i++){
        const state=await page.evaluate(()=>storyTest.game().state);
        if(state==='playing')break;
        assert.equal(state,'levelup');
        await page.waitForTimeout(1200);
        await page.keyboard.press('1');
        console.log('ENTRY: level choice',i+1);
        await page.waitForTimeout(450);
      }
      await page.waitForFunction(()=>storyTest.game().state==='playing',null,{timeout:5000});
    }
    await page.waitForFunction(active=>storyTrace.calls.some(c=>c.periodic&&(!active||c.afterResume)),active,{timeout:45000,polling:200});
    const trace=await page.evaluate(()=>({...storyTrace,current:storyTest.revision()}));
    assert.ok(trace.calls.some(c=>c.force&&!c.periodic),'pagehide save check');
    assert.ok(trace.calls.every(c=>c.clean),'unexpected dirty document during story');
    assert.deepEqual(trace.writes,[],'unsettled story wrote a save');
    assert.equal(trace.current,trace.rev);
    console.log('ENTRY: pagehide and periodic checks left the open run unchanged');
    if(loss)await page.waitForFunction(()=>!!window.storyResult?.next,null,{timeout:120000,polling:200});
    else if(!fullSiege)await page.evaluate(()=>{
      const g=storyTest.game();
      if(g.stageId==='prt_castle'&&g.state==='playing')g.story.begin(); // Restore the normal ending camera and dialogue layer.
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
        const promotion=stage==='prt_castle'&&picks===0?title:null;
        const choice=await cards.evaluateAll((nodes,{promotion,icon})=>{
          const live=nodes.filter(node=>typeof node.onclick==='function');
          const card=promotion?live.find(n=>n.querySelector('.pk-name').textContent===promotion):live[0];
          if(!card)throw Error('No matching live card among '+nodes.length+' cards');
          const name=card.querySelector('.pk-name').textContent;
          if(promotion){
            const image=card.querySelector('.pk-art img');
            const src=storyTest.icon(icon);
            if(!src||image?.getAttribute('src')!==src||!image.complete||!image.naturalWidth)
              throw Error('Wrong or unloaded promotion icon: '+icon);
          }
          card.click();
          if(!document.querySelector('#picker.closing'))throw Error('Picker did not accept '+name);
          return name;
        },{promotion,icon});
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
    if(loss){
      assert.deepEqual(report.mvps,[]);
      assert.equal(report.win,false);
      assert.equal(picks,0);
      console.log('ENTRY: castle defeat',report.time,report.kills);
    }else{
      assert.deepEqual(report.mvps,[stage==='prt_castle'?'high_orc':'drake']);
      assert.equal(report.killsBy[report.mvps[0]],undefined);
      assert.equal(picks,stage==='prt_castle'?2:1,'promotion and reward picks');
      assert.equal(report.win,true,'native win');
    }
    if(fullSiege){
      assert.ok(report.level>11&&report.kills>0);
      if(!loss)assert.ok(report.time>=90);
    }
    if(draft){
      assert.ok(report.level>=11&&report.time>0&&(loss||report.kills>0));
      assert.equal(Object.values(report.killsBy).reduce((sum,n)=>sum+n,0),report.kills);
    }else assert.equal(report.kills,1);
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
    if(active)assert.equal(await damageNumbers(),true);
    assert.equal(result.reply.storyItems.length,loss?0:1);
    const [c]=JSON.parse(result.next.doc['characters.v1']);
    const baseline=opening??fixture.before;
    if(swap){
      assert.deepEqual(c.equipped,JSON.parse(opening['characters.v1'])[0].equipped);
      const bag=JSON.parse(result.next.doc['account.v1']).inventory;
      for(const item of JSON.parse(opening['account.v1']).inventory)
        assert.deepEqual(bag.filter(x=>x.uid===item.uid),[item]);
      assert.equal(bag.find(x=>x.uid===weapon).refine,3);
      if(sockets)console.log('PASS: weapon, ordered cards, jewel and affix retained through relogin');
    }
    if(loss){
      const [old]=JSON.parse(baseline['characters.v1']);
      for(const key of ['job','jobLevel','equipped','talents','look','localSecondJob','promotion'])
        assert.deepEqual(c[key],old[key],key);
      assert.equal(c.record.wins,0);
      assert.equal(c.record.runs,1);
      assert.equal(c.record.totalKills,report.kills);
      assert.ok(!c.stagesCleared?.includes(stage));
      assert.deepEqual(JSON.parse(result.next.doc['account.v1']).inventory,JSON.parse(baseline['account.v1']).inventory);
    }else{
      assert.equal(c.job,fixture.job,'chosen job');
      if(stage==='prt_castle'){
        assert.deepEqual(c.look,JSON.parse(baseline['characters.v1'])[0].look);
        assert.equal(c.look.gender,gender);
        const body=require('../client/assets/manifest.json').characters.bodies[job][gender].json;
        await page.evaluate(async({job,look,body})=>{
          const {d4:render,gA:load}=await import('./build/soul_linker-JI7_ZzFw.js');
          const expected=await load(body,look.cloth);
          const actual=await render(job,Object.freeze(look));
          if(!expected||actual.body!==expected)throw Error('Unexpected promoted body: '+body);
        },{job:c.job,look:c.look,body});
        console.log('PASS: promotion icon, preserved look and body atlas',icon,body);
      }
      assert.equal(c.record.wins,1);
      assert.ok(c.stagesCleared.includes(stage));
    }
    if(render)assert.deepEqual(geometryErrors,[],'invalid story geometry');
    console.log('PASS: '+stage+' original ending, worker/Node parity, interrupted save, IndexedDB retry and relogin, four altered reports and replay rejected');
  }};
};
