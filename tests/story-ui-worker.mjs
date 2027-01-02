// Served by Playwright only. Use the staged engine and its real job settings.
// Opening may roll random offers. Compare the deterministic settlement to Node.
import './offline-api/native-worker-host.mjs';
import {nativeTower,nativeTransaction,configureTalents} from './offline-api/native-engine.mjs';
import talents from './offline-api/local-talents.mjs';
import environment from './offline-api/local-environment.mjs';
import * as rules from './build/soul_linker-JI7_ZzFw.js';
import {createStoryJournal} from './qa-story.mjs';

configureTalents(talents);
self.onmessage=({data:{action,args,jobs}})=>{
  try{
    if(action==='damage'){
      self.postMessage({ok:true,result:damageProbe(args)});
      return;
    }
    const journal=createStoryJournal({nativeTransaction,rules,jobs,jobRules:environment.settings.jobs});
    if(action!=='open'&&action!=='settleReported')throw Error('Unexpected story operation');
    const result=action==='open'?journal.open(args):journal.settleReported(args.input,args.report);
    self.postMessage({ok:true,result});
  }catch(error){
    self.postMessage({ok:false,error:error.field??error.message});
  }
};

// Reuse the native combat engine in a fixed test arena. Never grant
// a skill here. It must already be learned in the persisted loadout.
function damageProbe({doc,skill,effects}){
  const [hero]=JSON.parse(doc['characters.v1']);
  const arena={name:'endless',start:[80,80],width:80,height:80,themes:[],
    walk:{w:160,h:160,mask:new Uint8Array(160*160).fill(1)},
    warps:[],lights:[],fires:[],ambient:null};
  const game=nativeTower(doc,hero.id,141,arena,1,{},effects);
  try{
    game.endless=null;
    game.spawnHold=true;
    game.expNext=1e12;
    const choice=game.freshChoices().find(c=>c.id===skill);
    if(!choice||!game.loadout.learned.includes(skill))throw Error('missing learned skill');
    game.choose(choice);
    const weapon=game.weapons.find(w=>w.id===skill);
    if(!weapon)throw Error('missing equipped skill');
    for(let frame=0;frame<900;frame++){
      if(frame%90===0){
        const enemy=game.spawnEnemy('poring',1,false,{x:game.player.x+40,y:game.player.y});
        enemy.hp=enemy.maxHp=1e8;
        // Keep the close target. A poring walking inward from 40 units
        // can stay inside the entire rank-one Call Spirits orbit.
        if(skill==='call_spirits'){
          const outer=game.spawnEnemy('poring',1,false,{x:game.player.x-72,y:game.player.y});
          outer.hp=outer.maxHp=1e8;
        }
      }
      game.tick(1/60);
      if(!Number.isFinite(game.hp)||game.player.dead)throw Error('invalid test encounter');
    }
    const damage=[...(game.dmgLog.get(skill)??[])].reduce((sum,[,amount])=>sum+amount,0);
    return {job:hero.job,skill,casts:weapon.casts,damage};
  }finally{game.destroy()}
}
