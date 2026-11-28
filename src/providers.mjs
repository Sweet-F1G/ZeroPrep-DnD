import {readResponseStream} from './response-stream.mjs';
import {createHash} from 'node:crypto';
import {keyPool,effectivePool,keyNames} from './credentials.mjs';
import {buildSystem,fullControlSystem,fullControlSystemEn} from './prompts.mjs';
import {searchArchive,sourcePassages} from './memory.mjs';
import {campaignContext,SUMMARY_SYSTEM,SUMMARY_SYSTEM_EN} from './context.mjs';
import {limitHeaders} from './usage.mjs';
import {wavSeconds} from './cost.mjs';
import {cachedCampaignContext,openAIInput,CACHE_CONTEXT_SYSTEM} from './openai-context.mjs';
import {edgeSpeech,edgeSpeechChunks} from './edge-voice.mjs';
import {cleanNarrationForTTS, resolveOpenAiVoice, resolveEdgeVoice} from './delivery.mjs';
import {gameMap, inferBiome} from './maps.mjs';
export const defaults={provider:'demo',model:'gpt-6-luna',baseUrl:'https://api.openai.com/v1',sttProvider:'openai',sttModel:'gpt-4o-mini-transcribe',ttsProvider:'openai',ttsModel:'tts-1',voice:'onyx',edgeVoice:'ru-RU-DmitryNeural',sileroSpeaker:'eugene',elevenVoice:'JBFqnCBsd6RMkjVDRZzb',elevenModel:'eleven_flash_v2_5',voiceSendMode:'review',listeningMode:'ptt',bargeInMode:'any',autoSummary:'on',reserveProvider:'off',activeCampaignId:'',groqBilling:'free',reasoningEffort:'medium',sessionZeroBoost:'on',autoModelMode:'off',voicePipeline:'cascade',liveModel:'gpt-live-1',imageProvider:'openai',imageModel:'gpt-image-2',imageQuality:'low',summaryModel:'gpt-6-luna',serviceTier:'default',language:'en',ttsSpeed:1.07,vision:'on'};
export function providerError(status,body,contentType='',secrets=[]) {
 let message='',code='';
 try {const d=JSON.parse(body),e=d.error??d;message=typeof e==='string'?e:typeof e.message==='string'?e.message:'';code=typeof e.code==='string'?e.code:typeof e.type==='string'?e.type:'';}catch{if(!/<(?:!doctype|html|body|script)\b/i.test(body)&&!contentType.includes('text/html'))message=body;}
 const clean=s=>{for(const secret of secrets.filter(Boolean))s=s.split(secret).join('[ключ скрыт]');return s.replace(/\b(?:gsk_|sk-|sk_)[A-Za-z0-9_-]+/g,'[ключ скрыт]').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,700);};
 message=clean(message);code=clean(code).slice(0,100);
 const hint=status===401?'Провайдер отклонил авторизацию: проверьте действительность ключа.':status===403?'Провайдер запретил запрос. Возможны ограничения ключа, проекта, модели или сетевого доступа.':status===429?'Превышен лимит запросов или токенов.':status===413?'Размер одного запроса превышает лимит провайдера. Ожидание и ключ с тем же лимитом не уменьшат запрос.':'Проверьте модель и формат API.';
 return `API вернул HTTP ${status}${code?' ['+code+']':''}. ${message?'Ответ провайдера: '+message+' ':contentType.includes('text/html')?'Получена HTML-страница вместо JSON API; возможна блокировка на сетевом шлюзе. ':''}${hint}`;
}
const requestTimings=new WeakMap();
async function remote(url,options={},onFailure) {
 const started=performance.now();
 const {timeoutMs, ...fetchOptions}=options;
 const timeout=Number.isFinite(timeoutMs)&&timeoutMs>0?timeoutMs:90000;
 let r;try {r=await fetch(url,{...fetchOptions,signal:fetchOptions.signal?AbortSignal.any([fetchOptions.signal,AbortSignal.timeout(timeout)]):AbortSignal.timeout(timeout),redirect:'error'});} catch {await onFailure?.({status:0,headers:new Headers()},{});throw Object.assign(Error(`Не удалось связаться с API: проверьте интернет и адрес провайдера. Тайм-аут — ${Math.round(timeout/1000)} секунд.`),{status:0});}
 requestTimings.set(r,{started,headersMs:performance.now()-started});
 if(!r.ok) {await onFailure?.(r,{});const headers=new Headers(fetchOptions.headers);const secrets=[headers.get('Authorization')?.replace(/^Bearer\s+/i,''),headers.get('x-goog-api-key'),headers.get('xi-api-key')];throw Object.assign(Error(providerError(r.status,await r.text(),r.headers.get('content-type')||'',secrets)),{status:r.status,retryAfter:r.headers.get('retry-after')});} return r;
}
function geminiText(d) { const parts=d.candidates?.[0]?.content?.parts||[];const text=parts.filter(x=>!x.thought).map(x=>x.text||'').join('');if(!text)throw Error('Gemini не вернул текст: проверьте доступность модели или ограничения ответа.');return text; }
function key(keys,k) {const rows=keyPool(keys,k);if(!rows.length)throw Error(`Добавьте API-ключ ${k==='gemini'?'Gemini':k==='openai'?'OpenAI':k==='groq'?'Groq':k==='elevenlabs'?'ElevenLabs':'модели'} в настройках.`);return rows[0].key;}
export function usesGroqKey(config){try{return config.provider==='compatible'&&new URL(config.baseUrl).hostname==='api.groq.com';}catch{return false;}}
const keyHealth=new Map();
const secretID=secret=>createHash('sha256').update(secret).digest('hex');
export function poolMetadata(config,keys){
 return Object.fromEntries(keyNames.map(name=>[name,(name==='compatible'&&usesGroqKey(config)&&!Object.hasOwn(keys,'groq')?[]:effectivePool(keys,name,usesGroqKey(config))).map(({id,key})=>{
  const states=[...keyHealth.entries()].filter(([k])=>k.startsWith(secretID(key)+':')).map(([,v])=>v).sort((a,b)=>b.at-a.at);
  const last=states[0];return {id,saved:true,status:last?.status??null,retryAt:last?.until||null,lastUsedAt:last?.okAt||null};
 })]));
}
async function pooledRemote(config,keys,name,url,options,log,{optional=false}={}){
 const rows=effectivePool(keys,name,usesGroqKey(config));
 if(!rows.length){if(optional)return remote(url,options,log);key({},name);}
 // Text and speech have different quotas; a speech limit must not disable narration.
 let modelScope='';
 if(options.body instanceof FormData)modelScope=options.body.get('model')||'';
 else if(typeof options.body==='string'){try{const b=JSON.parse(options.body);modelScope=b.model||b.model_id||'';}catch{}}
 const scope=url+':'+modelScope;
 let lastError,attempts=0;
 for(const row of rows){
  const id=secretID(row.key)+':'+scope,health=keyHealth.get(id);
  if(health?.until>Date.now())continue;
  attempts++;
  const headers={...options.headers};
  if(name==='gemini')headers['x-goog-api-key']=row.key;
  else if(name==='elevenlabs')headers['xi-api-key']=row.key;
  else headers.Authorization='Bearer '+row.key;
  try{const response=await remote(url,{...options,headers},log);keyHealth.set(id,{at:Date.now(),okAt:Date.now(),status:response.status,until:0});return response;}
  catch(error){
   if(![0,401,402,403,408,429].includes(error.status)&&!(error.status>=500&&error.status<=599))throw error;
   const retry=Number(error.retryAfter),date=Date.parse(error.retryAfter||'');
   const fallback=[401,402,403].includes(error.status)?300:error.status===429?60:15;
   const wait=error.retryAfter&&Number.isFinite(retry)?Math.max(1,retry):Number.isFinite(date)?Math.max(1,(date-Date.now())/1000):fallback;
   keyHealth.set(id,{at:Date.now(),status:error.status,until:Date.now()+wait*1000});lastError=error;
  }
 }
 if(lastError)throw Object.assign(Error(`Все доступные ключи (${attempts}) отказали. `+lastError.message),{status:lastError.status});
 const retryAt=Math.min(...rows.map(r=>keyHealth.get(secretID(r.key)+':'+scope)?.until||Date.now()));
 throw Object.assign(Error(`Ключи временно недоступны для этого запроса. Повторите примерно через ${Math.max(1,Math.ceil((retryAt-Date.now())/1000))} сек. или добавьте резервный ключ.`),{status:429});
}
function telemetry(config,kind,model,observe,extra={}){
 let provider=config.provider;
 if(kind==='stt')provider=config.sttProvider;
 if(kind==='tts')provider=config.ttsProvider==='elevenlabs'?'elevenlabs':'openai';
 if(provider==='compatible'){try{provider=new URL(config.baseUrl).hostname;}catch{provider='compatible';}}
 if(config.provider==='openai'&&!['stt','tts'].includes(kind)){try{if(new URL(config.baseUrl).hostname!=='api.openai.com')provider=new URL(config.baseUrl).hostname;}catch{provider='unknown';}}
 return async(r,data)=>{const timing=requestTimings.get(r);return observe?.({provider,model,kind,status:r.status,limits:limitHeaders(r.headers),data,groqBilling:config.groqBilling||'free',...extra,...(provider==='openai'?{serviceTier:data.service_tier||config.serviceTier||'default'}:{}),...(timing?{elapsedMs:Math.round(performance.now()-timing.started),headersMs:Math.round(timing.headersMs)}:{})});};
}
async function readJSON(r,log){let d;try{d=await r.json();}catch{await log(r,{});throw Error('Провайдер вернул некорректный JSON');}await log(r,d);return d;}
async function primaryJSON(config,keys,system,input,observe,kind='narration',onNarration,onFirstSentence){
 const serialized=JSON.stringify(input);if(serialized.length>(config.provider==='openai'?2000000:180000))throw Error('Контекст слишком большой. Создайте сводку старых событий или уменьшите материалы кампании.');
 const log=telemetry(config,kind,config.model,observe,config._routeReason?{routeReason:config._routeReason}:{});let text;
 if(config.provider==='openai'){
  const explicit=/^gpt-6(?:[.-]|$)/.test(config.model);
  const supportsReasoning=explicit||/^(?:gpt-5|o[134])(?:[.-]|$)/.test(config.model);
  const effort=config.reasoningEffort||'medium';
  const maxOutputTokens=kind==='summary'
   ?2400
   :(supportsReasoning
    ?(['xhigh','max'].includes(effort)?16000:effort==='high'?12000:effort==='low'?4000:6000)
    :4000);
  const request={model:config.model,store:false,...(config.serviceTier==='fast'?{service_tier:'fast'}:{}),...(onNarration?{stream:true}:{}),input:openAIInput(system,input,{explicit}),text:{format:{type:'json_object'}},
   max_output_tokens:maxOutputTokens,
   ...(supportsReasoning?{reasoning:{effort}}:{}),
   ...(explicit?{prompt_cache_options:{mode:'explicit',ttl:'30m'}}:{})};
  const timeoutMs=supportsReasoning&&['high','xhigh','max'].includes(effort)?180000:120000;
  const r=await pooledRemote(config,keys,'openai','https://api.openai.com/v1/responses',{method:'POST',timeoutMs,headers:{'Content-Type':'application/json'},body:JSON.stringify(request)},log);
  const data=onNarration?await readResponseStream(r,log,onNarration,onFirstSentence):await readJSON(r,log);
  if(data.status==='incomplete'){
   const reason=data.incomplete_details?.reason;
   const reasonText=reason==='max_output_tokens'?'достигнут лимит выходных токенов (max_output_tokens)':reason==='content_filter'?'сработал фильтр безопасности (content_filter)':reason||'';
   throw Error(`Ответ OpenAI не завершён${reasonText?` (${reasonText})`:''}. Изменения партии не применены. Повторите ход или проверьте ограничения ответа.`);
  }
  const parts=(data.output||[]).filter(item=>item.type==='message').flatMap(item=>item.content||[]);
  if(parts.some(part=>part.type==='refusal'))throw Error('OpenAI отказался отвечать на этот запрос. Изменения партии не применены.');
  text=parts.filter(part=>part.type==='output_text').map(part=>part.text).join('');
 }else if(config.provider==='gemini'){
  const cleanGem=String(config.model||'').replace(/^models\//,'');
  const supportsThinking=/^gemini-(?:2\.5|3|4)/i.test(cleanGem)&&!/flash-lite/i.test(cleanGem);
  const thinkingBudget=({low:1024,medium:4096,high:8192,xhigh:12288,max:16384})[config.reasoningEffort||'medium']??4096;
  const generationConfig={responseMimeType:'application/json',...(supportsThinking?{thinkingConfig:{thinkingBudget}}:{})};
  const r=await pooledRemote(config,keys,'gemini',`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`,{method:'POST',headers:{'Content-Type':'application/json',},body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents:[{role:'user',parts:[{text:serialized}]}],generationConfig})},log);
  text=geminiText(await readJSON(r,log));
 }else{
  const endpoint=new URL(config.baseUrl);if(endpoint.protocol!=='https:'&&!(endpoint.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname)))throw Error('Для внешнего API нужен HTTPS. HTTP разрешён только для локальной модели.');
  const name=config.provider==='openai'?'openai':usesGroqKey(config)?'groq':'compatible';
  const r=await pooledRemote(config,keys,name,config.baseUrl.replace(/\/$/,'')+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:config.model,messages:[{role:'system',content:system},{role:'user',content:serialized}],response_format:{type:'json_object'},...(config.freeReserve?{provider:{require_parameters:true,max_price:{prompt:0,completion:0,request:0}},max_tokens:4096}:{} )})},log,{optional:name==='compatible'});
  text=(await readJSON(r,log)).choices?.[0]?.message?.content;
 }
 try{return JSON.parse(text.replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,''));}catch{throw Error('Модель не вернула JSON для игрового движка. Выберите модель с поддержкой JSON-ответов.');}
}
export const FREE_RESERVE_MODEL='google/gemma-4-31b-it:free';
// Fixed free variant + live zero-price verification + provider price ceiling. No paid model list.
let freeVerifiedUntil=0;
async function verifyFreeReserve(){
 if(Date.now()<freeVerifiedUntil)return;
 const r=await remote('https://openrouter.ai/api/v1/models',{headers:{}});
 const m=(await r.json()).data?.find(m=>m.id===FREE_RESERVE_MODEL);
 if(!m||!m.supported_parameters?.includes('response_format')||!m.pricing||!Object.hasOwn(m.pricing,'prompt')||!Object.hasOwn(m.pricing,'completion')||Object.values(m.pricing).some(v=>!Number.isFinite(Number(v))||Number(v)!==0))throw Error('Бесплатный резерв сейчас не подтверждён каталогом OpenRouter. Платный запрос не отправлен.');
 freeVerifiedUntil=Date.now()+600000;
}
export async function completeJSON(config,keys,system,input,observe,kind='narration',onNarration,onFirstSentence){
 try{return await primaryJSON(config,keys,system,input,observe,kind,onNarration,onFirstSentence);}
 catch(error){
  const retryable=[0,401,402,403,404,408,429].includes(error.status)||error.status>=500&&error.status<=599;
  if(!usesGroqKey(config)||config.reserveProvider!=='openrouter'||!retryable||!keyPool(keys,'compatible').length)throw error;
  try{
   await verifyFreeReserve();
   return await primaryJSON({...config,provider:'compatible',baseUrl:'https://openrouter.ai/api/v1',model:FREE_RESERVE_MODEL,freeReserve:true},keys,system,input,observe,kind);
  }catch(reserveError){throw Error('Groq недоступен; бесплатный резерв тоже не ответил. '+reserveError.message);}
 }
}
export function resolveSceneRouting(config, c, { roll = null, isWhisper = false } = {}) {
 const mode = config?.autoModelMode || 'off';
 const baseModel = config?.model || 'gpt-6-luna';
 const baseEffort = config?.reasoningEffort || 'medium';
 const isSessionZero = Boolean(c?.sessionZero && !c.sessionZero.complete);
 const boostActive = isSessionZero && config?.sessionZeroBoost !== 'off';
 const zeroEffort = boostActive
  ? (['xhigh', 'max'].includes(baseEffort) ? baseEffort : 'high')
  : baseEffort;

 if (mode === 'off') {
  return {
   model: baseModel,
   reasoningEffort: isSessionZero ? zeroEffort : baseEffort,
   phase: isSessionZero ? 'session_zero' : 'fixed',
   routeReason: boostActive ? 'Нулевая сессия (high)' : ''
  };
 }

 const entries = Array.isArray(c?.journal) ? c.journal : [];
 const lastUser = [...entries].reverse().find(e => e.role === 'user');
 const rawText = String(lastUser?.text || '');
 const cleanSpeech = rawText.replace(/^(?:🤫\s*\[ШЁПОТ\]\s*)?[^:]{1,60}:\s*/u, '').trim();
 const whisper = Boolean(isWhisper || lastUser?.isWhisper || c?.pending?.isWhisper);
 const inCombat = Boolean(c?.initiative?.active);
 const inReaction = Boolean(c?.reaction);
 const dialogueCue = /(?:[«"„][^»"“]{2,}|говорю|спрашива|отвеча|шепч|убежда|обманыва|запугива|договарива|обещаю|клянусь|сделк|переговор|сюжет|тайна|заговор|почему|расскажи|спросить|сказать|говорит)/iu.test(cleanSpeech);
 const routineExplorationCue = /^(?:осматрива|осмотр|проверяю\s+(?:двер|замк|сундук|пол|стен|ловуш|карман)|иду|идём|идем|захожу|открываю|прислушива|отдых|привал|разбиваем\s+лагерь|обыскива|обыск|смотрю\s+вокруг|достаю|зажигаю|перехожу|направляюсь|двигаюсь|смотрю\s+карту)/iu.test(cleanSpeech);
 const pureRollResolution = Boolean(roll) || (entries.at(-1)?.role === 'system' && String(entries.at(-1)?.text || '').startsWith('VERIFIED_ROLL '));

 let phase = 'story';
 let routeReason = 'Сюжет / Диалог';
 if (isSessionZero) {
  phase = 'session_zero';
  routeReason = 'Нулевая сессия';
 } else if (whisper || inReaction) {
  phase = 'story';
  routeReason = whisper ? 'Тайный шёпот' : 'Реакция сцены';
 } else if (inCombat && !dialogueCue) {
  phase = 'combat';
  routeReason = 'Бой · быстро';
 } else if (!dialogueCue && (pureRollResolution || (routineExplorationCue && cleanSpeech.length < 180))) {
  phase = 'exploration_fast';
  routeReason = pureRollResolution ? 'Итог броска · быстро' : 'Изучение · быстро';
 }

 if (mode === 'effort') {
  const effort = phase === 'session_zero'
   ? zeroEffort
   : phase === 'story'
    ? (baseEffort === 'low' ? 'medium' : baseEffort)
    : 'low';
  return { model: baseModel, reasoningEffort: effort, phase, routeReason: `${routeReason} (${effort})` };
 }

 if (mode === 'hybrid_sol_terra') {
  const isStoryOrZero = phase === 'session_zero' || phase === 'story';
  let targetModel = baseModel;
  if (config.provider === 'openai') targetModel = isStoryOrZero ? 'gpt-6.2-sol' : 'gpt-6.1-terra';
  else if (config.provider === 'gemini') targetModel = isStoryOrZero ? 'gemini-4-carbon' : 'gemini-4-hydrogen';
  const effort = phase === 'session_zero'
   ? zeroEffort
   : isStoryOrZero
    ? (baseEffort === 'high' ? 'high' : 'medium')
    : 'low';
  return { model: targetModel, reasoningEffort: effort, phase, routeReason };
 }

 return { model: baseModel, reasoningEffort: baseEffort, phase: 'fixed', routeReason: '' };
}

