import { renderTabletopBoard, isWorldMap } from '/board.mjs';
import { renderMemoryGraphView } from '/graph-view.mjs';

const $ = id => document.getElementById(id);
const token = document.querySelector('meta[name="app-token"]')?.content || '';

let state = null;
let activeId = localStorage.getItem('skazitel-active') || null;
let activeMapId = null;
let activeTab = 'board';
let zoomFit = true;
let toastTimer = null;

const isRu = () => localStorage.getItem('skazitel-lang') === 'ru';
const L = (ru, en) => (isRu() ? ru : en);

function applyWindowLang() {
  document.documentElement.lang = isRu() ? 'ru' : 'en';
  document.title = L('Сказитель — Игровое поле и Граф', 'Skazitel — Tabletop Board & Graph');
  const bTab = document.querySelector('[data-bw-tab="board"]');
  const gTab = document.querySelector('[data-bw-tab="graph"]');
  if (bTab) bTab.textContent = L('Игровое поле', 'Game Board');
  if (gTab) gTab.textContent = L('Граф мира и клятвы', 'World Graph');
  if ($('bwWorldBtn')) $('bwWorldBtn').textContent = L('Карта мира', 'World Map');
  if ($('bwTacticalBtn')) $('bwTacticalBtn').textContent = L('Новая доска', 'New Board');
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function toast(msg) {
  const el = $('bwToast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 5000);
}

async function api(route, data) {
  const r = await fetch('/api/' + route, {
    method: data === undefined ? 'GET' : 'POST',
    headers: { 'x-app-token': token, ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(data === undefined ? {} : { body: JSON.stringify({ requestId: crypto.randomUUID(), ...data }) })
  });
  if (!r.ok) throw Error((await r.json().catch(() => ({}))).error || 'Ошибка сервера');
  return r.json();
}

function current() {
  if (!state?.campaigns?.length) return null;
  const preferred = localStorage.getItem('skazitel-active') || state.config?.activeCampaignId;
  return state.campaigns.find(c => c.id === (activeId || preferred)) || state.campaigns[0];
}

function renderPartyStrip(c) {
  const el = $('bwPartyStrip');
  if (!el || !c) return;
  const combat = c.initiative;
  const pill = $('bwCombatPill');
  if (pill) {
    if (combat?.active) {
      const cur = combat.combatants?.[combat.turnIndex];
      pill.hidden = false;
      pill.textContent = `⚔️ Раунд ${combat.round || 1}${cur ? ' · Ход: ' + cur.name : ''}`;
    } else {
      pill.hidden = true;
    }
  }
  el.innerHTML = (c.characters || []).map(h => {
    const pct = h.maxHp > 0 ? Math.max(0, Math.min(100, Math.round((h.hp / h.maxHp) * 100))) : 0;
    const isTurn = Boolean(combat?.active && combat.combatants?.[combat.turnIndex]?.characterId === h.id);
    return `<div class="hero-ribbon-chip ${isTurn ? 'is-turn' : ''}">
      <span class="hrc-name">${esc(h.name)}</span>
      <span class="hrc-meta">${L('КД', 'AC')} ${h.ac}</span>
      <span class="hrc-hp">${h.hp}/${h.maxHp}</span>
      <span class="hrc-bar"><i style="width:${pct}%"></i></span>
      ${h.concentration ? `<span class="hrc-conc" title="${L('Концентрация', 'Concentration')}">✦ ${esc(h.concentration)}</span>` : ''}
    </div>`;
  }).join('');
}

function renderBoardPane(c) {
  const maps = c?.maps || [];
  if (!activeMapId || !maps.some(m => m.id === activeMapId)) activeMapId = maps.at(-1)?.id || null;
  const activeMap = maps.find(m => m.id === activeMapId) || null;

  $('bwMapTabs').innerHTML = maps.map(m =>
    `<button type="button" class="bw-map-tab ${m.id === activeMap?.id ? 'active' : ''}" data-map-id="${esc(m.id)}">${isWorldMap(m) ? '📜' : '⚔️'} ${esc(m.name)}</button>`
  ).join('');
  $('bwMapTabs').querySelectorAll('[data-map-id]').forEach(btn => {
    btn.addEventListener('click', () => { activeMapId = btn.dataset.mapId; renderBoardPane(c); });
  });

  if ($('bwFogBtn')) {
    $('bwFogBtn').classList.toggle('active', !!activeMap?.fogOfWar);
    $('bwFogBtn').textContent = activeMap?.fogOfWar ? L('Туман: ВКЛ', 'Fog: ON') : L('Туман: ВЫКЛ', 'Fog: OFF');
  }
  if ($('bwFitBtn')) {
    $('bwFitBtn').textContent = zoomFit ? L('Вписать: ВКЛ', 'Fit: ON') : L('Масштаб 100%', 'Scale 100%');
  }

  const updateMap = updated => {
    if (!updated) return;
    const idx = (c.maps || []).findIndex(m => m.id === updated.id);
    if (idx >= 0) c.maps[idx] = updated;
    renderBoardPane(c);
  };

  renderTabletopBoard($('bwBoardMount'), {
    map: activeMap,
    characters: c?.characters || [],
    images: c?.images || [],
    initiative: c?.initiative || null,
    interactive: true,
    zoomFit,
    onGenerateMap: () => triggerMapGen('tactical'),
    onMoveToken: async (tokenId, x, y, m) => {
      try { const res = await api('map/move', { id: c.id, mapId: m.id, tokenId, x, y }); updateMap(res.map); } catch (e) { toast(e.message); }
    },
    onToggleFogCell: async (x, y, revealed, m) => {
      try { const res = await api('map/fog', { id: c.id, mapId: m.id, cell: { x, y }, revealed }); updateMap(res.map); } catch (e) { toast(e.message); }
    },
    onPaintTerrain: async (x, y, type, m) => {
      try { const res = await api('map/token', { id: c.id, mapId: m.id, action: 'terrain', terrainCell: { x, y, type } }); updateMap(res.map); } catch (e) { toast(e.message); }
    },
    onUpsertToken: async (tok, m) => {
      try { const res = await api('map/token', { id: c.id, mapId: m.id, action: 'upsert', token: tok }); updateMap(res.map); } catch (e) { toast(e.message); }
    },
    onRemoveToken: async (tokenId, m) => {
      try { const res = await api('map/token', { id: c.id, mapId: m.id, action: 'remove', tokenId }); updateMap(res.map); } catch (e) { toast(e.message); }
    }
  });
}

async function renderGraphPane(c) {
  if (!c) return;
  try {
    const graph = await api('memory-graph?id=' + encodeURIComponent(c.id));
    renderMemoryGraphView($('bwGraphMount'), graph);
  } catch (e) {
    $('bwGraphMount').innerHTML = `<p class="dialog-note">${esc(e.message)}</p>`;
  }
}

function renderAll() {
  applyWindowLang();
  const c = current();
  if (!c) return;
  activeId = c.id;
  $('bwCampaignTitle').textContent = c.name || L('Игровое поле', 'Tabletop Board');
  renderPartyStrip(c);
  if (activeTab === 'board') renderBoardPane(c);
  else renderGraphPane(c);
}

async function refresh() {
  try {
    state = await api('state');
    const stored = localStorage.getItem('skazitel-active');
    if (stored && state.campaigns?.some(c => c.id === stored)) activeId = stored;
    renderAll();
  } catch (e) {
    toast(e.message);
  }
}

async function triggerMapGen(mode) {
  const c = current();
  if (!c) return;
  toast(mode === 'world' ? 'Генерируем карту региона…' : 'Чертим тактическую доску…');
  try {
    const res = await api('generate-map', { id: c.id, focus: mode === 'world' ? 'Карта региона и тракты' : '', mode });
    if (res.state) {
      state = res.state;
      activeMapId = current()?.maps?.at(-1)?.id || activeMapId;
      renderAll();
    }
  } catch (e) { toast(e.message); }
}

document.querySelectorAll('[data-bw-tab]').forEach(btn => {
  btn.addEventListener('click', () => {
    activeTab = btn.dataset.bwTab;
    document.querySelectorAll('[data-bw-tab]').forEach(b => b.classList.toggle('active', b === btn));
    $('bwBoardPane').hidden = activeTab !== 'board';
    $('bwGraphPane').hidden = activeTab !== 'graph';
    renderAll();
  });
});

$('bwFogBtn')?.addEventListener('click', async () => {
  const c = current(), m = c?.maps?.find(x => x.id === activeMapId) || c?.maps?.[0];
  if (!m) return toast('Нет карты');
  try { await api('map/fog', { id: c.id, mapId: m.id, action: 'toggle' }); await refresh(); } catch (e) { toast(e.message); }
});

$('bwWorldBtn')?.addEventListener('click', () => triggerMapGen('world'));
$('bwTacticalBtn')?.addEventListener('click', () => triggerMapGen('tactical'));
$('bwFitBtn')?.addEventListener('click', () => { zoomFit = !zoomFit; renderAll(); });

window.addEventListener('storage', e => {
  if (e.key === 'skazitel-color-theme' && e.newValue) {
    document.documentElement.setAttribute('data-theme', e.newValue);
  } else if (e.key === 'skazitel-active' && e.newValue) {
    activeId = e.newValue;
    activeMapId = null;
    refresh();
  }
});

const es = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
es.addEventListener('campaign', () => refresh());
es.addEventListener('player-turn', () => refresh());
es.addEventListener('combat-update', () => refresh());
es.addEventListener('campaign-switch', () => refresh());

refresh();
