// Deterministic Campaign Knowledge Graph Engine (Graphify-inspired)
// Builds typed nodes, weighted causal edges, community threads, and God Nodes
// with bilingual RU/EN stemming for exact promise, event, and lore recall.

const RU_STOPWORDS = new Set([
 'что','как','это','кто','меня','тебя','него','нее','него','нас','вас','них',
 'мастер','сказитель','герой','герои','делает','делаю','идет','иду','сказал',
 'говорит','спросил','хочу','буду','будем','может','очень','после','перед',
 'через','между','чтобы','когда','если','тогда','потом','рядом','внутри',
 'снаружи','вокруг','туда','сюда','здесь','один','одна','одно','свой','своя'
]);

const EN_STOPWORDS = new Set([
 'the','and','that','this','with','from','into','your','what','when','where',
 'which','their','there','about','would','could','should','have','has','had',
 'will','were','been','being','hero','heroes','master','player','says','said'
]);

export function normalizeText(text){
 return String(text || '')
  .toLowerCase()
  .replace(/ё/g, 'е')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();
}

export function stemToken(raw){
 let w = String(raw || '').toLowerCase().replace(/ё/g, 'е').trim();
 if (w.length < 4) return w;
 if (/^[а-я]+$/.test(w)) {
  const ruSuffixes = [
   'остями','остью','ением','анием','ание','ение','иями','ями','ами',
   'ого','его','ому','ему','ыми','ими','иях','иям','ую','юю','ой','ей',
   'ий','ый','ая','яя','ое','ее','ые','ие','ов','ев','ам','ям','ом','ем',
   'ах','ях','ть','ал','ял','ил','ел','ул','ла','ло','ли','ут','ют','ат','ят',
   'ет','ит','ь','а','я','у','ю','е','и','о','ы'
  ];
  for (const s of ruSuffixes) {
   if (w.endsWith(s) && w.length - s.length >= 3) {
    w = w.slice(0, -s.length);
    break;
   }
  }
  return w;
 }
 if (/^[a-z]+$/.test(w)) {
  const enSuffixes = ['ations','ation','ments','ment','ness','ings','ing','ies','ied','ves','ed','es','ly','er','s'];
  for (const s of enSuffixes) {
   if (w.endsWith(s) && w.length - s.length >= 3) {
    w = w.slice(0, -s.length);
    break;
   }
  }
  return w;
 }
 return w;
}

export function extractTerms(text){
 const tokens = normalizeText(text).split(/\s+/).filter(w => w.length >= 3 && !RU_STOPWORDS.has(w) && !EN_STOPWORDS.has(w));
 const exact = [...new Set(tokens)];
 const stems = [...new Set(tokens.map(stemToken).filter(s => s.length >= 3))];
 return { exact, stems };
}

export function scoreTextMatch(targetText, queryTerms){
 const { exact: qExact, stems: qStems } = typeof queryTerms === 'string' ? extractTerms(queryTerms) : queryTerms;
 if (!targetText || (!qExact.length && !qStems.length)) return 0;
 const { exact: tExact, stems: tStems } = extractTerms(targetText);
 const exactSet = new Set(tExact);
 const stemSet = new Set(tStems);
 let score = 0;
 for (const w of qExact) if (exactSet.has(w)) score += 6;
 for (const s of qStems) if (stemSet.has(s)) score += 3;
 return score;
}

const WORLD_RELATION = {
 quest: 'TIED_TO_QUEST',
 clue: 'CLUE_FOR',
 clock: 'TICKING_WITH',
 debt: 'OWED_IN',
 relationship: 'BONDED_WITH',
 faction: 'AFFILIATED_WITH',
 place: 'LOCATED_AT',
 npc: 'CONNECTED_TO'
};