export async function generate(config,keys,c,observe,onNarration,onFirstSentence,routingMeta={}){
 const isEn = (c?.language === 'en') || (config?.language === 'en');
 const route = resolveSceneRouting(config, c, routingMeta);
 const activeConfig = { ...config, model: route.model, reasoningEffort: route.reasoningEffort, ...(route.routeReason ? { _routeReason: route.routeReason } : {}) };
 const ragStore=routingMeta?.ragStore||null;
 const system=buildSystem(c,activeConfig)+'\n\n'+(isEn?fullControlSystemEn:fullControlSystem)+(activeConfig.provider==='openai'?'\n\n'+CACHE_CONTEXT_SYSTEM:''),context=activeConfig.provider==='openai'?cachedCampaignContext(c,{ragStore}):campaignContext(c,{ragStore});
 let reply=await completeJSON(activeConfig,keys,system,context,observe,'narration',onNarration,onFirstSentence);
 if(typeof reply.recall_query==='string'&&reply.recall_query.trim()){
  const query=reply.recall_query.slice(0,300);
  const ragHits=ragStore?ragStore.query({campaignId:c.id,query,edition:(c.edition==='2014'||c.edition==='2024')?c.edition:'both',topK:8,includeGm:true}):null;
  const recall={query,events:searchArchive(c,query,10),...(ragHits?{rag:ragHits.hits.map(h=>({sourceType:h.sourceType,title:h.title,section:h.section,text:String(h.content||'').slice(0,700)}))}:{}),...(activeConfig.provider==='openai'?{sourceAlreadyInReference:true}:{source:sourcePassages(c.source,query,16000)})};
  reply=await completeJSON(activeConfig,keys,system,{...context,recall},observe,'recall');
  if(reply.recall_query)throw Error('Мастер не нашёл достаточно сведений в архиве. Уточните вопрос или добавьте факт в память.');
 }
 return reply;
}
export const summarize=(config,keys,plan,observe)=>{
 const useDedicatedSummary=config.summaryModel&&(config.provider==='openai'||keyPool(keys,'openai').length>0);
 return completeJSON(useDedicatedSummary?{...config,provider:'openai',model:config.summaryModel}:config,keys,(config?.language==='en'?SUMMARY_SYSTEM_EN:SUMMARY_SYSTEM),{previous:plan.previous,events:plan.events},observe,'summary');
};


