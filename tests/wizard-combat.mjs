// Test-only worker. Use the same generated engine and talent settings as
// the offline client. No game artwork or network requests required.
import '/client/offline-api/native-worker-host.mjs';
import {nativeTower,configureTalents} from '/client/offline-api/native-engine.mjs';
import talents from '/client/offline-api/local-talents.mjs';
import * as rules from '/client/build/soul_linker-JI7_ZzFw.js';

configureTalents(talents);
self.onmessage=({data:{doc,char,branch,skill}})=>{
  let game;
  try{
    const node=rules.d['wizard.'+branch+'.s1'];
    if(node.learn!==skill)throw Error('wizard talent mismatch');
    // Flat test arena. Disable tower progression, leave original skills,
    // starter gear, combat clock, target selection and damage calculation intact.
    const map={name:'endless',start:[80,80],width:80,height:80,themes:[],
      walk:{w:160,h:160,mask:new Uint8Array(160*160).fill(1)},
      warps:[],lights:[],fires:[],ambient:null};
    game=nativeTower(doc,char,141,map);
    game.endless=null;
    game.god=true;
    game.spawnHold=true;
    game.expNext=1e12;
    const choice=game.freshChoices().find(c=>c.id===skill);
    if(!game.loadout.learned.includes(skill)||!choice)throw Error('missing learned choice '+skill);
    game.choose(choice);
    for(let frame=0;frame<900;frame++){
      if(frame%90===0){
        const target=game.spawnEnemy('poring',1,false,{x:game.player.x+40,y:game.player.y});
        target.hp=target.maxHp=1e8;
      }
      game.tick(1/60);
    }
    const casts=game.weapons.find(w=>w.id===skill)?.casts;
    const damage=[...(game.dmgLog.get(skill)??[])].reduce((sum,[,value])=>sum+value,0);
    if(!(game.time>=14.99&&casts>0&&Number.isFinite(damage)&&damage>0))
      throw Error('missing wizard casts or damage '+skill);
    self.postMessage({ok:true,result:{skill,casts,damage}});
  }catch(error){self.postMessage({ok:false,error:error.message})}
  finally{game?.destroy()}
};
