"""Prepare the self-hosted player client and matching server rules."""
from pathlib import Path
from contextlib import suppress
import hashlib
import re

ROOT=Path(__file__).resolve().parents[1]
client=ROOT/'client'
def write_if_changed(path,content):
    try:
        if path.is_file() and path.read_text('utf8')==content:return
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_text(content,'utf8')
    except PermissionError:
        raise SystemExit(f'project_file_permission: Cannot update {path.relative_to(ROOT)}. Use a writable copy of the complete project.') from None

main=client/'build/main-B5fPZH1M.js'
source=(ROOT/'reference/main.js').read_text('utf8')
old='function Zc(){return uy===null&&(uy=c_.includes(d_(location.hostname))),uy}'
assert source.count(old)==1
source=source.replace(old,'function Zc(){return !!document.querySelector(\'meta[name="local-build"][content="7e733d390"]\')||["127.0.0.1","localhost","[::1]"].includes(location.hostname)||c_.includes(d_(location.hostname))}')
def patch_once(old,new):
    global source
    assert source.count(old)==1,old[:100]
    source=source.replace(old,new)
patch_once('const Vx=a=>btoa(String.fromCharCode(...a)),Wx=', 'const Vx=a=>{let text="";for(let i=0;i<a.length;i+=32768)text+=String.fromCharCode(...a.subarray(i,i+32768));return btoa(text)},Wx=')
patch_once('async function Xw(){const a=se;if(!(!a||!crypto.subtle))', 'async function Xw(){const a=se;if(a&&!crypto.subtle){localStorePending(a,Ji);return}if(!(!a||!crypto.subtle))')
patch_once('const s=O4(Ob(a.id));if(s!=null&&s.startsWith("{"))', 'const s=O4(Ob(a.id)),pending=!crypto.subtle&&Eg("coffee-pending:"+a.id);if(pending?.meta&&pending.doc){t=pending.meta;e=pending.doc}else if(s!=null&&s.startsWith("{"))')
patch_once('Array.isArray(e.pending)&&e.pending.length&&Jw(e.pending))}', 'Array.isArray(e.pending)&&e.pending.length&&Jw(e.pending)),se===a&&Kt(a.id).late&&Kb()}')
# A prior save may contain the character or part of its initial kit already.
patch_once('function rC(a){for(const e of zu[a.job]', 'function rC(a){const owned=a.inventory.filter(i=>i.owner===a.id);for(const e of zu[a.job]')
patch_once('const s={...Lh(e,t.cardSlots),owner:a.id};a.inventory.push(s);const n=ua.find',
           'const index=owned.findIndex(i=>i.itemId===e);const s=index<0?{...Lh(e,t.cardSlots),owner:a.id}:owned.splice(index,1)[0];if(index<0)a.inventory.push(s);if(Object.values(a.equipped).includes(s.uid))continue;const n=ua.find')
patch_once('function BI(a){const e=', 'function BI(a){a={...a};localActivateSecond(a);return coffeeReadJob(a.job,()=>coffeeReadCharacter(a))}function coffeeReadCharacter(a){const e=')
patch_once('function io(a){const e=', 'function io(a){if((a.stagesCleared??[]).includes("prt_castle"))localActivateSecond(a);const e=')
patch_once('c=!s.jobLvMin||a.jobLevel>=s.jobLvMin', 'c=!s.jobLvMin||a.jobLevel>=s.jobLvMin||(s.id==="prt_castle"&&_e(a.job).rank===2)')
patch_once('h=!!s.storyOnly&&(!!a.promotion||', 'h=!!s.storyOnly&&(!!localSecondJobId(a)||')
patch_once('a.flatMap(s=>s.promotion?[s.promotion]:[])', 'a.flatMap(s=>localSecondJobId(s)?[localSecondJobId(s)]:[])')
patch_once('a.filter(s=>s.record.runs>0).map(s=>s.job)', 'a.filter(s=>s.record.runs>0).map(s=>_e(s.job).base??s.job)')
patch_once('...a.map(s=>s.jobLevel)', '...a.map(s=>Math.max(s.jobLevel,s.localSecondJob?.baseJobLevel??0))')
patch_once('jobLevelsGained:a.jobLevel-r', 'jobLevelsGained:Math.max(0,a.jobLevel-r)')
patch_once('talentPoints:hk(a.jobLevel)-hk(r)', 'talentPoints:Math.max(0,hk(a.jobLevel)-hk(r))')
patch_once('return t!=null&&t.promotion?La(_e(t.promotion),t.look.gender):null', 'const job=t?.promotion??(this.g.classDef.rank===2?this.g.classDef.id:null);return job?La(_e(job),t.look.gender):null')
patch_once('if(t.reward&&!a.promotion&&', 'if(t.reward&&!localSecondJobId(a)&&')
# GETs and transaction receipts can finish out of order just like save replies.
patch_once('function Qo(a,e,t){return(se==null?void 0:se.id)!==a?!1:',
           'function Qo(a,e,t){return(se==null?void 0:se.id)!==a||!Number.isSafeInteger(e)||e<0||e<Kt(a).rev?!1:')
patch_once('if(y.status===409&&(Sd=[]),y.status===409){',
           'if(y.status===409&&(Sd=[]),y.status===409){console.warn("coffee-save-conflict",{version:"save-order-2",code:y.code,wid:f.wid,baseRev:f.rev,localRev:Kt(t.id).rev,serverRev:y.body.rev});')
# Keep the entire original save intent when delivery has an unknown result.
# Replaying the existing receipt is safe; a new wid with its old revision is not.
patch_once('let xd=null,Qw=!1,Sd=[];', 'let xd=null,Qw=!1,Sd=[],localSaveRetry=null;')
patch_once('if(ka!=null&&ka.ended&&!a||e&&Date.now()<Ty)return Promise.resolve();const t=se,s=Jc()',
           'if(ka!=null&&ka.ended&&!a||e&&Date.now()<Ty)return Promise.resolve();if(localSaveRetry){const account=se;return localSaveRetry().then(reply=>{if(reply&&se===account&&!localSaveRetry)return Ys(a,e)})}const t=se,s=Jc()')
patch_once('return xd=et("PUT","save",f,a&&g).then(y=>{var v;if(se!==t)return;',
           'const localSend=()=>xd=et("PUT","save",f,a&&g).then(y=>{var v;if(se!==t)return;localSaveRetry=null;if(y.rev<Kt(t.id).rev)return y;')
patch_once('y.doc&&Qo(t.id,y.rev,y.doc)}).catch(y=>', 'y.doc&&Qo(t.id,y.rev,y.doc);return y}).catch(y=>')
patch_once('}).catch(y=>{if(se===t&&(!(y instanceof Rt)||y.status>=500)',
           '}).catch(y=>{if(se===t&&y instanceof Rt&&y.status<500)localSaveRetry=null;if(se===t&&(!(y instanceof Rt)||y.status>=500)')
patch_once('}).finally(()=>xd=null),xd}', '}).finally(()=>xd=null);localSaveRetry=localSend;return localSend()}')
patch_once('function yf(a){', 'function yf(a){localSaveRetry=null;')
patch_once('function Zo(){', 'function Zo(){localSaveRetry=null;')
patch_once('function R3(a,e){const t=pt[e],s=[];',
           'function R3(a,e){const offered=localStoryRewards(a,e);if(offered!==null)return offered;const t=pt[e],s=[];')
patch_once('rev:y.rev,sent:n,claim:', 'rev:y.rev,sent:localStorySent(s,y),claim:')
patch_once('if(n===o.sent)return o.claim&&Ua(t.id,{...o,claim:void 0}),Promise.resolve();',
           'if(n===o.sent&&!o.claim&&!o.wipe)return Promise.resolve();')
patch_once('if(s instanceof Rt&&s.status<500&&s.status!==429)return rh(a.key),vB',
           'if(s instanceof Rt&&s.status<500&&s.status!==429){const issue=localLootRejection(s,a.key);if(!issue.pending)rh(a.key);return {...vB,localError:issue.code,localLootPending:issue.pending}}')
patch_once('function f4(a){var n;const e=document.getElementById("go-server-loot");if(!e)return;',
           'function f4(a){var n;const e=document.getElementById("go-server-loot");if(!e)return;if(a?.localError){e.textContent="戰利品結算未完成（"+a.localError+"）。"+(a.localLootPending?"本場結算已保留，系統會自動重試。":"請保留此錯誤代碼。");return;}')