export const MAP_GENERATOR_SYSTEM = `Ты элитный тактический картограф настольной D&D 5e / 2024.
Твоя задача — составить живое, детализированное тактическое игровое поле (сетку 2D с ландшафтом, стенами, укрытиями, источниками света и фигурками) по описанию кампании и текущей сцены.

Ответ СТРОГО JSON без markdown со следующей структурой:
{
  "id": "map-scene-1",
  "name": "Название карты (напр., 'Трапезная таверны «Клыкастый вепрь»', 'Руины у Северной башни')",
  "kind": "tactical",
  "biome": "dungeon|forest|tavern|city|mountains|coast|ruins|overworld|cavern|shelter",
  "width": 14,
  "height": 12,
  "feetPerCell": 5,
  "description": "Тактическое описание местности: укрытия (+2/+5 КД), перепады высот, освещение, проходы и опасные зоны",
  "terrain": [
    {"x": 2, "y": 2, "type": "wall"},
    {"x": 3, "y": 2, "type": "door", "label": "Дубовая дверь"},
    {"x": 7, "y": 6, "type": "fire", "label": "Жаровня"},
    {"x": 5, "y": 5, "type": "stone", "label": "Колонна (укрытие +2)"}
  ],
  "tokens": [
    {"id": "hero-1", "label": "Теон", "characterId": "точный-id-из-списка", "kind": "hero", "x": 6, "y": 10},
    {"id": "enemy-1", "label": "Главарь разбойников", "characterId": null, "kind": "enemy", "ac": 14, "hp": 22, "size": 1, "x": 6, "y": 3},
    {"id": "obj-1", "label": "Перевёрнутая телега (укрытие)", "characterId": null, "kind": "object", "x": 4, "y": 7}
  ]
}

ПРАВИЛА ПОСТРОЕНИЯ ИГРОВОГО ПОЛЯ:
1. Размеры width и height: от 12 до 20 клеток (стандартно 14×12 или 16×14). 1 клетка = 5 футов.
2. Заполни terrain (от 15 до 60 клеток ландшафта!): используй типы wall (стены/препятствия), stone (камни/колонны), wood (мебель/мостки), water/deep-water (вода/ручей), forest (деревья/кусты), road (мощёный тракт/пол), fire (костры/факелы), pit (яма/провал), door (двери), bridge (мост), ruins (руины). Это превращает поле в настоящее игровое полотно!
3. Координаты x от 0 до width-1, y от 0 до height-1. Не ставь разных персонажей в одну клетку.
4. ОБЯЗАТЕЛЬНО размести ВСЕХ героев из списка characters с точным characterId и kind="hero" в удобной стартовой позиции.
5. Если в сцене есть враги — размести 1–6 противников (kind="enemy") с реальными D&D значениями ac, hp и size (1 = обычный, 2 = большой орг/медведь, 3 = огромный дракон) на дистанции 25–45 футов.
6. Размести 3–6 интерактивных объектов (сундук, алтарь, ловушка, бочка с маслом, дверь) с kind="object".`;

