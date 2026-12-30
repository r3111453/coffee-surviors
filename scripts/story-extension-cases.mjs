import assert from 'node:assert/strict';
import {createStoryJournal,createStoryLifecycle} from '../browser-platform/story-run.mjs';

export async function checkStoryExtensions({fixtures,nativeTransaction,finish,jobs,rules}){
  const journal=createStoryJournal({nativeTransaction,jobs,rules,jobRules:{}});
  let clock=0,passed=0,rejected=0;
  const lifecycle=createStoryLifecycle({
    execute:(action,args)=>journal[action](args),now:()=>clock,
    contract:{stages:{sunken_story:{},prt_castle:{}}},
    environment:{settings:{stages:{},difficulty:1,rewardRules:{},stageMonsters:{}}},talents:{}
  });
  for(const {before,char,stage,promotion} of fixtures)for(const win of [true,false]){
    const doc=structuredClone(before),id='extensions',key='achievements.v1';
    const extra={future:{history:[0,null,{value:'保留'}]},flag:false,['__proto__']:{keep:7}};
    doc[key]=JSON.stringify({...extra,perks:{},seen:['existing'],runs:12,wins:6,totalKills:80});
    const profile={doc,rev:3,runs:[]};
    const {context,reply}=await lifecycle.open({profile,id,request:{char,stage,key:id,storyProtocol:1}});
    profile.runs.push({id,key:id,state:'open',context});
    clock+=10000;
    const next=finish({doc,char,stage,promotion,offers:reply.storyOffers,win});
    const proposal=JSON.parse(next[key]);
    assert.ok(!Object.hasOwn(proposal,'future'));
    const settle=stats=>lifecycle.settle({profile,id,next:{...next,[key]:JSON.stringify(stats)}});
    const snapshot=structuredClone(profile);
    const result=await lifecycle.settle({profile,id,next});
    const saved=JSON.parse(result.next.doc[key]);
    for(const [name,value] of Object.entries(extra)){
      assert.ok(Object.hasOwn(saved,name));
      assert.deepEqual(saved[name],value);
    }
    assert.equal(saved.runs,13);
    assert.equal(saved.wins,win?7:6);
    assert.deepEqual(saved.seen,['existing']);
    assert.deepEqual(JSON.parse(next[key]),proposal);
    for(const change of [{future:null},{future:{history:[]}},{injected:true},{seen:undefined},{runs:undefined}]){
      await assert.rejects(settle({...proposal,...change}),/invalidStoryRun/);
      rejected++;
    }
    assert.deepEqual(profile,snapshot);
    passed++;
  }
  console.log('PASS: '+passed+' story extension round trips, '+rejected+' invalid changes rejected');
}