patch_once('async function fl(){if(!se)return;const a=se,e=await et("GET","save");',
           'async function fl(){if(!se)return;if(localSaveRetry){await Ys(!0);if(localSaveRetry)return;}const a=se,e=await et("GET","save");')
# Discarding is an authoritative transaction, including card returns and replay.
patch_once('()=>{J5(t,P.uid),F4(P.uid),_=null,n(),Ja()}',
           'async()=>{if(en()){try{await an({op:"discard",uid:P.uid});t=st(a),_=null,J(),Ja()}catch(error){qe(d("Tirar objeto"),"<p>"+Hs(Zs(error))+"</p>",[{label:d("Cerrar")}])}}else{J5(t,P.uid),F4(P.uid),_=null,n(),Ja()}}')
# Festival incense is consumed by the run transaction; apply its confirmed bag.
patch_once('const h=Date.now(),m=se,f=Math.random().toString(36).slice(2,12).padEnd(6,"0");',
           'const h=Date.now(),m=se;if(wf&&!e){await Ys();if(se!==m||localSaveRetry)return{ok:!1,sl:!1}}const f=Math.random().toString(36).slice(2,12).padEnd(6,"0");')
# Retain a mutating entry across lost replies/reload before any later save.
patch_once('const p=await et("POST","run",{stage:a,mult:t,key:f',
           'const p=await localOpenIncenseRun(m,{stage:a,mult:t,key:f')
patch_once('function Ys(a=!1,e=!1){',
           'function Ys(a=!1,e=!1){if(localPendingIncense())return localRecoverIncense().then(()=>Ys(a,e)).catch(()=>{});')
patch_once('async function fl(){if(!se)return;',
           'async function fl(){if(!se)return;if(Kt(se.id).incenseEntry){try{await localRecoverIncense();await Ys();if(localSaveRetry)return;}catch{return;}}')
patch_once('W.incenseNote="inc"in p&&p.inc?a.name:null;',
           'W.incenseNote="inc"in p&&p.inc?a.name:null;localIncenseEntered(s);')

# The tower is deferred, but eligibility still recognizes an actual second job.
patch_once('function Pu(a){return!!a.promotion}', 'function Pu(a){return!!a.promotion||(_e(a.job).rank??1)>=2}')
patch_once('()=>{var pe;X&&qw(-X);for(const de of Object.keys(t.talents))((pe=It[de])==null?void 0:pe.job)===t.job&&delete t.talents[de];delete t.spec,n(),Gh={reset:I},H.ui("ef_blessing",.3),Ja()}',
           'async()=>{try{await localResetSpecialization(t);n(),Gh={reset:I},H.ui("ef_blessing",.3),Ja()}catch(error){qe(P,Zs(error),[{label:d("Cerrar")}])}}')
source+='\n'+(ROOT/'scripts/second-jobs.js').read_text('utf8')
source+='\n'+(ROOT/'scripts/story-save.js').read_text('utf8')
source+='\n'+(ROOT/'scripts/incense-entry.js').read_text('utf8')
patch_once('r.then(()=>ce===i&&i.goOnline(e.name,Yf(e),WA(e)))',
           'r.then(()=>ce===i&&localJoinCity(i,e))')
source+='\n'+(ROOT/'scripts/game-environment.js').read_text('utf8')
source+='\n'+(ROOT/'scripts/boss-jewels.js').read_text('utf8')
source+='\n'+(ROOT/'scripts/import-password.js').read_text('utf8')
patch_once('}yf({token:t.token,id:t.id,name:t.name}),Yi=', '}if(t.mustChangePassword)t=await coffeeChangeImportedPassword(e);yf({token:t.token,id:t.id,name:t.name}),Yi=')
# Keep gear and card count reports compatible. The personal jewel seed travels
# with the drop limits, which the client already persists across a resumed run.
patch_once('card:e.card,boss:{...e.boss}', 'card:e.card,boss:{...e.boss},jewelSeed:e.jewelSeed,jewelRate:e.jewelRate')
paid_kill='this.killsBy.set(e.def.id,(this.killsBy.get(e.def.id)??0)+1),this.player.dead||this.charExp.kill('
assert source.count(paid_kill)==2
source=source.replace(paid_kill,paid_kill.replace(',this.player.dead',',coffeeBossJewelPickup(this,e),this.player.dead'))
patch_once('for(const v of e.pickups)v.kind!=="ball"&&', 'for(const v of e.pickups)!v.jewel&&v.kind!=="ball"&&')
patch_once('r.kind==="egg")?[{kind:r.kind,x:r.x', 'r.kind==="egg"||r.jewel)?[{kind:r.kind,...r.jewel?{jewel:r.jewel}:{},x:r.x')
patch_once('for(const i of e.pickups)this.dropPickup(i.kind,i.x,i.y,0,i.kind==="mystery"?Ux(i.src??""):i.ref,i.quality,i.src);','for(const i of e.pickups){this.dropPickup(i.kind,i.x,i.y,i.jewel?2:0,i.kind==="mystery"?Ux(i.src??""):i.ref,i.quality,i.src,false,true);if(i.jewel)this.pickups.at(-1).jewel=i.jewel}')
patch_once('if(i&&c!==null&&!r&&this.itemTier()>=L5)', 'if(i&&c!==null&&!this.dropCap?.jewelSeed&&!r&&this.itemTier()>=L5)')
patch_once('function BC(a){const e=a.gear.map', 'function BC(a){const e=coffeeJewelIcons(a.jewels)+a.gear.map')
patch_once('for(const i of o.gear)t.push(', 'for(const [key,count] of Object.entries(o.jewels??{})){const j=na(key);if(j)t.push(`<li>${e(Yn(j))} ×${count}</li>`)}for(const i of o.gear)t.push(')
patch_once('!((o=this.view)!=null&&o.drops.length))return;', '!((o=this.view)!=null&&o.drops.length)&&!this.view?.personalJewels&&!Object.keys(e.granted.jewels??{}).length)return;')
patch_once('this.box.innerHTML=this.quiet?\'<div class="gl-mine"></div>\'', 'this.box.innerHTML=this.quiet||e.personalJewels?\'<div class="gl-mine"></div>\'')
# Companion upgrades apply their effect in coffeeCompanionStats, without a passive callback.
patch_once('return DE(Ia(a.classDef),t.passive,s,s+(e.power??1))','return t.passive?DE(Ia(a.classDef),t.passive,s,s+(e.power??1)):t.desc(e.rank,a.skillMod(e.id))')
source+='\n'+(ROOT/'scripts/damage-training.js').read_text('utf8')
# The practice-room economy samples the shipped normal/elite kill drops without
# rendering enemies, playing effects, or writing character experience.
resource_start='const k=this.coop&&!e.elite?1/this.coop.partyScale().count:1,M=e.def.exp*e.gemMult*k,'
resource_end=',ge()<(e.elite?m7:p7)'
assert source.count(resource_start)==1, 'training normal/elite resource rules changed'
start=source.index(resource_start)
roll=source[start:source.index(resource_end,start)]
assert roll.endswith('this.dropPickup("chest",e.x,e.y+6,0))'), 'training chest rules changed'
roll = roll.replace('if(C>0&&','C>0&&').replace('ge()', 'random()')
source+='\nfunction coffeeSampleMobResources(e,random){'+roll+';}\n'
patch_once('s=Mt()?za:Wt;let n=s[0].id','s=Mt()?za:Wt;let n=(s.find(job=>coffeeJobGate(job)===undefined)??s[0]).id')
patch_once('_=O.rank===2?void 0:ox(O.id)','_=coffeeJobGate(O)')
patch_once('DM=(a,e)=>e?d(', 'DM=(a,e)=>e===false?a+" 目前已鎖定":e?d(')
patch_once('const R=s.filter(z=>z.rank===2||ox(z.id)===void 0);n=', 'const R=s.filter(z=>coffeeJobGate(z)===undefined);if(!R.length){Ve("cc-error").textContent="目前沒有開放的職業";return}n=')
patch_once('const q=async()=>{if(T)return;const D=Mb(b.value);','const q=async()=>{if(T)return;if(coffeeJobGate(_e(n))!==undefined){Ve("cc-error").textContent="此職業目前已鎖定";return}const D=Mb(b.value);')
patch_once('function wA(a,e){const t=sr(a.id);','function wA(a,e){const t=coffeePromotionOptions(a.id);if(!t.length)return new Promise(resolve=>qe("轉職尚未開放","目前沒有可選的二轉職業。重新開放後可以再挑戰。",[{label:"回主城",run:()=>{resolve(null);if(Ht)os(Ht.id)}}]));')
patch_once('const y=await this.choosePromotion(h.look.gender);t.promotion=y.id','const y=await this.choosePromotion(h.look.gender);if(!y)return;t.promotion=y.id')
patch_once('(await wA(_e(t.job),t.look.gender)).id:null,r=o.length?', '(await wA(_e(t.job),t.look.gender))?.id:null;if(e==="prt_castle"&&!t.promotion&&sr(t.job).length&&!i)return;const r=o.length?')
patch_once('async function aW(a,e){const t=st(a),s=pt[e];','async function aW(a,e){const t=st(a),s=pt[e];if(coffeeCastleLocked(e,t))return;')
patch_once('va("stg-close").onclick=()=>ve("stages")','coffeeTrainingEntry(a),va("stg-close").onclick=()=>ve("stages")')
patch_once('m=ce||W?Be.fpsCap','m=ce||W||coffeeTraining?Be.fpsCap')
patch_once('!(o||this.endless)){if(this.story)', '!(o||this.endless||this.stageId===coffeeTrainingId)){if(this.story)')
patch_once('else p.burnDps=0,p.burnAcc=0;if(p.attackCd-=e', 'else p.burnDps=0,p.burnAcc=0;if(p.coffeeDummy){if(p.state==="hurt"&&p.stateTime>220)p.setState("move");p.updateView(t,this.time);continue}if(p.attackCd-=e')
patch_once('function Hg(a,e,t){','function Hg(a,e,t){coffeeSelectStage(e);')
patch_once('if((q=pt[e])!=null&&q.story||(j=pt[e])!=null&&j.arena){const B=', 'const coffeeFixed=!!(pt[e]?.story||pt[e]?.arena);if(coffeeFixed&&coffeeLimit(e)==null){const B=')
patch_once('n=!!((D=pt[e])!=null&&D.season),o=', 'n=!!((D=pt[e])!=null&&D.season)&&coffeeLimit(e)==null,o=')
patch_once('<div class="diff">${y}<div class="diff-sliders">', '<div class="diff">${coffeeFixed?"":y}<div class="diff-sliders">')
patch_once('${c}${h}${C}</div>', '${c}${h}${coffeeFixed?"":C}</div>')
patch_once('var $,C,L;const c=s==="endless";','var $,C,L;coffeeSelectStage(s);coffeeUseJob(a.job);if(!i&&!a.dev){try{await coffeeRefresh()}catch{}}if(coffeeCastleLocked(s,a)){if(!ce)await os(a.id);return}t=Sn(t,!n);if(e?.difficulty)e={...e,difficulty:Sn(e.difficulty,!n)};const c=s==="endless";')
patch_once('RT=(a,e)=>e?a.soloMax:a.max','RT=(a,e)=>coffeeAxis(a,e)')
patch_once('(t=BT(t)),yh=!1','(t=Sn(BT(t),!n)),yh=!1')
patch_once('if(!e&&(($=pt[s])!=null&&$.season)', 'if(pt[s]?.story||pt[s]?.arena){t=coffeeFixedDifficulty(t);if(e?.difficulty)e={...e,difficulty:coffeeFixedDifficulty(e.difficulty)}}if(!e&&coffeeLimit(s)==null&&(($=pt[s])!=null&&$.season)')
patch_once('await Z4(s,!!e,y?1:DT(', 'await Z4(s,!!e,y&&coffeeLimit(s)==null?1:DT(')
patch_once('c||W.setDifficulty(m.story?An:', 'c||W.setDifficulty(m.story&&coffeeLimit(s)==null?An:')
patch_once('Math.min(n,s.soloMax)-s.max','n-s.max')
patch_once('return t}const NT="ro-survivors.difficulty.v1"', 'return Number(t.toFixed(8))}const NT="ro-survivors.difficulty.v1"')
patch_once('function ic(a){return I5[a-1]??0}', 'function ic(a){return coffeeRules?.refine?.[a]??I5[a-1]??0}')
patch_once('function D_(a){const e=a.refine??0;', 'function D_(a,rate){const e=a.refine??0;')
patch_once('Math.random()*100<ic(e+1)', 'Math.random()*100<(rate??ic(e+1))')
# Story bosses enter the kill list before the final conversation awards victory.
patch_once('s&&((l=e.mvps)', 's&&(!s.story||e.win)&&((l=e.mvps)')
patch_once('async function a1(a){const e=Date.now()+a;for(;;){if(!ih())return!0;if(Date.now()>=e)return!1;if(ka!=null&&ka.ended||await Ys(!1,!0),!ih())return!0;await new Promise(t=>window.setTimeout(t,Ww))}}',
           'async function a1(a){return localWaitForSettlement(a)}')
