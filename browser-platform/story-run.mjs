// Internal story journal transitions. Not exposed as client operations.
// Host must authenticate, validate save envelopes and CAS the entire returned
// profile with its write receipt. Never take the journal or clock from the client.
function check(ok){if(!ok)throw Error('invalidStoryRun');}
function same(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  return Object.keys(a).length===Object.keys(b).length&&
    Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
}
function indexed(list,key){
  check(Array.isArray(list));
  const map=new Map();
  for(const item of list){
    const id=item?.[key];
    check(typeof id==='string'&&id.length&&!map.has(id));
    map.set(id,item);
  }
  return map;
}
const roster=doc=>indexed(JSON.parse(doc['characters.v1']),'id');
function claimed(runs,char,stage){
  return runs.some(r=>r.state==='done'&&r.context?.kind==='story-v1'&&
    r.context.character_id===char&&r.context.stage===stage&&r.settleReply.storyItems.length>0);
}

// Cumulative counters, collection unlocks and extension fields must survive.
function preserveProgress(old,current,counters,collections){
  for(const [key,value] of Object.entries(old)){
    if(counters.includes(key))check(Number.isFinite(current[key])&&current[key]>=value);
    else if(collections.includes(key))check(Array.isArray(current[key])&&value.every(v=>current[key].includes(v)));
    else check(same(value,current[key]));
  }
}

// Native achievements can be initialized from the roster *after* recording
// this fight, then incremented again. Reconcile only that precise fallback.
// Existing totals (including retired characters) always take precedence.
function reconcileStoryStats(before,old,updated,prior,achieved,kills,results,credits){
  const count=n=>{check(Number.isSafeInteger(n)&&n>=0);return n};
  const roster=[...before.values()].filter(c=>c.id!=='dev');
  check(old.id!=='dev');
  const delta=key=>count(count(updated.record[key])-count(old.record?.[key]??0));
  const runs=delta('runs'),wins=delta('wins'),totalKills=delta('totalKills');
  check(runs===1&&wins<=1);
  for(const [best,gain] of [['bestKills',totalKills],['bestTime',delta('totalTime')]])
    check(updated.record[best]===Math.max(count(old.record?.[best]??0),gain));

  let corrected=false;
  for(const [key,gain] of Object.entries({runs,wins,totalKills})){
    const base=Object.hasOwn(prior,key)?count(prior[key]):
      roster.reduce((sum,c)=>sum+count(c.record?.[key]??0),0);
    const target=count(base+gain);
    if(count(achieved[key])===target)continue;
    check(!Object.hasOwn(prior,key)&&achieved[key]===target+gain);
    achieved[key]=target;
    corrected=true;
  }

  // Native loading also seeds previously defeated MVPs to at least one.
  // A newly recorded MVP can therefore get one extra kill on first sight.
  const known=new Set(roster.flatMap(c=>c.mvpsDefeated??[]));
  const fresh=new Set((updated.mvpsDefeated??[]).filter(id=>!known.has(id)&&!kills[id]));
  // wa seeds all roster MVPs even when a legacy account lacks a kills map.
  // Iterating results alone would accept an omitted entry or a zero first kill.
  for(const id of [...known,...fresh])check(Object.hasOwn(results,id)&&count(results[id])>=1);

  if(credits){
    // Native wa can seed the newly defeated MVP before SI records it.
    // Correct only this exact surplus. No other monster can substitute.
    for(const id of new Set([...Object.keys(results),...credits.keys()])){
      const base=Math.max(count(kills[id]??0),known.has(id)?1:0);
      const target=count(base+(credits.get(id)??0));
      if(count(results[id])===target)continue;
      check(fresh.has(id)&&credits.has(id)&&results[id]===target+1);
      results[id]=target;
      corrected=true;
    }
    return corrected;
  }

  let sum=0;
  for(const [id,value] of Object.entries(results)){
    const base=Math.max(count(kills[id]??0),known.has(id)?1:0);
    const gain=count(count(value)-base);

    sum=count(sum+gain);
  }
  if(sum>totalKills){
    check(sum-totalKills===fresh.size);
    for(const id of fresh){
      check(results[id]===2);
      results[id]--;
    }
    corrected=true;
  }
  return corrected;
}

