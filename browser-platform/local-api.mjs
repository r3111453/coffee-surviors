// Browser-only account/document API; deliberately has no game rules.
import {openLocalStore, RevisionConflict} from './local-store.mjs';
const PROFILE = 'local-profile';
const BACKUP_FORMAT = 'browser-platform-local-save-v1';
const backup = (rev,doc) => ({format:BACKUP_FORMAT,sourceRev:rev,doc});
const enc = new TextEncoder();
const hex = bytes => Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
const bytes = value => Uint8Array.from(value.match(/../g), n => parseInt(n,16));
const random = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const digest = async s => hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))));
async function verifier(password,salt) {
  const key = await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:bytes(salt),iterations:210000,hash:'SHA-256'},key,256)));
}
class ApiError extends Error {
  constructor(status, error, extra = {}) { super(error); this.status=status; this.body={error,...extra}; }
}
const fail=(status, error, extra)=>{throw new ApiError(status,error,extra)};
const object = v => v !== null && typeof v==='object' && !Array.isArray(v);
function validDoc(doc) {
  if (!object(doc) || Object.keys(doc).length>300) fail(400,'bad',{field:'save.document'});
  for(const [key,value] of Object.entries(doc)) {
    if(!/^[\w.-]{1,160}$/.test(key)||typeof value!=='string'||value.length>4000000) fail(400,'bad',{field:'save.entry'});
    try { JSON.parse(value); } catch { fail(400,'bad',{field:'save.json'}); }
  }
  return doc;
}
// Check the same envelope during file selection and at the write boundary.
// Only inspect known V1 containers. Never normalize or reserialize the save.
export function backupRoster(doc){
  const rows=JSON.parse(doc['characters.v1']??'[]');
  if(!Array.isArray(rows))fail(400,'bad',{field:'characters.v1'});
  const roster=new Map();
  for(const row of rows){
    if(typeof row?.id!=='string'||!row.id||roster.has(row.id))fail(400,'bad',{field:'characters.v1'});
    roster.set(row.id,row);
  }
  return roster;
}
export function validateBackup(snapshot){
  if(!object(snapshot)||snapshot.format!==BACKUP_FORMAT||!Number.isSafeInteger(snapshot.sourceRev)||snapshot.sourceRev<0)
    fail(400,'bad',{field:'backup.format'});
  if(Object.keys(snapshot).some(k=>!['format','sourceRev','doc'].includes(k)))fail(400,'bad',{field:'backup.fields'});
  const doc=validDoc(snapshot.doc);
  backupRoster(doc);
  if(Object.hasOwn(doc,'account.v1')&&!object(JSON.parse(doc['account.v1'])))
    fail(400,'bad',{field:'account.v1'});
  return doc;
}
const canonical = x => Array.isArray(x) ? '['+x.map(canonical).join(',')+']' :
  object(x) ? '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}' : JSON.stringify(x);
