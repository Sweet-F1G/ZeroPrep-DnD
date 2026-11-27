import test from 'node:test';
import assert from 'node:assert/strict';
import {makeCampaign,checkpoint,undo} from '../engine.mjs';
import {combatView,performAttack} from '../combat.mjs';
import {dmAction,worldRecord} from '../dm-state.mjs';

function fixture(){
 const c=makeCampaign({name:'Battle',characters:[{name:'Hero',hp:20,maxHp:20,tempHp:5,ac:15}]});
 const h=c.characters[0];
 c.initiative={active:true,round:1,turnIndex:0,combatants:[{id:h.id,characterId:h.id,kind:'hero',name:h.name,hp:20,maxHp:20},{id:'foe',kind:'enemy',name:'Foe',hp:15,maxHp:15,ac:13}]};
 return c;
}
const attack=(c,patch={})=>performAttack(c,{actorId:c.initiative.combatants[0].id,targetId:'foe',rolls:[10],attackBonus:3,damage:6,...patch});

test('physical attack, miss and critical use AC and natural 1/20',()=>{
 let c=fixture();let r=attack(c);assert.equal(r.hit,true);assert.equal(r.total,13);assert.equal(c.initiative.combatants[1].hp,9);
 c=fixture();r=attack(c,{rolls:[1],attackBonus:50});assert.equal(r.hit,false);assert.equal(c.initiative.combatants[1].hp,15);
 c=fixture();r=attack(c,{rolls:[20],attackBonus:-20,damage:11});assert.equal(r.hit,true);assert.equal(r.critical,true);assert.equal(c.initiative.combatants[1].hp,4);
});
test('advantage and disadvantage use both physical rolls and validate before damage',()=>{
 let c=fixture();assert.equal(attack(c,{mode:'advantage',rolls:[2,15]}).natural,15);
 c=fixture();assert.equal(attack(c,{mode:'disadvantage',rolls:[2,15]}).hit,false);
 c=fixture();assert.throws(()=>attack(c,{mode:'advantage',rolls:[12]}));assert.equal(c.initiative.combatants[1].hp,15);
 assert.throws(()=>attack(c,{damage:-1}));assert.throws(()=>attack(c,{actorId:'foe',targetId:c.characters[0].id}));
});
test('enemy damage consumes temporary HP first, updates live combat view and can be undone',()=>{
 const c=fixture(),h=c.characters[0];c.initiative.turnIndex=1;checkpoint(c);
 const r=performAttack(c,{actorId:'foe',targetId:h.id,rolls:[14],mode:'normal',attackBonus:1,damage:8});
 assert.equal(r.absorbedTempHp,5);assert.equal(h.hp,17);assert.equal(h.tempHp,0);assert.equal(combatView(c).combatants[0].hp,17);
 undo(c);assert.equal(c.characters[0].hp,20);assert.equal(c.characters[0].tempHp,5);assert.equal(c.initiative.combatants[1].hp,15);
});
test('blocks competing pending actions; no changes to HP',()=>{
 for(const field of ['pending','reaction','delivery']){const c=fixture();c[field]={id:'x'};assert.throws(()=>attack(c));assert.equal(c.initiative.combatants[1].hp,15);}
 const c=fixture();c.proposals=[{}];assert.throws(()=>attack(c));
});
test('ending AI encounter closes tactical initiative',()=>{
 const c=fixture();c.encounter={active:true};dmAction(c,{type:'encounter.end'},'event');assert.equal(c.encounter.active,false);assert.equal(c.initiative,null);
});
test('world aliases are bounded and old cards remain valid',()=>{
 assert.deepEqual(worldRecord({kind:'npc',name:'Mira'},'x').aliases,[]);
 const w=worldRecord({kind:'npc',name:'Mira',aliases:['',' Мира ',42,...Array(20).fill('x'.repeat(120))]},'x');
 assert.equal(w.aliases.length,12);assert.equal(w.aliases[0],'Мира');assert.equal(w.aliases[1].length,100);
});
