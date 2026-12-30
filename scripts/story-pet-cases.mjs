// Use actual native projections, including serialization and job activation.
import assert from 'node:assert/strict';
import {createStoryJournal} from '../browser-platform/story-run.mjs';

export function checkStoryPets({fixtures,nativeTransaction,finish,rules,jobs}){
  const journal=createStoryJournal({nativeTransaction,rules,jobs,jobRules:{}});
  let passed=0;
  for(const fixture of fixtures){
    const {stage,char,promotion}=fixture;
    for(const [time,start,expected,win] of [
      [4,250,250,true],[5,250,251,true],[14.9,748,750,false],
      [15,909,912,true],[30,999,1000,true],[60,1000,1000,false]
    ]){
      const doc=structuredClone(fixture.before);
      const [c]=JSON.parse(doc['characters.v1']);
      c.pet='poring';
      c.record.totalTime=27;
      c.record.bestTime=27;
      c.extension={keep:17};
      doc['characters.v1']=JSON.stringify([c]);
      const pets={poring:{intimacy:start,at:101,extension:{keep:11}},
        lunatic:{intimacy:950,at:102,acc:true}};
      doc['pets.v1']=JSON.stringify({pets});
      const profile={doc,rev:3,runs:[]},id='pet-run';
      const request={char,stage,key:'pet-qa',storyProtocol:1};
      const {context,reply}=journal.open({profile,request,id,now:0});
      profile.runs.push({id,key:request.key,context,state:'open'});
      const next=finish({doc,char,stage,promotion,offers:reply.storyOffers,time,win});
      const settle=proposal=>journal.settle({profile,id,next:proposal,now:60000});
      const saved=settle(next).next.doc;
      assert.deepEqual(JSON.parse(saved['pets.v1']),{pets:{...pets,
        poring:{...pets.poring,intimacy:expected}}});
      const [after]=JSON.parse(saved['characters.v1']);
      assert.equal(after.pet,c.pet);
      assert.deepEqual(after.extension,c.extension);
      assert.deepEqual(after.equipped,c.equipped);
      assert.equal(after.record.totalTime,27+Math.floor(time));
      assert.equal(after.job,win?fixture.job:c.job);
      assert.equal(JSON.parse(doc['pets.v1']).pets.poring.intimacy,start);
      if(time===15){
        for(const edit of [
          p=>p.poring.intimacy++,p=>p.poring.intimacy=start,
          p=>p.poring.intimacy=911.5,p=>p.poring.acc=true,
          p=>delete p.poring.extension,p=>p.lunatic.intimacy++,
          p=>delete p.lunatic,p=>p.drops={intimacy:250,at:103}
        ]){
          const data=JSON.parse(next['pets.v1']);
          edit(data.pets);
          assert.throws(()=>settle({...next,'pets.v1':JSON.stringify(data)}),/invalidStoryRun/);
        }
        const missing={...next};
        delete missing['pets.v1'];
        assert.throws(()=>settle(missing),/invalidStoryRun/);
      }
      passed++;
    }
  }
  console.log('PASS: '+passed+' native story pet projections, including losses and intimacy cap');
}