export const WORLD_MAP_GENERATOR_SYSTEM = `Ты картограф мира и королевств настольной D&D 5e / 2024.
Твоя задача — составить выразительную обзорную карту региона (сетку 18×16, масштаб 1 клетка = 3 мили / 1 лига, feetPerCell: 15000) с дорогами-трактами, горными хребтами, лесами, реками, поселениями, логовами и текущей позицией отряда.

Ответ СТРОГО JSON без markdown:
{
  "id": "map-world",
  "name": "Карта региона: Название земель",
  "kind": "world",
  "biome": "overworld",
  "width": 18,
  "height": 14,
  "feetPerCell": 15000,
  "description": "Обзорная карта региона: торговые тракты, поселения, дикие леса, древние руины и стоянка отряда.",
  "terrain": [
    {"x": 2, "y": 2, "type": "mountain", "label": "Пики Седого Хребта"},
    {"x": 12, "y": 5, "type": "forest", "label": "Шепчущий бор"},
    {"x": 6, "y": 4, "type": "water", "label": "Река Светлая"}
  ],
  "routes": [
    {"from": [4, 4], "to": [8, 7], "style": "road", "label": "Королевский тракт"},
    {"from": [8, 7], "to": [13, 5], "style": "trail", "label": "Лесная просека"}
  ],
  "tokens": [
    {"id": "party-pos", "label": "Отряд", "characterId": null, "kind": "hero", "x": 8, "y": 7},
    {"id": "loc-city", "label": "Столица / Оплот", "characterId": null, "kind": "object", "x": 4, "y": 4},
    {"id": "loc-inn", "label": "Трактир на распутье", "characterId": null, "kind": "object", "x": 8, "y": 7},
    {"id": "loc-dungeon", "label": "Забытый склеп (угроза)", "characterId": null, "kind": "enemy", "x": 14, "y": 11}
  ]
}

ПРАВИЛА ПОСТРОЕНИЯ КАРТЫ МИРА:
1. Размеры width 16–20, height 12–16, kind: "world", feetPerCell: 15000.
2. Заполни terrain (от 25 до 90 клеток!): горные гряды (mountain), лесные массивы (forest), реки/озёра (water, deep-water), дороги (road), города/деревни (settlement), руины (ruins), болота (swamp).
3. Укажи routes — 3–6 соединительных линий (стиль road, trail, river, sea) между ключевыми точками и поселениями.
4. Размести маркер отряда (kind="hero") в текущей локации, 4–7 ориентиров/поселений (kind="object") и 2–4 опасные точки/логова (kind="enemy").`;