export function buildCampaignGraph(campaign, { includeGm = true } = {}){
 const c = campaign || {};
 const nodes = new Map();
 const edges = [];
 const seenEdge = new Set();

 const addNode = (node) => {
  if (!node?.id || nodes.has(node.id)) return;
  nodes.set(node.id, {
   ...node,
   stems: extractTerms([node.label, ...(node.aliases || []), node.text || '', node.location || ''].join(' '))
  });
 };

 const addEdge = (from, to, relation, weight = 1, meta = {}) => {
  if (!from || !to || from === to || !nodes.has(from) || !nodes.has(to)) return;
  const key = `${from}|${relation}|${to}`;
  if (seenEdge.has(key)) return;
  seenEdge.add(key);
  edges.push({ from, to, relation, weight, ...meta });
 };

 // 1. Heroes
 for (const h of c.characters || []) {
  addNode({
   id: `hero:${h.id}`,
   rawId: h.id,
   kind: 'hero',
   label: h.name || 'Hero',
   sublabel: [h.className, h.level ? `Lvl ${h.level}` : ''].filter(Boolean).join(' '),
   text: [h.bio?.background, h.bio?.goals, h.notes].filter(Boolean).join(' ').slice(0, 400),
   status: h.hp === 0 ? 'down' : 'active',
   visibility: 'party'
  });
 }

 // 2. World records (NPCs, Places, Factions, Quests, Clues, Clocks, Debts, Relationships)
 const rawWorld = Array.isArray(c.dm?.world) ? c.dm.world : [];
 const visibleWorld = includeGm ? rawWorld : rawWorld.filter(w => w && w.visibility !== 'gm');
 const worldByRawId = new Map();
 const placeNodes = [];

 for (const w of visibleWorld) {
  if (!w?.id || !w?.name) continue;
  const nodeId = `world:${w.id}`;
  worldByRawId.set(w.id, nodeId);
  addNode({
   id: nodeId,
   rawId: w.id,
   kind: w.kind || 'npc',
   label: w.name,
   aliases: Array.isArray(w.aliases) ? w.aliases : [],
   sublabel: [w.attitude, w.stage].filter(Boolean).join(' · '),
   text: w.description || '',
   location: w.location || '',
   status: w.state || 'active',
   deadlineMinutes: w.deadlineMinutes ?? null,
   sourceId: w.sourceId || '',
   visibility: w.visibility || 'party'
  });
  if (w.kind === 'place') placeNodes.push(nodes.get(nodeId));
 }

 // 3. Memory records (Promises, Quests, Facts, Rumors)
 const memories = Array.isArray(c.memory) ? c.memory : [];
 for (const m of memories) {
  if (!m?.id) continue;
  const nodeId = `memory:${m.id}`;
  addNode({
   id: nodeId,
   rawId: m.id,
   kind: m.kind || 'fact',
   label: m.title || String(m.text || '').slice(0, 60),
   sublabel: m.status || 'active',
   text: m.text || '',
   status: m.status || 'active',
   actorId: m.actorId || '',
   target: m.target || '',
   deadlineMinutes: m.deadlineMinutes ?? null,
   sourceId: m.sourceId || '',
   visibility: 'party'
  });
 }

 // 4. Significant items (quest items, artifacts, treasures)
 for (const it of c.inventory || []) {
  if (!it?.id) continue;
  if (!['quest', 'treasure'].includes(it.category) && !it.attuned) continue;
  const nodeId = `item:${it.id}`;
  addNode({
   id: nodeId,
   rawId: it.id,
   kind: 'item',
   label: it.name,
   sublabel: it.category,
   text: it.description || '',
   status: it.equipped ? 'equipped' : 'carried',
   visibility: 'party'
  });
  if (it.carrierId && it.carrierId !== 'group') {
   addEdge(nodeId, `hero:${it.carrierId}`, 'CARRIED_BY', 1.8, { visibility: 'party' });
  }
 }

 // 5. Explicit edges from World links & locations
 for (const w of visibleWorld) {
  const fromId = worldByRawId.get(w.id);
  if (!fromId) continue;
  for (const linkedRawId of Array.isArray(w.links) ? w.links : []) {
   const toId = worldByRawId.get(linkedRawId);
   if (!toId) continue;
   const targetNode = nodes.get(toId);
   const rel = WORLD_RELATION[targetNode?.kind] || 'LINKED_TO';
   addEdge(fromId, toId, rel, 2.5, { visibility: (w.visibility === 'gm' || targetNode?.visibility === 'gm') ? 'gm' : 'party' });
  }
  if (w.location) {
   for (const place of placeNodes) {
    if (place.rawId === w.id) continue;
    const placeNames = [place.label, ...(place.aliases || [])].filter(Boolean);
    if (placeNames.some(pn => scoreTextMatch(w.location, pn) >= 6 || normalizeText(w.location) === normalizeText(pn))) {
     addEdge(fromId, place.id, 'LOCATED_AT', 2.0, { visibility: w.visibility || 'party' });
    }
   }
  }
 }

 // 6. Explicit & inferred edges for Promises / Quests / Facts
 const entityCandidates = [...nodes.values()].filter(n => ['hero', 'npc', 'place', 'faction', 'quest', 'item'].includes(n.kind));

 for (const m of memories) {
  const memId = `memory:${m.id}`;
  if (!nodes.has(memId)) continue;
  const urgentBoost = ['active', 'overdue'].includes(m.status) && ['promise', 'quest'].includes(m.kind) ? 1.5 : 0;

  if (m.actorId && nodes.has(`hero:${m.actorId}`)) {
   addEdge(`hero:${m.actorId}`, memId, m.kind === 'promise' ? 'SWORE_VOW' : 'UNDERTAKING', 3.0 + urgentBoost, { visibility: 'party' });
  }
  if (m.target) {
   for (const cand of entityCandidates) {
    const names = [cand.label, ...(cand.aliases || [])].filter(Boolean);
    if (names.some(nm => scoreTextMatch(m.target, nm) >= 3)) {
     addEdge(memId, cand.id, m.kind === 'promise' ? 'PROMISED_TO' : 'DIRECTED_AT', 3.0 + urgentBoost, { visibility: cand.visibility });
    }
   }
  }
  // Entity auto-linking by stem/name mention inside memory text
  const combined = `${m.title || ''} ${m.text || ''}`;
  for (const cand of entityCandidates) {
   const names = [cand.label, ...(cand.aliases || [])].filter(n => n && n.length >= 3);
   const matched = names.some(nm => {
    const nNorm = normalizeText(nm);
    if (normalizeText(combined).includes(nNorm)) return true;
    const nStems = extractTerms(nm).stems;
    const mStems = new Set(extractTerms(combined).stems);
    return nStems.length > 0 && nStems.every(s => mStems.has(s));
   });
   if (matched) {
    addEdge(memId, cand.id, 'INVOLVES', 1.6 + urgentBoost * 0.5, { visibility: cand.visibility });
   }
  }
 }

 // 7. Cross-link world entities whose descriptions mention other world entities/heroes
 for (const w of visibleWorld) {
  const fromId = worldByRawId.get(w.id);
  if (!fromId || !w.description) continue;
  for (const cand of entityCandidates) {
   if (cand.id === fromId) continue;
   const names = [cand.label, ...(cand.aliases || [])].filter(n => n && n.length >= 4);
   const wNorm = normalizeText(w.description);
   if (names.some(nm => wNorm.includes(normalizeText(nm)))) {
    const vis = (w.visibility === 'gm' || cand.visibility === 'gm') ? 'gm' : 'party';
    addEdge(fromId, cand.id, 'MENTIONS', 1.1, { visibility: vis });
   }
  }
 }

 // 8. Compute Weighted Degree Centrality (God Nodes)
 const degree = new Map();
 const adj = new Map();
 for (const id of nodes.keys()) {
  degree.set(id, 0);
  adj.set(id, []);
 }
 for (const e of edges) {
  degree.set(e.from, (degree.get(e.from) || 0) + e.weight);
  degree.set(e.to, (degree.get(e.to) || 0) + e.weight);
  adj.get(e.from).push({ nodeId: e.to, edge: e, dir: 'out' });
  adj.get(e.to).push({ nodeId: e.from, edge: e, dir: 'in' });
 }

 for (const [id, n] of nodes) {
  n.degree = Number((degree.get(id) || 0).toFixed(2));
 }

 const godNodes = [...nodes.values()]
  .filter(n => n.degree > 0)
  .sort((a, b) => b.degree - a.degree)
  .slice(0, 6)
  .map(n => ({ id: n.id, rawId: n.rawId, kind: n.kind, name: n.label, degree: n.degree, status: n.status, visibility: n.visibility }));

 // 9. Connected Components / Story Threads (Communities)
 const visited = new Set();
 const communities = [];
 for (const id of nodes.keys()) {
  if (visited.has(id)) continue;
  const neighbors = adj.get(id) || [];
  if (!neighbors.length) continue;
  const cluster = [];
  const queue = [id];
  visited.add(id);
  let totalWeight = 0;
  while (queue.length) {
   const cur = queue.shift();
   cluster.push(cur);
   totalWeight += degree.get(cur) || 0;
   for (const { nodeId } of adj.get(cur) || []) {
    if (!visited.has(nodeId)) {
     visited.add(nodeId);
     queue.push(nodeId);
    }
   }
  }
  if (cluster.length >= 2) {
   communities.push({
    id: `thread-${communities.length + 1}`,
    size: cluster.length,
    weight: Number(totalWeight.toFixed(1)),
    hub: cluster.map(nid => nodes.get(nid)).sort((a, b) => b.degree - a.degree)[0]?.label || '',
    nodeIds: cluster
   });
  }
 }
 communities.sort((a, b) => b.weight - a.weight);

 return {
  nodes: [...nodes.values()].map(({ stems, ...rest }) => rest),
  nodeMap: nodes,
  edges,
  adj,
  godNodes,
  communities,
  stats: {
   nodeCount: nodes.size,
   edgeCount: edges.length,
   activePromises: memories.filter(m => m.kind === 'promise' && ['active', 'overdue'].includes(m.status)).length,
   overduePromises: memories.filter(m => m.kind === 'promise' && m.status === 'overdue').length,
   communityCount: communities.length
  }
 };
}

