// Limited default-option solo lifecycle. All reward computations use the
// existing engine; no combat simulation, stage data or reward formulas here.
import contract from './regular-run-contract.mjs';
import environment from './run-environment.mjs';

const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const same=(v,expected)=>v===undefined||v===expected;
const reject=()=>{throw Error('unsupportedOrInvalidRun');};
export function createSoloRunLifecycle({execute,now=Date.now}={}){
  if(typeof execute!=='function'||typeof now!=='function')throw TypeError('Missing run adapter dependency');
  const settingsHash=crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({contract,environment})))
    .then(bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join(''));
  function characterExists(doc,id){
    const chars=JSON.parse(doc['characters.v1']??'[]');
    return Array.isArray(chars)&&chars.some(character=>character?.id===id);
  }
  return {
    async open({doc,request,id}){
      if(!isObject(request)||typeof request.stage!=='string'||!Object.hasOwn(contract.stages,request.stage)||
        typeof request.char!=='string'||!characterExists(doc,request.char))reject();
      // Restrict this experiment to existing ordinary runs with default options.
      // Do not silently substitute for special modes or unsupported rule settings.
      if(Object.hasOwn(request,'party')||!same(request.mult,1)||!same(request.speed,1)||!same(request.easy,false)||
        !same(request.t3,0)||!same(request.inc,false)||!same(request.skip,false))reject();
      // A normal signed-in original client sends all three server-loot
      // protocol flags and its build date. They are transport metadata,
      // not permission to choose rewards or bypass native validation.
      const flags=[request.sl,request.vd,request.sd];
      if(!flags.every(v=>v===undefined||v===false)&&!flags.every(v=>v===true))reject();
      if(request.bv!==undefined&&(typeof request.bv!=='string'||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(request.bv)||
        !Number.isFinite(Date.parse(request.bv))))reject();
      const accepted=new Set(['key','stage','char','mult','speed','easy','t3','sl','vd','sd','bv','inc','skip']);
      if(Object.keys(request).some(key=>!accepted.has(key)))reject();
      const stage=request.stage;
      const ceiling=Object.hasOwn(environment.stages,stage)?environment.stages[stage]:environment.difficulty;
      if(ceiling!==null&&(!Number.isFinite(ceiling)||ceiling<1))reject();
      if(Object.keys(environment.rewardRules['*']??{}).length||Object.keys(environment.rewardRules[stage]??{}).length)reject();
      const cap=structuredClone(contract.stages[stage]),started=now();
      if(!Number.isFinite(started))reject();
      const context={id,started,settingsHash:await settingsHash,stage,character_id:request.char,request:structuredClone(request),cap};
      return {context,reply:{cap,extraMonsters:environment.stageMonsters[stage]??[],rewardRules:{},inc:0,used:0,incenseProtocolVersion:1}};
    },
    async settle({doc,request,id,context}){
      if(!context||context.id!==id||context.settingsHash!==await settingsHash||
        !characterExists(doc,context.character_id)||!Object.hasOwn(contract.stages,context.stage))reject();
      // Server-compatible transport checks for the default-speed ordinary run.
      const elapsed=(now()-context.started)/1000;
      const seconds=request.secs,kills=request.kills;
      if(!Number.isFinite(elapsed)||elapsed<0||!Number.isFinite(seconds)||seconds<0||seconds>elapsed+10||!isObject(kills))reject();
      const counts=Object.values(kills);
      if(counts.some(n=>!Number.isSafeInteger(n)||n<0)||counts.reduce((a,b)=>a+b,0)>Math.max(100,seconds*100))reject();
      // Forward the existing operation and stored host context; the original
      // engine checks monster identities and computes the account mutation.
      const run={stage:context.stage,character_id:context.character_id,request:context.request,cap:context.cap,groupPool:false,rollSettlement:counts.some(n=>n>0)};
      const result=await execute({doc,body:request,run});
      if(!isObject(result)||!isObject(result.doc)||!isObject(result.granted))throw Error('invalidNativeSettlement');
      return {doc:result.doc,reply:{granted:result.granted}};
    }
  };
}