choice='new Promise(j=>qe(d("Guardar partida"),"<p>"+d("No se ha podido guardar el botín de tu partida anterior. Si empiezas otra antes, se perdería.")+"</p>",[{label:d("Volver a la plaza"),run:()=>j(!1)},{label:d("Reintentar"),primary:!0,run:()=>j(!0)}]))'
patch_once(choice,'localChooseSaveAction()')
patch_once('}),Di=0,{ok:!0,sl:o','}),g.ended&&hB(a),Di=0,{ok:!0,sl:o')
patch_once('...i?{run:i}:{},...r?{wipe:r}', '...i?{run:i,unfinishedStoryReceipt:1}:{},...r?{wipe:r}')
patch_once('return{ok:!0,sl:!1};const u=Kt(se.id);if(e&&u.run',
           'return{ok:!0,sl:!1};if(n&&!await localConfirmCharacter(se,n))return{ok:!1,sl:!1};const u=Kt(se.id);if(e&&u.run')
patch_once('&&a.id!=="dev"&&ih()){const T=document.querySelector', '&&a.id!=="dev"&&localSettlementPending()){const T=document.querySelector')
patch_once('localSaveRetry=null;if(y.rev<Kt(t.id).rev)', 'localSaveRetry=null;localSaveProblem=null;if(y.rev<Kt(t.id).rev)')
patch_once('if(se===t&&y instanceof Rt&&y.status<500)localSaveRetry=null;',
           'if(se===t&&y instanceof Rt&&y.status<500){localSaveRetry=null;if(i&&(y.status===400||y.status===403)){localSaveProblem={account:t,run:i,status:y.status,field:y.body?.field,reference:y.body?.reference};Ty=Date.now()+30000;}}')
patch_once('if(localSaveRetry){await Ys(!0);if(localSaveRetry)return;}',
           'if(localSaveRetry||ih()){await Ys(!0);if(localSaveRetry||ih())return;}')
patch_once('async function gB(a,e){try{await Ys();const t=e.rk',
           'async function gB(a,e){try{await Ys();if(ih()||se!==a||localLootRetry?.key===e.rk.key&&Date.now()<localLootRetry.after)return;const t=e.rk')
patch_once('t.status!==429&&rh(e.rk.key)', 't.status!==429&&!localLootRejection(t,e.rk.key).pending&&rh(e.rk.key)')
patch_once('try{await Ys();const s=await et("POST","op",{op:"loot"',
           'try{await Ys();if(se!==e)return null;if(ih()){if(localSettlementProblem()){localDeferSoloLoot(a);return {...vB,localSavePending:true}}throw new Error("pendingSettlement")}const s=await et("POST","op",{op:"loot"')
solo_body='{op:"loot",key:a.key,kills:a.kills,secs:a.secs,disc:a.disc,...a.dr?{dr:a.dr}:{},...a.pt?{pt:a.pt}:{},...a.mh?{mh:a.mh}:{},...a.gs?{gs:1}:{},...a.sk?{sk:a.sk}:{}}'
patch_once('const s=await et("POST","op",'+solo_body+')','const s=await et("POST","op",localSoloLootBody(a))')
source+='\nfunction localSoloLootBody(a){return '+solo_body+'}\n'
patch_once('async function kB(a){const e=se;if(!e)return null;const t=', 'async function kB(a){const e=se;if(!e)return null;localDeferSoloLoot(a);await Xw();if(se!==e)return null;const t=')
patch_once('const s=await et("POST","op",localSoloLootBody(a));','await Xw();if(se!==e)return null;const s=await et("POST","op",localSoloLootBody(a));')
patch_once('if(Date.now()-e.at>fB)return rh(e.rk.key);','')
patch_once('n&&(n.gear.length||n.cards.length||n.eggs.length)&&!s.again&&Jw', 'n&&(n.gear.length||n.cards.length||n.eggs.length||Object.keys(n.jewels??{}).length)&&(!s.again||!!e.localLootBody)&&Jw')
patch_once('const t=e.rk,s=await et("POST","op",{op:"loot",key:t.key', 'const t=e.rk,s=await et("POST","op",e.localLootBody??{op:"loot",key:t.key')
patch_once('if(a?.localError){e.textContent=', 'if(a?.localSavePending){e.textContent=d("Guardando la partida anterior…")+localSaveDetail();return}if(a?.localError){e.textContent=')
patch_once('const t=se;await Ys();try{const s=await et("POST","op",a);',
           'const t=se;await Ys();if(se!==t||localSaveRetry||ih())throw new Error(d("Guardando la partida anterior…")+localSaveDetail());try{const s=await et("POST","op",a);')