// Native wa derives unlocks and high-water marks from all non-dev characters.
// SI also records the current job. Keep history from retired characters and
// require unrelated achievement fields to match their native initial values
// or the previous save. A story result cannot award perks or dyes.
function checkAchievements(after,updated,prior,achieved,jobs){
  const roster=[...after.values()].filter(c=>c.id!=='dev');
  const stages=new Set(prior.stages??[]),promotions=new Set(prior.promotions??[]);
  const played=new Set(prior.jobs??[]);
  let level=prior.maxLevel??0,jobLevel=prior.maxJobLevel??0;
  for(const c of roster){
    const job=jobs.find(j=>j.id===c.job);
    check(job);
    for(const stage of c.stagesCleared??[])stages.add(stage);
    const promotion=c.promotion??(job.rank===2?c.job:null);
    if(promotion)promotions.add(promotion);
    if(c.record?.runs>0)played.add(job.base??c.job);
    level=Math.max(level,c.level);
    jobLevel=Math.max(jobLevel,c.jobLevel,c.localSecondJob?.baseJobLevel??0);
  }
  played.add(updated.job);
  check(achieved.maxLevel===level&&achieved.maxJobLevel===jobLevel);
  for(const [key,expected] of Object.entries({stages,promotions,jobs:played})){
    const list=achieved[key];
    check(Array.isArray(list)&&list.length===expected.size&&list.every(id=>expected.delete(id)));
  }
  const defaults={perks:{},perksOff:[],seen:[],dyes:[]};
  const fields=new Set(['runs','wins','totalKills','maxLevel','maxJobLevel','stages','promotions','jobs']);
  for(const key of new Set([...Object.keys(defaults),...Object.keys(prior),...Object.keys(achieved)])){
    if(fields.has(key))continue;
    check(Object.hasOwn(achieved,key)&&(Object.hasOwn(prior,key)||Object.hasOwn(defaults,key)));
    check(same(achieved[key],Object.hasOwn(prior,key)?prior[key]:defaults[key]));
  }
}

// Native z_ awards one intimacy per five whole seconds, even on a loss.
// The native validator bounds the run duration and reconcileStoryStats
// checks its integer delta. Story eggs are not supported by this protocol.
function protectPets(doc,next,old,updated){
  const key='pets.v1';
  if(!Object.hasOwn(doc,key)){
    if(Object.hasOwn(next,key))check(same(JSON.parse(next[key]),{pets:{}}));
    return;
  }
  check(Object.hasOwn(next,key));
  const expected=JSON.parse(doc[key]);
  const id=old.pet;
  if(typeof id==='string'&&id&&expected?.pets&&Object.hasOwn(expected.pets,id)){
    const active=expected.pets[id];
    const value=active?.intimacy;
    check(Number.isSafeInteger(value)&&value>=0&&value<=1000);
    const seconds=updated.record.totalTime-(old.record?.totalTime??0);
    active.intimacy=Math.min(1000,value+Math.floor(seconds/5));
  }
  check(same(expected,JSON.parse(next[key])));
}

// Native Qu consumes all completed levels and discards XP at the cap.
// Validate the result even on a level change, when the remainder can fall.
// This bounds stored values, not how much XP the fight actually earned.
function checkGrowth(level,xp,cap,required){
  check(Number.isSafeInteger(cap)&&Number.isSafeInteger(level)&&level>=1&&level<=cap);
  check(Number.isSafeInteger(xp)&&xp>=0);
  if(level===cap)check(xp===0);
  else{
    const threshold=required(level);
    check(Number.isSafeInteger(threshold)&&threshold>0&&xp<threshold);
  }
}

