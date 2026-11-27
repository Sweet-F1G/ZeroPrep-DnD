import {randomUUID,createHash} from 'node:crypto';
import {extractTerms,scoreTextMatch,normalizeText,queryMemoryGraph} from './memory-graph.mjs';
const kinds=['fact','promise','quest','npc','place','rumor'];
export function memoryRecord(input,sourceId){
 const kind=input.kind||'fact';if(!kinds.includes(kind))throw Error('Неизвестный тип записи памяти');
 const text=String(input.text||'').trim();if(!text||text.length>1500)throw Error('Запись памяти: от 1 до 1500 символов');
 const status=input.status||'active';if(!['active','fulfilled','broken','closed','overdue'].includes(status))throw Error('Неизвестный статус памяти');
 return {id:String(input.id||randomUUID()).slice(0,100),kind,title:String(input.title||text.slice(0,80)).slice(0,120),text,status,sourceId:String(sourceId||input.sourceId||''),actorId:String(input.actorId||'').slice(0,100),target:String(input.target||'').slice(0,120),deadlineMinutes:input.deadlineMinutes===null||input.deadlineMinutes===undefined?null:integerDeadline(input.deadlineMinutes),changes:(Array.isArray(input.changes)?input.changes:[]).slice(-100),createdAt:input.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
}
function integerDeadline(n){if(!Number.isInteger(n)||n<0||n>5256000)throw Error('Срок — целое число игровых минут');return n;}
export function remember(c,input,sourceId){
 c.memory??=[];const note=memoryRecord(input,sourceId);if(note.actorId&&!c.characters.some(h=>h.id===note.actorId))throw Error('Неизвестный автор обещания');
 if(c.memory.some(n=>n.id===note.id||n.text===note.text&&n.status===note.status))return 'Такая запись уже сохранена';
 if(c.memory.length>=1000)throw Error('В архиве памяти уже 1000 записей');if(c.memory.filter(n=>['promise','quest'].includes(n.kind)&&['active','overdue'].includes(n.status)).length>=30&&['promise','quest'].includes(note.kind))throw Error('Сначала закройте завершённые обязательства: активно уже 30');
 c.memory.push(note);return `Память: ${note.title}`;
}
export function changeMemoryStatus(c,{memoryId,status},sourceId){
 const n=c.memory?.find(n=>n.id===memoryId);if(!n)throw Error('Запись памяти не найдена');if(!['active','fulfilled','broken','closed'].includes(status))throw Error('Неизвестный статус памяти');
 const changes=[...(n.changes||[]),{from:n.status,to:status,sourceId,at:new Date().toISOString()}];Object.assign(n,{status,changes,updatedAt:new Date().toISOString()});return `${n.title}: ${status}`;
}
export function checkDeadlines(c){for(const n of c.memory||[])if(n.status==='active'&&n.deadlineMinutes!==null&&n.deadlineMinutes!==undefined&&n.deadlineMinutes<=(c.clockMinutes||0))n.status='overdue';}
const containsPhrase=(text,phrase)=>{const p=normalizeText(phrase);return p.length>=3&&(' '+normalizeText(text)+' ').includes(' '+p+' ');};
const graphFields=['id','kind','name','aliases','state','location','attitude','stage','deadlineMinutes','links','visibility','sourceId'];
export function recallWorldGraph(c,query,{limit=12}={}){
 const entries=Array.isArray(c.dm?.world)?c.dm.world:[],qTerms=extractTerms(query),q=normalizeText(query);
 if(!q||(!qTerms.exact.length&&!qTerms.stems.length)||!entries.length)return [];
 const byId=new Map(entries.filter(e=>e&&typeof e.id==='string').map(e=>[e.id,e]));
 const ranked=[...byId.values()].map((e,i)=>{
  const names=[e.name,...(Array.isArray(e.aliases)?e.aliases:[])].filter(Boolean);
  const exact=names.some(n=>containsPhrase(q,n));
  const combined=[e.name,...names.slice(1),e.description,e.location,e.attitude,e.stage].join(' ');
  const matches=scoreTextMatch(combined,qTerms);
  return {entry:e,order:i,score:(exact?20:0)+matches};
 }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.order-b.order);
 const seeds=ranked.slice(0,5),chosen=new Map();
 for(const hit of seeds)chosen.set(hit.entry.id,{...hit,match:'direct'});
 for(const seed of seeds){
  const connected=new Set(Array.isArray(seed.entry.links)?seed.entry.links:[]);
  for(const entry of byId.values())if(Array.isArray(entry.links)&&entry.links.includes(seed.entry.id))connected.add(entry.id);
  for(const id of connected){const entry=byId.get(id);if(!entry||chosen.has(id))continue;chosen.set(id,{entry,order:chosen.size,score:seed.score,match:'linked',via:seed.entry.id});}
 }
 const cap=Math.max(1,Math.min(20,Number.isFinite(Number(limit))?Math.floor(Number(limit)):12));
 return [...chosen.values()].slice(0,cap).map(hit=>({
  ...Object.fromEntries(graphFields.filter(k=>hit.entry[k]!==undefined).map(k=>[k,hit.entry[k]])),
  description:String(hit.entry.description||'').slice(0,800),links:(Array.isArray(hit.entry.links)?hit.entry.links:[]).filter(id=>byId.has(id)).slice(0,20),match:hit.match,...(hit.via?{via:hit.via}:{})
 }));
}
export function searchArchive(c,query,limit=8,{kinds}={}){
 const qTerms=extractTerms(query);if(!qTerms.exact.length&&!qTerms.stems.length)return [];
 const visibleWorldIds=new Set((c.dm?.world||[]).map(w=>w.id));
 const docs=[...(c.memory||[]).map(n=>({id:n.id,kind:n.kind,text:`${n.title}: ${n.text}`,sourceId:n.sourceId,status:n.status,actorId:n.actorId,target:n.target,deadlineMinutes:n.deadlineMinutes})),...c.journal.map(e=>({id:e.id,kind:'event',text:e.text,at:e.at,...(e.isWhisper?{isWhisper:true,characterId:e.characterId,characterName:e.characterName}:{} )})),...(c.inventory||[]).map(i=>({id:i.id,kind:'item',text:JSON.stringify(i)})),...(c.dm?.world||[]).map(w=>({id:w.id,kind:'world',text:JSON.stringify({...w,links:(Array.isArray(w.links)?w.links:[]).filter(id=>visibleWorldIds.has(id))}),sourceId:w.sourceId})),...c.characters.flatMap(h=>[
 {id:h.id,kind:'hero',text:JSON.stringify({characterId:h.id,name:h.name,bio:h.bio,notes:h.notes,progression:h.progression})},
 ...['resources','features','spells'].flatMap(key=>(h[key]||[]).map(r=>({id:r.id,kind:key.slice(0,-1),text:JSON.stringify({characterId:h.id,characterName:h.name,...r})})))])];
 const cap=Math.max(1,Math.min(30,limit));
 const results=docs.filter(d=>!kinds||kinds.includes(d.kind)).map((d,i)=>{
  const text=String(d.text||'').toLowerCase().replace(/ё/g,'е');
  const substrScore=qTerms.exact.reduce((s,w)=>s+(text.includes(w)?4:0),0);
  const stemScore=scoreTextMatch(d.text,qTerms);
  return {...d,score:substrScore+stemScore,order:i};
 }).filter(d=>d.score>0).sort((a,b)=>b.score-a.score||b.order-a.order).slice(0,cap).map(({order,...d})=>d);
 if(!kinds||kinds.includes('world'))for(const node of recallWorldGraph(c,query,{limit:12})){
  if(node.match!=='linked'||results.some(r=>r.kind==='world'&&r.id===node.id))continue;
  if(results.length>=cap)break;
  results.push({id:node.id,kind:'world',text:JSON.stringify(node),sourceId:node.sourceId,score:0});
 }
 return results;
}
export function memoryContext(c,query){
 const mandatory=(c.memory||[]).filter(n=>['promise','quest'].includes(n.kind)&&['active','overdue'].includes(n.status));
 const journal=c.journal||[],recent=new Set(journal.slice(-12).map(e=>e.id));
 const related=searchArchive(c,query,20,{kinds:['event','fact','promise','quest','npc','place','rumor']}).filter(e=>!recent.has(e.id)&&!mandatory.some(n=>n.id===e.id)).slice(0,8);
 const graph=recallWorldGraph(c,query,{limit:12});
 const knowledgeGraph=queryMemoryGraph(c,query,{limit:12,includeGm:true,maxHops:2});
 // Source excerpts are pointers back to actual events, not inferred facts.
 const ids=new Set([...mandatory.slice(0,8),...graph,...(knowledgeGraph.activeVows||[])].map(x=>x.sourceId).filter(Boolean));
 const sources=journal.filter(e=>ids.has(e.id)).slice(-12).map(e=>({id:e.id,role:e.role,text:String(e.text||'').slice(0,500),historical:true,...(e.isWhisper?{isWhisper:true,characterId:e.characterId,characterName:e.characterName}:{})}));
 return {obligations:mandatory,related,graph,knowledgeGraph,sources};
}
export function sourcePassages(source,query,maxChars=14000){
 if(source.length<=maxChars)return source;
 const chunks=source.match(/[\s\S]{1,800}/g)||[],qTerms=extractTerms(query);
 const ranked=chunks.map((text,i)=>{
  const lower=text.toLowerCase().replace(/ё/g,'е');
  const sub=qTerms.exact.reduce((s,w)=>s+(lower.includes(w)?4:0),0);
  return {i,score:sub+scoreTextMatch(text,qTerms)};
 }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.i-b.i);
 // Select by relevance before restoring source order, or a late best match can be lost.
 const selected=new Set();let size=0;
 for(const i of [...ranked.slice(0,1).map(x=>x.i),0,...ranked.slice(1).map(x=>x.i)]){
  if(selected.has(i))continue;const length=chunks[i].length+40;
  if(selected.size&&size+length>maxChars)continue;
  selected.add(i);size+=length;
 }
 return [...selected].sort((a,b)=>a-b).map(i=>`[Материал ${i+1}/${chunks.length}] ${chunks[i]}`).join('\n').slice(0,maxChars);
}
export const operationHash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,24);