patch_once('function Aa(a){var e;return((e=Xe[a])', 'function Aa(a){var e;if(a==="dark_snake_lord"&&Be.lang==="zh-TW")return "墨蛇君";return((e=Xe[a])')
patch_once('g.onclick=()=>{const y=g.dataset.acc;if(Ho()<Wn||!H_(y))return;qw(-Wn),H.ui("ef_coin",.5);',
           'g.onclick=async()=>{const y=g.dataset.acc;if(en()){try{await an({op:"petAccessory",pet:y})}catch(error){t=Zs(error);r();return}}else{if(Ho()<Wn||!H_(y))return;qw(-Wn)}H.ui("ef_coin",.5);')
patch_once('cap:void 0,late:c}),l}', 'cap:void 0,late:c??r.late}),l}')
# The official arena turns off ordinary server loot. Still bind its trip to
# the ready-checked party so the postmaster can deliver to every participant.
patch_once('...o&&i?{party:i}:{}', '...(o||a===Ou)&&i?{party:i}:{}')
patch_once('function UV(a,e){const t=L3(a,e)', 'function UV(a,e){coffeeSelectStage(e.stage);const t=L3(a,e)')
patch_once('function GV(a,e){var p;', 'function GV(a,e){coffeeSelectStage(e.stage);var p;')
patch_once('function VV(a,e){const t=st(a)', 'function VV(a,e){coffeeSelectStage(e.trip.stage);const t=st(a)')
prefix='async function et(a,e,t,s=!1){if(!Zc())throw new Error("host");'
assert source.count(prefix)==1
source=source.replace(prefix,prefix+'let localOperationKey=null;if((e==="op"||e.startsWith("endless/"))&&t&&!["loot","tick","runstate"].includes(t.op)&&["127.0.0.1","localhost"].includes(location.hostname)){const k="local-operation:"+e+":"+JSON.stringify(t);localOperationKey=k;let id=sessionStorage.getItem(k);if(!id){id=crypto.randomUUID();sessionStorage.setItem(k,id)}t={...t,wid:id};}')
reply='if(!o.ok)throw new Rt(o.status,i);return i}'
patch_once('&&["127.0.0.1","localhost"].includes(location.hostname)){const k="local-operation:', '&&Zc()){const k="local-operation:')
patch_once('id=crypto.randomUUID();sessionStorage.setItem(k,id)', 'id=crypto.randomUUID?.()??Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,"0")).join("");sessionStorage.setItem(k,id)')
assert source.count(reply)==1
source=source.replace(reply,'if(localOperationKey&&(o.ok||o.status<500))sessionStorage.removeItem(localOperationKey);'+reply)
patch_once(prefix,prefix+'const localRequestAccount=se;if(e==="run"&&pt[t?.stage]?.story)t={...t,storyProtocol:1};')
patch_once('if(!o.ok)throw new Rt(o.status,i);return i}',
           'if(!o.ok)throw new Rt(o.status,i);if(e==="run"){coffeeRunSpawn={stage:t.stage,ids:i.extraMonsters??[],rewards:i.rewardRules};localCaptureStoryOffer(localRequestAccount,t,i)}return i}')
source+='\nexport const preservedRules={items:Ae,monsters:Xe,stages:pt,story:We,prices:hb,weaponPrice:Ml,drops:qi,cardDrops:dg,cardIds:Object.keys(Zt),petDrops:$n,qualities:Ue,gearCap:Fl(1)};export const preservationFunctions={refine:D_.toString(),refineOre:pb.toString(),dropRate:ry.toString(),quality:BE.toString(),affixes:Sh.toString()};\n'
# Use the shipped character panel tree renderer for the game.
shared=(ROOT/'reference/shared.js').read_text('utf8')
# The legacy roll reduces a finite nonzero pierce count to one. Keep the roll
# for untouched rows and add its chance component to explicitly edited counts.
pierce_roll='a8(s.pierce?Math.round(s.pierce(n)):0,this.pierceChance(a,r))'
assert shared.count(pierce_roll)==1
shared=shared.replace(pierce_roll,'(s.coffeePierce?.()==null?'+pierce_roll+':s.coffeePierce()+a8(0,this.pierceChance(a,r)))')
# ES module imports follow live bindings. Limit practice definitions to one synchronous combat/UI call.
for old,new in [('const rt={},I1=', 'let rt={};const I1='),('dK={},Js={},JT=5','dK={};let Js={};const JT=5')]:
    assert shared.count(old)==1,old
    shared=shared.replace(old,new)
shared+='\nexport function coffeeTrialContext(reg,fn){const nodes=Js,skills=rt;Js=reg.nodes;rt=reg.skills;try{return fn()}finally{Js=nodes;rt=skills}}\n'
for old,new in [
    ('src:o.id,poison:i,power:e.stats.powerMelee','src:o.id,poison:i,poisonAlreadyScaled:true,power:e.stats.powerMelee'),
    ('{fx:Hu(t,e,kT(),400,.5),hit:Ba.FIREHIT}', '{fx:Hu(t,e,kT(),400,.5),hit:{...Ba.FIREHIT,element:"fire"}}'),
    ('{fx:Hu(t,e,[Xa("tex_icearrow")],400,.5),hit:{slow:1', '{fx:Hu(t,e,[Xa("tex_icearrow")],400,.5),hit:{element:"water",slow:1'),
    ('{fx:Ea("str_lightning",t,e,.55,0),hit:Ba.WINDHIT}', '{fx:Ea("str_lightning",t,e,.55,0),hit:{...Ba.WINDHIT,element:"wind"}}'),
    ('>=t.row*JT','>=(t.coffeePoints??t.row*JT)'),('>=o.row*JT','>=(o.coffeePoints??o.row*JT)'),
    ('>=(((o=Js[a])==null?void 0:o.maxRank)??0)','>=requiredTalentRank(t,Js[a])')]:
    assert shared.count(old)==1,old
    shared=shared.replace(old,new)
for old,new in [
    ('if(this.shot=a,!this.fire(e,a))return!1;for(const n of ha.cast)', 'if(this.shot=a,!this.fire(e,a))return!1;e.coffeeOnCast?.(this,a);for(const n of ha.cast)'),
    ('this.activeLeft=s.uptime*(1+n.duration),s.cdFromCast','this.activeLeft=s.uptime*(1+n.duration),o.coffeeOnCast?.(this,null),s.cdFromCast'),
    ('onPlayerHit(a,o){var l,d;if(this.timer>0)return;this.startCooldown(a);','onPlayerHit(a,o){var l,d;if(this.timer>0)return;this.startCooldown(a);a.coffeeOnCast?.(this,{e:o});'),
    ('mark:o.eff("mark")+ie(e,"detectMark"),markTime:Fd,src:"detecting"', 'mark:e.coffeeHit(o.id)?.mark??o.eff("mark")+ie(e,"detectMark"),markTime:e.coffeeHit(o.id)?.markTime??Fd,src:o.id'),
    ('{blind:.7,weaken:.5,weakenTime:.7}', '{blind:e.coffeeHit(o.id)?.blind??.7,weaken:e.coffeeHit(o.id)?.weaken??.5,weakenTime:e.coffeeHit(o.id)?.weakenTime??.7}'),
    ('{weaken:QC+ie(e,"divestWeak"),weakenTime:ZC+ie(e,"divestTime")}', '{weaken:e.coffeeHit(o.id)?.weaken??QC+ie(e,"divestWeak"),weakenTime:e.coffeeHit(o.id)?.weakenTime??ZC+ie(e,"divestTime")}'),
    ('u.stunUntil=Math.max(u.stunUntil,e.time+m),(i||l)', 'e.coffeeSleep(u,o.id,m),(i||l)'),
    ('l.stunUntil=Math.max(l.stunUntil,e.time+i*(l.def.boss?.5:1))','e.coffeeSleep(l,o.id,i*(l.def.boss?.5:1))'),
    ('deityMod(e){const a=this.skillDeity();','deityMod(e){const a=e.id.startsWith("coffee_deity_")&&rt[e.id]?.coffeeKind==="normal"?{item:e.id,vals:[1]}:this.skillDeity();'),
    ('const e=aT[t.id];if(e)return e;', 'const e=aT[rt[t.id]?.coffeeBase??t.id];if(e)return e;'),
    ('function dM(t){if(t.id.startsWith("atk_"))','function dM(t){if((rt[t.id]?.coffeeBase??t.id).startsWith("atk_"))'),
    ('s.mod(o,a.vals.length)','s.mod(o,coffeeDeityRanks(e.id,a.vals.length))'),
    ('return a&&a.item===e?a.vals.length:0','return a&&(a.item===e||rt[a.item]?.coffeeBase===e)?coffeeDeityRanks(a.item,a.vals.length):0'),
    ('deityTexts(e,a){return dM(e).map(o=>ga(o.text(a)))}','deityTexts(e,a){return dM(e).map(o=>ga(o.text(coffeeDeityRanks(e.id,a))))}')]:
    assert shared.count(old)==1,old
    shared=shared.replace(old,new)