// SI awards one achievement for a scripted MVP missing from killsBy.
// That entry does not contribute to the kill counter or to character XP.
// Use only a host-captured report, never the proposed save as its source.
function checkReport(report,old,updated,stage,rules,jobs){
  const {kills,killsBy,mvps,level,time,win,baseExp,jobExp}=report;
  check(report.stage===stage&&typeof win==='boolean'&&Number.isFinite(time)&&time>=0);
  check(Number.isSafeInteger(level)&&level>0&&Number.isSafeInteger(kills)&&kills>=0);
  check(killsBy&&typeof killsBy==='object'&&!Array.isArray(killsBy)&&Array.isArray(mvps));
  const credits=new Map();
  let sum=0;
  for(const [id,n] of Object.entries(killsBy)){
    check(Object.hasOwn(rules.bw,id)&&Number.isSafeInteger(n)&&n>0);
    credits.set(id,n);
    sum+=n;
  }
  check(sum===kills&&new Set(mvps).size===mvps.length);
  const bosses=rules.c5[stage].bosses.map(b=>b.id);
  for(const id of mvps){
    check(bosses.includes(id));
    if(!credits.has(id))credits.set(id,1);
  }
  if(win)check(mvps.includes(bosses.at(-1)));
  const prior=old.record??{},record=updated.record;
  check(record.totalKills===(prior.totalKills??0)+kills&&record.wins===(prior.wins??0)+Number(win));
  check(record.totalTime===(prior.totalTime??0)+Math.floor(time));
  check(record.bestLevel===Math.max(prior.bestLevel??0,level));
  function verify(start,xp,gain,cap,required,end,remainder){
    check(Number.isFinite(gain)&&gain>=0&&Number.isSafeInteger(Math.round(gain)));
    checkGrowth(start,xp,cap,required);
    xp+=Math.round(gain);
    check(Number.isSafeInteger(xp));
    while(start<cap&&xp>=required(start))xp-=required(start++);
    check(end===start&&remainder===(start===cap?0:xp));
  }
  verify(old.level,old.exp,baseExp,rules.ci,rules.ck,updated.level,updated.exp);
  // Aw runs before Rw. A new promotion starts at Job 1 and Rw discards
  // Job XP when the promotion flag is present.
  const promoted=old.job!==updated.job;
  const rank=jobs.find(j=>j.id===updated.job).rank??1;
  check(Number.isFinite(jobExp)&&jobExp>=0);
  verify(promoted?1:old.jobLevel,promoted?0:old.jobExp,
    promoted||updated.promotion?0:jobExp,rules.cy[rank],rules.cn,updated.jobLevel,updated.jobExp);
  return credits;
}

// Story runs cannot sell, consume, refine, or reassign existing gear. Only
// accept the native validator's new items. Keep unrelated save entries intact.
function protect(doc,next,char,stage,items,jobs,rules,report){
  const before=roster(doc),after=roster(next);
  check(before.size===after.size&&before.has(char)&&after.has(char));
  for(const [id,c] of before)if(id!==char)check(same(c,after.get(id)));
  const old=before.get(char),updated=after.get(char);
  const changes=new Set(['record','mvpsDefeated','stagesCleared','level','exp','jobLevel','jobExp']);
  if(stage==='prt_castle'){
    changes.add('job');changes.add('localSecondJob');
    if(old.job!==updated.job)check(!old.stagesCleared?.includes(stage)&&updated.stagesCleared?.includes(stage)&&
      updated.record.wins===(old.record?.wins??0)+1);
  }else if(items.length){
    // Only the native ship grant can set the one-time claim. Without a
    // grant the ordinary unchanged-field check also protects legacy values.
    check(items.length===1&&updated.storyWeapon===true&&
      same(updated.storyWeaponIds,[items[0].itemId]));
    changes.add('storyWeapon');changes.add('storyWeaponIds');
  }
  for(const key of new Set([...Object.keys(old),...Object.keys(updated)]))
    if(!changes.has(key))check(same(old[key],updated[key]));
  const job=jobs.find(j=>j.id===updated.job);
  check(job);
  // Host supplies the original build module already loaded by the engine.
  checkGrowth(updated.level,updated.exp,rules.ci,rules.ck);
  checkGrowth(updated.jobLevel,updated.jobExp,rules.cy[job.rank??1],rules.cn);
  check(updated.level>=old.level);
  if(updated.job===old.job)check(updated.jobLevel>=old.jobLevel);
  for(const key of ['stagesCleared','mvpsDefeated'])
    check((old[key]??[]).every(id=>updated[key]?.includes(id)));
  for(const id of updated.mvpsDefeated??[])
    check(old.mvpsDefeated?.includes(id)||(stage==='prt_castle'&&id==='high_orc'));
  for(const id of updated.stagesCleared??[])check(id===stage||old.stagesCleared?.includes(id));
  if(updated.level===old.level)check(updated.exp>=old.exp);
  if(updated.job===old.job&&updated.jobLevel===old.jobLevel)check(updated.jobExp>=old.jobExp);
  preserveProgress(old.record??{},updated.record,['runs','wins','totalKills','totalTime','bestKills','bestLevel','bestTime'],[]);
  const {kills={},...prior}=JSON.parse(doc['achievements.v1']??'{}');
  const {kills:results={},...achieved}=JSON.parse(next['achievements.v1']??'{}');
  check(results&&typeof results==='object'&&!Array.isArray(results));
  const credits=report&&checkReport(report,old,updated,stage,rules,jobs);
  if(reconcileStoryStats(before,old,updated,prior,achieved,kills,results,credits))
    next['achievements.v1']=JSON.stringify({kills:results,...achieved});
  preserveProgress(kills,results,Object.keys(kills),[]);
  checkAchievements(after,updated,prior,achieved,jobs);
  preserveProgress(prior,achieved,['runs','wins','totalKills','maxLevel','maxJobLevel'],['jobs','promotions','stages']);
  const {inventory,...account}=JSON.parse(doc['account.v1']);
  const {inventory:bag,...current}=JSON.parse(next['account.v1']);
  check(same(account,current));
  const expected=indexed([...inventory,...items],'uid'),actual=indexed(bag,'uid');
  check(expected.size===actual.size);
  for(const [uid,item] of expected)check(same(item,actual.get(uid)));
  protectPets(doc,next,old,updated);
  for(const key of new Set([...Object.keys(doc),...Object.keys(next)])){
    if(['characters.v1','account.v1','achievements.v1','pets.v1'].includes(key))continue;
    check(doc[key]===next[key]);
  }
}