export function queryMemoryGraph(campaign, query, { limit = 14, includeGm = true, maxHops = 2 } = {}){
 const graph = buildCampaignGraph(campaign, { includeGm });
 const qTerms = extractTerms(query);
 const qNorm = normalizeText(query);

 const scored = [];
 for (const n of graph.nodeMap.values()) {
  const names = [n.label, ...(n.aliases || [])].filter(Boolean);
  const exactName = qNorm && names.some(nm => (' ' + qNorm + ' ').includes(' ' + normalizeText(nm) + ' '));
  const textScore = scoreTextMatch([n.label, ...(n.aliases || []), n.text, n.location, n.target].join(' '), qTerms);
  const isVowAnchor = ['promise', 'quest'].includes(n.kind) && ['active', 'overdue'].includes(n.status);
  const score = (exactName ? 24 : 0) + textScore + (isVowAnchor ? (n.status === 'overdue' ? 14 : 9) : 0) + Math.min(4, n.degree * 0.4);
  if (score > 0 && (exactName || textScore > 0 || isVowAnchor)) {
   scored.push({ node: n, score });
  }
 }
 scored.sort((a, b) => b.score - a.score || b.node.degree - a.node.degree);

 const visited = new Map();
 const frontier = [];
 for (const item of scored.slice(0, 6)) {
  visited.set(item.node.id, { node: item.node, hop: 0, score: item.score });
  frontier.push({ id: item.node.id, hop: 0 });
 }

 const collectedEdges = [];
 const seenEdgeKey = new Set();
 while (frontier.length && visited.size < limit * 2) {
  const { id, hop } = frontier.shift();
  if (hop >= maxHops) continue;
  const incident = [...(graph.adj.get(id) || [])].sort((a, b) => b.edge.weight - a.edge.weight).slice(0, 5);
  for (const { nodeId, edge } of incident) {
   const neighbor = graph.nodeMap.get(nodeId);
   if (!neighbor) continue;
   const ek = `${edge.from}|${edge.relation}|${edge.to}`;
   if (!seenEdgeKey.has(ek)) {
    seenEdgeKey.add(ek);
    collectedEdges.push(edge);
   }
   if (!visited.has(nodeId) && visited.size < limit * 2) {
    visited.set(nodeId, { node: neighbor, hop: hop + 1, score: (visited.get(id)?.score || 5) * 0.7 });
    frontier.push({ id: nodeId, hop: hop + 1 });
   }
  }
 }

 const activeVows = [...graph.nodeMap.values()]
  .filter(n => ['promise', 'quest'].includes(n.kind) && ['active', 'overdue'].includes(n.status))
  .map(n => {
   const linked = (graph.adj.get(n.id) || [])
    .map(a => graph.nodeMap.get(a.nodeId))
    .filter(Boolean)
    .map(x => `${x.kind}:${x.label}`)
    .slice(0, 6);
   return {
    id: n.rawId,
    kind: n.kind,
    title: n.label,
    text: n.text,
    status: n.status,
    actor: n.actorId ? (graph.nodeMap.get(`hero:${n.actorId}`)?.label || n.actorId) : '',
    target: n.target || '',
    deadlineMinutes: n.deadlineMinutes,
    linkedEntities: linked,
    sourceId: n.sourceId
   };
  });

 const paths = collectedEdges
  .slice(0, 16)
  .map(e => {
   const fromLabel = graph.nodeMap.get(e.from)?.label || e.from;
   const toLabel = graph.nodeMap.get(e.to)?.label || e.to;
   return `${fromLabel} --[${e.relation}]--> ${toLabel}`;
  });

 const relevantNodes = [...visited.values()]
  .sort((a, b) => a.hop - b.hop || b.score - a.score)
  .slice(0, limit)
  .map(({ node, hop }) => ({
   id: node.rawId,
   kind: node.kind,
   name: node.label,
   status: node.status,
   hop,
   ...(node.sublabel ? { detail: node.sublabel } : {}),
   ...(node.location ? { location: node.location } : {}),
   ...(node.visibility === 'gm' ? { visibility: 'gm' } : {})
  }));

 return {
  activeVows,
  hubs: graph.godNodes.slice(0, 5),
  threads: paths,
  relevantNodes,
  stats: graph.stats
 };
}