shared='import {completePromotionTrees,requiredTalentRank} from"./coffee-talents.mjs";\n'+shared+'\ncompletePromotionTrees(Js,sc,rt);\n'
shared='import {deityRanks as coffeeDeityRanks} from"./coffee-rewards.mjs";\n'+shared
for signature,body in [
    ('function Rg(t){',"const libraryRule=coffeeGear[t];if(libraryRule?.name)return libraryRule.name;if(libraryRule?.template)t=libraryRule.template;"),
    ('function YX(t,e){',"t=coffeeGear[t]?.template??t;"),
    ('function qg(t){',"const libraryRule=coffeeCards[t];if(libraryRule?.name)return libraryRule.name;if(libraryRule?.template)t=libraryRule.template;"),
    ('function KY(t){',"const libraryRule=coffeeGear[t];if(libraryRule?.icon)return libraryRule.icon;if(libraryRule?.template)t=libraryRule.template;"),
    ('function $Y(t){',"const libraryRule=coffeeGear[t];if(libraryRule?.icon)return libraryRule.icon;if(libraryRule?.template)t=libraryRule.template;"),
    ('function YY(t){',"const libraryRule=coffeeCards[t];if(libraryRule?.icon)return libraryRule.icon;if(libraryRule?.template)t=libraryRule.template;"),
    ('function YJ(t){',"if(Array.isArray(t))return t.every(coffeeValidRoll);"),
    ('function B8(t){',"if(!Number.isInteger(t.value)&&Object.hasOwn(coffeeFactories,t.stat))return coffeePreciseBonus(coffeeFactories[t.stat](t.value));"),
    ('function WJ(t,e=1,a=0,o){',"const preset=coffeeGear[a]?.affixes?.[t];if(preset?.pool)return coffeeAffixes(preset);return coffeeSystemDraw(coffeeAffixCount(a,t),t,e,a,o)}function coffeeOriginalDraw(t,e,a,o){")]:
    assert shared.count(signature)==1,signature
    shared=shared.replace(signature,signature+body)
for old,new in [('_n(t.value*e*100,1)','coffeeRollText(t.value*e*100,1)'),
                ('_n(t.value*s*100,1)','coffeeRollText(t.value*s*100,1)')]:
    assert shared.count(old)==1,old
    shared=shared.replace(old,new)
# A previously cached manifest can lack a newly introduced sheet entirely.
manifest_fetch='fetch(`${Ys}manifest.json${a}`)'
assert shared.count(manifest_fetch)==1
shared=shared.replace(manifest_fetch,'fetch(`${Ys}manifest.json${a}`,{cache:"no-cache"})')
revive='()=>"Revives una vez por partida con toda la vida"'
assert shared.count(revive)==1
shared=shared.replace(revive,'n=>Math.round(n)===1?"Revives una vez por partida con toda la vida":"每局可滿血復活 "+Math.round(n)+" 次"')
affinity_cards,affinity_combat=(ROOT/'scripts/combat-affinities.js').read_text('utf8').split('function coffeeTargetMultiplier')
shared+='\n'+affinity_cards+'\ncoffeeInstallAffinityCards(Df);\n'+(ROOT/'scripts/item-library.js').read_text('utf8')
shared_path=client/'build/soul_linker-JI7_ZzFw.js'
if not shared_path.is_file() or shared_path.read_bytes()!=shared.encode('utf8'):
    shared_path.write_bytes(shared.encode('utf8'))
patch_once('if(e&&u.run&&(u.runStage??a)===a)return{ok:!0,sl:!!u.sl&&!!u.runKey,cap:u.cap??null,seed:u.seed??null};', 'if(e&&u.run&&(u.runStage??a)===a){coffeeRunSpawn={stage:a,ids:u.coffeeExtra??[],rewards:u.coffeeRewards};return{ok:!0,sl:!!u.sl&&!!u.runKey,cap:u.cap??null,seed:u.seed??null}}')
patch_once('run:p.run,runStage:a,cap:b??void 0','run:p.run,runStage:a,coffeeExtra:p.extraMonsters??[],coffeeRewards:p.rewardRules,cap:b??void 0')
patch_once('function ZV(a){return eW(pt[a])}', 'function ZV(a){return eW(coffeeSpawnScript(a))}')
patch_once('Qt=q.net,u=q.started}a=u.char', 'Qt=q.net,u=q.started}coffeeTowerRules(u.talents??h?.talents??{},u.rewardRules??h?.rewardRules??{});a=u.char')
patch_once('async function os(a){', 'async function os(a){coffeeLeaveTower();coffeeUseJob(st(a)?.job);')
patch_once('this.script=pt[i]', 'this.script=coffeeSpawnScript(i)')
patch_once('.filter(O=>Xe[O]&&!Xe[O].boss),this.waveRef=', '.filter(O=>Xe[O]&&(!Xe[O].boss||this.script.coffeeExtra?.includes(O))),this.waveRef=')
patch_once('n=t5(e).map(i=>It[i]).filter(i=>i&&(a.talents[i.id]??0)<i.maxRank)', 'n=t5(e).map(i=>It[i]).filter(i=>i&&(a.talents[i.id]??0)<requiredTalentRank(e,i))')
patch_once('n:e.row*xi,branch:', 'n:e.coffeePoints??e.row*xi,branch:')
patch_once('${d("Requiere {talent} al máximo ({n}/{max}).",{talent:ot(i.name),n:a.talents[i.id]??0,max:i.maxRank})}', '← ${ot(i.name)} (${a.talents[i.id]??0}/${requiredTalentRank(e,i)})')
patch_once('(a.talents[E.id]??0)>=E.maxRank?', '(a.talents[E.id]??0)>=requiredTalentRank(M,E)?')
patch_once('(IL(e.job,e.jobLevel,e.talents)||!RL(e.talents))&&(e.talents=PE(Object.entries(e.talents),e.job,e.jobLevel,e.spec))','(localRepairTalentBuild(e))')
# Position is separate from the tier that controls unlocking and existing builds.
tree_start=source.index('function FA(')
tree_end=source.index('const Iu=',tree_start)
tree_view=source[tree_start:tree_end]
tree_view=tree_view.replace('const n=e5(s),','const n=e5(s).filter(node=>!node.coffeeRemoved),')
tree_view=tree_view.replace('filter(E=>It[E])','filter(E=>It[E]&&!It[E].coffeeRemoved)')
for expr in ('M.row','M.col','E.row','E.col'):
    tree_view=tree_view.replace(expr,'('+expr[0]+'.coffeePosition?.'+expr[2:]+'??'+expr+')')
tree_view=tree_view.replace('m=HP(s)','m=Math.max(HP(s),...n.map(M=>(M.coffeePosition?.col??M.col)+1))')
source=source[:tree_start]+tree_view+source[tree_end:]
patch_once('this.app=e,this.loadout=n,this.classDef=t,this.events=o,this.stageId=i',
           'this.coffeeRewards=i===coffeeTrainingId?coffeeStartRewards("prontera",Rs,coffeeTraining.rewardSettings):coffeeStartRewards(i,Rs,coffeeRewardSettings(i)),this.app=e,this.loadout=n,this.classDef=t,this.events=o,this.stageId=i')