function json(body,status=200) {
  return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
}
const trade = () => ({px:1,trade:{uids:[],bound:[],cards:{},ores:{},kafra:0}});
const profileReply = p => ({id:1,name:p.name,rev:p.rev,doc:p.doc,recovery:'declined',pending:[],...trade()});
function credentials(b) {
  if(typeof b.name!=='string'||! /^[\p{L}\p{N}_]{3,16}$/u.test(b.name)||typeof b.password!=='string'||b.password.length<8||b.password.length>128) fail(400,'bad');
}
export async function createLocalApi({store, name, migrateDocument, nativeOperation, runLifecycle, storyLifecycle, promotionRecovery=false, environmentSnapshot, validateDocument}={}) {
  if(validateDocument!==undefined&&typeof validateDocument!=='function')throw new TypeError('Invalid document validator');
  if(runLifecycle!==undefined&&(!object(runLifecycle)||typeof runLifecycle.open!=='function'||typeof runLifecycle.settle!=='function'))throw new TypeError('Invalid run lifecycle adapter');
  if(storyLifecycle!==undefined&&(!runLifecycle||!validateDocument||typeof storyLifecycle?.open!=='function'||typeof storyLifecycle.settle!=='function'))
    throw new TypeError('Story preview requires validated solo runs');
  // Do not send credentials, receipts or unrelated runs to the story worker.
  const storySnapshot=({rev,doc,runs=[]})=>({rev,doc,runs:runs.filter(r=>r.context?.kind==='story-v1')
    .map(({id,key,state,context,settleReply})=>({id,key,state,context,settleReply}))});
  if(nativeOperation!==undefined && typeof nativeOperation!=='function')throw new TypeError('Invalid native operation adapter');
  if(migrateDocument!==undefined && typeof migrateDocument!=='function')throw new TypeError('Invalid migration adapter');
  if(environmentSnapshot!==undefined){
    if(!object(environmentSnapshot)||!Number.isSafeInteger(environmentSnapshot.revision)||
      environmentSnapshot.revision<0||!object(environmentSnapshot.settings)||!object(environmentSnapshot.talentVersions))
      throw new TypeError('Invalid local environment snapshot');
    environmentSnapshot=structuredClone(environmentSnapshot);
  }
  store ??= await openLocalStore({name});
  async function change(fn,{retry=true,mergeReservation=false}={}) {
    for (let i=0;i<(retry?8:1);i++) {
      const record = await store.read(PROFILE);
      const outcome = await fn(record?.value);
      if (!outcome.next) return outcome.reply;
      try {
        await store.write(PROFILE,record?.revision??0,outcome.next);
        return outcome.reply;
      } catch(e) { if (!(e instanceof RevisionConflict)) throw e; }
      // A name reservation can commit during validation or a run operation.
      // Reuse the computed result only for one intervening names-only write.
      // A second race or any other profile change must still fail closed.
      if(mergeReservation){
        const latest=await store.read(PROFILE);
        if(!record || latest?.revision!==record.revision+1)break;
        const {names:before,...original}=record.value;
        const {names,...current}=latest.value;
        if(!Array.isArray(names)||JSON.stringify(before)===JSON.stringify(names)||
           JSON.stringify(original)!==JSON.stringify(current))break;
        try{
          await store.write(PROFILE,latest.revision,{...outcome.next,names});
          return outcome.reply;
        }catch(e){if(!(e instanceof RevisionConflict))throw e;}
        break;
      }
    }
    fail(409,'busy');
  }
  const authorized = async (profile,token) => {
    if(!profile || !token || token.length>128 || profile.session!==await digest(token)) fail(401,'session');
    return profile;
  };
  async function verifyDocument(oldDoc,nextDoc) {
    if(!validateDocument)return;
    let result;
    try{result=await validateDocument(structuredClone(oldDoc),structuredClone(nextDoc));}
    catch{fail(400,'bad',{field:'character.rules'});}
    if(!object(result)||result.starterGrantsVersion!==1)fail(503,'nativeVersion');
  }
  // Like standalone.py services, presets belong to a character, outside the
  // portable game document. Never contend with settlement for a profile write.
  async function presets(action,b,token) {
    for(let attempt=0;attempt<8;attempt++){
      const record=await store.read(PROFILE);
      const profile=await authorized(record?.value,token);
      const roster=JSON.parse(profile.doc['characters.v1']??'[]');
      if(typeof b.char!=='string'||!b.char||!Array.isArray(roster)||
         !roster.some(c=>c?.id===b.char))fail(404,'missing');
      const id='presets.v1.'+await digest(b.char);
      const saved=await store.read(id);
      const slots=saved?saved.value:Array(10).fill(null);
      if(!Array.isArray(slots)||slots.length!==10)fail(409,'conflict');
      if(action==='presets'){
        return {presets:slots.flatMap((value,slot)=>value===null?[]:[{...value,slot}])};
      }
      const {slot,data,name=null}=b;
      if(action==='presets/forget')slots.fill(null);
      else {
        if(!Number.isInteger(slot)||slot<0||slot>=slots.length)fail(400,'bad');
        if(action==='presets/save'){
          // Only explicit null clears a slot. A truncated request must not.
          if(data!==null&&(!object(data)||JSON.stringify(data).length>4096))fail(400,'tooBig');
          slots[slot]=data===null?null:{data,name:slots[slot]?.name??null,at:Date.now()};
        }else{
          if(!slots[slot]||(name!==null&&(typeof name!=='string'||[...name].length>40)))fail(400,'bad');
          slots[slot].name=name;
        }
      }
      try{
        await store.write(id,saved?.revision??0,slots,undefined,{id:PROFILE,revision:record.revision});
        return {ok:true,name:action==='presets/rename'?name:null};
      }catch(e){if(!(e instanceof RevisionConflict))throw e;}
    }
    fail(409,'busy');
  }
  // Training is a throwaway draft in the original client. Keep its ticket
  // tab-local so even a delayed exit cannot modify a save or solo run.
  let training=null;
  async function dispatch(method,action,b,token) {
    if(action==='health'&&method==='GET') return {ok:true,database:'IndexedDB',mode:'local-api-preview',gameplay:false};
    if(action==='environment'&&method==='GET'&&environmentSnapshot!==undefined)
      return structuredClone(environmentSnapshot);
    if(action==='lobbies'&&method==='GET') return {lobbies:[]};
    // There is no network mailbox in this standalone profile. The existing
    // mailbox screen may read an empty local inbox; attachments and claims
    // remain unsupported rather than fabricating server rewards.
    if(action==='mail'&&method==='GET'){
      await authorized((await store.read(PROFILE))?.value,token);
      return {mail:[],pending:0};
    }
    // The existing server acknowledges these telemetry events without processing
    // them. Discard locally: never persist, transmit, or inspect their payload.
    if((action==='visit'||action==='crash')&&method==='POST')return {ok:true};
    // The signed-in client retries unacknowledged env reports every two
    // minutes. Match standalone.py and discard them locally, without writes.
    if(action==='env'&&method==='POST'){
      await authorized((await store.read(PROFILE))?.value,token);
      return {ok:true};
    }
    // A local profile needs no live presence service. Verify the session, but
    // do not pretend to process administrator-issued skill reset acknowledgments.
    // The original UI announces entry, heartbeat and departure before opening
    // character selection. A standalone session needs no online admission queue.
    if(action==='enter'&&method==='POST'){
      await authorized((await store.read(PROFILE))?.value,token);
      if(Object.keys(b).some(key=>!['beat','run','leave'].includes(key))||
         Object.values(b).some(value=>typeof value!=='boolean'))
        fail(400,'bad',{field:'enter'});
      return {ok:true};
    }
    if(action==='presence'&&method==='POST'){
      await authorized((await store.read(PROFILE))?.value,token);
      if(b.skillAck!==undefined&&b.skillAck!==null&&b.skillAck!==0)
        fail(501,'offlineUnsupported',{action:'presence/skillAck'});
      return {ok:true};
    }
    if(action==='register'&&method==='POST'){
      credentials(b); const doc=validDoc(b.doc??{});
      if(Object.keys(doc).length&&!validateDocument) fail(501,'offlineUnsupported',{action:'register-import'});
      const salt=random(16), pass=await verifier(b.password,salt), raw=random(32), session=await digest(raw);
      return change(async old=>{
        if(old) fail(409,'nameTaken');
        await verifyDocument({},doc);
        const next={name:b.name,salt,pass,session,rev:0,doc,receipts:[]};
        return {next,reply:{...profileReply(next),token:raw}};
      },{retry:!validateDocument});
    }
    if(action==='login'&&method==='POST'){
      credentials(b);
      const raw=random(32), session=await digest(raw);
      return change(async old=>{
        if(!old||old.name.toLowerCase()!==b.name.toLowerCase()||old.pass!==await verifier(b.password,old.salt)) fail(401,'credentials');
        let next={...old,session};
        if(migrateDocument){
          // A verified native adapter may migrate the existing document on login.
          // Keep the pre-migration snapshot and advance the save revision atomically.
          const result=await migrateDocument(structuredClone(old.doc));
          if(!object(result)||!Array.isArray(result.changed)||!object(result.doc))
            fail(502,'nativeMigrationInvalid');
          const migrated=validDoc(result.doc);
          if(canonical(migrated)!==canonical(old.doc)){
            if(!result.changed.length)fail(502,'nativeMigrationInvalid');
            next={...next,doc:migrated,rev:old.rev+1,
              migrationBackup:old.migrationBackup??{rev:old.rev,doc:old.doc}};
          }
        }
        return {next,reply:{...profileReply(next),token:raw}};
      });
    }
    // Local name reservation for the existing character-creation request.
    // No server-wide name registry or multiplayer lookup is available.
    if(action==='name'&&method==='POST'){
      if(typeof b.name!=='string'||[...b.name].length<1||[...b.name].length>24||
         typeof b.char!=='string'||!b.char||b.char.length>256)fail(400,'bad');
      const normalized=b.name.normalize('NFC').toLowerCase();
      return change(async old=>{
        await authorized(old,token);
        const names=old.names??[];
        const current=names.find(entry=>entry.char===b.char);
        if(names.some(entry=>entry.char!==b.char&&entry.normalized===normalized))fail(409,'nameTaken');
        if(current?.normalized===normalized)return {reply:{ok:true}};
        const nextNames=[...names.filter(entry=>entry.char!==b.char),{char:b.char,normalized}];
        if(nextNames.length>300)fail(400,'bad',{field:'name.capacity'});
        return {next:{...old,names:nextNames},reply:{ok:true}};
      });
    }
    if((method==='GET'&&action==='presets')||
       (method==='POST'&&['presets/save','presets/rename','presets/forget'].includes(action)))
      return presets(action,b,token);
    if(method==='POST'&&(action==='training/open'||action==='training/close')){
      const profile=await authorized((await store.read(PROFILE))?.value,token);
      if(action==='training/close'){
        if(training?.session===profile.session&&training.ticket===b.ticket)training=null;
        return {ok:true};
      }
      const roster=JSON.parse(profile.doc['characters.v1']??'[]');
      const character=Array.isArray(roster)&&typeof b.char==='string'&&b.char&&
        roster.find(c=>c?.id===b.char);
      if(!character)fail(404,'missing');
      if(typeof character.job!=='string'||!character.job)fail(400,'bad',{field:'character.job'});
      const ticket=random(24);
      training={session:profile.session,char:character.id,ticket};
      return {...profileReply(profile),char:character.id,job:character.job,ticket};
    }
    if(action==='save'&&method==='GET') return profileReply(await authorized((await store.read(PROFILE))?.value,token));
    if(action==='save'&&method==='PUT'){
      // Only the explicitly injected preview can process a story envelope.
      const story=storyLifecycle&&(Object.hasOwn(b,'run')||Object.hasOwn(b,'rk'));
      if((!story&&(b.run||b.rk))||b.wipe||b.skillAck) fail(501,'offlineUnsupported',{action:'save-game-operation'});
      if(typeof b.wid!=='string'||! /^[a-zA-Z0-9_-]{8,80}$/.test(b.wid)) fail(400,'bad',{field:'save.writeId'});
      const signature = await digest(canonical(b));
      return change(async old=>{
        await authorized(old,token);
        const receipt=old.receipts.find(r=>r.id===b.wid);
        if(receipt){
          if(receipt.signature!==signature) fail(409,'intent');
          return {reply:receipt.reply};
        }
        if(b.rev!==old.rev) fail(409,'conflict',{rev:old.rev,doc:old.doc});
        let doc;
        if(Object.hasOwn(b,'doc')) doc=validDoc(b.doc);
        else {
          if(!object(b.patch))fail(400,'bad',{field:'save.patch'});
          doc=Object.fromEntries(Object.entries(old.doc));
          for(const [k,v] of Object.entries(b.patch)){
            if(!/^[\w.-]{1,160}$/.test(k)) fail(400,'bad',{field:'save.entry'});
            if(v===null)delete doc[k];else Object.defineProperty(doc,k,{value:v,enumerable:true,writable:true,configurable:true});
          }
          validDoc(doc);
        }
        if(story){
          const final=Object.hasOwn(b,'run');
          if(Object.hasOwn(b,'doc')===Object.hasOwn(b,'patch')||
             (final&&(typeof b.run!=='string'||!b.run))||
             (Object.hasOwn(b,'rk')&&(!object(b.rk)||typeof b.rk.key!=='string')))fail(400,'bad');
          const entry=old.runs?.find(r=>final?r.id===b.run:r.key===b.rk.key);
          if(!entry||entry.state!=='open'||entry.context?.kind!=='story-v1'||
             entry.storySession!==old.session||entry.context.rev!==old.rev||
             (b.rk&&entry.key!==b.rk.key))fail(403,'run');
          // Heartbeats can confirm an unchanged snapshot. Never mark a run
          // complete or silently discard changes on an intermediate write.
          let next=old;
          const reply={rev:old.rev,...trade()};
          if(!final){
            if(canonical(doc)!==canonical(old.doc))fail(400,'runRejected');
          }else{
            let result;
            try{result=await storyLifecycle.settle({profile:storySnapshot(old),id:entry.id,next:doc});}
            catch{fail(400,'runRejected');}
            const settled=result?.next?.runs?.find(r=>r.id===entry.id);
            if(settled?.state!=='done'||!Array.isArray(result.reply?.storyItems))fail(502,'runAdapterInvalid');
            const rev=old.rev+1;
            next={...old,rev,doc:validDoc(result.next.doc),runs:old.runs.map(r=>r===entry?
              {...r,state:'done',settleReply:result.reply}:r)};
            // Keep one pre-promotion document in the same CAS as the grant.
            // Never rotate it for a loss, a replay or a non-promotion reward.
            if(entry.context.stage==='prt_castle'){
              const jobOf=d=>JSON.parse(d['characters.v1']).find(c=>c.id===entry.context.character_id)?.job;
              const from=jobOf(old.doc),to=jobOf(next.doc);
              if(!from||!to)fail(502,'runAdapterInvalid');
              if(from!==to)next.promotionBackup={run:entry.id,wid:b.wid,snapshot:backup(old.rev,old.doc)};
            }
            reply.rev=rev;
            // Return the authoritative counters on retry as well. The legacy
            // unfinished-story receipt only knows how to remove stage flags.
            if(next.doc['achievements.v1']!==doc['achievements.v1'])reply.doc=next.doc;
            if(result.reply.unfinishedStory){
              reply.unfinishedStory=result.reply.unfinishedStory;
              if(b.unfinishedStoryReceipt!==1)reply.doc=next.doc;
            }
          }
          return {next:{...next,receipts:[...old.receipts,{id:b.wid,signature,reply}]},reply};
        }
        await verifyDocument(old.doc,doc);
        const rev=old.rev+1, reply={rev,...trade()};
        // Empty/offline document API is intentionally not a game-state authority.
        return {next:{...old,doc,rev,receipts:[...old.receipts,{id:b.wid,signature,reply}]},reply};
      },{retry:!validateDocument,mergeReservation:!!validateDocument});
    }
    // Portable document backups do not contain profile credentials, session or receipts.
    if((action==='local-backup'||action==='local-backup-previous')&&method==='GET'){
      const old=await authorized((await store.read(PROFILE))?.value,token);
      if(action==='local-backup-previous'){
        if(!old.restoreBackup)fail(404,'noBackup');
        return old.restoreBackup;
      }
      return backup(old.rev,old.doc);
    }
    // The standalone manager can recover a locally journaled promotion
    // without enabling any story run or accepting new castle settlements.
    const promotion=(storyLifecycle||promotionRecovery===true)&&action==='local-promotion-backup';
    if(promotion&&method==='GET'){
      const old=await authorized((await store.read(PROFILE))?.value,token);
      if(!old.promotionBackup)fail(404,'noBackup');
      const {run,snapshot}=old.promotionBackup;
      return {run,backup:snapshot};
    }
    if((action==='local-backup'||promotion)&&method==='POST'){
      if(b.confirmReplace!==true)fail(400,'confirmationRequired');
      if(!Number.isSafeInteger(b.rev)||b.rev<0)fail(400,'bad',{field:'save.revision'});
      if(typeof b.wid!=='string'||! /^[a-zA-Z0-9_-]{8,80}$/.test(b.wid))fail(400,'bad',{field:'save.writeId'});
      const snapshot=b.backup;
      const doc=validateBackup(snapshot);
      const signature=await digest((promotion?'promotion-restore:':'backup-restore:')+canonical(b));
      return change(async old=>{
        await authorized(old,token);
        const receipt=old.receipts.find(r=>r.id===b.wid);
        if(receipt){
          if(receipt.signature!==signature)fail(409,'intent');
          return {reply:receipt.reply};
        }
        if(b.rev!==old.rev)fail(409,'conflict',{rev:old.rev,doc:old.doc});
        if(promotion){
          // Only undo the immediately preceding promotion. A later save or
          // active fight needs separate recovery, never silently discard it.
          const slot=old.promotionBackup;
          const entry=old.runs?.find(r=>r.id===slot?.run);
          if(!slot||slot.run!==b.run||slot.snapshot.sourceRev+1!==old.rev||
             canonical(slot.snapshot)!==canonical(snapshot)||entry?.state!=='done'||
             entry.context?.kind!=='story-v1'||entry.context.stage!=='prt_castle'||
             entry.context.rev!==snapshot.sourceRev||old.runs.some(r=>r.state==='open'))
            fail(409,'conflict');
          // Release only this grant. A retry of the original settlement must
          // not hand the client a stale promoted document after recovery.
          const rev=old.rev+1,reply={rev,...trade()};
          const runs=old.runs.map(r=>r===entry?{...r,state:'cancelled'}:r);
          const receipts=old.receipts.map(r=>r.id===slot.wid?{id:r.id,signature:null}:r);
          return {next:{...old,doc:slot.snapshot.doc,rev,runs,restoreBackup:backup(old.rev,old.doc),
            receipts:[...receipts,{id:b.wid,signature,reply}]},reply};
        }
        // A run can open or close without changing the document revision.
        // Compare the reviewed journal on every CAS attempt, after receipt
        // replay. Older requests without a list can only restore idle saves.
        const ids=(old.runs??[]).filter(r=>r.state==='open').map(r=>r.id);
        const reviewed=b.pendingIds===undefined?[]:b.pendingIds;
        if(!Array.isArray(reviewed)||reviewed.length!==ids.length||
           ids.some((id,i)=>typeof id!=='string'||!id||reviewed[i]!==id))
          fail(409,'pendingChanged');
        // Do not roll back account/session or revision, even when restoring an old document.
        const rev=old.rev+1,reply={rev,...trade()};
        return {next:{...old,doc,rev,restoreBackup:backup(old.rev,old.doc),
          ...(old.runs?{runs:old.runs.map(r=>r.state==='open'?{...r,state:'cancelled'}:r)}:{}),
          receipts:[...old.receipts,{id:b.wid,signature,reply}]},reply};
      });
    }
    // Local recovery operations: inspect or abandon a pending journal entry.
    // They work even if the optional adapter is unavailable after a reload.
    // Cancelling never runs a callback or changes the document/revision.
    if(action==='local-runs'&&method==='GET'){
      const old=await authorized((await store.read(PROFILE))?.value,token);
      return {pending:(old.runs??[]).filter(r=>r.state==='open').map(r=>({key:r.key,id:r.id}))};
    }
    if(action==='local-run-cancel'&&method==='POST'){
      if(b.confirmCancel!==true)fail(400,'confirmationRequired');
      if(typeof b.key!=='string'||! /^[a-zA-Z0-9_-]{8,80}$/.test(b.key))fail(400,'bad',{field:'run.key'});
      return change(async old=>{
        await authorized(old,token);
        const records=old.runs??[];
        const entry=records.find(r=>r.key===b.key);
        if(!entry)fail(404,'run');
        if(entry.state==='done')fail(409,'runAlreadyCompleted');
        const reply={key:entry.key,state:'cancelled',rev:old.rev};
        if(entry.state==='cancelled')return {reply};
        if(entry.state!=='open')fail(409,'intent');
        return {next:{...old,runs:records.map(r=>r.key===entry.key?{...r,state:'cancelled'}:r)},reply};
      });
    }
    // Optional lifecycle journal. The caller must supply trusted rule adapters;
    // the default preview never opens or settles a game run.
    if(runLifecycle&&action==='run'&&method==='POST'){
      if(typeof b.key!=='string'||! /^[a-zA-Z0-9_-]{8,80}$/.test(b.key))fail(400,'bad',{field:'run.key'});
      const signature=await digest('run-open:'+canonical(b));
      return change(async old=>{
        await authorized(old,token);
        const records=old.runs??[];
        const prior=records.find(r=>r.key===b.key);
        if(prior){
          if(prior.context?.kind==='story-v1'&&(!storyLifecycle||prior.storySession!==old.session))fail(403,'run');
          if(prior.openSignature!==signature||prior.state==='cancelled')fail(409,'intent');
          return {reply:prior.openReply};
        }
        const id=random(24);
        let opened;
        const story=storyLifecycle&&Object.hasOwn(b,'storyProtocol');
        try{
          opened=story?await storyLifecycle.open({profile:storySnapshot(old),request:b,id}):
            await runLifecycle.open({doc:structuredClone(old.doc),request:structuredClone(b),id});
        }
        catch{fail(400,'runRejected');}
        if(!object(opened)||!object(opened.context)||!object(opened.reply))fail(502,'runAdapterInvalid');
        const doc=Object.hasOwn(opened,'doc')?validDoc(opened.doc):old.doc;
        const changed=canonical(doc)!==canonical(old.doc);
        const next={...old,doc,rev:old.rev+Number(changed)};
        const reply={...opened.reply,...(changed?profileReply(next):{}),run:id};
        const entry={id,key:b.key,state:'open',context:opened.context,openSignature:signature,openReply:reply};
        if(story)entry.storySession=old.session;
        return {next:{...next,runs:[...records,entry]},reply};
      },{retry:false,mergeReservation:true});
    }
    if(runLifecycle&&action==='op'&&method==='POST'&&['runstate','loot'].includes(b.op)){
      if(typeof b.key!=='string'||! /^[a-zA-Z0-9_-]{8,80}$/.test(b.key))fail(400,'bad',{field:'run.key'});
      if(b.op==='runstate'){
        const old=await authorized((await store.read(PROFILE))?.value,token);
        const entry=(old.runs??[]).find(r=>r.key===b.key);
        if(!entry||entry.state==='cancelled')fail(404,'run');
        return {s:entry.state};
      }
      const signature=await digest('run-settle:'+canonical(b));
      return change(async old=>{
        await authorized(old,token);
        const records=old.runs??[];
        const entry=records.find(r=>r.key===b.key);
        if(!entry||entry.context?.kind==='story-v1'||entry.state==='cancelled')fail(403,'run');
        if(entry.state==='done'){
          if(entry.settleSignature!==signature)fail(409,'intent');
          return {reply:{...entry.settleReply,...profileReply(old),again:true}};
        }
        let outcome;
        try{outcome=await runLifecycle.settle({doc:structuredClone(old.doc),request:structuredClone(b),id:entry.id,context:structuredClone(entry.context)});}
        catch{fail(400,'runRejected');}
        if(!object(outcome)||!object(outcome.reply)||!object(outcome.doc))fail(502,'runAdapterInvalid');
        const doc=validDoc(outcome.doc);
        const next={...old,doc,rev:old.rev+1};
        const finished={...entry,state:'done',settleSignature:signature,settleReply:outcome.reply};
        const reply={...outcome.reply,...profileReply(next)};
        return {next:{...next,runs:records.map(r=>r.key===entry.key?finished:r)},reply};
      },{retry:false,mergeReservation:true});
    }
    // Opt-in adapter for a limited set of existing native operations.
    if(action==='op'&&method==='POST'&&nativeOperation){
      const allowed=new Set(['buy','sell','discard','refine','secondSpecReset']);
      if(!allowed.has(b.op))fail(501,'offlineUnsupported',{action:'op/'+String(b.op)});
      if(typeof b.wid!=='string'||! /^[a-zA-Z0-9_-]{8,80}$/.test(b.wid))fail(400,'bad',{field:'save.writeId'});
      const signature=await digest('native-op:'+canonical(b));
      return change(async old=>{
        await authorized(old,token);
        const receipt=old.receipts.find(r=>r.id===b.wid);
        if(receipt){
          if(receipt.signature!==signature)fail(409,'intent');
          // A delayed confirmation must not restore the old build in the UI.
          if(b.op==='secondSpecReset')return {reply:profileReply(old)};
          return {reply:receipt.reply};
        }
        let outcome;
        try{outcome=await nativeOperation(structuredClone(old.doc),structuredClone(b));}
        catch(error){
          if(['bad','missing'].includes(error?.message))fail(400,error.message);
          if(error?.message==='unsupported')fail(501,'offlineUnsupported',{action:'op/'+b.op});
          fail(502,'nativeOperationFailed');
        }
        if(!object(outcome)||!object(outcome.doc))fail(502,'nativeOperationInvalid');
        const doc=validDoc(outcome.doc);
        const next={...old,doc,rev:old.rev+1};
        const {doc:ignored,...extra}=outcome;
        const reply={...extra,...profileReply(next)};
        return {next:{...next,receipts:[...old.receipts,{id:b.wid,signature,reply}]},reply};
      },{retry:b.op!=='refine'&&b.op!=='secondSpecReset'});
    }
    if(action==='logout'&&method==='POST')return change(async old=>{
      await authorized(old,token);return {next:{...old,session:null},reply:{ok:true}};
    });
    // A missing server feature MUST NOT fabricate success or fall back to a live server.
    fail(501,'offlineUnsupported',{action});
  }
  return {
    close:()=>store.close(),
    async handle(request,action) {
      try {
        const method=request.method.toUpperCase();
        let body={};
        if(method==='GET'&&action==='presets')body.char=new URL(request.url).searchParams.get('char');
        if(method!=='GET'){
          try { body=await request.json(); }catch{fail(400,'bad',{field:'request.format'});}
          if(!object(body))fail(400,'bad',{field:'request.format'});
        }
        return json(await dispatch(method,action,body,request.headers.get('x-session')));
      } catch(e) {
        if(e instanceof ApiError)return json(e.body,e.status);
        return json({error:'localStorageFailure'},500);
      }
    }
  };
}
export function installLocalFetch(api,{target=globalThis,base=target.location.href,onDiagnostic}={}) {
  const original=target.fetch;
  const page=new URL(base);
  const directory=new URL('.',page).pathname;
  const prefixes=[directory+'api/','/api/'];
  const note=event=>{try{onDiagnostic?.(event);}catch{/* Diagnostics must not affect requests. */}};
  const replacement=async(input,init)=>{
    const url=new URL(typeof input==='string'||input instanceof URL?String(input):input.url,page);
    if(url.origin!==page.origin){
      note({kind:'external-fetch',status:503});
      return json({error:'offlineNetworkBlocked'},503);
    }
    if(url.origin===page.origin){
      const prefix=prefixes.find(p=>url.pathname.startsWith(p)) ?? url.pathname.match(/^.*?\/api\//)?.[0];
      if(prefix) {
        const req=new Request(input instanceof Request?input:url,init);
        const action=url.pathname.slice(prefix.length);
        const response=await api.handle(req,action);
        if(response.status>=400)note({kind:'local-api',method:req.method,action,status:response.status});
        return response;
      }
    }
    const method=(init?.method ?? (input instanceof Request?input.method:'GET')).toUpperCase();
    if(method!=='GET'&&method!=='HEAD'){
      note({kind:'external-write',status:503});
      return json({error:'offlineNetworkBlocked'},503);
    }
    // Never allow a seemingly local resource fetch to follow a remote redirect.
    return original.call(target,input,{...init,redirect:'error'});
  };
  target.fetch=replacement;
  return ()=>{if(target.fetch===replacement)target.fetch=original;};
}
