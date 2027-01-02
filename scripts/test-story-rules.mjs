import {checkCastleArmor} from './story-armor-cases.mjs';
import {checkStoryReports} from './story-report-cases.mjs';
import {checkStoryExtensions} from './story-extension-cases.mjs';
import {checkStoryWeapons,checkLegacyShipLoad} from './story-weapon-cases.mjs';
import {checkStoryRoster} from './story-roster-cases.mjs';
import {checkStoryGrowth} from './story-growth-cases.mjs';
import './native-host.mjs';
import {checkStoryPets} from './story-pet-cases.mjs';
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import * as rules from '../client/build/soul_linker-JI7_ZzFw.js';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const project=process.argv.includes('--project');
if(!project){
  mkdirSync(resolve(root,'var'),{recursive:true});
  const source=readFileSync(resolve(root,'native-engine.mjs'),'utf8').replaceAll('"./client/build/','"../client/build/');
  writeFileSync(resolve(root,'var/story-test-engine.mjs'),source+'\nexport const storyTest={XP:Iw,RI:OI,ng:cg,Fu:Uu,js:js,Wc:Jc,qw:Rw,Ew:Aw,$w:Tw,q3:R3};\n');
}
const {storyTest:p,nativeTransaction}=await import(pathToFileURL(resolve(root,'var/story-test-engine.mjs')));
function finish(input){
  p.ng(1);p.Fu(input.doc);const c=p.js().find(c=>c.id===input.char),stage=input.stage;
  const loot=input.win===false?[]:structuredClone(input.offers??p.q3(c,stage)).slice(0,1);
  if(input.promotion&&input.win!==false)assert.equal(p.Ew(c,input.promotion),true,'Original promotion must accept the requested job');
  for(const item of loot)p.$w(c,item.id);
  const boss=stage==='prt_castle'?'high_orc':'drake';
  const killsBy=input.killsBy??(input.skip?{}:{[boss]:1});
  p.qw(c,{stage,win:input.win!==false,time:input.skip?0:(input.time??1),level:input.runLevel??1,
    kills:Object.values(killsBy).reduce((a,b)=>a+b,0),killsBy,
    mvps:input.win===false&&!input.bossDefeated?[]:[boss],loot,cards:[],eggs:[],
    baseExp:input.baseExp??0,jobExp:input.jobExp??0,...input.skip?{skipped:true}:{}});
  return p.Wc();
}
if(project){
  const chunks=[];for await(const c of process.stdin)chunks.push(c);
  const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  writeFileSync(1,JSON.stringify(process.argv.includes('--batch')?input.map(finish):finish(input)));process.exit(0);
}
const fixtures=[];
for(const stage of ['sunken_story','prt_castle'])for(const job of stage==='prt_castle'?rules.c:rules.J)for(const gender of ['m','f']){
  const base=job.base??job.id;
  const c={...p.RI(base,false),job:base,id:'story-'+job.id+'-'+gender,name:'Story QA',slot:0,level:70,jobLevel:50,jobExp:0,look:{gender,hair:1,hairColor:0,cloth:0},starterGiven:false,record:{bestTime:0,bestLevel:0,bestKills:0,totalKills:0,runs:0,wins:0,totalTime:0}};
  p.ng(1);p.Fu({'characters.v1':JSON.stringify([c]),'account.v1':JSON.stringify({inventory:[],cards:{},kafra:0,materials:{},unlocks:[]})});p.js();const before=p.Wc();
  const offer=nativeTransaction(before,{op:'storyOffers',char:c.id,stage});assert.ok(offer.offers.length,stage+'/'+job.id);
  const promotion=stage==='prt_castle'?job.id:undefined;
  const after=finish({doc:before,char:c.id,stage,offers:offer.offers,promotion});
  const completed=JSON.parse(after['characters.v1']).find(character=>character.id===c.id);
  assert.equal(completed.job,stage==='prt_castle'?job.id:base);assert.equal(completed.level,70);
  if(stage==='prt_castle')assert.equal(completed.jobLevel,1);
  const validated=nativeTransaction(before,{op:'storyValidate',next:after,char:c.id,stage,offer,elapsed:100,skip:false,consumed:false});
  assert.equal(validated.items.length,1);
  assert.equal(nativeTransaction(before,{op:'secondJobsValidate',next:validated.doc,castle:stage==='prt_castle',growth:true,storyItems:validated.items}).ok,true);
  fixtures.push({stage,job:job.id,gender,promotion,char:c.id,before});
}
assert.equal(fixtures.length,46);
checkCastleArmor({fixtures,nativeTransaction,finish,rules,engine:p});
const reports=checkStoryReports({fixtures,nativeTransaction,finish,rules,XP:p.XP});
await checkStoryExtensions({fixtures,nativeTransaction,finish,jobs:[...rules.J,...rules.c],rules});
await checkLegacyShipLoad({fixtures,nativeTransaction,finish,jobs:[...rules.J,...rules.c],rules});
checkStoryWeapons({fixtures,nativeTransaction,finish,jobs:[...rules.J,...rules.c],rules});
checkStoryRoster({fixtures,nativeTransaction,finish,jobs:[...rules.J,...rules.c],rules});
checkStoryGrowth({fixtures,nativeTransaction,finish,jobs:[...rules.J,...rules.c],rules});
checkStoryPets({fixtures,nativeTransaction,finish,rules,jobs:[...rules.J,...rules.c]});
for(const stage of ['sunken_story','prt_castle']){
  const {char,before}=fixtures.find(f=>f.stage===stage);
  const offer=nativeTransaction(before,{op:'storyOffers',char,stage});
  const doc=finish({doc:before,char,stage,win:false,bossDefeated:true});
  const validate=next=>nativeTransaction(before,{op:'storyValidate',next,char,stage,offer,elapsed:100,skip:false,consumed:false});
  const record=JSON.parse(doc['characters.v1'])[0];
  assert.equal(record.record.runs,1);
  assert.equal(record.record.wins,0);
  assert.ok(!record.stagesCleared?.includes(stage));
  assert.deepEqual(validate(doc).items,[]);

  const legacy=structuredClone(doc);
  legacy['characters.v1']=JSON.stringify([{...record,stagesCleared:[...(record.stagesCleared??[]),stage]}]);
  const achievements=JSON.parse(legacy['achievements.v1']);
  legacy['achievements.v1']=JSON.stringify({...achievements,stages:[...achievements.stages,stage]});
  const repaired=validate(legacy);
  assert.deepEqual(repaired.unfinishedStory,{character:char,stage,removeAchievement:true});
  assert.ok(!JSON.parse(repaired.doc['characters.v1'])[0].stagesCleared.includes(stage));
  assert.ok(!JSON.parse(repaired.doc['achievements.v1']).stages.includes(stage));
  assert.deepEqual(repaired.items,[]);
  assert.deepEqual(JSON.parse(repaired.doc['characters.v1'])[0].record,record.record);
}
writeFileSync(resolve(root,'var/story-reports.json'),JSON.stringify(reports));
writeFileSync(resolve(root,'var/story-fixtures.json'),JSON.stringify(fixtures));
console.log('PASS: 18 ship and 28 castle original reward/settlement paths; canonical items accepted by both authoritative validators');
process.exit(0);