patch_once('addWeapon(e,t=!0){var o;', 'configureWeapon(w){coffeeTuneWeapon(w,this.coffeeRewards["skill."+w.id]);return w}addWeapon(e,t=!0){var o;')
patch_once('n.element=this.elementFor(e,n)','this.configureWeapon(n),n.element=this.elementFor(e,n)')
patch_once('this.looseColdBolt=we.coldbolt.create()', 'this.looseColdBolt=this.configureWeapon(we.coldbolt.create())')
patch_once('this.looseSiege.get(s)??we[s].create()', 'this.looseSiege.get(s)??this.configureWeapon(we[s].create())')
patch_once('r=we.coldbolt.create(r.id),l&&r.loadState(l)', 'r=this.configureWeapon(we.coldbolt.create(r.id)),l&&r.loadState(l)')
# An autocast keeps its own damage credit but resolves the element of the bolt.
patch_once('const u=this.hitElementMult(s.src,e.def.id)', 'const u=s.element?wS(s.element,e.def.id):this.hitElementMult(s.src,e.def.id)')
patch_once('(this.hitElem.get(t.src)??sy(t.src))==="water"', '(t.element??this.hitElem.get(t.src)??sy(t.src))==="water"')
# Flat poison and bleed DPS bypass the weapon hit formula. Venom Dust derives
# its DPS from that formula already. Percentage bleeds and burns use dealt HP.
patch_once('applyStatus(e,t){var n;if(e.dead)return;', 'independentDamageScale(src){return (this.weapons.find(w=>w.id===src)??this.looseSiege.get(src))?.independentDamageScale??1}applyStatus(e,t){var n;if(e.dead)return;const poison=t.poison&&!t.poisonAlreadyScaled?t.poison*this.independentDamageScale(t.src):t.poison;')
patch_once('t.poison){this.dotSeen=!0;const o=', 'poison){this.dotSeen=!0;const o=')
patch_once('i=t.poison*(1+(t.poisonMult??0))','i=poison*(1+(t.poisonMult??0))')
patch_once('s.bleedDps*this.damageMultiplier()', 's.bleedDps*this.independentDamageScale(s.src)*this.damageMultiplier()')
patch_once('n=Math.max(t.absorbed*tP,this.stats.maxHp*aP)', 'n=Math.max(t.absorbed*tP,this.stats.maxHp*aP)*this.independentDamageScale("endure")')
patch_once('g&&Sj(t,g,f)}const s=this.buffValue','const rule=this.coffeeRewards["skill."+m];g&&Sj(t,g,f*(rule?.passivePower??1));if(rule?.bonusDamage)t.damageMult+=rule.bonusDamage*f}const s=this.buffValue')
patch_once('const t=o=>this.focused.has(o.id)?W8:1;let s=ge()*e.reduce','const t=o=>(this.focused.has(o.id)?W8:1)*(this.coffeeRewards["skill."+o.id]?.weight??1);let s=ge()*e.reduce')
patch_once('return Math.round((30+25*t+1.5*t*t)*(1-this.stats.chestDiscount))','const p=this.coffeeRewards["chest.price"];return Math.round(((p?.base??30)+(p?.step??25)*t+(p?.quadratic??1.5)*t*t)*(1-this.stats.chestDiscount))')
patch_once('e.id==="potion")this.healPlayer(50)','e.id==="potion")this.healPlayer(this.coffeeRewards["chest.potion"]?.heal??50)')
source='import {startRewards as coffeeStartRewards,tuneWeapon as coffeeTuneWeapon} from"./coffee-rewards.mjs";\n'+source
source='import {applyTalents as coffeeApplyTalents,requiredTalentRank} from"./coffee-talents.mjs";\n'+source
patch_once('async function LV(){','async function LV(){try{await coffeeRefresh()}catch{}')
patch_once('i*=u,i*=this.petrifiedMult(e)', 'i*=u*coffeeTargetMultiplier(n,e.def.id),i*=this.petrifiedMult(e)')
patch_once('i=poison*(1+(t.poisonMult??0))', 'i=poison*coffeeTargetMultiplier(this.stats,e.def.id)*(1+(t.poisonMult??0))')
patch_once('s.bleedDps*this.independentDamageScale', 's.bleedDps*coffeeTargetMultiplier(n,e.def.id)*this.independentDamageScale')
patch_once('const g=Math.max(1,Math.round(e*this.stats.endureReflect))', 'const reflect=this.independentDamageScale("endure");if(reflect>0){const g=Math.max(1,Math.round(e*this.stats.endureReflect*reflect*coffeeTargetMultiplier(this.stats,t.def.id)))')
patch_once('t.hp<=0&&this.killEnemy(t)}if(this.hp<=0', 't.hp<=0&&this.killEnemy(t)}}if(this.hp<=0')
patch_once('hurtPlayer(e,t,s=!1){var h,m,f;', 'hurtPlayer(e,t,s=!1,element){var h,m,f;if(!s)e*=coffeeIncomingMultiplier(this.stats,t?.def?.id,element);')
patch_once('d("Cargando assets de Ragnarok… {p}%",{p:Math.round(u*100)})', 'd("Cargando…")+" "+Math.round(u*100)+"%"')
# Offline guests keep character names in the local character save. Account
# characters still use the authoritative name reservation endpoint.
patch_once('if(Mt())return;const t=se?null:e1(!0);if(!(!se&&!t))try{se?await et("POST","name",{char:a,name:e}):await et("POST","guest-name",{guest:t,char:a,name:e})}',
           'if(!se||Mt())return;try{await et("POST","name",{char:a,name:e})}')
patch_once('function Q4(a){if(se||Mt())return;const e=a.filter(s=>!s.dev).map(s=>({id:s.id,name:s.name})),t=e1(e.length>0);t&&et("POST","guest-names",{guest:t,chars:e}).catch(()=>{})}', '')
patch_once('$d().then(()=>Q4(js()))', '$d().then(()=>js())')
patch_once('}[a.code]??d("No se pudo conectar con el servidor.")',
           '}[({credentials:"wrong",nameTaken:"taken",rate:"slow"})[a.code]??a.code]??(a.status===403?S("No tienes permiso para esta acción.","You do not have permission for this action.","你沒有權限執行這項操作。","Você não tem permissão para esta ação.","この操作を行う権限がありません。"):d("No se pudo conectar con el servidor."))')
patch_once('const o=await WR()(JC()+e,{method:a,headers:n,body:t===void 0?void 0:JSON.stringify(t),keepalive:s}),i=await o.json().catch(()=>({}));',
           'const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),30000);let o,i;try{o=await WR()(JC()+e,{method:a,headers:n,body:t===void 0?void 0:JSON.stringify(t),keepalive:s,signal:controller.signal});try{i=await o.json()}catch(error){if(o.ok||controller.signal.aborted)throw error;i={}}}finally{clearTimeout(timeout)}')
patch_once('if(localOperationKey&&(o.ok||o.status<500))',
           'if(o.ok&&((a==="PUT"&&e==="save"&&!Number.isInteger(i?.rev))||(e==="op"&&t?.op==="refine"&&(!Number.isInteger(i?.rev)||!i.doc||typeof i.ok!=="boolean"))))throw new Error("Incomplete save receipt");if(localOperationKey&&(o.ok||o.status<500))')
patch_once('LV().catch(', 'jr.ink_snake=te("brute","ghost","small");jr.ink_serpent=te("brute","ghost","large");LV().catch(')
source+='\nfunction coffeeTargetMultiplier'+affinity_combat
patch_once('et("PUT","save",f,a&&g)','et("PUT","save",{...f,skillSeen:coffeeSeen(t.id)},a&&g)')
patch_once('for(const{id:s}of VE(this.classDef.id,this.loadout.learned))we[s].needsShield','for(const s of coffeeEligible(this))we[s].coffeeKind==="deity"||we[s].needsShield')
patch_once('strafeStorm(e,t){const s=this.weapons.find(n=>n.id==="double_strafe");',
           'strafeStorm(e,t){const s=this.weapons.find(n=>n.id==="double_strafe")??this.weapons.find(n=>we[n.id]?.coffeeBase==="double_strafe");')