export function createStoryJournal({nativeTransaction,jobRules,jobs,rules}){
  function open({profile,id,request,now}){
    const {char,stage}=request;
    const runs=profile.runs??[];
    check(typeof id==='string'&&id&&Number.isFinite(now)&&!runs.some(r=>r.id===id||r.key===request.key));
    check(request.storyProtocol===1&&['sunken_story','prt_castle'].includes(stage));
    check(!Object.hasOwn(request,'party')&&[request.skip,request.inc,request.easy].every(v=>v===undefined||v===false));
    check([request.mult,request.speed].every(v=>v===undefined||v===1)&&[0,undefined].includes(request.t3));
    const c=roster(profile.doc).get(char);
    check(c);
    if(stage==='prt_castle'){
      // Check the stored job level before native loading can normalize it.
      const job=jobs.find(j=>j.id===c.job);
      check(job&&(job.rank>=2||(Number.isSafeInteger(c.jobLevel)&&c.jobLevel>=50)));
    }
    if(stage==='prt_castle'&&!c.promotion){
      const paths=jobs.filter(j=>j.base===c.job);
      check(!paths.length||paths.some(j=>jobRules[j.id]!==false));
    }
    const offer=nativeTransaction(profile.doc,{op:'storyOffers',char,stage,skip:false});
    check(offer.version===1&&Array.isArray(offer.offers));
    if(claimed(runs,char,stage))offer.offers=[];
    const context={kind:'story-v1',id,stage,character_id:char,started:now,rev:profile.rev,offer};
    return {context,reply:{run:id,storyOffersVersion:1,storyOffers:structuredClone(offer.offers)}};
  }
  function commit({profile,id,next,now},report){
    const entries=profile.runs.filter(r=>r.id===id);
    check(entries.length===1&&entries[0].state==='open');
    const [entry]=entries,ctx=entry.context;
    check(ctx.kind==='story-v1'&&ctx.id===id&&ctx.rev===profile.rev&&now>=ctx.started);
    const {character_id:char,stage,offer}=ctx;
    const result=nativeTransaction(profile.doc,{op:'storyValidate',char,stage,offer,next,
      elapsed:(now-ctx.started)/1000,skip:false,consumed:claimed(profile.runs,char,stage)});
    check(result.storyGrantsVersion===1&&Array.isArray(result.items));
    protect(profile.doc,result.doc,char,stage,result.items,jobs,rules,report);
    check(nativeTransaction(profile.doc,{op:'secondJobsValidate',next:result.doc,jobRules,
      castle:stage==='prt_castle',growth:true,storyItems:result.items}).ok===true);
    const reply={storyItems:result.items};
    if(result.unfinishedStory)reply.unfinishedStory=result.unfinishedStory;
    const runs=profile.runs.map(r=>r===entry?{...r,state:'done',settleReply:reply}:r);
    return {next:{...profile,runs,doc:result.doc,rev:profile.rev+1},reply};
  }
  function settleReported(args,report){
    check(report&&report.run===args.id&&report.char===args.profile.runs.find(r=>r.id===args.id)?.context.character_id);
    return commit(args,report);
  }
  return {open,settle:args=>commit(args),settleReported};
}

