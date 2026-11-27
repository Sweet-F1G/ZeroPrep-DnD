// Graphify-inspired Interactive Knowledge Graph Explorer for Skazitel HUD

const KIND_STYLE = {
  hero: { label: 'Герой', fill: '#10b981', stroke: '#6ee7b7', icon: '🛡️' },
  promise: { label: 'Клятва', fill: '#f59e0b', stroke: '#fcd34d', icon: '📜' },
  quest: { label: 'Задание', fill: '#8b5cf6', stroke: '#c4b5fd', icon: '🎯' },
  npc: { label: 'Персонаж', fill: '#38bdf8', stroke: '#bae6fd', icon: '👤' },
  place: { label: 'Локация', fill: '#d4a359', stroke: '#fde68a', icon: '🏰' },
  faction: { label: 'Фракция', fill: '#ec4899', stroke: '#f9a8d4', icon: '⚑' },
  item: { label: 'Предмет', fill: '#f97316', stroke: '#fed7aa', icon: '💎' },
  secret: { label: 'Тайна ГМ', fill: '#6366f1', stroke: '#a5b4fc', icon: '🔒' },
  fact: { label: 'Факт', fill: '#64748b', stroke: '#cbd5e1', icon: '◇' },
  rumor: { label: 'Слух', fill: '#94a3b8', stroke: '#e2e8f0', icon: '💬' }
};