patch_once('for(const O of n.starts){let A=', 'for(const O of n.starts){if(we[O.skill]?.coffeeKind==="deity")continue;let A=')
patch_once('return this.basicAttack&&Tj(this.basicAttack)&&e.push(this.basicAttack),e}', 'return this.basicAttack&&Tj(this.basicAttack)&&e.push(this.basicAttack),coffeeDeities(this,e)}')
patch_once('if(this.banished.has(t.id))continue;const s=t.rollUpgrade(this);','if(this.banished.has(t.id)||coffeeBlocksUpgrade(this,t.id))continue;const s=t.rollUpgrade(this);')
patch_once('if(this.banished.has(t))continue;const n=xk();','if(this.banished.has(t)||coffeeBlocksUpgrade(this,t))continue;const n=xk();')
patch_once('for(const s of[this.basicAttack,...this.slots]){const n=this.weapons.find', 'for(const s of[this.basicAttack,...this.slots]){if(we[s]?.coffeeKind==="deity")continue;const n=this.weapons.find')
patch_once('towerDeitySkills(){return this.weapons.filter(e=>e.id!==this.basicAttack&&fu(e.id)).map(e=>e.id)}','towerDeitySkills(){return coffeeDeities(this,this.weapons.filter(e=>e.id!==this.basicAttack&&fu(e.id)).map(e=>e.id))}')
patch_once('lines:D?so.deityTexts(D,j):[]','lines:we[N]?.coffeeDefinition?.description?[we[N].desc(1)]:D?so.deityTexts(D,j):[we[N].desc(1)]')
patch_once('runItemName(e,t){var s,n;', 'runItemName(e,t){var s,n;const d=we["coffee_deity_"+t];if((e==="deity"||e==="skill")&&d?.coffeeKind==="deity"&&d.coffeeDefinition.name)return d.name;')
patch_once('if((e==="deity"||e==="skill")&&!Rs[t]){const i=a.weapons.find','if((e==="deity"||e==="skill")&&!Rs[t]){const d=we["coffee_deity_"+t];if(d?.coffeeKind==="deity"&&d.coffeeDefinition.description)return[d.desc(1)];const i=a.weapons.find')
patch_once('function Li(a,e,t){var n;', 'function Li(a,e,t){var n;const d=we["coffee_deity_"+e];if((a==="deity"||a==="skill")&&d?.coffeeKind==="deity"&&d.coffeeDefinition.icon)return re.icons.get(d.icon);')
patch_once('setSkillDeity(e){this.runItems','setSkillDeity(e){e=coffeeActivateDeity(this,e);this.runItems')
patch_once('setTowerDeity(e){this.runItems','setTowerDeity(e){e=coffeeActivateDeity(this,e);this.runItems')
patch_once('const l=r.create();l.loadState(i),this.weapons.push(l)',
           'const l=this.configureWeapon(r.create());l.loadState(i),this.weapons.push(l)')
patch_once('slots.set(i,{...r,vals:[...r.vals]});this.recomputeStats()',
           'slots.set(i,{...r,vals:[...r.vals]});const divine=this.runItems.skillDeity()?.item;if(divine&&we["coffee_deity_"+divine]?.coffeeKind==="deity")coffeeActivateDeity(this,"coffee_deity_"+divine);this.recomputeStats()')
patch_once('modKey(e){return this.coldClone(e)?"coldbolt":e}', 'modKey(e){return this.coldClone(e)?"coldbolt":we[e]?.coffeeBase??e}')
# Apply operator overrides last, including motion resolved before damageEnemy.
# Collect per-rank effects only for the bound skill and the active class.
patch_once('k.learn&&n.push(k.learn),!!AE(k,c,u)', 'k.learn&&n.push(k.learn),(!we[k.learn]?.coffeeDefinition?.job||we[k.learn].coffeeDefinition.job===a.job)&&!!AE(k,c,u)')
patch_once('if(k.stat&&o.push(M=>k.stat(M,x))', 'if(k.coffeeGrowth)coffeeRankEffects(e,t,k,x);if(k.stat&&o.push(M=>k.stat(M,x))')
patch_once('return[s,...new Set([...n,...this.coldGroup(e)])]', 'return coffeeModifySkill(this,e,[s,...new Set([...n,...this.coldGroup(e)])]')
patch_once('},c)}chestCost(){','},c))}chestCost(){')
patch_once('(s.src==="mammonite"||s.zenyVuln)', '(coffeeEffects(this,s.src)?.hit?.zenyVuln??((we[s.src]?.coffeeBase??s.src)==="mammonite"||s.zenyVuln))')
patch_once('t.fromY!==void 0&&!s&&!e.stopped(this.time)', 't.fromY!==void 0&&!s&&(!e.stopped(this.time)||t.coffeeRankKnock||this.coffeeHit(t.src)?.knock>0)')
patch_once('g=(1+c.dmg)*l.damageMult','g=(1+c.dmg)*l.damageMult*(coffeeEffects(a,e)?.damage??1)')
patch_once('t.desc(r.level,u)}</div>', 'coffeeSkillDescription(a,r,t,u)}</div>')
patch_once('const v=rg(e,l,r.level);v&&m.push',
           'const v=coffeeEffects(a,e)?(r.finalCastTime(a)>0?Cl(r.finalCastTime(a))+" s":""):rg(e,l,r.level);v&&m.push')
patch_once('l.doubleChance>0&&r.type', '(l.doubleChance+c.double)>0&&r.type')
patch_once('Cl(l.doubleChance*100,1)','Cl(Math.min(1,l.doubleChance+c.double)*100,1)')
patch_once('const poison=t.poison&&!t.poisonAlreadyScaled?t.poison*this.independentDamageScale(t.src):t.poison;', 'const poison=t.poison&&!t.poisonAlreadyScaled?t.poison*this.independentDamageScale(t.src)*(coffeeEffects(this,t.src)?.damage??1):t.poison;')
patch_once('s.bleedDps*coffeeTargetMultiplier(n,e.def.id)', 's.bleedDps*(coffeeEffects(this,s.src)?.damage??1)*coffeeTargetMultiplier(n,e.def.id)')
patch_once('const reflect=this.independentDamageScale("endure")','const reflect=this.independentDamageScale("endure")*(coffeeEffects(this,"endure")?.damage??1)')
patch_once('configureWeapon(w){coffeeTuneWeapon', 'coffeeOnCast(w,aim){coffeeSkillCast(this,w,aim)}configureWeapon(w){coffeeTuneWeapon')
patch_once('const h=t<=0,m=s.src','if(!s.coffeeExtra&&!s.coffeeUtility)t*=coffeeEffects(this,s.src)?.damage??1;const h=t<=0,m=s.src')
patch_once('damageEnemy(e,t,s){var M,E,$;', 'damageEnemy(e,t,s){var M,E,$;s=coffeePrimaryHit(this,s);')
patch_once('coffeeOnCast(w,aim){','coffeeHit(id){return coffeeEffects(this,id)?.hit}coffeeSleep(e,id,seconds){const hit=this.coffeeHit(id);if(hit?.stunChance!=null&&ge()>=hit.stunChance)return;e.stunUntil=Math.max(e.stunUntil,this.time+(hit?.stun==null?seconds:hit.stun*(e.def.boss?.5:1)))}coffeeOnCast(w,aim){')
patch_once('s.freezeNova&&!s.part','s.freezeNova&&(!s.part||s.coffeePrimary)')
patch_once('s.soulSplit&&!s.part','s.soulSplit&&(!s.part||s.coffeePrimary)')
patch_once('function B_(a){','function B_(a){const rule=coffeeItemRule(false,a.itemId),original=coffeeBaseStats(a);if(!rule?.base)return original;for(const key of ["atk","matk","def"])if(rule.base[key]!=null)original[key]=rule.base[key];return original}function coffeeBaseStats(a){')
patch_once('for(const C of ns.hit)C(this,e,y,s);','if(y>0)coffeeImpact(this,e,t,s);for(const C of ns.hit)C(this,e,y,s);')
patch_once('this.passiveFx(e.id);this.pendingLevelUps--', 'this.passiveFx(e.id),coffeePassiveLearn(this,e.id);this.pendingLevelUps--')
patch_once('if(rule?.bonusDamage)t.damageMult', 'if(!g)coffeeCompanionStats(t,m,f*(we[m]?.coffeeDefinition?.passivePower??1)*(1+(this.loadout.mods[m]?.coffeeRanks?.passivePower??0)));if(rule?.bonusDamage)t.damageMult')
patch_once('g&&Sj(t,g,f*(rule?.passivePower??1))','g&&Sj(t,coffeePassive(this,m),f)')
patch_once('t.passive?DE(Ia(a.classDef),t.passive,0,V)','t.passive?DE(Ia(a.classDef),coffeePassive(a,e),0,V)')
patch_once('t.desc(V)}</div>${J?', 't.desc(a.passiveRank.get(e)??1)}</div>${J?')
patch_once('t.passive?DE(Ia(a.classDef),t.passive,s,s+(e.power??1))',
           't.passive?DE(Ia(a.classDef),(stats,p)=>coffeePassive(a,e.id,(a.passiveRank.get(e.id)??0)+(p>s?1:0))(stats,p),s,s+(e.power??1))')