// Native wa serializes a fixed set of achievement fields. Reattach only
// omitted extensions from the stored revision before worker validation.
// Never fill in native fields or overwrite a conflicting submitted value.
const nativeAchievements=new Set(['kills','runs','wins','totalKills','maxLevel','maxJobLevel',
  'stages','promotions','jobs','perks','perksOff','seen','dyes']);
function withStoredExtensions(doc,next){
  const key='achievements.v1';
  if(!Object.hasOwn(doc,key))return next;
  const prior=JSON.parse(doc[key]),proposal=JSON.parse(next[key]);
  for(const value of [prior,proposal])check(value&&typeof value==='object'&&!Array.isArray(value));
  const missing=Object.entries(prior).filter(([name])=>
    !nativeAchievements.has(name)&&!Object.hasOwn(proposal,name));
  if(!missing.length)return next;
  return {...next,[key]:JSON.stringify({...proposal,...Object.fromEntries(missing)})};
}

// Host-side opt-in for the local API. The ordinary run settings hash and
// published bootstrap are independent of this experimental contract.
export function createStoryLifecycle({execute,contract,environment,talents,now=Date.now}){
  const settings=environment.settings;
  const hash=crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({contract,environment,talents})))
    .then(bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join(''));
  const allowed=new Set(['key','char','stage','storyProtocol','mult','speed','easy','t3','inc','skip','sl','sd','vd','bv']);
  return {
    async open({profile,request,id}){
      const {stage,bv}=request;
      check(typeof stage==='string'&&Object.hasOwn(contract.stages,stage));
      check(Object.keys(request).every(k=>allowed.has(k)));
      const flags=[request.sl,request.sd,request.vd];
      check(flags.every(x=>x===true)||flags.every(x=>x===false||x===undefined));
      check(bv===undefined||(typeof bv==='string'&&new Date(bv).toISOString()===bv));
      const limit=Object.hasOwn(settings.stages,stage)?settings.stages[stage]:settings.difficulty;
      check(limit===null||(Number.isFinite(limit)&&limit>=1));
      for(const key of ['*',stage])check(!Object.keys(settings.rewardRules[key]??{}).length);
      const {context,reply}=await execute('open',{profile,request,id,now:now()});
      context.settingsHash=await hash;
      return {context,reply:{...reply,cap:structuredClone(contract.stages[stage]),
        extraMonsters:structuredClone(settings.stageMonsters[stage]??[]),rewardRules:{},
        inc:0,used:0,incenseProtocolVersion:1}};
    },
    async settle({profile,id,next}){
      const entry=profile.runs.find(r=>r.id===id);
      check(entry?.context.settingsHash===await hash);
      return execute('settle',{profile,id,next:withStoredExtensions(profile.doc,next),now:now()});
    }
  };
}

// Pin the original tier-one ship table for isolated V1 grants only.
// coffeeOriginalDraw uses layout [1,3] here. w8 adds pierce for the
// rod, bow and rifle. Never reinterpret an existing or imported item.
const shipItems=new Set([1110,1152,1407,2104,1309,1355,1210,1607,1511,1711,13007,13150,1806]);
const shipPierce=new Set([1607,1711,13150]);
export function validShipRollV1(id,affixes){
  if(!shipItems.has(id)||!Array.isArray(affixes)||affixes.length!==2)return false;
  const primary=affixes[0]?.stat,attack=affixes[1]?.stat;
  return ['str','agi','vit','int','dex','luk'].includes(primary)&&
    (['crit','cd','area'].includes(attack)||(attack==='pierce'&&shipPierce.has(id)))&&
    same(affixes,[{stat:primary,value:1},{stat:attack,value:0.01}]);
}