export function proceduralMap(c, focus = '', mode = 'tactical') {
 const isWorld = mode === 'world';
 const width = isWorld ? 18 : 14, height = isWorld ? 14 : 12;
 const feetPerCell = isWorld ? 15000 : 5;
 const ru = /[а-яё]/i.test(`${c.name} ${c.setting || ''} ${focus}`) || !`${c.name} ${c.setting || ''} ${focus}`.trim();
 const t = (ruStr, enStr) => (ru ? ruStr : enStr);
 const name = focus || (isWorld
  ? t(`Карта региона: ${c.setting || c.name}`, `Region Map: ${c.setting || c.name}`)
  : (c.dm?.location ? t(`Поле боя: ${c.dm.location}`, `Encounter: ${c.dm.location}`) : t(`Сцена: ${c.name}`, `Scene: ${c.name}`)));
 const description = isWorld
  ? t(`Картографическая схема земель и трактов. 1 клетка = ~3 мили (1 лига). Проложены дороги, природные преграды, поселения и положение отряда.`, `Regional cartography & trade roads. 1 square = ~3 miles. Highlights roads, terrain hazards, settlements, and party position.`)
  : (focus
    ? t(`Тактическое игровое поле «${focus}». 1 клетка = 5 футов. Отмечены укрытия, препятствия и позиции отряда.`, `Tactical battle grid "${focus}". 1 square = 5 ft. Covers, obstacles, and party positions marked.`)
    : t(`Поле боя: ${c.setting || 'окружающая местность'}. 1 клетка = 5 футов. Отмечены укрытия, освещение и расстановка.`, `Tactical grid: ${c.setting || 'surrounding terrain'}. 1 square = 5 ft. Covers, lighting, and token placement.`));

 const tokens = [], terrain = [], routes = [];
 const heroes = c.characters || [];
 const biome = inferBiome(name, `${c.setting || ''} ${focus}`, isWorld ? 'world' : 'tactical');

 if (isWorld) {
  for (const [x, y] of [[1,1],[2,1],[3,1],[4,1],[1,2],[2,2],[3,2],[1,3]]) terrain.push({ x, y, type: 'mountain', label: t('Седой хребет', 'Frostpeak Ridge') });
  for (const [x, y] of [[11,3],[12,3],[13,3],[14,3],[11,4],[12,4],[13,4],[14,4],[12,5],[13,5],[14,5],[15,5],[13,6],[14,6]]) terrain.push({ x, y, type: 'forest', label: t('Вековая пуща', 'Whisperwood') });
  for (const [x, y] of [[0,9],[1,8],[2,8],[3,7],[4,7],[5,7],[6,8],[7,8],[8,9],[9,10],[10,11],[11,12],[12,13]]) terrain.push({ x, y, type: 'water', label: t('Река Быстрая', 'Swiftwater') });
  for (const [x, y] of [[3,4],[4,4],[5,5],[6,5],[7,6],[8,7],[9,7],[10,7]]) terrain.push({ x, y, type: 'road', label: t('Северный тракт', 'King\'s Road') });
  terrain.push({ x: 3, y: 4, type: 'settlement', label: t('Оплотный град', 'Bastion Keep') });
  terrain.push({ x: 14, y: 10, type: 'ruins', label: t('Руины цитадели', 'Sunken Citadel') });
  terrain.push({ x: 15, y: 11, type: 'swamp', label: t('Топи', 'Mire') });

  routes.push(
   { from: [3, 4], to: [8, 7], style: 'road', label: t('Королевский тракт', 'King\'s Road') },
   { from: [8, 7], to: [13, 5], style: 'trail', label: t('Лесная тропа', 'Forest Trail') },
   { from: [8, 7], to: [14, 10], style: 'trail', label: t('Старая гать', 'Old Causeway') }
  );

  tokens.push(
   { id: 'world-party', label: t(`Отряд (${heroes.map(h => h.name).join(', ') || 'Герои'})`, `Party (${heroes.map(h => h.name).join(', ') || 'Heroes'})`), characterId: null, kind: 'hero', x: 8, y: 7 },
   { id: 'loc-capital', label: t('Стольный город / Оплот', 'Bastion Keep'), characterId: null, kind: 'object', x: 3, y: 4 },
   { id: 'loc-inn', label: t('Трактир «Сломанный щит»', 'Broken Shield Inn'), characterId: null, kind: 'object', x: 6, y: 5 },
   { id: 'loc-landmark', label: c.dm?.location || t('Сторожевая башня', 'Old Watchtower'), characterId: null, kind: 'object', x: 10, y: 7 },
   { id: 'loc-forest', label: t('Сердце Шепчущей пущи', 'Heart of Whisperwood'), characterId: null, kind: 'object', x: 13, y: 4 },
   { id: 'loc-pass', label: t('Перевал Ветров', 'Windward Pass'), characterId: null, kind: 'object', x: 2, y: 2 },
   { id: 'loc-danger', label: t('Забытые катакомбы (угроза)', 'Forgotten Vault (Danger)'), characterId: null, kind: 'enemy', x: 14, y: 10 }
  );
 } else {
  const startY = height - 2, startX = Math.floor(width / 2);
  heroes.forEach((h, idx) => {
   tokens.push({
    id: `hero-${h.id}`,
    label: h.name,
    characterId: h.id,
    kind: 'hero',
    x: Math.max(1, Math.min(width - 2, startX - Math.floor(heroes.length / 2) + idx)),
    y: startY
   });
  });

  const text = `${c.name} ${c.setting || ''} ${c.source || ''} ${focus}`.toLowerCase();
  if (text.includes('таверн') || text.includes('трактир') || text.includes('зал') || text.includes('tavern') || text.includes('inn')) {
   for (let x = 0; x < width; x++) { terrain.push({ x, y: 0, type: 'wall' }); if (x !== 6 && x !== 7) terrain.push({ x, y: height - 1, type: 'wall' }); }
   for (let y = 1; y < height - 1; y++) { terrain.push({ x: 0, y, type: 'wall' }); terrain.push({ x: width - 1, y, type: 'wall' }); }
   terrain.push({ x: 6, y: height - 1, type: 'door', label: t('Дубовые двери', 'Oak Doors') }, { x: 7, y: height - 1, type: 'door', label: t('Вход', 'Entrance') });
   terrain.push({ x: 11, y: 1, type: 'fire', label: t('Камин', 'Hearth') }, { x: 4, y: 4, type: 'wood', label: t('Дубовый стол', 'Oak Table') }, { x: 9, y: 5, type: 'wood', label: t('Стол у очага', 'Fireside Table') });
   tokens.push(
    { id: 'obj-bar', label: t('Стойка трактирщика', 'Innkeeper Bar'), characterId: null, kind: 'object', x: 5, y: 2 },
    { id: 'obj-hearth', label: t('Очаг с огнём', 'Roaring Hearth'), characterId: null, kind: 'object', x: 11, y: 1 },
    { id: 'obj-table-1', label: t('Стол завсегдатаев (укрытие)', 'Tavern Table (Cover)'), characterId: null, kind: 'object', x: 4, y: 4 },
    { id: 'obj-table-2', label: t('Сундук кладовой', 'Pantry Chest'), characterId: null, kind: 'object', x: 2, y: 2 }
   );
  } else if (text.includes('башн') || text.includes('руин') || text.includes('крепост') || text.includes('подземел') || text.includes('пещер') || text.includes('склеп') || text.includes('tower') || text.includes('ruin') || text.includes('crypt') || text.includes('dungeon')) {
   for (let x = 2; x <= 11; x++) if (x !== 6 && x !== 7) terrain.push({ x, y: 1, type: 'wall' });
   for (const [x, y] of [[2,2],[2,3],[11,2],[11,3],[4,5],[9,5],[3,8],[10,8]]) terrain.push({ x, y, type: 'stone', label: t('Каменная колонна (+2 КД)', 'Stone Pillar (+2 AC)') });
   terrain.push({ x: 7, y: 2, type: 'fire', label: t('Древняя жаровня', 'Ancient Brazier') }, { x: 1, y: 6, type: 'pit', label: t('Провал в полу', 'Collapsed Pit') }, { x: 6, y: 1, type: 'ruins', label: t('Разбитая арка', 'Broken Archway') });
   tokens.push(
    { id: 'obj-altar', label: t('Руинный алтарь', 'Ruined Altar'), characterId: null, kind: 'object', x: 7, y: 3 },
    { id: 'obj-cover-l', label: t('Развал камней (укрытие)', 'Fallen Rubble (Cover)'), characterId: null, kind: 'object', x: 4, y: 6 },
    { id: 'obj-cover-r', label: t('Опрокинутая статуя', 'Fallen Statue'), characterId: null, kind: 'object', x: 10, y: 6 },
    { id: 'enemy-1', label: t('Страж руин', 'Ruin Sentinel'), characterId: null, kind: 'enemy', ac: 13, hp: 18, maxHp: 18, x: 7, y: 4 }
   );
  } else {
   for (let y = 0; y < height; y++) terrain.push({ x: 6, y, type: 'road' }, { x: 7, y, type: 'road' });
   for (const [x, y] of [[1,2],[2,3],[1,7],[2,8],[11,2],[12,3],[11,6],[12,7],[11,9]]) terrain.push({ x, y, type: 'forest', label: t('Густые деревья', 'Dense Pines') });
   for (const [x, y] of [[9,0],[9,1],[10,2],[10,3],[9,4]]) terrain.push({ x, y, type: 'water', label: t('Лесной ручей', 'Forest Brook') });
   terrain.push({ x: 8, y: 2, type: 'bridge', label: t('Деревянный мосток', 'Timber Bridge') });
   terrain.push({ x: 4, y: 8, type: 'fire', label: t('Походный костёр', 'Campfire') });
   terrain.push({ x: 4, y: 5, type: 'stone', label: t('Валун (укрытие +2 КД)', 'Boulder (+2 AC Cover)') });
   tokens.push(
    { id: 'obj-rock', label: t('Мшистый валун (укрытие)', 'Mossy Boulder (Cover)'), characterId: null, kind: 'object', x: 4, y: 5 },
    { id: 'obj-camp', label: t('Кострище привала', 'Campfire Ring'), characterId: null, kind: 'object', x: 4, y: 8 },
    { id: 'obj-wagon', label: t('Брошенная повозка', 'Abandoned Wagon'), characterId: null, kind: 'object', x: 9, y: 7 },
    { id: 'enemy-scout', label: t('Дозорный из засады', 'Ambush Scout'), characterId: null, kind: 'enemy', ac: 13, hp: 14, maxHp: 14, x: 7, y: 2 }
   );
  }
 }

 return gameMap({
  id: isWorld ? 'map-world' : ('map-' + Date.now()),
  name: name.slice(0, 120),
  kind: isWorld ? 'world' : 'tactical',
  biome,
  width,
  height,
  feetPerCell,
  description: description.slice(0, 3000),
  terrain,
  routes,
  tokens
 }, c);
}

