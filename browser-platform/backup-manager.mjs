// Standalone local document utility. Does not load the game or its assets.
import {createLocalApi,backupRoster,validateBackup} from './local-api.mjs';
const $=id=>document.getElementById(id);
let api;
try{api=await createLocalApi({promotionRecovery:true});}
catch(error){$('sign-in').disabled=true;$('status').textContent='無法開啟本機資料庫。請確認瀏覽器允許 IndexedDB。';throw error;}
const maxBytes=64*1024*1024;
let token=null,current=null,previous=null,selected=null,pending=[],busy=false,selectionVersion=0;
const controls=['sign-in','refresh','export-current','export-previous','backup-file','confirm','restore','sign-out','pending-run','confirm-cancel','cancel-run'];
// Standalone recovery also works without the game bundle. Labels from admin/talents.json.
const jobs={
  swordsman:'劍士',mage:'魔法師',archer:'弓箭手',acolyte:'服事',thief:'盜賊',
  merchant:'商人',taekwon:'跆拳少年',ninja:'忍者',gunslinger:'神槍手',
  knight:'騎士',crusader:'十字軍',wizard:'巫師',sage:'賢者',hunter:'獵人',bard:'吟遊詩人',
  priest:'祭司',monk:'武僧',assassin:'刺客',rogue:'流氓',blacksmith:'鐵匠',
  alchemist:'鍊金術師',star_gladiator:'拳聖',soul_linker:'悟靈士'
};
const jobName=id=>Object.hasOwn(jobs,id)?jobs[id]:id;
let promotion=null;
const panel=document.createElement('section');
panel.hidden=true;
panel.innerHTML=`<h2>撤銷上次城堡轉職</h2>
<p id="promotion-review" style="overflow-wrap:anywhere"></p>
<p>撤銷會還原轉職前的整份存檔，移除該場獎勵並允許重新挑戰。系統會以目前存檔取代「上次還原前的存檔」。如需保留舊備份，請先匯出。</p>
<label><input type="checkbox" id="confirm-promotion"> 我確認要撤銷這次轉職與該場獎勵。</label>
<button id="undo-promotion" type="button" disabled>撤銷轉職</button>`;
$('export-previous').closest('section').after(panel);
const approve=$('confirm-promotion'),undo=$('undo-promotion');
function clearPromotion(){
  promotion=null;panel.hidden=true;approve.checked=false;
  $('promotion-review').textContent='';
}
function status(message){$('status').textContent=message;}
function render(){
  $('login').hidden=!!token;$('manager').hidden=!token;
  $('revision').textContent=current?'目前版本：'+current.sourceRev+'；資料項目：'+Object.keys(current.doc).length:'尚未載入存檔。';
  for(const id of controls)$(id).disabled=busy;
  approve.disabled=busy||!promotion||pending.length>0;
  undo.disabled=approve.disabled||!approve.checked;
  $('export-current').disabled=busy||!current;
  $('export-previous').disabled=busy||!previous;
  $('confirm').disabled=busy||!current||!selected;
  $('restore').disabled=$('confirm').disabled||!$('confirm').checked;
  $('pending-run').disabled=busy||pending.length===0;
  const chosen=pending.some(run=>run.key===$('pending-run').value);
  $('confirm-cancel').disabled=busy||!chosen;
  $('cancel-run').disabled=busy||!chosen||!$('confirm-cancel').checked;
}
// Compare stable IDs, never display names or slot positions. This is a
// preview only. The original strings, including unknown fields, are imported.
const review=document.createElement('p');
review.id='progress-review';
review.setAttribute('role','status');
review.style.whiteSpace='pre-line';
review.style.overflowWrap='anywhere';
$('selected-file').after(review);
// Compare item instances, not their position or catalog number. Unknown
// layouts must not prevent the user from exporting or restoring a backup.
function inventoryById(items){
  if(!Array.isArray(items))return null;
  const index=new Map();
  for(const item of items){
    if(typeof item?.uid!=='string'||!item.uid||index.has(item.uid))return null;
    index.set(item.uid,item);
  }
  return index;
}
// Preserve slot order and repeated cards. Native affixes are flat records.
// Compare their fields regardless of JSON key order without sorting the save.
function gearDetailKey(item,field){
  const values=item[field]??[];
  if(!Array.isArray(values))return null;
  if(field!=='affixes'){
    if(values.some(v=>v!==null&&typeof v!=='string'&&!Number.isSafeInteger(v)))return null;
    return JSON.stringify(values);
  }
  const rows=[];
  for(const row of values){
    if(!row||typeof row!=='object'||Array.isArray(row)||
       Object.values(row).some(v=>v!==null&&typeof v==='object'))return null;
    rows.push(Object.keys(row).sort().map(key=>[key,row[key]]));
  }
  return JSON.stringify(rows);
}
// Use the full native jewel key for comparison, including quality and
// skill utility. Unknown formats still count but never echo arbitrary keys.
function jewelLabel(id){
  if(id.length>48||!/^(?:[gob]\.[A-Za-z]+|r\.[\w-]+|y\.[\w-]+\.[\w-]+)\.[0-4]$/.test(id))return '';
  const [color,stat]=id.split('.');
  const names={'g.str':'力量','g.agi':'敏捷','g.vit':'體力','g.int':'智力','g.dex':'靈巧','g.luk':'幸運',
    'o.crit':'暴擊','o.cd':'冷卻','o.area':'範圍','o.critDmg':'暴擊傷害','b.hp':'生命','b.regen':'生命恢復','b.dr':'減傷'};
  const name=names[color+'.'+stat];
  const quality=['普通','優良','稀有','史詩','傳說'][id.slice(-1)];
  return name?quality+name:'#'+id;
}
// Loose cards, jewels and materials are account stacks, independent of equipment.
// A gain in one stack must never hide a loss in another. Bound the preview
// even for large imports and only display bounded catalog labels.
function reviewStacks(lines,label,before={},after={},describe=id=>/^[0-9]{1,12}$/.test(id)?'#'+id:''){
  const valid=bag=>bag&&typeof bag==='object'&&!Array.isArray(bag)&&
    Object.keys(bag).every(id=>Number.isSafeInteger(bag[id])&&bag[id]>=0);
  if(!valid(before)||!valid(after)){
    lines.push('無法完整比對'+label+'，請先匯出目前存檔。');
    return;
  }
  let losses=0;
  const examples=[];
  for(const id of Object.keys(before)){
    const next=Object.hasOwn(after,id)?after[id]:0;
    if(next>=before[id])continue;
    losses++;
    if(examples.length<3){
      const name=describe(id);
      if(name)examples.push(name+' '+before[id]+' → '+next);
    }
  }
  if(!losses)return;
  const detail=examples.length?'（'+examples.join('、')+(losses>examples.length?'…':'')+'）':'';
  lines.push(label+'減少：'+losses+' 種'+detail+'。');
}
function reviewAccount(lines){
  if(!Object.hasOwn(current.doc,'account.v1'))return;
  if(!Object.hasOwn(selected.doc,'account.v1')){
    lines.push('注意：備份缺少目前的帳號資料，倉庫與貨幣可能遺失。');
    return;
  }
  let before,after;
  try{
    before=JSON.parse(current.doc['account.v1']);
    after=JSON.parse(selected.doc['account.v1']);
  }catch{
    lines.push('無法比對帳號資料，請先匯出目前存檔。');
    return;
  }
  if(Number.isSafeInteger(before?.kafra)&&before.kafra>0){
    if(!Number.isSafeInteger(after.kafra))lines.push('無法比對備份中的卡普拉點數。');
    else if(after.kafra<before.kafra)lines.push('卡普拉點數 '+before.kafra+' → '+after.kafra+'。');
  }
  reviewStacks(lines,'倉庫卡片',before?.cards,after.cards);
  reviewStacks(lines,'倉庫材料',before?.materials,after.materials);
  reviewStacks(lines,'倉庫寶石',before?.jewels,after.jewels,jewelLabel);
  if(!before?.inventory?.length)return;
  if(!Object.hasOwn(after,'inventory')){
    lines.push('注意：備份缺少物品清單。');
    return;
  }
  const old=inventoryById(before.inventory),next=inventoryById(after.inventory);
  if(!old||!next){
    lines.push('無法比對物品識別碼，請先匯出目前存檔。');
    return;
  }
  const details=[['cards','插卡'],['jewels','寶石'],['affixes','附加屬性']];
  const counts=new Map();
  const ranks=[['refine','精煉等級降低'],['quality','裝備品質降低'],['tier','裝備階級降低'],['ilvl','物品等級降低']];
  let missing=0,unknownRank=false,unknown=false;
  for(const [uid,item] of old){
    const other=next.get(uid);
    if(!other||other.itemId!==item.itemId){missing++;continue;}
    for(const [field,label] of ranks){
      if(!Object.hasOwn(item,field))continue;
      // Legacy gear may omit zero refinement. Don't infer any other rank.
      const a=item[field],b=field==='refine'&&!Object.hasOwn(other,field)?0:other[field];
      if(!Number.isSafeInteger(a)||a<0||!Number.isSafeInteger(b)||b<0)unknownRank=true;
      else if(a>b)counts.set(label,(counts.get(label)??0)+1);
    }
    for(const [field,label] of details){
      if(item[field]==null&&other[field]==null)continue;
      const a=gearDetailKey(item,field),b=gearDetailKey(other,field);
      if(a===null||b===null)unknown=true;
      else if(a!==b)counts.set(label,(counts.get(label)??0)+1);
    }
  }
  if(missing)lines.push('備份缺少目前的 '+missing+' 件物品。');
  for(const [,label] of ranks){
    if(counts.has(label))lines.push(label+'：'+counts.get(label)+' 件。');
  }
  if(unknownRank)lines.push('無法完整比對裝備成長，請先匯出目前存檔。');
  for(const [,label] of details){
    if(counts.has(label))lines.push(label+'不同：'+counts.get(label)+' 件。');
  }
  if(unknown)lines.push('無法完整比對插卡、寶石或附加屬性，請先匯出目前存檔。');
}
// Same totals can hide a lost talent node or a lower count for one monster.
function countDecreases(before={},after={}){
  for(const tree of [before,after]){
    if(!tree||typeof tree!=='object'||Array.isArray(tree)||
       Object.values(tree).some(rank=>!Number.isSafeInteger(rank)||rank<0))return null;
  }
  let lost=0;
  for(const [id,rank] of Object.entries(before)){
    if(rank>(Object.hasOwn(after,id)?after[id]:0))lost++;
  }
  return lost;
}
// A replacement can have the same count while losing a specific unlock.
// Older characters may omit empty histories. Never rewrite either document.
function missingVictories(before=[],after=[]){
  for(const ids of [before,after]){
    if(!Array.isArray(ids)||ids.some(id=>typeof id!=='string'||!id.trim()))return null;
  }
  const kept=new Set(after);
  let missing=0;
  for(const id of new Set(before))if(!kept.has(id))missing++;
  return missing;
}
// Achievements include retired characters. Never reconstruct them from
// today's roster or infer that an absent legacy history is empty.
function reviewAchievements(lines){
  const key='achievements.v1';
  if(!Object.hasOwn(current.doc,key))return;
  if(!Object.hasOwn(selected.doc,key)){
    lines.push('注意：備份缺少帳號成就資料，可能遺失歷代角色的戰績。');
    return;
  }
  const warning='無法完整比對帳號成就，請先匯出目前存檔。';
  let before,after;
  try{
    before=JSON.parse(current.doc[key]);
    after=JSON.parse(selected.doc[key]);
  }catch{
    lines.push(warning);
    return;
  }
  if([before,after].some(v=>!v||typeof v!=='object'||Array.isArray(v))){
    lines.push(warning);
    return;
  }
  const drops=[];
  let uncertain=false;
  for(const [field,label] of [['runs','出戰次數'],['wins','勝場'],['totalKills','總擊殺數'],
                             ['maxLevel','最高角色等級'],['maxJobLevel','最高職業等級']]){
    if(!Object.hasOwn(before,field))continue;
    const a=before[field],b=after[field];
    if(!Number.isSafeInteger(a)||a<0||!Number.isSafeInteger(b)||b<0)uncertain=true;
    else if(a>b)drops.push(label+' '+a+' → '+b);
  }
  if(drops.length)lines.push('帳號成就降低：'+drops.join('、')+'。');
  for(const [field,label] of [['jobs','職業'],['promotions','轉職'],['stages','通關']]){
    const lost=missingVictories(before[field],after[field]);
    if(lost===null)uncertain=true;
    else if(lost)lines.push('帳號成就缺少'+label+'紀錄：'+lost+' 項。');
  }
  const kills=countDecreases(before.kills,after.kills);
  if(kills===null)uncertain=true;
  else if(kills)lines.push('帳號成就中有 '+kills+' 種魔物的擊殺數降低或缺少紀錄。');
  if(uncertain)lines.push(warning);
}
// Pets are shared across characters. A new pet cannot replace the
// intimacy or accessory of another species, even at the same total count.
function petCollection(doc){
  if(!Object.hasOwn(doc,'pets.v1'))return {};
  let pets;
  try{pets=JSON.parse(doc['pets.v1'])?.pets;}catch{return null;}
  const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
  if(!record(pets))return null;
  for(const pet of Object.values(pets)){
    if(!record(pet)||!Number.isSafeInteger(pet.intimacy)||pet.intimacy<0||pet.intimacy>1000||
       (Object.hasOwn(pet,'acc')&&typeof pet.acc!=='boolean'))return null;
  }
  return pets;
}
function reviewPets(lines){
  const before=petCollection(current.doc),after=petCollection(selected.doc);
  if(!before||!after){
    lines.push('無法完整比對寵物，請先匯出目前存檔。');
    return;
  }
  let missing=0,lower=0,accessories=0;
  for(const [id,pet] of Object.entries(before)){
    if(!Object.hasOwn(after,id)){missing++;continue;}
    if(after[id].intimacy<pet.intimacy)lower++;
    if(pet.acc&&!after[id].acc)accessories++;
  }
  if(missing)lines.push('缺少寵物：'+missing+' 隻。');
  if(lower)lines.push('親密度降低：'+lower+' 隻。');
  if(accessories)lines.push('失去寵物飾品：'+accessories+' 隻。');
}
// Native settlement tracks these per character even when account totals
// are unchanged. Both time fields are whole seconds, higher is better.
function reviewRecord(before,after,label,{drops,uncertain}){
  if(before===undefined)return;
  const valid=v=>v&&typeof v==='object'&&!Array.isArray(v);
  if(!valid(before)||!valid(after)){
    uncertain.push(label);
    return;
  }
  const changes=[];
  let incomplete=false;
  for(const [key,title] of [['runs','出戰次數'],['wins','勝場'],['totalKills','總擊殺數'],
    ['bestLevel','單場最高等級'],['bestKills','單場最高擊殺數'],
    ['bestTime','最長生存秒數'],['totalTime','累計戰鬥秒數']]){
    if(!Object.hasOwn(before,key))continue;
    const a=before[key],b=after[key];
    if(!Number.isSafeInteger(a)||a<0||!Number.isSafeInteger(b)||b<0)incomplete=true;
    else if(a>b)changes.push(title+' '+a+' → '+b);
  }
  if(changes.length)drops.push(label+'（'+changes.join('、')+'）');
  if(incomplete)uncertain.push(label);
}
// Experience is relative to the current level. Job XP also restarts
// on promotion. Do not infer a zero from a missing or opaque field.
function reviewGrowth(c,next,label,{lower,xp,uncertain}){
  let unknown=false;
  for(const [level,points,title] of [['level','exp','角色'],['jobLevel','jobExp','職業']]){
    if(c[level]===undefined&&c[points]===undefined)continue;
    if(![c[level],next[level]].every(n=>Number.isSafeInteger(n)&&n>=1)){
      unknown=true;
      continue;
    }
    if(next[level]<c[level])lower.push(label+'（'+title+'等級 '+c[level]+' → '+next[level]+'）');
    if(next[level]!==c[level]||c[points]===undefined)continue;
    if(points==='jobExp'&&(c.job!==next.job||c.promotion!==next.promotion))continue;
    if(![c[points],next[points]].every(n=>Number.isSafeInteger(n)&&n>=0))unknown=true;
    else if(next[points]<c[points])xp.push(label+'（'+title+'經驗值 '+c[points]+' → '+next[points]+'）');
  }
  if(unknown)uncertain.push(label);
}
// Compare allocated base attributes independently. A higher total or
// changed gear says nothing about which parts of a build will survive.
const attributes={str:'力量 STR',agi:'敏捷 AGI',vit:'體質 VIT',int:'智力 INT',dex:'靈巧 DEX',luk:'幸運 LUK'};
function reviewStats(c,next,label,{drops,uncertain}){
  if(c.stats===undefined&&next.stats===undefined)return;
  const valid=value=>Number.isSafeInteger(value)&&value>=1;
  const changes=[];
  let unknown=false;
  for(const [key,name] of Object.entries(attributes)){
    const before=c.stats?.[key],after=next.stats?.[key];
    if(!valid(before)||!valid(after)){unknown=true;continue;}
    if(after<before)changes.push(name+' '+before+' → '+after);
  }
  if(changes.length)drops.push(label+'（'+changes.join('、')+'）');
  if(unknown)uncertain.push(label);
}
// Compare saved choices, never renderer fallbacks. Legacy hair 0 is a
// real stored value. Ignore future fields without rewriting the document.
function reviewLook(before,after,label,{changed,uncertain}){
  if(before===undefined&&after===undefined)return;
  const fields=[['gender','性別'],['hair','髮型'],['hairColor','髮色'],['cloth','服裝染色']];
  const valid=(key,value)=>key==='gender'?['m','f'].includes(value):
    Number.isSafeInteger(value)&&value>=0;
  const differences=[];
  let incomplete=false;
  for(const [key,title] of fields){
    if(!valid(key,before?.[key])||!valid(key,after?.[key]))incomplete=true;
    else if(before[key]!==after[key])differences.push(title);
  }
  if(differences.length)changed.push(label+'（'+differences.join('、')+'）');
  if(incomplete)uncertain.push(label);
}
function reviewProgress(){
  review.textContent='';
  if(!selected||!current)return;
  const incoming=backupRoster(selected.doc);
  const lines=[];
  reviewAccount(lines);
  reviewAchievements(lines);
  reviewPets(lines);
  let existing;
  try{existing=backupRoster(current.doc);}
  catch{lines.push('目前角色清單無法讀取，請先匯出存檔再還原。');}
  if(existing){
    lines.push('角色數量：目前 '+existing.size+' 人，備份 '+incoming.size+' 人。');
    const missing=[],changed=[],gear=[];
    const looks={changed:[],uncertain:[]};
    const records={drops:[],uncertain:[]};
    const stats={drops:[],uncertain:[]};
    const growth={lower:[],xp:[],uncertain:[]};
    const specs=[],losses=[],unknown=[];
    const clears=[],bosses=[],unknownHistory=[];
    for(const [id,c] of existing){
      const next=incoming.get(id);
      const label=typeof c.name==='string'&&c.name?c.name:id;
      if(!next){missing.push(label);continue;}
      reviewRecord(c.record,next.record,label,records);
      reviewGrowth(c,next,label,growth);
      reviewStats(c,next,label,stats);
      reviewLook(c.look,next.look,label,looks);
      const slots=new Set([...Object.keys(c.equipped??{}),...Object.keys(next.equipped??{})]);
      for(const slot of slots){
        if((c.equipped?.[slot]??null)!==(next.equipped?.[slot]??null)){
          gear.push(label);break;
        }
      }
      if((c.spec??null)!==(next.spec??null))specs.push(label);
      const lost=countDecreases(c.talents,next.talents);
      if(lost===null)unknown.push(label);
      else if(lost)losses.push(label+'（'+lost+' 項）');
      const stages=missingVictories(c.stagesCleared,next.stagesCleared);
      const mvps=missingVictories(c.mvpsDefeated,next.mvpsDefeated);
      if(stages===null||mvps===null)unknownHistory.push(label);
      if(stages)clears.push(label+'（'+stages+' 關）');
      if(mvps)bosses.push(label+'（'+mvps+' 種）');
      if(c.job!==next.job||c.promotion!==next.promotion)changed.push(label);
    }
    if(missing.length)lines.push('還原後將移除：'+missing.join('、')+'。');
    if(growth.lower.length)lines.push('等級降低：'+growth.lower.join('、')+'。');
    if(growth.xp.length)lines.push('同級經驗值降低：'+growth.xp.join('、')+'。');
    if(growth.uncertain.length)lines.push('無法完整比對等級或經驗值：'+growth.uncertain.join('、')+'。請先匯出目前存檔。');
    if(records.drops.length)lines.push('角色戰績降低：'+records.drops.join('、')+'。');
    if(records.uncertain.length)lines.push('無法完整比對角色戰績：'+records.uncertain.join('、')+'。請先匯出目前存檔。');
    if(stats.drops.length)lines.push('基本素質降低：'+stats.drops.join('、')+'。');
    if(stats.uncertain.length)lines.push('無法完整比對基本素質：'+stats.uncertain.join('、')+'。請先匯出目前存檔。');
    if(looks.changed.length)lines.push('角色外觀不同：'+looks.changed.join('、')+'。');
    if(looks.uncertain.length)lines.push('無法完整比對角色外觀：'+looks.uncertain.join('、')+'。請先匯出目前存檔。');
    if(gear.length)lines.push('穿戴配置不同：'+gear.join('、')+'。');
    if(specs.length)lines.push('專精不同：'+specs.join('、')+'。');
    if(losses.length)lines.push('天賦降低或移除：'+losses.join('、')+'。');
    if(unknown.length)lines.push('無法完整比對天賦：'+unknown.join('、')+'。請先匯出目前存檔。');
    if(clears.length)lines.push('缺少通關紀錄：'+clears.join('、')+'。');
    if(bosses.length)lines.push('缺少 MVP 擊敗紀錄：'+bosses.join('、')+'。');
    if(unknownHistory.length)lines.push('無法完整比對通關或 MVP 紀錄：'+unknownHistory.join('、')+'。請先匯出目前存檔。');
    if(changed.length)lines.push('職業或轉職狀態不同：'+changed.join('、')+'。');
  }
  lines.push('還原會取代整份存檔，不會合併角色或道具。');
  review.textContent=lines.join('\n');
}
function clearSelection(){
  selectionVersion++;selected=null;reviewProgress();$('backup-file').value='';$('confirm').checked=false;
  $('selected-file').textContent='尚未選擇檔案。';
}
const warning=document.createElement('span');
warning.id='restore-warning';
$('confirm').parentElement.append(warning);
function setPending(items){
  $('confirm').checked=false;
  warning.textContent=items.length?' 還原也會取消以下 '+items.length+' 筆未完成流程：'+items.map(r=>r.key).join('、')+'。':'';
  pending=items;
  const placeholder=document.createElement('option');
  placeholder.value='';placeholder.textContent=items.length?'請選擇流程':'無待處理流程';
  $('pending-run').replaceChildren(placeholder);
  for(const run of items){
    const option=document.createElement('option');
    option.value=run.key;option.textContent=run.key;
    $('pending-run').append(option);
  }
  $('pending-summary').textContent='待處理流程：'+items.length+' 筆。';
  $('confirm-cancel').checked=false;
}
function reset(){
  clearPromotion();token=null;current=null;previous=null;clearSelection();setPending([]);render();
}
async function request(action,method='GET',body){
  const headers={'content-type':'application/json'};
  if(token)headers['x-session']=token;
  // Request is handled in memory, not sent over the network.
  const response=await api.handle(new Request(new URL('../api/'+action,location.href),{
    method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})
  }),action);
  const result=await response.json();
  if(!response.ok){
    if(response.status===401&&token)reset();
    const error=new Error(result.error??'unknown');error.status=response.status;throw error;
  }
  return result;
}
async function refresh(){
  clearPromotion();
  const next=await request('local-backup');
  if(current?.sourceRev!==next.sourceRev)$('confirm').checked=false;
  current=next;reviewProgress();
  try{previous=await request('local-backup-previous');}
  catch(error){if(error.status===404)previous=null;else throw error;}
  setPending((await request('local-runs')).pending);
  let slot;
  try{slot=await request('local-promotion-backup');}
  catch(error){if(error.status===404||error.status===501)return;throw error;}
  // Never offer an old promotion as a generic whole-document restore.
  if(slot.backup?.sourceRev+1!==current.sourceRev)return;
  try{
    const before=backupRoster(validateBackup(slot.backup)),after=backupRoster(current.doc);
    const changes=[...after].filter(([id,c])=>before.has(id)&&before.get(id).job!==c.job);
    if(changes.length!==1||before.size!==after.size||[...before.keys()].some(id=>!after.has(id)))return;
    const [[id,c]]=changes;
    $('promotion-review').textContent=(c.name||id)+'（'+jobName(c.job)+' → '+jobName(before.get(id).job)+'），回到版本 '+slot.backup.sourceRev+' 的進度。'+
      (pending.length?'仍有未完成流程，暫時無法撤銷。':'');
    promotion=slot;panel.hidden=false;
  }catch{clearPromotion()} // A malformed slot must not prevent normal export.
}
function explain(error){
  if(error.status===401)return '帳號、密碼不正確，或登入已失效。';
  if(error.message==='pendingChanged')return '未完成流程已變更，未還原存檔。請重新讀取後再確認。';
  if(error.message==='runAlreadyCompleted')return '此流程已完成，不能取消。請重新讀取。';
  if(error.status===409)return '存檔版本已變更。請重新讀取，確認後再還原。';
  if(error.status===400)return '備份格式不正確，或尚未確認還原。';
  return '操作失敗，未確認完成。請重新讀取存檔。';
}
async function run(work){
  if(busy)return;
  busy=true;render();
  try{await work();}catch(error){
    if(error.status===409){$('confirm').checked=false;clearPromotion();}
    status(explain(error));
  }
  finally{busy=false;render();}
}
$('login').addEventListener('submit',event=>{
  event.preventDefault();
  const name=$('name').value,password=$('password').value;
  $('password').value='';
  void run(async()=>{
    const result=await request('login','POST',{name,password});
    token=result.token;
    await refresh();
    status('已登入本機帳號。');
  });
});
$('refresh').addEventListener('click',()=>void run(async()=>{
  await refresh();$('confirm').checked=false;status('已重新讀取存檔。');
}));
function download(snapshot,label){
  const blob=new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download='local-save-'+label+'-r'+snapshot.sourceRev+'.json';
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
  status('已開始下載備份。');
}
$('export-current').addEventListener('click',()=>void run(async()=>{
  await refresh();download(current,'current');
}));
$('export-previous').addEventListener('click',()=>void run(async()=>{
  await refresh();if(previous)download(previous,'previous');else status('沒有上一份備份。');
}));
$('backup-file').addEventListener('change',async()=>{
  const file=$('backup-file').files[0],version=++selectionVersion;
  selected=null;reviewProgress();$('confirm').checked=false;render();
  if(!file){$('selected-file').textContent='尚未選擇檔案。';return;}
  try{
    if(file.size>maxBytes)throw Error('size');
    const value=JSON.parse(await file.text());
    if(version!==selectionVersion)return;
    validateBackup(value);
    selected=value;reviewProgress();
    $('selected-file').textContent='備份版本：'+value.sourceRev+'；資料項目：'+Object.keys(value.doc).length;
    status('備份已讀取，尚未還原。');
  }catch{
    if(version!==selectionVersion)return;
    selected=null;reviewProgress();
    $('selected-file').textContent='無法讀取此備份。';
    status('請選擇有效的 JSON 備份（最多 64 MiB）。');
  }
  render();
});
$('confirm').addEventListener('change',render);
$('restore').addEventListener('click',()=>void run(async()=>{
  if(!current||!selected||!$('confirm').checked)return;
  const result=await request('local-backup','POST',{
    rev:current.sourceRev,wid:'restore-'+crypto.randomUUID(),confirmReplace:true,backup:selected,
    pendingIds:pending.map(run=>run.id)
  });
  clearSelection();
  await refresh();
  status('還原成功。新版本：'+result.rev+'。');
}));
approve.addEventListener('change',render);
undo.addEventListener('click',()=>void run(async()=>{
  if(!promotion||!approve.checked||pending.length)return;
  approve.checked=false;
  const result=await request('local-promotion-backup','POST',{
    run:promotion.run,backup:promotion.backup,rev:current.sourceRev,
    wid:'undo-'+crypto.randomUUID(),confirmReplace:true
  });
  clearSelection();
  await refresh();
  status('已撤銷轉職並保留撤銷前的存檔。新版本：'+result.rev+'。');
}));
$('pending-run').addEventListener('change',()=>{$('confirm-cancel').checked=false;render();});
$('confirm-cancel').addEventListener('change',render);
$('cancel-run').addEventListener('click',()=>void run(async()=>{
  const key=$('pending-run').value;
  if(!pending.some(entry=>entry.key===key)||!$('confirm-cancel').checked)return;
  const result=await request('local-run-cancel','POST',{key,confirmCancel:true});
  await refresh();
  status('未完成流程已取消。存檔版本：'+result.rev+'。');
}));
$('sign-out').addEventListener('click',()=>void run(async()=>{
  await request('logout','POST',{});reset();status('已登出。');
}));
window.addEventListener('pagehide',event=>{if(!event.persisted)api.close();});
render();