// Only an unchanged reward from a distinct, completed journal entry can
// explain a matching item in the shared bag. A character marker, equipped
// slot or catalog ID by itself is not evidence of that item's origin.
function unverifiedShipItems(inventory,runs,characters){
  const paid=new Map(),owners=new Set(),entries=new Set();
  for(const run of runs){
    const ctx=run.context;
    if(run.state!=='done'||ctx?.kind!=='story-v1'||ctx.stage!=='sunken_story')continue;
    const items=run.settleReply?.storyItems;
    check(Array.isArray(items)&&items.length<=1);
    if(!items.length)continue;
    const item=items[0],owner=characters.get(ctx.character_id);
    check(typeof run.id==='string'&&run.id.length&&ctx.id===run.id&&!entries.has(run.id));
    check(owner?.storyWeapon===true&&!owners.has(owner.id)&&same(owner.storyWeaponIds,[item?.itemId]));
    check(typeof item?.uid==='string'&&item.uid.length&&!paid.has(item.uid));
    const offer=ctx.offer;
    check(offer?.version===1&&Array.isArray(offer.offers)&&offer.offers.some(o=>
      o?.id===item.itemId&&o.quality===item.quality&&o.tier===item.tier&&
      o.ilvl===item.ilvl&&same(o.affixes,item.affixes)));
    entries.add(run.id);
    owners.add(owner.id);
    paid.set(item.uid,item);
  }
  const unresolved=new Set();
  for(const item of inventory){
    const receipt=paid.get(item.uid);
    if(receipt)check(receipt.itemId===item.itemId);
    if(!same(receipt,item))unresolved.add(item.itemId);
  }
  return {unresolved,paid};
}

// Internal only. A trusted host supplies the authenticated profile record's
// store revision, never a document or reward chosen by the client. Keep this
// separate from login and battle settlement until recovery UI is available.
export async function preflightShipWeapons({store,revision,execute}){
  const record=await store.read('local-profile');
  check(record&&record.revision===revision);
  const {value:profile}=record;
  const {doc,rev,runs=[]}=profile;
  check(Number.isSafeInteger(rev)&&rev>=0&&rev<Number.MAX_SAFE_INTEGER);
  check(runs.every(r=>r.state==='done'||r.state==='cancelled'));
  const characters=roster(doc);
  const chars=[...characters.values()];
  const stage='sunken_story';
  // A half-written claim is not a clean no-op. Never let native loading
  // reinterpret false/empty markers as permission to grant another weapon.
  const pending=[];
  for(const c of chars){
    const cleared=Array.isArray(c.stagesCleared)&&c.stagesCleared.includes(stage);
    if(Object.hasOwn(c,'storyWeapon')||Object.hasOwn(c,'storyWeaponIds')){
      check(cleared&&c.storyWeapon===true&&Array.isArray(c.storyWeaponIds)&&
        c.storyWeaponIds.length===1&&Number.isSafeInteger(c.storyWeaponIds[0])&&c.storyWeaponIds[0]>0);
    }else if(cleared)pending.push(c);
  }
  // A portable restore can replace the roster without the profile ledger.
  // Keep a sold weapon sold, but reject a different claim for the same ID.
  if(Object.hasOwn(profile,'shipBackfillV1')){
    const claims=indexed(profile.shipBackfillV1.claims,'char');
    for(const c of chars){
      const receipt=claims.get(c.id);
      if(receipt)check(same(c.storyWeaponIds,[receipt.itemId]));
    }
  }
  if(!pending.length)return {rev,count:0};
  // Do not rotate the original backup or reissue after restoring an old doc.
  check(!Object.hasOwn(profile,'shipBackfillV1'));
  const account=JSON.parse(doc['account.v1']);
  const ids=indexed(account.inventory,'uid');
  const {unresolved,paid}=unverifiedShipItems(account.inventory,runs,characters);
  const expected=new Map();
  for(const c of pending){
    check(!claimed(runs,c.id,stage));
    // Ask the native rules for all options on a disposable pre-clear copy.
    // Every matching copy must have an independent settlement receipt.
    const probe=chars.map(x=>x===c?{...c,stagesCleared:c.stagesCleared.filter(s=>s!==stage)}:x);
    const result=await execute({doc:{...doc,'characters.v1':JSON.stringify(probe)},
      body:{op:'storyOffers',char:c.id,stage}});
    check(result.version===1&&result.offers.length>0&&
      result.offers.every(o=>o?.quality===2&&o.tier===1&&o.ilvl===15&&
        validShipRollV1(o.id,o.affixes)&&!unresolved.has(o.id)));
    expected.set(c.id,result.offers[0]);
  }
  const load=async input=>(await execute({doc:{...input},body:{op:'normalizeLoad'}})).doc;
  const next=await load(doc);
  const updated=chars.map(c=>expected.has(c.id)?
    {...c,storyWeapon:true,storyWeaponIds:[expected.get(c.id).id]}:c);
  const bag=JSON.parse(next['account.v1']).inventory;
  const added=bag.slice(ids.size);
  check(added.length===pending.length);
  indexed(bag,'uid');
  const claims=pending.map((c,i)=>{
    // The two native calls roll independently. Validate both against
    // the same table without replacing one roll with the other.
    const offer=expected.get(c.id);
    const {itemId,uid,affixes}=added[i];
    check(!paid.has(uid)&&/^[a-zA-Z0-9_-]{1,80}$/.test(uid)&&validShipRollV1(itemId,affixes));
    check(same(added[i],{uid,itemId:offer.id,cards:[null,null],quality:offer.quality,
      affixes,ilvl:offer.ilvl,tier:offer.tier,isNew:true}));
    return {char:c.id,itemId,uid};
  });
  check(same(JSON.parse(next['characters.v1']),updated));
  check(same(JSON.parse(next['account.v1']),{...account,inventory:[...account.inventory,...added]}));
  for(const key of ['account.v1','characters.v1'])check(next[key].length<=4000000);
  check(same(next,{...doc,'characters.v1':next['characters.v1'],'account.v1':next['account.v1']}));
  check(same(await load(next),next));
  const snapshot={format:'browser-platform-local-save-v1',sourceRev:rev,doc};
  const digest=await shipDigest(snapshot,claims,next);
  await store.write('local-profile',revision,{...profile,rev:rev+1,doc:next,shipBackfillV1:{snapshot,claims,digest}});
  return {rev:rev+1,count:claims.length};
}