source='import {clearSkillLibrary,applySkillLibrary,eligibleSkillIds,divineChoices,applyWeaponLevels,skillEditsText} from"./coffee-skill-library.mjs";\n'+source
source+='\n'+(ROOT/'scripts/game-skill-library.js').read_text('utf8').rstrip()+'\n'
source='import {coffeeTrialContext,coffeeSetItems,coffeeItemRule,coffeeDropGrade,coffeeDropCard,coffeeCreatureBonuses,coffeeRollText,coffeeAffixCount,coffeeCompleteGear} from"./soul_linker-JI7_ZzFw.js";\n'+source
patch_once('dropPickup(e,t,s,n,o=0,i=-1,r="",l=!1){','dropPickup(e,t,s,n,o=0,i=-1,r="",l=!1,restored=false){if(!restored&&e==="loot"){i=coffeeDropGrade(o,Math.max(0,i),Xe[r]?.boss==="mvp"?Fr:Xe[r]?.boss==="mini"?iy:0,this.t3Loot,false);if(i===null)return}if(!restored&&e==="card"){o=coffeeDropCard(o);if(o===null)return}')
# Keep each roll visible even when a tier or fixed bonus uses the same stat.
patch_once('const e=wn(Ri(a)).map(s=>`<li>${s}</li>`);for(const s of a.cards)',
    'const e=wn(Ri({...a,affixes:[]})).map(s=>`<li>${s}</li>`);for(const bonus of Vv(a.affixes))e.push(`<li class="bon-affix">✧ ${Tc(bonus.text(ed(a.refine)))}</li>`);for(const s of a.cards)')
patch_once('p:Math.round(M*100)})});for(const k of v.cards','p:coffeeRollText(M*100,1)})});for(const k of v.cards')
# A specific basic attack or a copied skill also receives its own affix.
patch_once('return[...s,...o.flatMap(l=>{var c,u;return((u=(c=this.loadout)',
    'return[...s,...((bn(e)||we[e]?.coffeeBase&&this.modKey(e)!==e)?this.loadout?.skillTalents?.[e]??[]:[]),...o.flatMap(l=>{var c,u;return((u=(c=this.loadout)')
patch_once('...n].reduce((m,f)=>{var y;const g=(y=this.loadout)',
    '...n,...((bn(e)||we[e]?.coffeeBase&&this.modKey(e)!==e)?[e]:[])].reduce((m,f)=>{var y;const g=(y=this.loadout)')
patch_once('v=n&&p?pk(s.quality):0','v=n&&p?coffeeAffixCount(s.id,s.quality):0')
patch_once('k=!n&&p&&s.unid?pk(s.quality):0','k=!n&&p&&s.unid?coffeeAffixCount(s.id,s.quality):0')
patch_once('s.tier=o,s.affixes=Sh(s.quality??0,o,s.itemId,i==null?void 0:i.job),t=!0',
           'Object.assign(s,coffeeCompleteGear(s,o,i?.job)),delete s.unid,t=!0')
patch_once('o=this.itemLevel(),i=this.itemTier(),r=this.serverLoot','o=this.itemLevel(),i=coffeeItemRule(false,e.ref)?.tier??this.itemTier(),r=this.serverLoot')
source+='\n'+(ROOT/'scripts/creature-library.js').read_text('utf8')
patch_once('spawnEnemy(e,t,s=!0,n,o=!1){','spawnEnemy(e,t,s=!0,n,o=!1){if(coffeeMonsterEdits[e]?.disabled)return null;')
# Keep the existing save key and egg identifier. Only the pet uses Ms008's
# composed eight-direction avatar, leaving the castle NPC unchanged.
patch_once('const $n=Object.fromEntries(Fo.map',
           'Ft("npc_princess",99008,void 0,[eg(3),ar(.01)],void 0,{secret:true,scale:.68,sprite:"pet_ms008",label:"Ms008"});const $n=Object.fromEntries(Fo.map')
patch_once('function Wo(a){','function Wo(a){if($n[a]?.sprite)return $n[a].sprite;if(coffeePetEdits[a]?.monster)return Xe[coffeePetEdits[a].monster]?.sprite??coffeePetEdits[a].monster;')
patch_once('function Aa(a){','function Aa(a){if(coffeePetEdits[a]?.name)return coffeePetEdits[a].name;if($n[a]?.label)return d($n[a].label);')
patch_once('return a.pet&&mg(a.pet)?a.pet:null','return a.pet&&!coffeePetEdits[a.pet]?.disabled&&mg(a.pet)?a.pet:null')
patch_once('return Fo.filter(e=>!e.secret||!!a.pets[e.id])','return Fo.filter(e=>(!coffeePetEdits[e.id]?.disabled||!!a.pets[e.id])&&(!e.secret||!!a.pets[e.id]))')
patch_once('const h=$n[e.def.id];h&&','const h=$n[e.def.id];h&&!coffeePetEdits[h.id]?.disabled&&')
patch_once('function eW(a){const e=new Set,t=new Set,s=(n,o)=>{','function eW(a){const e=new Set,t=new Set,s=(n,o)=>{if(typeof n==="string"&&coffeeMonsterEdits[n]?.template){s(Xe[n].sprite,0);return}')
# Missing STR animations can yield null. Keep them out of the update queue
# and display tree in both the browser client and the native simulation.
patch_once('addFx(e,t=!1){this.fx.push(e)', 'addFx(e,t=!1){if(e==null)return;this.fx.push(e)')
write_if_changed(main,source)
start=source.rindex('LV().catch(')
end=source.index(';export{',start)
native=(source[:start]+'Promise.resolve()'+source[end:]).replace('from"./','from"./client/build/')
native+='\n'+(ROOT/'scripts/native-api.js').read_text('utf8')
native=native.replace('this.world3d=new UE(this.map,document.getElementById("stage"))','this.world3d=new NativeWorld(this.map)')
native=native.replace('this.ambient=new _T(this.map),this.mapEffects=new yN(this.map)','this.ambient=new NativeWorld(this.map),this.mapEffects=new NativeWorld(this.map)')
native=native.replace('this.player=new fc(t,s)','this.player=new NativeAvatar(t,s)')
native+='\n'+(ROOT/'scripts/native-simulation-api.js').read_text('utf8')
write_if_changed(ROOT/'native-engine.mjs',native)
html=(ROOT/'reference/index.html').read_text('utf8')
html=re.sub(r'<link[^>]*href="https://fonts\.[^"]*"[^>]*>','',html)
html=html.replace('<title>','<meta name="local-build" content="7e733d390"><title>')
html=html.replace('</head>','<style>#coffee-bulletin{position:fixed;inset:0 0 auto;height:26px;overflow:hidden;pointer-events:none;background:#172636ed;color:white;font:15px/26px system-ui;z-index:2147483000}#coffee-bulletin span{display:inline-block;white-space:nowrap;padding-left:100%;animation:coffee-scroll 22s linear infinite}@keyframes coffee-scroll{to{transform:translateX(-100%)}}@media(prefers-reduced-motion:reduce){#coffee-bulletin span{animation:none;padding-left:1em}}</style></head>')
html=html.replace('</head>','<link rel="stylesheet" href="./training.css"></head>')
html=html.replace('</body>','<aside id="coffee-bulletin" aria-live="polite" hidden><span></span></aside></body>')
write_if_changed(client/'index.html',html)
write_if_changed(client/'status.json','{"state":"ok"}')
write_if_changed(client/'sw.js',"self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));")

# Old releases shipped a second prototype under public/. Remove only known
# release files whose contents still match. Custom files and links are kept.
empty_candidates=set()
retired=(ROOT/'scripts/obsolete-files.sha256').read_text('utf8').splitlines()
for line in retired:
    expected,mode,name=line.split(' ',2)
    path=ROOT/name
    if not path.is_file() or path.resolve()!=path or ROOT not in path.parents:continue
    data=path.read_bytes()
    if mode=='T':data=data.replace(b'\r\n',b'\n')
    if hashlib.sha256(data).hexdigest()!=expected:continue
    try:path.unlink()
    except PermissionError:
        print('Could not remove obsolete file:',name)
        continue
    for parent in path.parents:
        if parent in (ROOT,ROOT/'scripts'):break
        empty_candidates.add(parent)
for folder in sorted(empty_candidates,key=lambda p:len(p.parts),reverse=True):
    with suppress(OSError):folder.rmdir()
print('Prepared Coffee 1.0 game client and server rules')
