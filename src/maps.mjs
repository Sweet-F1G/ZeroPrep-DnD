import {integer,findHero} from './rules.mjs';
const text=(v,n)=>String(v||'').trim().slice(0,n);
const TERRAIN_TYPES=new Set(['wall','water','deep-water','river','forest','road','fire','stone','pit','bridge','door','settlement','mountain','ruins','altar','swamp','wood','grass','sand','snow']);
const BIOMES=new Set(['dungeon','forest','tavern','city','mountains','coast','ruins','overworld','cavern','shelter']);
const ROUTE_STYLES=new Set(['road','river','trail','sea']);

export function inferBiome(name='',description='',kind='tactical'){
 const t=`${name} ${description}`.toLowerCase();
 if(/таверн|трактир|бар|столов|tavern|inn/.test(t))return 'tavern';
 if(/пещер|грот|шахт|cavern|cave|mine/.test(t))return 'cavern';
 if(/лес|чащ|рощ|пущ|forest|woods/.test(t))return 'forest';
 if(/гор|перевал|пик|хреб|mountain|peak|pass/.test(t))return 'mountains';
 if(/море|берег|порт|маяк|остров|coast|shore|sea|harbor/.test(t))return 'coast';
 if(/город|квартал|улиц|площад|столиц|city|town|market|street/.test(t))return 'city';
 if(/руин|башн|храм|замок|крепост|склеп|катакомб|ruin|tower|crypt|dungeon|temple|castle/.test(t))return 'ruins';
 if(/блок|гермодвер|бункер|отсек|shelter|bunker/.test(t))return 'shelter';
 return kind==='world'?'overworld':'dungeon';
}

export function gameMap(value,c){
 const camp=Array.isArray(c)?{characters:c}:c;
 const id=text(value.id,100),name=text(value.name,120);if(!id||!name)throw Error('Карта требует постоянный id и название');
 const width=integer(value.width??12,2,40),height=integer(value.height??12,2,40);
 const feetPerCell=integer(value.feetPerCell??5,1,100000);
 if(!Array.isArray(value.tokens||[])||(value.tokens||[]).length>100)throw Error('Не больше 100 маркеров на карте');
 const tokens=(value.tokens||[]).map(t=>{
  const hero=t.characterId?findHero(camp,t.characterId):null;
  if(t.characterId&&!hero)throw Error('Герой маркера не найден');
  const characterId=hero?hero.id:null;
  const tid=text(t.id,100);if(!tid)throw Error('Маркер требует id');
  const out={id:tid,label:text(t.label,80),characterId,x:integer(t.x,0,width-1),y:integer(t.y,0,height-1),kind:['hero','enemy','npc','object','marker'].includes(t.kind)?t.kind:'object'};
  if(t.size!==undefined&&[1,2,3].includes(Number(t.size))&&Number(t.size)!==1)out.size=Number(t.size);
  if(Number.isInteger(t.hp)&&t.hp>=0&&t.hp<=9999)out.hp=t.hp;
  if(Number.isInteger(t.maxHp)&&t.maxHp>=1&&t.maxHp<=9999)out.maxHp=t.maxHp;
  if(Number.isInteger(t.ac)&&t.ac>=0&&t.ac<=50)out.ac=t.ac;
  if(t.color&&/^#[0-9a-f]{3,6}$/i.test(String(t.color)))out.color=String(t.color);
  return out;
 });
 const fogOfWar=typeof value.fogOfWar==='boolean'?value.fogOfWar:false;
 const revealedCells=Array.isArray(value.revealedCells)?value.revealedCells.slice(0,1600):[];
 const description=text(value.description,3000);
 const map={id,name,width,height,feetPerCell,description,tokens,fogOfWar,revealedCells};
 if(value.kind==='world'||value.kind==='tactical')map.kind=value.kind;
 if(value.biome&&BIOMES.has(value.biome))map.biome=value.biome;
 if(Array.isArray(value.terrain)&&value.terrain.length){
  const seenCell=new Set();
  map.terrain=value.terrain.slice(0,800).flatMap(cell=>{
   if(!cell||!TERRAIN_TYPES.has(cell.type))return [];
   const x=Number(cell.x),y=Number(cell.y);
   if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||x>=width||y<0||y>=height)return [];
   const k=`${x},${y}`;if(seenCell.has(k))return [];seenCell.add(k);
   const entry={x,y,type:cell.type};
   if(cell.label)entry.label=text(cell.label,60);
   if(Number.isInteger(cell.elevation)&&cell.elevation>=-20&&cell.elevation<=100)entry.elevation=cell.elevation;
   return [entry];
  });
 }
 if(Array.isArray(value.routes)&&value.routes.length){
  map.routes=value.routes.slice(0,80).flatMap(rt=>{
   if(!rt||!Array.isArray(rt.from)||!Array.isArray(rt.to)||rt.from.length<2||rt.to.length<2)return [];
   const [x1,y1]=rt.from.map(Number),[x2,y2]=rt.to.map(Number);
   if([x1,y1,x2,y2].some(n=>!Number.isInteger(n))||x1<0||x1>=width||x2<0||x2>=width||y1<0||y1>=height||y2<0||y2>=height)return [];
   return [{from:[x1,y1],to:[x2,y2],style:ROUTE_STYLES.has(rt.style)?rt.style:'road',...(rt.label?{label:text(rt.label,60)}:{})}];
  });
 }
 return map;
}

export function mapAction(c,a){
 c.maps??=[];
 if(a.type==='map.remove'){if(!c.maps.some(m=>m.id===a.mapId))throw Error('Карта не найдена');c.maps=c.maps.filter(m=>m.id!==a.mapId);return 'Карта удалена';}
 const i=c.maps.findIndex(m=>m.id===a.map?.id),map=gameMap({...c.maps[i],...a.map},c);if(i<0){if(c.maps.length>=30)throw Error('Не больше 30 карт');c.maps.push(map);}else c.maps[i]=map;return `Карта: ${map.name} · маркеров ${map.tokens.length}`;
}

export function moveMapToken(c,{mapId,tokenId,x,y}){
 const idx=(c.maps||[]).findIndex(m=>m.id===mapId);
 const map=idx>=0?c.maps[idx]:c.maps?.[0];
 if(!map)throw Error('Карта не найдена');
 const nx=integer(Number(x),0,map.width-1,'Координата X');
 const ny=integer(Number(y),0,map.height-1,'Координата Y');
 const tIdx=(map.tokens||[]).findIndex(t=>t.id===tokenId);
 if(tIdx<0)throw Error('Фигурка не найдена на карте');
 const token=map.tokens[tIdx];
 const from={x:token.x,y:token.y};
 const distCells=Math.max(Math.abs(nx-from.x),Math.abs(ny-from.y));
 const distFeet=distCells*(map.feetPerCell||5);
 token.x=nx;token.y=ny;
 return {map:gameMap(map,c),token,from,to:{x:nx,y:ny},distCells,distFeet};
}