// Bind both documents and the exact batch to the same recovery slot.
// This detects accidental drift, not malicious edits to local storage.
async function sha256(text){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
const shipDigest=(snapshot,claims,after)=>sha256(JSON.stringify([snapshot,claims,after]));

// Isolated host operation only. Never send the session, backup or ledger to
// a worker. Allow one immediate undo and one exact redo, never a new roll.
export async function recoverShipWeapons({store,revision,token,action,confirmReplace}){
  check(confirmReplace===true&&(action==='undo'||action==='redo'));
  check(typeof token==='string'&&token.length>0&&token.length<=128);
  const row=await store.read('local-profile');
  check(row&&row.revision===revision&&row.value.session===await sha256(token));
  const {value:profile}=row;
  const {rev,doc,runs=[],shipBackfillV1:slot}=profile;
  check(Number.isSafeInteger(rev)&&rev>=1&&rev<Number.MAX_SAFE_INTEGER);
  check(runs.every(r=>r.state==='done'||r.state==='cancelled'));
  const undo=action==='undo';
  const {snapshot,claims,digest}=slot??{};
  check(snapshot?.format==='browser-platform-local-save-v1'&&
    Number.isSafeInteger(snapshot.sourceRev)&&snapshot.sourceRev>=0&&
    rev===snapshot.sourceRev+(undo?1:2)&&Array.isArray(claims)&&claims.length>0);
  if(undo)check(!Object.hasOwn(slot,'undone'));
  else check(slot.undone?.sourceRev===rev-1&&same(doc,snapshot.doc));
  const after=undo?doc:slot.undone.doc;
  check(digest===await shipDigest(snapshot,claims,after));
  // Keep the receipt during undo so preflight cannot pay again. The redo
  // uses the exact prior inventory, including UIDs, affixes and extensions.
  const ledger=undo?{...slot,undone:{sourceRev:rev,doc}}:{...slot,redoneAt:rev+1};
  if(!undo)delete ledger.undone;
  await store.write('local-profile',revision,{...profile,rev:rev+1,
    doc:undo?snapshot.doc:after,shipBackfillV1:ledger});
  return {rev:rev+1};
}

// Opt-in host bridge for independently captured combat results. Look up by
// journal ID only. Never forward the proposed save to the report source or
// fall back to ordinary settlement when the host tab is gone. Keep the
// report available across failed writes. The API handles committed receipts.
export function createReportedStoryLifecycle({readReport,execute,...options}){
  check(typeof readReport==='function'&&typeof execute==='function');
  return createStoryLifecycle({...options,execute:async(action,input)=>{
    if(action==='open')return execute(action,input);
    check(action==='settle');
    const report=structuredClone(await readReport(input.id));
    check(report&&report.run===input.id);
    return execute('settleReported',{input,report});
  }});
}
