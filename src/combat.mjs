import {randomUUID} from 'node:crypto';
import {integer,triggerConcentrationCheck} from './rules.mjs';

export function syncEnemyTokenStats(c,enemy){
 if(!enemy?.id||!Array.isArray(c?.maps))return;
 for(const m of c.maps){
  for(const t of m.tokens||[]){
   if(t.id===enemy.id&&t.kind==='enemy'){
    if(Number.isInteger(enemy.hp))t.hp=enemy.hp;
    if(Number.isInteger(enemy.maxHp))t.maxHp=enemy.maxHp;
    if(Number.isInteger(enemy.ac))t.ac=enemy.ac;
   }
  }
 }
}
// Hero statistics have one source of truth: the character sheet.
export function combatView(c){
 if(!c.initiative)return null;
 return {...c.initiative,combatants:(c.initiative.combatants||[]).map(cb=>{
  if(cb.kind!=='hero')return {...cb,ac:cb.ac??12};
  const h=c.characters.find(x=>x.id===(cb.characterId||cb.id));
  return h?{...cb,hp:h.hp,maxHp:h.maxHp,tempHp:h.tempHp||0,ac:h.ac}:cb;
 })};
}
export function performAttack(c,input){
 const init=c.initiative;
 if(!init?.active||!Array.isArray(init.combatants)||!init.combatants.length)throw Error('Сначала начните бой');
 if(c.pending||c.reaction||c.delivery||c.proposals?.length)throw Error('Сначала завершите текущий бросок, угрозу, озвучку или изменения HP');
 const actor=init.combatants.find(x=>x.id===input.actorId);
 const target=init.combatants.find(x=>x.id===input.targetId);
 if(!actor||!target||actor.id===target.id)throw Error('Выберите разных действующего участника и цель');
 if(init.combatants[init.turnIndex]?.id!==actor.id)throw Error('Сейчас ход другого участника');
 const actorHero=actor.kind==='hero'?c.characters.find(h=>h.id===(actor.characterId||actor.id)):null;
 const targetHero=target.kind==='hero'?c.characters.find(h=>h.id===(target.characterId||target.id)):null;
 if(actor.kind==='hero'&&!actorHero||target.kind==='hero'&&!targetHero)throw Error('Персонаж участника не найден');
 if((actorHero?.hp??actor.hp??0)<=0)throw Error('Участник с 0 HP не может атаковать');
 const mode=input.mode||'normal';
 if(!['normal','advantage','disadvantage'].includes(mode))throw Error('Неизвестный режим броска');
 if(!Array.isArray(input.rolls)||input.rolls.length!==(mode==='normal'?1:2))throw Error(mode==='normal'?'Укажите один результат d20':'Укажите оба результата d20');
 input.rolls.forEach(n=>integer(n,1,20,'Результат d20'));
 const natural=mode==='advantage'?Math.max(...input.rolls):mode==='disadvantage'?Math.min(...input.rolls):input.rolls[0];
 const attackBonus=integer(input.attackBonus,-20,50,'Бонус атаки');
 const damage=integer(input.damage,0,9999,'Полный урон');
 const ac=integer(targetHero?.ac??target.ac??12,0,50,'КД цели');
 const total=natural+attackBonus,critical=natural===20,hit=critical||(natural!==1&&total>=ac);
 const hpBefore=targetHero?.hp??target.hp;
 integer(hpBefore,0,9999,'HP цели');
 let absorbedTempHp=0,hpAfter=hpBefore,concCheck=null;
 if(hit){
  if(targetHero){absorbedTempHp=Math.min(targetHero.tempHp||0,damage);targetHero.tempHp=(targetHero.tempHp||0)-absorbedTempHp;targetHero.hp=Math.max(0,targetHero.hp-(damage-absorbedTempHp));if(!targetHero.hp)targetHero.concentration='';else concCheck=triggerConcentrationCheck(c,targetHero,damage);hpAfter=targetHero.hp;}
  else {target.hp=Math.max(0,target.hp-damage);hpAfter=target.hp;syncEnemyTokenStats(c,target);}
 }
 const result={actorId:actor.id,targetId:target.id,actorName:actorHero?.name||actor.name,targetName:targetHero?.name||target.name,rolls:[...input.rolls],mode,natural,attackBonus,total,ac,hit,critical,damage:hit?damage:0,absorbedTempHp,hpBefore,hpAfter,label:String(input.label||'Атака').trim().slice(0,100),...(concCheck?{concentrationCheck:concCheck}:{})};
 c.journal.push({id:randomUUID(),role:'system',text:`⚔️ ${result.actorName} → ${result.targetName}: ${result.label}, d20 ${natural} + ${attackBonus} = ${total} против КД ${ac}; ${hit?(critical?'критическое попадание':'попадание')+', урон '+damage+(absorbedTempHp?' (временные HP поглотили '+absorbedTempHp+')':''):'промах'}. HP цели ${hpBefore} → ${hpAfter}.${concCheck?` Требуется спасбросок Телосложения (Сл ${concCheck.dc}) для концентрации!`:''}`,at:new Date().toISOString()});
 return result;
}
