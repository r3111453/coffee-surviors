// Test-only worker. Use the same generated engine and talent settings as
// the offline client. No game artwork or network requests required.
import '/client/offline-api/native-worker-host.mjs';
import {nativeTower,configureTalents} from '/client/offline-api/native-engine.mjs';
import talents from '/client/offline-api/local-talents.mjs';
import * as rules from '/client/build/soul_linker-JI7_ZzFw.js';

configureTalents(talents);
self.onmessage=({data:{doc,char,job,branch,talent,skill,checkChoiceWith}})=>{
  let game;
  try{
    const node=rules.d[talent];
    if(node.job!==job||node.branch!==branch||node.learn!==skill)throw Error('talent mismatch '+skill);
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
    const weapon=game.weapons.find(w=>w.id===skill);
    if(!weapon)throw Error('missing weapon '+skill);
    if(checkChoiceWith){
      if(!game.loadout.learned.includes(checkChoiceWith))throw Error('lost starting skill '+checkChoiceWith);
    }
    const buffKeys={
      spear_quicken:['haste','crit'],drum_battlefield:['damage','armor'],
      impositio:['damage'],fury:['crit','haste'],cloaking:['speed','damage'],
      weapon_perfection:['damage'],kaahi:['kaahi'],
      auto_guard:['autoguard'],siegfried:['reduction'],safety_wall:['safetywall'],
      magnificat:['haste'],chemical_protection:['reduction','armor'],
      union:['damage','haste','speed'],kaizel:['kaizel'],kaupe:['kaupe'],
      abracadabra:['damage'] // fixed seed, one outcome
    }[skill];
    const greed=skill==='greed';
    const damageTotal=()=>[...(game.dmgLog.get(skill)??[])].reduce((sum,[,value])=>sum+value,0);
    let effect=false,earnedCoins=false,pickup=false,stunned=false,healed=false;
    const sanctuary=skill==='sanctuary',spirits=skill==='call_spirits';
    const pulses=[];
    let turningHits=0;
    if(sanctuary){
      // Rank one heals 1.5% per second in half-second pulses. Observe
      // actual HP gained through healPlayer, not incidental passive regen.
      game.hp=game.stats.maxHp/2;
      const heal=game.healPlayer.bind(game);
      game.healPlayer=amount=>{
        const hp=game.hp;
        const result=heal(amount);
        const tick=game.stats.maxHp*.0075;
        if(weapon.casts>0&&Math.abs(amount-tick)<1e-8&&Math.abs(game.hp-hp-tick)<1e-8)
          pulses.push(game.time);
        return result;
      };
    }
    if(skill==='potion_pitcher')game.hp=game.stats.maxHp*.1;
    for(let frame=0;frame<900;frame++){
      if(frame%90===0){
        const target=game.spawnEnemy('poring',1,false,{x:game.player.x+40,y:game.player.y});
        target.hp=target.maxHp=1e8;
      }
      const hp=game.hp,casts=weapon.casts,zeny=game.zeny;
      const before=greed||spirits?damageTotal():0;
      const angle=weapon.angle;
      game.tick(1/60);
      if(!Number.isFinite(game.hp))throw Error('invalid HP '+skill);
      // Media-free worker exercises missing STR animations after relogin.
      if(weapon.casts){
        if(skill==='detecting')effect ||= game.enemies.some(e=>e.markUntil>game.time);
        if(skill==='estun'&&damageTotal()>0)stunned ||= game.enemies.some(e=>e.stunUntil>game.time);
        if(skill==='sandman')effect ||= game.enemies.some(e=>e.stunUntil>game.time);
        if(skill==='lokis_veil')effect ||= game.enemies.some(e=>e.weakUntil>game.time&&e.weak>0&&e.blindUntil>game.time);
      }
      // Count distinct damage frames while the three rank-one orbs turn.
      if(spirits&&weapon.activeLeft>0&&weapon.orbs.length===3&&weapon.ringR>0&&
        Number.isFinite(weapon.angle)&&weapon.angle!==angle&&damageTotal()>before)turningHits++;
      // Greed schedules its area pulse. Credit only zeny earned on
      // a damage frame, even when the cast was on an earlier tick.
      if(greed&&game.kills===0&&weapon.casts&&damageTotal()>before){
        const gain=game.zeny-zeny;
        earnedCoins ||= Number.isSafeInteger(gain)&&gain>0;
      }
      if(weapon.casts>casts){
        // These targets survive the hit. A kill reward must not stand in
        // for on-hit income, even when damage is correct.
        if(skill==='steal_coin'&&game.kills===0){
          const gain=game.zeny-zeny;
          earnedCoins ||= Number.isSafeInteger(gain)&&gain>0;
        }
        if(skill==='greed')pickup ||= game.buffs.get('pickup')?.skill===skill&&game.buffValue('pickup')>0;
        if(buffKeys)effect ||= buffKeys.every(key=>game.buffs.get(key)?.skill===skill&&game.buffValue(key)>0);
        if(skill==='kaahi'&&effect){
          // The icon alone does not prove on-hit recovery. Take a small
          // hit while injured on the cast frame, outside the regen tick.
          const injured=game.stats.maxHp/2;
          game.hp=injured;
          game.god=false;
          game.hurtPlayer(1,game.enemies.find(e=>!e.dead),true);
          game.god=true;
          healed ||= game.hp>injured&&game.hp<=game.stats.maxHp;
        }
        if(skill==='lullaby')effect ||= game.enemies.some(e=>e.stunUntil>game.time);
        if(skill==='divest_weapon')effect ||= game.enemies.some(e=>e.weakUntil>game.time&&e.weak>0);
        if(skill==='potion_pitcher')effect ||= game.hp>hp;
      }
    }
    if(skill==='auto_counter'){
      const attacker=game.enemies.find(e=>!e.dead);
      const hp=attacker.hp;
      weapon.timer=-1;
      game.god=false;
      game.hurtPlayer(1,attacker,true);
      effect=attacker.hp<hp;
    }else if(!buffKeys&&!['lullaby','divest_weapon','potion_pitcher','detecting','sandman','lokis_veil'].includes(skill)){
      const damage=damageTotal();
      effect=Number.isFinite(damage)&&damage>0;
    }
    if((skill==='steal_coin'||greed)&&!earnedCoins)throw Error('missing on-hit zeny '+skill);
    if(sanctuary&&(pulses.length!==16||pulses.some((t,i)=>Math.abs(t-pulses[0]-i*.5)>.018)))
      throw Error('unexpected Sanctuary healing pulses '+JSON.stringify(pulses));
    if(spirits&&turningHits<2)throw Error('missing repeated Call Spirits hits '+turningHits);
    if(skill==='kaahi'&&!healed)throw Error('missing Kaahi on-hit recovery');
    if(skill==='estun'&&!stunned)throw Error('missing Estun stun after damage');
    if(skill==='greed'&&!pickup)throw Error('missing Greed pickup buff');
    if(!(game.time>=14.99)||!effect||!(weapon.casts>0||skill==='auto_counter'))
      throw Error('missing combat effect '+skill+' casts='+weapon.casts);
    self.postMessage({ok:true,result:{skill,chosen:weapon.id,verified:true}});
  }catch(error){self.postMessage({ok:false,error:error.message})}
  finally{game?.destroy()}
};
