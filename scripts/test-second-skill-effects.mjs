// Run after prepare-client.py and test-starter-rules.mjs with client assets.
// Use the original starter kit and actual effect metadata. No rendering or saves.
import './native-host.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nativeTower,nativeTransaction} from '../native-engine.mjs';

const read=path=>JSON.parse(readFileSync(new URL('../'+path,import.meta.url)));
const {jobs,nodes}=read('admin/talents.json');
const starters=read('var/starter-projections.json');
const manifest=read('client/assets/manifest.json');
const strs=Object.fromEntries(Object.entries(manifest.str).map(([id,file])=>[id,read('client/assets/'+file)]));
const effects={strs,fxTextures:Object.keys(manifest.fxTextures)};
const arena={name:'endless',start:[80,80],width:80,height:80,themes:[],
  walk:{w:160,h:160,mask:new Uint8Array(160*160).fill(1)},
  warps:[],lights:[],fires:[],ambient:null};
const buffs={
  auto_guard:['autoguard'],siegfried:['reduction'],safety_wall:['safetywall'],
  magnificat:['haste'],chemical_protection:['reduction','armor'],
  union:['damage','haste','speed'],kaizel:['kaizel'],kaupe:['kaupe']
};
function verify(game,skill){
  game.endless=null;
  game.god=true;
  game.spawnHold=true;
  game.expNext=1e12;
  const choice=game.freshChoices().find(c=>c.id===skill);
  assert.ok(choice&&game.loadout.learned.includes(skill),skill);
  game.choose(choice);
  const weapon=game.weapons.find(w=>w.id===skill);
  assert.ok(weapon,skill);
  let observed=false;
  for(let frame=0;frame<900;frame++){
    if(frame%90===0){
      const enemy=game.spawnEnemy('poring',1,false,{x:game.player.x+40,y:game.player.y});
      enemy.hp=enemy.maxHp=1e8;
    }
    game.tick(1/60);
    assert.ok(Number.isFinite(game.hp),skill);
    if(!weapon.casts||observed)continue;
    const active=key=>game.buffs.get(key)?.skill===skill&&game.buffValue(key)>0;
    if(buffs[skill])observed=buffs[skill].every(active);
    // The fixed tower seed exercises the damage bonus roll.
    if(skill==='abracadabra')observed=active('damage');
    if(skill==='detecting')observed=game.enemies.some(e=>e.markUntil>game.time);
    if(skill==='sandman')observed=game.enemies.some(e=>e.stunUntil>game.time);
    if(skill==='lokis_veil')observed=game.enemies.some(e=>e.weakUntil>game.time&&e.weak>0&&e.blindUntil>game.time);
  }
  if(!buffs[skill]&&!['abracadabra','detecting','sandman','lokis_veil'].includes(skill)){
    const damage=[...(game.dmgLog.get(skill)??[])].reduce((sum,[,amount])=>sum+amount,0);
    observed=Number.isFinite(damage)&&damage>0;
  }
  assert.ok(game.time>=14.99&&weapon.casts>0&&observed,'missing effect '+skill);
}

const checked=new Set();
for(const {id,base} of jobs.filter(j=>j.rank===2)){
  const {after}=starters.find(s=>s.job===base&&s.gender==='m');
  const [starter]=JSON.parse(after['characters.v1']);
  const doc=c=>({...after,'characters.v1':JSON.stringify([c])});
  const promoted=nativeTransaction(doc({...starter,level:70,jobLevel:50,promotion:id}),{op:'secondJobsMigrate'});
  const [hero]=JSON.parse(promoted.doc['characters.v1']);
  assert.equal(hero.job,id);
  for(const branch of [0,1,2]){
    const tree=Object.entries(nodes).filter(([,n])=>n.job===id&&n.branch===branch);
    const skills=tree.filter(([,n])=>n.learn&&n.points===15);
    assert.equal(skills.length,1);
    const [[,{learn:skill}]]=skills;
    const talents=Object.fromEntries(tree.filter(([,n])=>n.learn||n.col===2&&n.points<15)
      .map(([key,n])=>[key,n.learn?1:n.points===10?4:5]));
    const veteran={...hero,jobLevel:21};
    const next=doc({...veteran,spec:branch,talents});
    assert.ok(nativeTransaction(doc(veteran),{op:'secondJobsValidate',next}).ok,skill);
    const game=nativeTower(next,hero.id,141,arena,1,{},effects);
    try{verify(game,skill);checked.add(skill)}finally{game.destroy()}
  }
}
assert.equal(checked.size,42);
console.log('PASS: 42 second-job follow-up skills, starter gear, choice and combat effects');
process.exit(0);