function esc(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function layoutGraphNodes(nodes, edges, width = 560, height = 340) {
  if (!nodes.length) return new Map();
  // Cap visual SVG density cleanly to top 28 connected nodes so graph stays readable
  const ranked = [...nodes].sort((a, b) => (b.degree || 0) - (a.degree || 0));
  const subset = ranked.slice(0, 28);
  const cx = width / 2;
  const cy = height / 2;
  const pos = new Map();

  const hubs = subset.slice(0, Math.min(5, subset.length));
  const outer = subset.slice(hubs.length);

  if (hubs.length === 1) {
    pos.set(hubs[0].id, { x: cx, y: cy, r: 22 });
  } else if (hubs.length === 2) {
    pos.set(hubs[0].id, { x: cx - 95, y: cy, r: 22 });
    pos.set(hubs[1].id, { x: cx + 95, y: cy, r: 22 });
  } else {
    const innerR = Math.min(width, height) * 0.22;
    hubs.forEach((n, i) => {
      const a = (i / hubs.length) * Math.PI * 2 - Math.PI / 2;
      pos.set(n.id, {
        x: cx + Math.cos(a) * innerR,
        y: cy + Math.sin(a) * innerR,
        r: 20
      });
    });
  }

  // Deterministic angle placement around primary connected hub or outer ring
  const adj = new Map();
  for (const e of edges) {
    if (!adj.has(e.from)) adj.set(e.from, []);
    if (!adj.has(e.to)) adj.set(e.to, []);
    adj.get(e.from).push(e.to);
    adj.get(e.to).push(e.from);
  }

  const outerR1 = Math.min(width, height) * 0.36;
  const outerR2 = Math.min(width, height) * 0.45;
  outer.forEach((n, i) => {
    const ring = i < 12 ? outerR1 : outerR2;
    const countOnRing = i < 12 ? Math.min(12, outer.length) : Math.max(1, outer.length - 12);
    const ringIdx = i < 12 ? i : i - 12;
    const angleOffset = i < 12 ? 0.25 : 0.65;
    const a = (ringIdx / countOnRing) * Math.PI * 2 - Math.PI / 2 + angleOffset;
    // Slight pull toward first hub neighbor if it exists
    const neighbors = adj.get(n.id) || [];
    const anchor = neighbors.map(id => pos.get(id)).find(Boolean);
    let x = cx + Math.cos(a) * ring;
    let y = cy + Math.sin(a) * ring;
    if (anchor) {
      x = x * 0.78 + anchor.x * 0.22;
      y = y * 0.78 + anchor.y * 0.22;
    }
    x = Math.max(36, Math.min(width - 36, x));
    y = Math.max(28, Math.min(height - 28, y));
    pos.set(n.id, { x, y, r: 15 });
  });

  return { pos, visibleNodes: subset };
}

const graphUiState = new WeakMap();

export function renderMemoryGraphView(container, graph, opts = {}) {
  if (!container) return;
  let state = graphUiState.get(container);
  if (!state) {
    state = { selectedId: null, filterKind: 'all' };
    graphUiState.set(container, state);
  }

  if (!graph || !Array.isArray(graph.nodes) || !graph.nodes.length) {
    container.innerHTML = `<div class="mg-empty">
      <div class="mg-empty-icon">🕸️</div>
      <strong>Граф памяти пока пуст</strong>
      <p>Как только в кампании появятся герои, клятвы («Запомни…» / «Обещаю…»), NPC или локации, здесь автоматически соберётся карта связей и сюжетных нитей.</p>
    </div>`;
    return;
  }

  const allNodes = state.filterKind === 'all'
    ? graph.nodes
    : graph.nodes.filter(n => n.kind === state.filterKind || n.kind === 'hero');

  const W = 560;
  const H = 320;
  const { pos, visibleNodes } = layoutGraphNodes(allNodes, graph.edges || [], W, H);
  const visibleIds = new Set(visibleNodes.map(n => n.id));
  const visibleEdges = (graph.edges || []).filter(e => visibleIds.has(e.from) && visibleIds.has(e.to));

  const selectedNode = state.selectedId ? graph.nodes.find(n => n.id === state.selectedId) : null;
  const connectedIds = new Set();
  const connectedEdges = [];
  if (selectedNode) {
    connectedIds.add(selectedNode.id);
    for (const e of graph.edges || []) {
      if (e.from === selectedNode.id) { connectedIds.add(e.to); connectedEdges.push({ edge: e, peerId: e.to, dir: 'out' }); }
      else if (e.to === selectedNode.id) { connectedIds.add(e.from); connectedEdges.push({ edge: e, peerId: e.from, dir: 'in' }); }
    }
  }

  const edgesSvg = visibleEdges.map(e => {
    const a = pos.get(e.from);
    const b = pos.get(e.to);
    if (!a || !b) return '';
    const isHit = selectedNode && (e.from === selectedNode.id || e.to === selectedNode.id);
    const dimmed = selectedNode && !isHit;
    const isOverdue = e.relation === 'SWORE_VOW' || e.relation === 'PROMISED_TO';
    const stroke = isHit ? '#d4a359' : isOverdue ? 'rgba(245,158,11,0.55)' : e.visibility === 'gm' ? 'rgba(129,140,248,0.48)' : 'rgba(148,163,184,0.34)';
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    return `<g class="mg-edge ${dimmed ? 'is-dim' : ''} ${isHit ? 'is-lit' : ''}">
      <line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${stroke}" stroke-width="${isHit ? 2.2 : 1.2}" ${e.visibility === 'gm' ? 'stroke-dasharray="4 3"' : ''}/>
      ${isHit ? `<text x="${mx.toFixed(1)}" y="${(my - 4).toFixed(1)}" text-anchor="middle" class="mg-edge-lbl">${esc(e.relation)}</text>` : ''}
    </g>`;
  }).join('');

  const nodesSvg = visibleNodes.map(n => {
    const p = pos.get(n.id);
    if (!p) return '';
    const st = KIND_STYLE[n.kind] || KIND_STYLE.fact;
    const isOverdue = n.status === 'overdue';
    const isSel = state.selectedId === n.id;
    const dimmed = selectedNode && !connectedIds.has(n.id);
    const shortLbl = String(n.label || '').length > 15 ? String(n.label).slice(0, 14) + '…' : n.label;
    return `<g class="mg-node ${dimmed ? 'is-dim' : ''} ${isSel ? 'is-selected' : ''} ${isOverdue ? 'is-overdue' : ''}" data-node-id="${esc(n.id)}" transform="translate(${p.x.toFixed(1)},${p.y.toFixed(1)})" style="cursor:pointer;">
      ${isSel ? `<circle r="${p.r + 5}" fill="none" stroke="#d4a359" stroke-width="2"/>` : ''}
      ${isOverdue ? `<circle r="${p.r + 4}" fill="none" stroke="#ef4444" stroke-width="1.8" stroke-dasharray="3 2"/>` : ''}
      <circle r="${p.r}" fill="${isOverdue ? '#dc2626' : st.fill}" fill-opacity="0.22" stroke="${isOverdue ? '#f87171' : st.stroke}" stroke-width="1.8"/>
      <text y="4" text-anchor="middle" font-size="${p.r > 18 ? 13 : 11}">${st.icon}</text>
      <text y="${p.r + 12}" text-anchor="middle" class="mg-node-lbl">${esc(shortLbl)}</text>
    </g>`;
  }).join('');

  const nodeById = new Map(graph.nodes.map(n => [n.id, n]));

  let inspectorHtml = '';
  if (selectedNode) {
    const st = KIND_STYLE[selectedNode.kind] || KIND_STYLE.fact;
    const peersHtml = connectedEdges.slice(0, 10).map(({ edge, peerId }) => {
      const peer = nodeById.get(peerId);
      if (!peer) return '';
      return `<button type="button" class="mg-peer-chip" data-jump-node="${esc(peer.id)}">
        <span>${(KIND_STYLE[peer.kind]?.icon) || '◇'} ${esc(peer.label)}</span>
        <small>${esc(edge.relation)}</small>
      </button>`;
    }).join('');
    inspectorHtml = `<div class="mg-inspector">
      <div class="mg-insp-head">
        <span><strong>${st.icon} ${esc(selectedNode.label)}</strong> <small class="mg-kind-badge">${st.label}${selectedNode.visibility === 'gm' ? ' · 🔒 ГМ' : ''}${selectedNode.status ? ' · ' + esc(selectedNode.status) : ''}</small></span>
        <button type="button" class="mg-insp-close" data-clear-node>×</button>
      </div>
      ${selectedNode.text ? `<p class="mg-insp-text">${esc(selectedNode.text)}</p>` : ''}
      ${peersHtml ? `<div class="mg-peers">${peersHtml}</div>` : ''}
      ${selectedNode.sourceId && opts.onJumpSource ? `<button type="button" class="quiet mg-src-btn" data-src-id="${esc(selectedNode.sourceId)}">📖 Показать запись в хронике</button>` : ''}
    </div>`;
  }

  const godHtml = (graph.godNodes || []).slice(0, 4).map(g => {
    const st = KIND_STYLE[g.kind] || KIND_STYLE.fact;
    return `<button type="button" class="mg-hub-pill" data-jump-node="${esc(g.id)}">${st.icon} ${esc(g.label)} <small>(${g.degree})</small></button>`;
  }).join('');

  container.innerHTML = `<div class="mg-shell">
    <div class="mg-stats-bar">
      <span class="mg-stat">🕸️ <strong>${graph.stats?.nodeCount ?? graph.nodes.length}</strong> узлов</span>
      <span class="mg-stat">🔗 <strong>${graph.stats?.edgeCount ?? graph.edges?.length ?? 0}</strong> связей</span>
      <span class="mg-stat ${graph.stats?.overduePromises ? 'is-warn' : ''}">📜 Клятв: <strong>${graph.stats?.activePromises ?? 0}</strong>${graph.stats?.overduePromises ? ` (⏰ просрочено: ${graph.stats.overduePromises})` : ''}</span>
      <span class="mg-stat">🧵 Нитей: <strong>${graph.communities?.length ?? 0}</strong></span>
    </div>
    <div class="mg-filters">
      <button type="button" class="mg-flt ${state.filterKind === 'all' ? 'active' : ''}" data-mg-filter="all">Все</button>
      <button type="button" class="mg-flt ${state.filterKind === 'promise' ? 'active' : ''}" data-mg-filter="promise">📜 Клятвы</button>
      <button type="button" class="mg-flt ${state.filterKind === 'npc' ? 'active' : ''}" data-mg-filter="npc">👤 NPC</button>
      <button type="button" class="mg-flt ${state.filterKind === 'place' ? 'active' : ''}" data-mg-filter="place">🏰 Локации</button>
      <button type="button" class="mg-flt ${state.filterKind === 'secret' ? 'active' : ''}" data-mg-filter="secret">🔒 Тайны ГМ</button>
    </div>
    <div class="mg-canvas-wrap">
      <svg class="mg-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Граф памяти кампании">
        ${edgesSvg}
        ${nodesSvg}
      </svg>
    </div>
    ${godHtml ? `<div class="mg-hubs-row"><span>Ключевые узлы:</span>${godHtml}</div>` : ''}
    ${inspectorHtml}
  </div>`;

  container.querySelectorAll('[data-node-id]').forEach(el => {
    el.addEventListener('click', () => {
      const id = el.dataset.nodeId;
      state.selectedId = state.selectedId === id ? null : id;
      renderMemoryGraphView(container, graph, opts);
    });
  });
  container.querySelectorAll('[data-jump-node]').forEach(el => {
    el.addEventListener('click', () => {
      state.selectedId = el.dataset.jumpNode;
      renderMemoryGraphView(container, graph, opts);
    });
  });
  container.querySelector('[data-clear-node]')?.addEventListener('click', () => {
    state.selectedId = null;
    renderMemoryGraphView(container, graph, opts);
  });
  container.querySelectorAll('[data-mg-filter]').forEach(el => {
    el.addEventListener('click', () => {
      state.filterKind = el.dataset.mgFilter;
      renderMemoryGraphView(container, graph, opts);
    });
  });
  container.querySelector('[data-src-id]')?.addEventListener('click', e => {
    opts.onJumpSource?.(e.currentTarget.dataset.srcId);
  });
}