export async function generateTacticalMap(config, keys, c, observe, focus = '', mode = 'tactical') {
 if (config.provider === 'demo') {
  return proceduralMap(c, focus, mode);
 }

 const isWorld = mode === 'world';
 const mapContext = {
  campaign: c.name,
  setting: c.setting,
  mode,
  focus: focus || (isWorld ? 'Карта региона / окрестных земель' : ''),
  sourceExcerpt: (c.source || '').slice(0, 4000),
  currentLocation: c.dm?.location || '',
  weather: c.dm?.weather || '',
  recentEvents: (c.journal || []).slice(-6).map(j => `${j.role}: ${j.text.slice(0, 250)}`),
  characters: (c.characters || []).map(h => ({ id: h.id, name: h.name, className: h.className, level: h.level }))
 };

 try {
  const systemPrompt = isWorld ? WORLD_MAP_GENERATOR_SYSTEM : MAP_GENERATOR_SYSTEM;
  const reply = await completeJSON(config, keys, systemPrompt, mapContext, observe, 'map-generate');
  const width = Math.max(8, Math.min(40, Number(reply?.width) || (isWorld ? 18 : 14)));
  const height = Math.max(8, Math.min(40, Number(reply?.height) || (isWorld ? 14 : 12)));
  const rawTokens = Array.isArray(reply?.tokens) ? reply.tokens : [];
  const tokens = [];
  const seenCoords = new Set();

  for (const t of rawTokens) {
   let charId = t.characterId || null;
   if (charId && !c.characters.some(h => h.id === charId)) {
    const matched = c.characters.find(h => h.name.toLowerCase() === String(t.label || '').toLowerCase());
    charId = matched ? matched.id : null;
   }
   const x = Math.max(0, Math.min(width - 1, Number(t.x) || 0));
   const y = Math.max(0, Math.min(height - 1, Number(t.y) || 0));
   const coord = `${x}:${y}`;
   if (seenCoords.has(coord)) continue;
   seenCoords.add(coord);
   tokens.push({
    id: String(t.id || `token-${tokens.length + 1}`).slice(0, 100),
    label: String(t.label || 'Объект').slice(0, 80),
    characterId: charId,
    kind: ['hero', 'enemy', 'object'].includes(t.kind) ? t.kind : (charId ? 'hero' : 'object'),
    ...(t.size && [1,2,3].includes(Number(t.size)) ? { size: Number(t.size) } : {}),
    ...(Number.isInteger(t.ac) ? { ac: t.ac } : {}),
    ...(Number.isInteger(t.hp) ? { hp: t.hp, maxHp: Number.isInteger(t.maxHp) ? t.maxHp : t.hp } : {}),
    x,
    y
   });
  }

  if (!isWorld) {
   (c.characters || []).forEach((h, idx) => {
    if (!tokens.some(t => t.characterId === h.id)) {
     let hx = Math.max(0, Math.min(width - 1, Math.floor(width / 2) - 1 + (idx % 3)));
     let hy = Math.max(0, Math.min(height - 1, height - 2 - Math.floor(idx / 3)));
     while (seenCoords.has(`${hx}:${hy}`) && hy > 0) hy--;
     seenCoords.add(`${hx}:${hy}`);
     tokens.push({
      id: `hero-${h.id}`,
      label: h.name,
      characterId: h.id,
      kind: 'hero',
      x: hx,
      y: hy
     });
    }
   });
  } else if (!tokens.some(t => t.kind === 'hero')) {
   tokens.push({
    id: 'world-party',
    label: `Отряд (${(c.characters || []).map(h => h.name).join(', ') || 'Герои'})`,
    characterId: null,
    kind: 'hero',
    x: Math.floor(width / 2),
    y: Math.floor(height / 2)
   });
  }

  const mapName = String(reply?.name || (focus ? `Карта: ${focus}` : (isWorld ? `Карта региона: ${c.setting || c.name}` : `Схема: ${c.dm?.location || c.name}`))).slice(0, 120);
  const mapDesc = String(reply?.description || (isWorld ? `Обзорная карта региона ${width}×${height}.` : `Тактическая сетка ${width}×${height} для сцены.`)).slice(0, 3000);
  const map = {
   id: String(reply?.id || (isWorld ? 'map-world' : ('map-' + Date.now()))).slice(0, 100),
   name: mapName,
   kind: isWorld ? 'world' : 'tactical',
   biome: reply?.biome || inferBiome(mapName, `${mapDesc} ${c.setting || ''}`, isWorld ? 'world' : 'tactical'),
   width,
   height,
   feetPerCell: Math.max(1, Math.min(100000, Number(reply?.feetPerCell) || (isWorld ? 15000 : 5))),
   description: mapDesc,
   terrain: Array.isArray(reply?.terrain) ? reply.terrain : [],
   routes: Array.isArray(reply?.routes) ? reply.routes : [],
   tokens
  };

  return gameMap(map, c);
 } catch (err) {
  return proceduralMap(c, focus, mode);
 }
}

