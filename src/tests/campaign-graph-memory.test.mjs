import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {makeCampaign} from '../engine.mjs';
import {worldRecord,publicDM} from '../dm-state.mjs';
import {memoryContext,recallWorldGraph,searchArchive} from '../memory.mjs';
import {campaignContext} from '../context.mjs';
import {cachedCampaignContext,stableJSON} from '../openai-context.mjs';
import {createCampaignStore} from '../campaign-store.mjs';
const entry=(input,source='evt-source')=>worldRecord(input,source);
function fixture(){
 const c=makeCampaign({name:'Память',characters:[{name:'Лира'}]});
 c.dm.world=[
  entry({id:'npc',kind:'npc',name:'Ирена',aliases:['Серая лиса'],description:'Глава башни',links:['tower','secret'],state:'active'}),
  entry({id:'tower',kind:'place',name:'Башня',description:'Старая крепость',links:[],state:'closed',deadlineMinutes:42}),
  entry({id:'debt',kind:'debt',name:'Долг дозору',description:'Плата за проход',links:['npc'],state:'active',deadlineMinutes:80}),
  entry({id:'clock',kind:'clock',name:'Шторм',state:'active',stage:'До полуночи',deadlineMinutes:90,links:[]}),
  entry({id:'secret',kind:'quest',name:'Тайный заговор',description:'Секретная развязка',visibility:'gm',links:[]})
 ];
 c.memory=[{id:'promise',kind:'promise',title:'Клятва',text:'Вернуть компас',status:'active',sourceId:'evt-source',deadlineMinutes:55}];
 c.journal=[{id:'evt-source',role:'user',text:'Ирена попросила вернуть компас.'},{id:'now',role:'user',text:'Что известно про Серую лису?'}];
 return c;
}
test('cache retains every world kind and evolving fields without invalidating stable reference',()=>{
 const c=fixture(),a=cachedCampaignContext(c),before=structuredClone(c);
 for(const id of ['npc','tower','debt','clock','secret'])assert.ok(a.reference.world.some(w=>w.id===id),id);
 assert.equal(a.state.dm.world.find(w=>w.id==='tower').deadlineMinutes,42);
 assert.equal(a.state.dm.world.find(w=>w.id==='secret').visibility,'gm');
 assert.equal(a.state.dm.world.find(w=>w.id==='debt').sourceId,'evt-source');
 c.dm.world[1].state='open';c.dm.world[1].deadlineMinutes=100;c.dm.world[1].location='Гавань';c.dm.world[1].links=['npc'];
 const b=cachedCampaignContext(c);assert.equal(stableJSON(a.reference),stableJSON(b.reference));
 const tower=b.state.dm.world.find(w=>w.id==='tower');assert.equal(tower.state,'open');assert.equal(tower.deadlineMinutes,100);assert.equal(tower.location,'Гавань');assert.deepEqual(tower.links,['npc']);
 assert.equal(before.dm.world[1].state,'closed');
});
test('alias graph recall includes linked records in either direction, provenance and obligations',()=>{
 const c=fixture(),before=structuredClone(c),graph=recallWorldGraph(c,'Серая лиса');
 assert.equal(graph[0].id,'npc');assert.equal(graph[0].match,'direct');
 assert.equal(graph.find(x=>x.id==='tower').via,'npc');assert.equal(graph.find(x=>x.id==='debt').via,'npc');
 const ctx=memoryContext(c,'Серая лиса');assert.equal(ctx.obligations[0].deadlineMinutes,55);
 assert.equal(ctx.sources[0].id,'evt-source');assert.match(ctx.sources[0].text,/компас/);
 assert.ok(searchArchive(c,'Серая лиса',20).some(x=>x.id==='tower'&&x.kind==='world'));
 assert.equal(campaignContext(c).dm.world.find(w=>w.id==='npc').aliases[0],'Серая лиса');assert.deepEqual(c,before);
});
test('graph is bounded, terminates cycles and filtered world cannot reveal hidden records or their IDs',()=>{
 const c=fixture();c.dm.world[1].links=['npc'];
 assert.ok(recallWorldGraph(c,'Серая лиса',{limit:2}).length<=2);
 const filtered={...c,dm:publicDM(c.dm)},graph=recallWorldGraph(filtered,'Серая лиса');
 assert.ok(!JSON.stringify(graph).includes('secret'));assert.ok(!JSON.stringify(searchArchive(filtered,'Серая лиса',20)).includes('secret'));
});
test('record aliases survive the existing SQLite campaign store',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'skazitel-graph-'));let store;
 try{store=await createCampaignStore(dir);const c=fixture();await store.save([c]);const loaded=store.load()[0];assert.deepEqual(loaded.dm.world[0].aliases,['Серая лиса']);assert.equal(recallWorldGraph(loaded,'Серая лиса')[0].id,'npc');}
 finally{store?.close();await rm(dir,{recursive:true,force:true});}
});
test('long-session recall separates current state from historical source and retains privacy tags',()=>{
 const c=fixture();c.dm.world[0].state='retired';c.dm.world[0].stage='Отказалась от поста';
 c.dm.world[0].visibility='gm';c.journal[0]={id:'evt-source',role:'user',text:'Ирена — глава башни.',isWhisper:true,characterId:c.characters[0].id,characterName:'Лира'};
 for(let i=0;i<200;i++)c.journal.push({id:'filler'+i,role:'assistant',text:'Проходит время.'});
 c.journal.push({id:'now2',role:'user',text:'Что стало с Серая лиса?'});
 const ctx=campaignContext(c),current=ctx.memory.graph.find(n=>n.id==='npc');
 assert.equal(current.state,'retired');assert.equal(current.stage,'Отказалась от поста');assert.equal(current.visibility,'gm');
 assert.ok(ctx.memory.graph.some(n=>n.id==='tower'));assert.equal(ctx.memory.sources[0].historical,true);assert.equal(ctx.memory.sources[0].isWhisper,true);assert.equal(ctx.memory.sources[0].characterId,c.characters[0].id);
 assert.equal(cachedCampaignContext(c).state.dm.world.find(n=>n.id==='npc').state,'retired');
 const oldMessage=ctx.journal.find(e=>e.id==='evt-source');assert.equal(oldMessage.isWhisper,true);assert.equal(oldMessage.characterId,c.characters[0].id);
 const oldSearch=searchArchive(c,'глава башни',30).find(e=>e.id==='evt-source');assert.equal(oldSearch.isWhisper,true);
});
test('active combat snapshot uses live hero HP and recent attack only from this encounter',()=>{
 const c=fixture(),hero=c.characters[0];hero.hp=7;hero.ac=16;hero.tempHp=3;
 c.initiative={active:true,round:2,turnIndex:0,combatants:[{id:hero.id,characterId:hero.id,name:hero.name,kind:'hero',hp:20,ac:10},{id:'ogre',name:'Огр',kind:'enemy',hp:8,maxHp:20,ac:11}]};
 c.journal.push({id:'battle',role:'system',text:'⚔️ Начало боя! Раунд 1.'},{id:'attack',role:'system',text:'⚔️ Лира → Огр: Атака, d20 14 + 2 = 16 против КД 11; попадание, урон 5. HP цели 13 → 8.'});
 const tactical=campaignContext(c).tactical;assert.equal(tactical.round,2);assert.equal(tactical.activeCombatantId,hero.id);assert.equal(tactical.combatants[0].hp,7);assert.equal(tactical.combatants[0].ac,16);assert.equal(tactical.combatants[0].tempHp,3);assert.equal(tactical.combatants[1].hp,8);assert.equal(tactical.lastAttack.id,'attack');
 assert.deepEqual(cachedCampaignContext(c).state.tactical,tactical);
 c.journal.push({id:'newbattle',role:'system',text:'⚔️ Начало боя! Раунд 1.'});assert.equal(campaignContext(c).tactical.lastAttack,undefined);
 c.initiative={active:true,round:1,turnIndex:0,order:[{id:hero.id,kind:'hero',characterId:hero.id,name:hero.name,hp:1}]};assert.equal(campaignContext(c).tactical.combatants[0].hp,7);
 c.initiative.active=false;assert.equal(campaignContext(c).tactical,null);
});