const RANDOM_EVENT_SYSTEM = `Ты генератор живых D&D 5e / 2024 сцен для Ведущего. Создай ОДНО атмосферное событие указанного типа (encounter | loot | npc), органично вписанное в локацию, уровень героев и историю. Ответ СТРОГО JSON без markdown:
- Если type="encounter": {"encounter":{"name":"Название","cr":"1","xp":200,"description":"Описание сцены","tactics":"Тактика врагов","enemies":[{"name":"Имя врага","ac":13,"hp":15,"initiativeBonus":2}]}}
- Если type="loot": {"loot":{"name":"Заголовок находки","tier":"Обычный|Редкий","gold":18,"silver":25,"items":[{"name":"Предмет","category":"potion|treasure|tool|weapon|armor|quest","description":"Свойства"}]}}
- Если type="npc": {"npc":{"name":"Имя NPC","race":"Народ","role":"Роль","attitude":"Нейтрален|Дружелюбен|Насторожен|Враждебен","trait":"Яркая черта/голос","secret":"Скрытая тайна для мастера"}}`;

export async function generateRandomContent(config, keys, c, observe, type = 'encounter', useAi = false) {
 const loc = c.dm?.location || c.setting || 'тракт';
 if (useAi && config.provider !== 'demo') {
  try {
   const avgLvl = c.characters?.length ? Math.round(c.characters.reduce((s, h) => s + (h.level || 1), 0) / c.characters.length) : 1;
   const promptData = { type, campaign: c.name, setting: (c.setting || '').slice(0, 800), location: loc, averageHeroLevel: avgLvl, heroes: (c.characters || []).map(h => h.name) };
   const res = await completeJSON(config, keys, RANDOM_EVENT_SYSTEM, promptData, observe, 'random-gen');
   if (type === 'encounter' && res?.encounter?.name) return { type: 'encounter', encounter: res.encounter };
   if (type === 'loot' && res?.loot?.name) return { type: 'loot', loot: res.loot };
   if (type === 'npc' && res?.npc?.name) return { type: 'npc', npc: res.npc };
  } catch {}
 }

 if (type === 'encounter') {
  const list = [
   { name: 'Засада гоблинов-лучников', cr: '1', xp: 200, description: `В густых зарослях у локации «${loc}» натянуты тетивы! Трое разведчиков заняли укрытия на возвышении.`, tactics: 'Стреляют из-за валунов с половинного укрытия (+2 КД) и отступают в чащу.', enemies: [{ name: 'Гоблин-лучник A', ac: 13, hp: 7, initiativeBonus: 2 }, { name: 'Гоблин-лучник B', ac: 13, hp: 7, initiativeBonus: 2 }, { name: 'Вожак шайки', ac: 15, hp: 21, initiativeBonus: 2 }] },
   { name: 'Стая лютых волков', cr: '2', xp: 300, description: `Холодный ветер доносит хриплый рык. Из тумана выступают три тени с горящими глазами, беря отряд в клещи.`, tactics: 'Атакуют с «Тактикой стаи» (преимущество рядом со стайником) и пытаются сбить с ног.', enemies: [{ name: 'Лютый альфа', ac: 14, hp: 37, initiativeBonus: 2 }, { name: 'Серый волк A', ac: 13, hp: 11, initiativeBonus: 2 }, { name: 'Серый волк B', ac: 13, hp: 11, initiativeBonus: 2 }] },
   { name: 'Оживший страж руин', cr: '2', xp: 450, description: `Среди замшелых плит вспыхивает бирюзовая руна, и древняя каменная горгулья с треском отрывается от постамента.`, tactics: 'Защищает алтарь, пытается отбросить ближайшего героя в провал или сбить с ног.', enemies: [{ name: 'Каменный страж', ac: 15, hp: 45, initiativeBonus: 0 }] },
   { name: 'Мародёры на разбитом обозе', cr: '1', xp: 250, description: `Ось купеческой телеги сломана в колее. Из теней с клинками выходят грабители, требуя выкуп за проход.`, tactics: 'Головорез связывает ближним боем, арбалетчик держится за телегой (+2 КД).', enemies: [{ name: 'Головорез с тесаком', ac: 13, hp: 22, initiativeBonus: 1 }, { name: 'Стрелок за телегой', ac: 14, hp: 16, initiativeBonus: 2 }] }
  ];
  return { type: 'encounter', encounter: list[Math.floor(Math.random() * list.length)] };
 }
 if (type === 'loot') {
  const gp = Math.floor(Math.random() * 35) + 12;
  const sp = Math.floor(Math.random() * 45) + 15;
  const presets = [
   { name: 'Тайник путника', tier: 'Обычный', item: { name: 'Зелье лечения (2d4+2 ОЗ)', category: 'potion', description: 'Тёплый рубиновый эликсир со вкусом корицы и мяты.' } },
   { name: 'Шкатулка под полом', tier: 'Ценный', item: { name: 'Огранённый огненный агат (50 зм)', category: 'treasure', description: 'Полупрозрачный самоцвет с переливом углей внутри.' } },
   { name: 'Сумка старого следопыта', tier: 'Обычный', item: { name: 'Светящийся камень маяка', category: 'tool', description: 'Хрустальный осколок, дающий тусклый свет на 15 футов по касанию.' } },
   { name: 'Кольчужный свёрток', tier: 'Редкий', item: { name: 'Свиток Доспеха мага', category: 'quest', description: 'Тонкий пергамент с лазурными рунами защиты (1 круг).' } }
  ];
  const pick = presets[Math.floor(Math.random() * presets.length)];
  return { type: 'loot', loot: { name: pick.name, tier: pick.tier, gold: gp, silver: sp, items: [pick.item] } };
 }
 const npcs = [
  { name: 'Элрик Железнорук', race: 'Дварф', role: 'Бывший наёмник и картограф', attitude: 'Насторожен', trait: 'Шрам через переносицу, говорит рублеными фразами и стучит протезом по столу.', secret: 'Знает тайный обход под крепостью, но скрывает, что в прошлый раз там погиб его брат.' },
  { name: 'Мириэль Теневая', race: 'Полуэльф', role: 'Травница и осведомитель', attitude: 'Нейтральна', trait: 'Говорит шёпотом, постоянно вертит в пальцах серебряную монету.', secret: 'Работает одновременно на городскую стражу и контрабандистов ради лекарства для матери.' },
  { name: 'Бромми Свистун', race: 'Полурослик', role: 'Странствующий торговец древностями', attitude: 'Дружелюбен', trait: 'Весел, сыплет прибаутками и предлагает горячий сбитень.', secret: 'В глубине его телеги под двойным дном спрятана краденая печать баронского дома.' },
  { name: 'Каэлия Ветрокрылая', race: 'Человек', role: 'Учёная жрица-астролог', attitude: 'Загадочна', trait: 'Записывает звёздные знаки углём прямо на манжетах плаща.', secret: 'Ищет древний обелиск, который вот-вот пробудится под ногами у героев.' }
 ];
 return { type: 'npc', npc: npcs[Math.floor(Math.random() * npcs.length)] };
}
export async function transcribe(config,keys,audio,mime,names=[],observe) {
 const log=telemetry(config,'stt',config.sttModel,observe,{audioSeconds:wavSeconds(audio)});
 const isEn=config.language==='en';
 if(config.sttProvider==='gemini') {
  const prompt=isEn
   ?'Accurately transcribe English speech, character names, and numbers. Return only the spoken text without commentary. If no speech, return empty string.'
   :'Точно расшифруй русскую речь, имена персонажей и числа. Верни только произнесённый текст. Не отвечай на сказанное. Если речи нет, верни пустую строку.';
  const r=await pooledRemote(config,keys,'gemini',`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.sttModel)}:generateContent`,{method:'POST',headers:{'Content-Type':'application/json',},body:JSON.stringify({contents:[{parts:[{text:prompt},{inlineData:{mimeType:mime,data:audio.toString('base64')}}]}]})},log);return geminiText(await readJSON(r,log)).trim();
 }
 const groq=config.sttProvider==='groq';
 const hint=(isEn
  ? ('Tabletop roleplaying game Dungeons and Dragons. English speech. Character names: '+names.slice(0,6).join(', ')+'. d20 dice rolls.')
  : ('Настольная игра Dungeons and Dragons. Русская речь. Имена персонажей: '+names.slice(0,6).join(', ')+'. Броски d20.')
 ).slice(0,350);
 let ext='wav';if(mime.includes('mp4')||mime.includes('m4a')||mime.includes('aac'))ext='m4a';else if(mime.includes('webm'))ext='webm';else if(mime.includes('mpeg')||mime.includes('mp3'))ext='mp3';else if(mime.includes('ogg'))ext='ogg';
 const form=new FormData();form.append('file',new Blob([audio],{type:mime}),'speech.'+ext);form.append('model',config.sttModel);form.append('language',isEn?'en':'ru');form.append('prompt',hint);form.append('response_format','json');
 const r=await pooledRemote(config,keys,groq?'groq':'openai',groq?'https://api.groq.com/openai/v1/audio/transcriptions':'https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{},body:form},log);const result=await readJSON(r,log);if(typeof result.text!=='string')throw Error('Сервис распознавания не вернул текст. Повторите запись.');return result.text.trim();
}
export async function speech(config,keys,text,observe) {
 const cleanText=cleanNarrationForTTS(text);
 if(config.ttsProvider==='edge')return edgeSpeech(cleanText,config.forceVoice?(config.edgeVoice||config.voice||'ru-RU-DmitryNeural'):resolveEdgeVoice(config.edgeVoice||config.voice||'ru-RU-DmitryNeural',text));
 if(config.ttsProvider==='elevenlabs'){
  const voiceId=config.elevenVoice||'JBFqnCBsd6RMkjVDRZzb';
  const modelId=config.elevenModel||'eleven_flash_v2_5';
  const log=telemetry(config,'tts',modelId,observe);
  const r=await pooledRemote(config,keys,'elevenlabs',`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,{
   method:'POST',
   headers:{'Content-Type':'application/json'},
   body:JSON.stringify({text:cleanText.slice(0,4000),model_id:modelId,voice_settings:{stability:0.5,similarity_boost:0.8}})
  },log);
  try{return Buffer.from(await r.arrayBuffer());}finally{await log(r,{});}
 }
 const ttsModel=(config.ttsModel==='gpt-4o-mini-tts'||!config.ttsModel)?'tts-1':config.ttsModel;
 const log=telemetry(config,'tts',ttsModel,observe);
 const voice=config.forceVoice?(config.voice||'onyx'):resolveOpenAiVoice(config.voice,text);
 const speed=Number(config.ttsSpeed||1.07);
 const r=await pooledRemote(config,keys,'openai','https://api.openai.com/v1/audio/speech',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:ttsModel,voice,input:cleanText.slice(0,4000),response_format:'mp3',speed})},log);try{return Buffer.from(await r.arrayBuffer());}finally{await log(r,{});}
}

// The project key never leaves the local server. Only the SDP answer reaches the browser.
export async function createLiveSession(config,keys,sdp){
 if(config.provider!=='openai')throw Error('Для Live выберите OpenAI как ведущего');
 if(typeof sdp!=='string'||sdp.length>100000||!sdp.startsWith('v=0'))throw Error('Некорректное SDP');
 const r=await pooledRemote(config,keys,'openai','https://api.openai.com/v1/live/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({session:{model:config.liveModel,instructions:'Ты голосовой посредник русскоязычной игры D&D. Всегда передавай действия игроков, броски и вопросы правил через client delegation мастеру Luna. Не решай исходы, не придумывай состояние мира, не меняй HP, предметы или способности самостоятельно. Озвучивай только полученный результат. При перебивке прекрати речь и выслушай игроков. Не произноси секреты мастера и технические данные.',delegation:{type:'client'}},transport:{type:'webrtc',sdp}})},undefined);
 const data=await r.json();if(!data.session?.id||typeof data.transport?.sdp!=='string')throw Error('Live не вернул SDP ответа');
 return {id:data.session.id,sdp:data.transport.sdp};
}
export async function generateImage(config,keys,prompt,observe){
 const log=telemetry({...config,provider:'openai'},'image',config.imageModel,observe);
 const r=await pooledRemote(config,keys,'openai','https://api.openai.com/v1/images/generations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:config.imageModel,prompt,size:'1024x1024',quality:config.imageQuality,n:1,output_format:'png'})},log);
 const data=await readJSON(r,log);if(!data.data?.[0]?.b64_json)throw Error('OpenAI не вернул изображение');return data;
}

export async function* speechChunks(config,keys,text,observe,signal){
 const cleanText=cleanNarrationForTTS(text);
 if(config.ttsProvider==='edge'){
  yield* edgeSpeechChunks(cleanText,config.forceVoice?(config.edgeVoice||config.voice||'ru-RU-DmitryNeural'):resolveEdgeVoice(config.edgeVoice||config.voice||'ru-RU-DmitryNeural',text),signal);
  return;
 }
 if(config.ttsProvider==='elevenlabs'){
  const voiceId=config.elevenVoice||'JBFqnCBsd6RMkjVDRZzb';
  const modelId=config.elevenModel||'eleven_flash_v2_5';
  const log=telemetry(config,'tts',modelId,observe);
  const r=await pooledRemote(config,keys,'elevenlabs',`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/stream?output_format=mp3_44100_128`,{
   method:'POST',
   signal,
   headers:{'Content-Type':'application/json'},
   body:JSON.stringify({text:cleanText.slice(0,4000),model_id:modelId,voice_settings:{stability:0.5,similarity_boost:0.8}})
  },log);
  try{for await(const chunk of r.body)yield chunk;}finally{await log(r,{});}
  return;
 }
 const ttsModel=(config.ttsModel==='gpt-4o-mini-tts'||!config.ttsModel)?'tts-1':config.ttsModel;
 const log=telemetry(config,'tts',ttsModel,observe);
 const voice=config.forceVoice?(config.voice||'onyx'):resolveOpenAiVoice(config.voice,text);
 const speed=Number(config.ttsSpeed||1.07);
 const r=await pooledRemote(config,keys,'openai','https://api.openai.com/v1/audio/speech',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({model:ttsModel,voice,input:cleanText.slice(0,4000),response_format:'mp3',speed})},log);
 try{for await(const chunk of r.body)yield chunk;}finally{await log(r,{});}
}
