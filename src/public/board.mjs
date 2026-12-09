// Shared Tabletop Board & World Cartography Renderer (Desktop DM + LAN Player Companion)
import { mountDioramaBoard, isWebGLSupported } from './board3d.mjs';

const isRuUi = () => (typeof document !== 'undefined' && document.documentElement?.lang === 'ru')
  || (typeof localStorage !== 'undefined' && localStorage.getItem('skazitel-lang') === 'ru');
const B = (ru, en) => (isRuUi() ? ru : en);

const TERRAIN_META = {
  wall: { label: 'Стена', icon: '🧱', cls: 'tb-ter-wall' },
  stone: { label: 'Камень', icon: '🪨', cls: 'tb-ter-stone' },
  water: { label: 'Вода', icon: '🌊', cls: 'tb-ter-water' },
  river: { label: 'Река', icon: '〰️', cls: 'tb-ter-water' },
  forest: { label: 'Лес', icon: '🌲', cls: 'tb-ter-forest' },
  road: { label: 'Тракт', icon: '🛤️', cls: 'tb-ter-road' },
  fire: { label: 'Огонь', icon: '🔥', cls: 'tb-ter-fire' },
  mountain: { label: 'Горы', icon: '⛰️', cls: 'tb-ter-mountain' },
  ruins: { label: 'Руины', icon: '🏛️', cls: 'tb-ter-ruins' },
  door: { label: 'Дверь', icon: '🚪', cls: 'tb-ter-door' },
  settlement: { label: 'Поселение', icon: '🏰', cls: 'tb-ter-settlement' },
  pit: { label: 'Провал', icon: '🕳️', cls: 'tb-ter-pit' },
  altar: { label: 'Алтарь', icon: '✨', cls: 'tb-ter-altar' }
};

function esc(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function colLetter(x) {
  let n = x;
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

export function isWorldMap(map) {
  if (!map) return false;
  if (map.kind === 'world') return true;
  if (map.kind === 'tactical') return false;
  return /мир|континент|королевств|регион|карта\s+мест|тракт|world|region|realm|continent/i.test(map.name || '');
}

function findMatchingHero(token, characters) {
  if (!token || token.kind !== 'hero' || !Array.isArray(characters)) return null;
  const lbl = String(token.label || '').trim().toLowerCase();
  return (
    characters.find(h => h.id === token.id || h.name.toLowerCase() === lbl) ||
    characters.find(h => lbl && h.name.toLowerCase().startsWith(lbl.split(/\s+/)[0])) ||
    null
  );
}

function tokenHealthInfo(token, hero, initiative) {
  const combatant = initiative?.combatants?.find(c =>
    (hero && c.characterId === hero.id) ||
    (token.label && c.name?.toLowerCase() === token.label.toLowerCase())
  );
  const hp = combatant?.hp ?? hero?.hp ?? token.hp;
  const maxHp = combatant?.maxHp ?? hero?.maxHp ?? token.maxHp;
  const tempHp = combatant?.tempHp ?? hero?.tempHp ?? 0;
  const ac = combatant?.ac ?? hero?.ac ?? token.ac;
  const isActiveTurn = Boolean(
    initiative?.active &&
    initiative.combatants?.[initiative.turnIndex] &&
    combatant &&
    initiative.combatants[initiative.turnIndex].id === combatant.id
  );
  const concentrating = Boolean(hero?.concentration);
  return { hp, maxHp, tempHp, ac, isActiveTurn, concentrating };
}

function terrainSVG(type) {
  switch (type) {
    case 'mountain':
      return `<svg viewBox="0 0 32 32" class="tb-ter-art"><path d="M2 27 L11 8 L17 19 L22 11 L30 27 Z" fill="rgba(120,104,88,0.48)" stroke="rgba(228,210,180,0.42)" stroke-width="1.2"/><path d="M9 12 L11 8 L13.5 13 L11.5 12 Z" fill="rgba(255,255,255,0.45)"/></svg>`;
    case 'forest':
      return `<svg viewBox="0 0 32 32" class="tb-ter-art"><circle cx="11" cy="18" r="6.5" fill="rgba(46,118,68,0.58)"/><circle cx="21" cy="17" r="6" fill="rgba(34,96,54,0.62)"/><circle cx="16" cy="11.5" r="7" fill="rgba(62,144,82,0.68)"/></svg>`;
    case 'settlement':
      return `<svg viewBox="0 0 32 32" class="tb-ter-art"><path d="M6 25 V14 H10 V10 H14 V14 H18 V10 H22 V14 H26 V25 Z" fill="rgba(212,163,89,0.55)" stroke="rgba(255,235,190,0.7)" stroke-width="1.1"/><rect x="13.5" y="18.5" width="5" height="6.5" rx="1" fill="rgba(28,22,16,0.75)"/></svg>`;
    case 'ruins':
      return `<svg viewBox="0 0 32 32" class="tb-ter-art"><rect x="6" y="10" width="4" height="15" rx="1" fill="rgba(155,148,140,0.65)"/><rect x="14" y="16" width="4" height="9" rx="1" fill="rgba(145,138,130,0.55)"/><path d="M22 12 L26 14 V25 H22 Z" fill="rgba(165,156,146,0.6)"/></svg>`;
    case 'altar':
      return `<svg viewBox="0 0 32 32" class="tb-ter-art"><circle cx="16" cy="16" r="10" fill="none" stroke="rgba(167,139,250,0.75)" stroke-width="1.4" stroke-dasharray="3 2"/><polygon points="16,7 22,22 10,22" fill="rgba(139,92,246,0.38)" stroke="rgba(216,180,254,0.85)" stroke-width="1"/></svg>`;
    case 'door':
      return `<svg viewBox="0 0 32 32" class="tb-ter-art"><rect x="8" y="6" width="16" height="20" rx="2" fill="rgba(138,90,43,0.85)" stroke="rgba(212,163,89,0.85)" stroke-width="1.4"/><circle cx="20.5" cy="16" r="1.6" fill="#f5d07a"/></svg>`;
    case 'water':
    case 'river':
      return `<svg viewBox="0 0 32 32" class="tb-ter-art"><path d="M4 12 Q10 8 16 12 T28 12" fill="none" stroke="rgba(125,211,252,0.55)" stroke-width="1.6"/><path d="M4 20 Q10 16 16 20 T28 20" fill="none" stroke="rgba(56,189,248,0.45)" stroke-width="1.6"/></svg>`;
    case 'fire':
      return `<svg viewBox="0 0 32 32" class="tb-ter-art"><path d="M16 5 C20 11 24 14 23 20 C22.2 24.5 19.5 27 16 27 C12 27 9 24 9 19.5 C9 15 13 13 13.5 9 C14.8 10.5 15.5 8 16 5Z" fill="rgba(249,115,22,0.75)"/><path d="M16 14 C18.5 17 19.5 20 19 23 C18.5 25 17.5 26 16 26 C14 26 13 24 13 22 C13 19.5 14.8 18 16 14Z" fill="rgba(253,224,71,0.85)"/></svg>`;
    default:
      return '';
  }
}

function buildRoutesSvg(map, cellSize) {
  const routes = Array.isArray(map.routes) ? map.routes : [];
  if (!routes.length) return '';
  const w = map.width * cellSize;
  const h = map.height * cellSize;
  const paths = routes.map(rt => {
    const pts = Array.isArray(rt.points) ? rt.points : [];
    if (pts.length < 2) return '';
    const coords = pts.map(([x, y]) => [x * cellSize + cellSize / 2, y * cellSize + cellSize / 2]);
    let d = `M ${coords[0][0].toFixed(1)} ${coords[0][1].toFixed(1)}`;
    for (let i = 1; i < coords.length; i++) {
      const [px, py] = coords[i - 1];
      const [cx, cy] = coords[i];
      const mx = (px + cx) / 2;
      const my = (py + cy) / 2;
      d += ` Q ${px.toFixed(1)} ${py.toFixed(1)}, ${mx.toFixed(1)} ${my.toFixed(1)}`;
    }
    const last = coords[coords.length - 1];
    d += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
    const kind = rt.kind || 'road';
    const stroke = kind === 'river' ? 'rgba(56, 152, 206, 0.62)' : kind === 'sea' ? 'rgba(94, 166, 214, 0.48)' : kind === 'secret' ? 'rgba(180, 95, 70, 0.7)' : 'rgba(128, 92, 52, 0.68)';
    const dash = kind === 'river' ? '' : kind === 'secret' ? 'stroke-dasharray="4 5"' : kind === 'sea' ? 'stroke-dasharray="7 5"' : 'stroke-dasharray="8 4"';
    const sw = kind === 'river' ? 5 : 3;
    return `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" ${dash}/>`;
  }).join('');
  return `<svg class="tb-routes-svg" viewBox="0 0 ${w} ${h}" aria-hidden="true">${paths}</svg>`;
}

function buildCompassRoseSvg() {
  return `<svg class="tb-compass-rose" viewBox="0 0 80 80" aria-hidden="true">
    <circle cx="40" cy="40" r="30" fill="none" stroke="currentColor" stroke-width="0.9" stroke-opacity="0.45"/>
    <circle cx="40" cy="40" r="24" fill="none" stroke="currentColor" stroke-width="0.7" stroke-dasharray="2 3" stroke-opacity="0.35"/>
    <polygon points="40,6 45,35 40,31 35,35" fill="currentColor" fill-opacity="0.82"/>
    <polygon points="40,74 45,45 40,49 35,45" fill="currentColor" fill-opacity="0.38"/>
    <polygon points="6,40 35,35 31,40 35,45" fill="currentColor" fill-opacity="0.38"/>
    <polygon points="74,40 45,35 49,40 45,45" fill="currentColor" fill-opacity="0.38"/>
    <text x="40" y="5" text-anchor="middle" font-size="7" font-weight="700" fill="currentColor">С</text>
  </svg>`;
}

function computeDistanceFeet(x1, y1, x2, y2, scaleFeet = 5) {
  return Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) * scaleFeet;
}

function aoeAffectedCells(originX, originY, targetX, targetY, shape, width, height, scaleFeet = 5) {
  const cells = [];
  if (shape === 'sphere20') {
    const rCells = Math.max(1, Math.round(20 / scaleFeet));
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        if (Math.hypot(x - targetX, y - targetY) <= rCells + 0.35) cells.push(`${x},${y}`);
      }
    }
  } else if (shape === 'cone15') {
    const lenCells = Math.max(1, Math.round(15 / scaleFeet));
    const dx = targetX - originX;
    const dy = targetY - originY;
    const baseAngle = (dx === 0 && dy === 0) ? 0 : Math.atan2(dy, dx);
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        const d = Math.hypot(x - originX, y - originY);
        if (d > 0.2 && d <= lenCells + 0.45) {
          let diff = Math.abs(Math.atan2(y - originY, x - originX) - baseAngle);
          if (diff > Math.PI) diff = Math.PI * 2 - diff;
          if (diff <= Math.PI / 5.5) cells.push(`${x},${y}`);
        }
      }
    }
  } else if (shape === 'line30') {
    const steps = Math.max(1, Math.round(30 / scaleFeet));
    const dx = targetX - originX;
    const dy = targetY - originY;
    const mag = Math.hypot(dx, dy) || 1;
    for (let s = 1; s <= steps; s++) {
      const cx = Math.round(originX + (dx / mag) * s);
      const cy = Math.round(originY + (dy / mag) * s);
      if (cx >= 0 && cy >= 0 && cx < width && cy < height) cells.push(`${cx},${cy}`);
    }
  }
  return new Set(cells);
}

const boardStateByContainer = new WeakMap();
const boardStateBySlot = new Map();

function getSavedBoardViewMode() {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('skazitel-board-view') : null;
    if (saved === '2d' || saved === '3d') return saved;
  } catch {}
  return '3d';
}

export function renderTabletopBoard(container, opts = {}) {
  if (!container) return;
  const {
    map,
    characters = [],
    images = [],
    initiative = null,
    interactive = false,
    zoomFit = true,
    onMoveToken,
    onToggleFogCell,
    onUpsertToken,
    onRemoveToken,
    onPaintTerrain,
    onSelectToken
  } = opts;

  const slotKey = container.id || container.dataset?.boardSlot || '';
  let local = slotKey ? boardStateBySlot.get(slotKey) : boardStateByContainer.get(container);
  if (!local) {
    local = {
      tool: 'move',       // 'move' | 'ruler' | 'aoe' | 'fog' | 'terrain' | 'add'
      aoeShape: 'sphere20',
      terrainType: 'forest',
      selectedTokenId: null,
      rulerStart: null,
      rulerEnd: null,
      addKind: 'enemy',
      viewMode: getSavedBoardViewMode()
    };
    if (slotKey) boardStateBySlot.set(slotKey, local);
    else boardStateByContainer.set(container, local);
  }
  const can3D = isWebGLSupported();
  const use3D = can3D && local.viewMode === '3d';

  if (!map) {
    container.innerHTML = `<div class="tb-empty">
      <div class="tb-empty-emblem">🧭</div>
      <h4>${B('Поле стола и карта мира пусты', 'Tabletop board is empty')}</h4>
      <p>${B('Попросите Мастера описать локацию, включите бой или сгенерируйте новую карту одной кнопкой.', 'Ask the DM to describe the scene, start combat, or generate a fresh tactical map.')}</p>
      ${opts.onGenerateMap ? `<button type="button" class="primary" data-tb-action="generate-map">🗺️ ${B('Сгенерировать карту сцены', 'Generate Scene Map')}</button>` : ''}
    </div>`;
    container.querySelector('[data-tb-action="generate-map"]')?.addEventListener('click', () => opts.onGenerateMap?.());
    return;
  }

  const world = isWorldMap(map);
  const w = Math.max(4, Math.min(28, Number(map.width) || 12));
  const h = Math.max(4, Math.min(22, Number(map.height) || 8));
  const scaleFeet = Number(map.scaleFeet) || (world ? 5 : 5);
  const unitLabel = world ? B('миль', 'mi') : B('фт', 'ft');
  const unitStep = world ? Math.max(1, Number(map.scaleMiles) || 5) : scaleFeet;
  const availW = Math.max(280, (container.clientWidth || (interactive ? 680 : 480)) - 48);
  const hudBody = container.closest?.('.hud-body');
  const bwStage = container.closest?.('.bw-stage');
  const maxH = bwStage
    ? Math.max(300, (window.innerHeight || 740) - 275)
    : hudBody
      ? Math.max(240, (hudBody.clientHeight || 560) - 220)
      : (document.body.dataset.stage === 'board' ? 375 : 330);
  const cellSize = zoomFit
    ? Math.max(22, Math.min(54, Math.floor(availW / w), Math.floor(maxH / h)))
    : 50;

  const revealedSet = new Set(map.revealedCells || []);
  const heroTokens = (map.tokens || []).filter(t => t.kind === 'hero');
  const terrainMap = new Map();
  for (const cell of map.terrain || []) {
    terrainMap.set(`${cell.x},${cell.y}`, cell);
  }

  const isCellRevealed = (x, y) => {
    if (!map.fogOfWar) return true;
    if (revealedSet.has(`${x},${y}`)) return true;
    return heroTokens.some(ht => Math.max(Math.abs(ht.x - x), Math.abs(ht.y - y)) <= (world ? 2 : 6));
  };

  let aoeSet = new Set();
  if (local.tool === 'aoe' && local.rulerEnd) {
    const start = local.rulerStart || heroTokens[0] || { x: Math.floor(w / 2), y: Math.floor(h / 2) };
    aoeSet = aoeAffectedCells(start.x, start.y, local.rulerEnd.x, local.rulerEnd.y, local.aoeShape, w, h, scaleFeet);
  }

  // Toolbar for Desktop DM
  let toolbarHtml = '';
  if (interactive) {
    const fogBtn = map.fogOfWar
      ? `<button type="button" class="tb-tool-btn ${local.tool === 'fog' ? 'active' : ''}" data-tb-tool="fog" title="${B('Кисть тумана войны: кликайте по клеткам', 'Fog brush: click cells')}">🌫️ ${B('Туман', 'Fog')}</button>`
      : '';
    toolbarHtml = `<div class="tb-toolbar" role="toolbar" aria-label="${B('Инструменты игрового поля', 'Tabletop board tools')}">
      <div class="tb-tool-group">
        <button type="button" class="tb-tool-btn ${local.tool === 'move' ? 'active' : ''}" data-tb-tool="move" title="${B('Выбирать и перетаскивать фигурки', 'Select and drag tokens')}">🖐️ ${B('Фигурки', 'Tokens')}</button>
        <button type="button" class="tb-tool-btn ${local.tool === 'ruler' ? 'active' : ''}" data-tb-tool="ruler" title="${B('Измерить дистанцию в футах/милях', 'Measure distance in ft/mi')}">📏 ${B('Линейка', 'Ruler')}</button>
        <button type="button" class="tb-tool-btn ${local.tool === 'aoe' ? 'active' : ''}" data-tb-tool="aoe" title="${B('Шаблоны заклинаний (Сфера, Конус, Линия)', 'Spell AoE templates (Sphere, Cone, Line)')}">🔥 ${B('Заклинания', 'Spells')}</button>
        ${fogBtn}
        <button type="button" class="tb-tool-btn ${local.tool === 'terrain' ? 'active' : ''}" data-tb-tool="terrain" title="${B('Расставить стены, лес, воду, огонь', 'Paint walls, forest, water, fire')}">⛰️ ${B('Ландшафт', 'Terrain')}</button>
        <button type="button" class="tb-tool-btn ${local.tool === 'add' ? 'active' : ''}" data-tb-tool="add" title="${B('Поставить новую фигурку на стол', 'Place a new token on the board')}">＋ ${B('Фигурка', 'Token')}</button>
      </div>
      ${local.tool === 'aoe' ? `<div class="tb-subbar">
        <select class="tb-sub-select" data-tb-aoe>
          <option value="sphere20" ${local.aoeShape === 'sphere20' ? 'selected' : ''}>🔥 Огненный шар · Сфера 20 фт</option>
          <option value="cone15" ${local.aoeShape === 'cone15' ? 'selected' : ''}>❄️ Конус 15 фт</option>
          <option value="line30" ${local.aoeShape === 'line30' ? 'selected' : ''}>⚡ Молния · Линия 30 фт</option>
        </select>
        <span class="tb-sub-hint">Кликните по карте для наведения шаблона</span>
      </div>` : ''}
      ${local.tool === 'terrain' ? `<div class="tb-subbar">
        <select class="tb-sub-select" data-tb-terrain>
          <option value="wall" ${local.terrainType === 'wall' ? 'selected' : ''}>🧱 Стена / Укрытие</option>
          <option value="forest" ${local.terrainType === 'forest' ? 'selected' : ''}>🌲 Лес (укрытие)</option>
          <option value="water" ${local.terrainType === 'water' ? 'selected' : ''}>🌊 Вода</option>
          <option value="river" ${local.terrainType === 'river' ? 'selected' : ''}>〰️ Река</option>
          <option value="fire" ${local.terrainType === 'fire' ? 'selected' : ''}>🔥 Огонь / Факел</option>
          <option value="altar" ${local.terrainType === 'altar' ? 'selected' : ''}>✨ Алтарь</option>
          <option value="mountain" ${local.terrainType === 'mountain' ? 'selected' : ''}>⛰️ Горы</option>
          <option value="road" ${local.terrainType === 'road' ? 'selected' : ''}>🛤️ Дорога</option>
          <option value="door" ${local.terrainType === 'door' ? 'selected' : ''}>🚪 Дверь</option>
          <option value="ruins" ${local.terrainType === 'ruins' ? 'selected' : ''}>🏛️ Руины</option>
          <option value="clear" ${local.terrainType === 'clear' ? 'selected' : ''}>🧽 Очистить клетку</option>
        </select>
        <span class="tb-sub-hint">Кликните по клеткам для рисования</span>
      </div>` : ''}
      ${local.tool === 'add' ? `<div class="tb-subbar">
        <select class="tb-sub-select" data-tb-add-kind>
          <option value="enemy" ${local.addKind === 'enemy' ? 'selected' : ''}>💀 Враг</option>
          <option value="npc" ${local.addKind === 'npc' ? 'selected' : ''}>🧙 Персонаж NPC</option>
          <option value="object" ${local.addKind === 'object' ? 'selected' : ''}>📦 Объект / Сундук</option>
          <option value="marker" ${local.addKind === 'marker' ? 'selected' : ''}>🚩 Метка места</option>
        </select>
        <input class="tb-sub-input" type="text" placeholder="Название фигурки…" maxlength="40" data-tb-add-label>
        <span class="tb-sub-hint">Кликните на свободную клетку</span>
      </div>` : ''}
    </div>`;
  }

  // Ruler distance readout
  let rulerBanner = '';
  if (local.tool === 'ruler' && local.rulerStart && local.rulerEnd) {
    const dist = computeDistanceFeet(local.rulerStart.x, local.rulerStart.y, local.rulerEnd.x, local.rulerEnd.y, unitStep);
    const cells = Math.max(Math.abs(local.rulerEnd.x - local.rulerStart.x), Math.abs(local.rulerEnd.y - local.rulerStart.y));
    rulerBanner = `<div class="tb-ruler-pill">📏 ${colLetter(local.rulerStart.x)}${local.rulerStart.y + 1} → ${colLetter(local.rulerEnd.x)}${local.rulerEnd.y + 1}: <strong>${dist} ${unitLabel}</strong> (${cells} кл.)</div>`;
  }

  // Grid cells
  let cellsHtml = '';
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const key = `${x},${y}`;
      const rev = isCellRevealed(x, y);
      const ter = terrainMap.get(key);
      const terMeta = ter ? TERRAIN_META[ter.type] : null;
      const inAoe = aoeSet.has(key);
      const isRulerPt = (local.rulerStart?.x === x && local.rulerStart?.y === y) || (local.rulerEnd?.x === x && local.rulerEnd?.y === y);
      const cls = [
        'tb-cell',
        terMeta ? terMeta.cls : '',
        !rev ? 'tb-fogged' : '',
        inAoe ? 'tb-aoe-hit' : '',
        isRulerPt ? 'tb-ruler-pt' : ''
      ].filter(Boolean).join(' ');
      const titleParts = [`${colLetter(x)}${y + 1}`];
      if (terMeta) titleParts.push(ter.label || terMeta.label);
      if (!rev) titleParts.push('Туман войны');
      cellsHtml += `<div class="${cls}" data-x="${x}" data-y="${y}" title="${esc(titleParts.join(' · '))}">
        ${ter ? (terrainSVG(ter.type) || `<span class="tb-ter-emoji">${terMeta?.icon || ''}</span>`) : ''}
        ${world && ter?.label ? `<span class="tb-ter-label">${esc(ter.label)}</span>` : ''}
      </div>`;
    }
  }

  // Figurines layer
  const figurinesHtml = (map.tokens || []).map(tok => {
    const hero = findMatchingHero(tok, characters);
    const info = tokenHealthInfo(tok, hero, initiative);
    const size = Math.max(1, Math.min(3, Number(tok.size) || 1));
    const leftPx = tok.x * cellSize;
    const topPx = tok.y * cellSize;
    const figPx = size * cellSize;
    const kind = tok.kind || 'npc';
    const isDead = Number.isFinite(info.hp) && info.hp <= 0;
    const selected = local.selectedTokenId === tok.id;

    let hpRingSvg = '';
    if (Number.isFinite(info.hp) && Number.isFinite(info.maxHp) && info.maxHp > 0) {
      const pct = Math.max(0, Math.min(1, info.hp / info.maxHp));
      const r = 21;
      const circ = 2 * Math.PI * r;
      const dash = (circ * pct).toFixed(1);
      const color = pct > 0.55 ? '#34d399' : pct > 0.25 ? '#f59e0b' : '#ef4444';
      hpRingSvg = `<svg class="tb-hp-arc" viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r="${r}" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="3.2"/>
        <circle cx="24" cy="24" r="${r}" fill="none" stroke="${color}" stroke-width="3.2" stroke-dasharray="${dash} ${circ.toFixed(1)}" stroke-linecap="round" transform="rotate(-90 24 24)"/>
      </svg>`;
    }

    const readyPortrait = hero
      ? [...images].reverse().find(im => im.kind === 'portrait' && im.characterId === hero.id && im.status === 'ready' && im.file)
      : null;
    const portraitSrc = hero?.portraitDataUrl || hero?.avatar || (readyPortrait ? `/images/${readyPortrait.file}` : '');
    const innerContent = portraitSrc
      ? `<img class="tb-fig-portrait" src="${esc(portraitSrc)}" alt="${esc(tok.label)}">`
      : `<span class="tb-fig-glyph">${isDead ? '💀' : kind === 'hero' ? esc((tok.label || 'Г').slice(0, 2).toUpperCase()) : kind === 'enemy' ? '👹' : kind === 'object' ? '📦' : kind === 'marker' ? '🚩' : '🧙'}</span>`;

    const hpText = Number.isFinite(info.hp) ? `ОЗ ${info.hp}${info.maxHp ? '/' + info.maxHp : ''}${info.tempHp ? ' +' + info.tempHp : ''}` : '';
    const tooltip = [tok.label, info.ac ? `КД ${info.ac}` : '', hpText, info.concentrating ? `Конц: ${hero.concentration}` : ''].filter(Boolean).join(' · ');

    return `<div class="tb-figurine kind-${esc(kind)} ${isDead ? 'is-dead' : ''} ${info.isActiveTurn ? 'is-active-turn' : ''} ${info.concentrating ? 'is-concentrating' : ''} ${selected ? 'is-selected' : ''}"
      data-token-id="${esc(tok.id)}"
      data-x="${tok.x}" data-y="${tok.y}"
      draggable="${interactive && local.tool === 'move' ? 'true' : 'false'}"
      title="${esc(tooltip)}"
      style="left:${leftPx}px;top:${topPx}px;width:${figPx}px;height:${figPx}px;">
      <div class="tb-fig-pedestal">
        ${hpRingSvg}
        <div class="tb-fig-disc">${innerContent}</div>
        ${info.ac ? `<span class="tb-fig-ac">${info.ac}</span>` : ''}
        ${info.concentrating ? `<span class="tb-fig-conc" title="Концентрация">✦</span>` : ''}
      </div>
      <span class="tb-fig-nameplate">${esc(tok.label)}</span>
    </div>`;
  }).join('');

  // Rulers header coords
  const colLabels = Array.from({ length: w }, (_, i) => `<span style="width:${cellSize}px">${colLetter(i)}</span>`).join('');
  const rowLabels = Array.from({ length: h }, (_, i) => `<span style="height:${cellSize}px">${i + 1}</span>`).join('');

  const boardW = w * cellSize;
  const boardH = h * cellSize;
  const biome = map.biome || (world ? 'world' : 'dungeon');

  // Inspect selected figurine panel if selected
  const selTok = local.selectedTokenId ? (map.tokens || []).find(t => t.id === local.selectedTokenId) : null;
  let inspectorHtml = '';
  if (interactive && selTok) {
    const hero = findMatchingHero(selTok, characters);
    const info = tokenHealthInfo(selTok, hero, initiative);
    inspectorHtml = `<div class="tb-inspector">
      <div class="tb-inspector-info">
        <strong>${esc(selTok.label)}</strong>
        <span class="tb-insp-meta">${colLetter(selTok.x)}${selTok.y + 1}${info.ac ? ` · КД ${info.ac}` : ''}${Number.isFinite(info.hp) ? ` · ОЗ ${info.hp}/${info.maxHp || '?'}` : ''}${info.concentrating ? ` · ✦ ${esc(hero.concentration)}` : ''}</span>
      </div>
      <div class="tb-inspector-actions">
        <span class="tb-insp-hint">Кликните по клетке или перетащите фигурку</span>
        ${selTok.kind !== 'hero' ? `<button type="button" class="tb-insp-del" data-tb-remove-token="${esc(selTok.id)}">🗑 Убрать</button>` : ''}
      </div>
    </div>`;
  }

  const viewSwitchHtml = can3D
    ? `<div class="tb-view-switch" role="group" aria-label="${B('Режим отображения доски', 'Board view mode')}">
        <button type="button" class="tb-view-btn ${use3D ? 'active' : ''}" data-tb-view="3d" title="${B('Интерактивная 3D-диорама стола с освещением, фигурками и 3D-кубиком', 'Interactive 3D tabletop diorama with lighting, miniatures and 3D dice')}">🧊 ${B('3D Стол', '3D Table')}</button>
        <button type="button" class="tb-view-btn ${!use3D ? 'active' : ''}" data-tb-view="2d" title="${B('Классическая 2D тактическая сетка', 'Classic 2D tactical grid')}">🗺️ ${B('2D Сетка', '2D Grid')}</button>
      </div>`
    : '';

  const stageBodyHtml = use3D
    ? `<div class="tb-3d-host" data-tb-3d-host></div>`
    : `<div class="tb-board-scroll">
        <div class="tb-coord-wrap" style="width:${boardW + 22}px">
          <div class="tb-col-coords">${colLabels}</div>
          <div class="tb-row-and-stage">
            <div class="tb-row-coords">${rowLabels}</div>
            <div class="tb-stage" style="width:${boardW}px;height:${boardH}px;--tb-cell:${cellSize}px;">
              ${world ? buildCompassRoseSvg() : ''}
              ${buildRoutesSvg(map, cellSize)}
              <div class="tb-grid" style="grid-template-columns:repeat(${w},${cellSize}px);grid-template-rows:repeat(${h},${cellSize}px);">
                ${cellsHtml}
              </div>
              <div class="tb-tokens-layer">${figurinesHtml}</div>
            </div>
          </div>
        </div>
      </div>`;

  container.innerHTML = `<div class="tb-wrapper ${world ? 'is-world' : 'is-tactical'} ${use3D ? 'is-3d-mode' : 'is-2d-mode'} biome-${esc(biome)}">
    <div class="tb-header-meta">
      <div>
        <strong class="tb-map-title">${world ? '📜' : '⚔️'} ${esc(map.name || B('Карта стола', 'Tabletop Map'))}</strong>
        <span class="tb-map-sub">${world ? B('Региональная карта мира', 'Regional World Map') : B('Тактическое поле', 'Tactical Grid')} · ${w}×${h} · ${B('1 кл.', '1 sq')} = ${unitStep} ${unitLabel}${map.fogOfWar ? ` · 🌫️ ${B('Туман', 'Fog')}` : ''}</span>
      </div>
      <div class="tb-header-right">
        ${rulerBanner}
        ${viewSwitchHtml}
      </div>
    </div>
    ${toolbarHtml}
    <div class="tb-table-frame">
      ${stageBodyHtml}
    </div>
    ${inspectorHtml}
    <div class="tb-legend">
      <span><i class="tb-dot tb-dot-hero"></i> ${B('Герои', 'Heroes')}</span>
      <span><i class="tb-dot tb-dot-enemy"></i> ${B('Враги', 'Enemies')}</span>
      <span><i class="tb-dot tb-dot-npc"></i> NPC</span>
      <span><i class="tb-dot tb-dot-object"></i> ${B('Объекты', 'Objects')}</span>
      ${world ? `<span><i class="tb-line-sample"></i> ${B('Тракт / Река', 'Road / River')}</span>` : ''}
      ${use3D ? `<span class="tb-3d-hint">${B('Мышь: вращение · Колесо: зум · Shift: сдвиг', 'Drag: orbit · Wheel: zoom · Shift: pan')}</span>` : ''}
    </div>
  </div>`;

  container.querySelectorAll('[data-tb-view]').forEach(btn => {
    btn.addEventListener('click', () => {
      local.viewMode = btn.dataset.tbView === '2d' ? '2d' : '3d';
      try { localStorage.setItem('skazitel-board-view', local.viewMode); } catch {}
      renderTabletopBoard(container, opts);
    });
  });

  const fireInspect = (x, y) => {
    if (!opts.onInspectCell) return;
    const refHero = heroTokens[0];
    const heroDistance = refHero ? computeDistanceFeet(refHero.x, refHero.y, x, y, unitStep) : null;
    const ter = terrainMap.get(`${x},${y}`);
    const cellTokens = (map.tokens || []).filter(t => t.x === x && t.y === y);
    opts.onInspectCell({
      x, y,
      coord: `${colLetter(x)}${y + 1}`,
      tokens: cellTokens,
      terrainLabel: ter ? (ter.label || TERRAIN_META[ter.type]?.label || ter.type) : '',
      heroDistance
    });
  };

  const handleCellAction = (x, y) => {
    if (!interactive) {
      fireInspect(x, y);
      return;
    }
    if (local.tool === 'move' && local.selectedTokenId) {
      const tid = local.selectedTokenId;
      local.selectedTokenId = null;
      onMoveToken?.(tid, x, y, map);
      return;
    }
    if (local.tool === 'ruler') {
      if (!local.rulerStart || local.rulerEnd) { local.rulerStart = { x, y }; local.rulerEnd = null; }
      else local.rulerEnd = { x, y };
      renderTabletopBoard(container, opts);
      return;
    }
    if (local.tool === 'aoe') {
      if (!local.rulerStart) local.rulerStart = heroTokens[0] || { x: Math.floor(w / 2), y: Math.floor(h / 2) };
      local.rulerEnd = { x, y };
      renderTabletopBoard(container, opts);
      return;
    }
    if (local.tool === 'fog' && map.fogOfWar) {
      onToggleFogCell?.(x, y, !isCellRevealed(x, y), map);
      return;
    }
    if (local.tool === 'terrain') {
      onPaintTerrain?.(x, y, local.terrainType, map);
      return;
    }
    if (local.tool === 'add') {
      const input = container.querySelector('[data-tb-add-label]');
      const label = (input?.value || '').trim() || (local.addKind === 'enemy' ? 'Враг' : local.addKind === 'object' ? 'Сундук' : local.addKind === 'marker' ? 'Точка' : 'Путник');
      onUpsertToken?.({ label, kind: local.addKind, x, y }, map);
    }
  };

  const handleTokenClick = (tid, x, y) => {
    if (!interactive) {
      fireInspect(x, y);
      return;
    }
    if (local.tool === 'ruler') {
      const pt = { x, y };
      if (!local.rulerStart || local.rulerEnd) { local.rulerStart = pt; local.rulerEnd = null; }
      else local.rulerEnd = pt;
      renderTabletopBoard(container, opts);
      return;
    }
    if (local.tool === 'fog' || local.tool === 'terrain') {
      if (local.tool === 'fog') onToggleFogCell?.(x, y, !isCellRevealed(x, y), map);
      else onPaintTerrain?.(x, y, local.terrainType, map);
      return;
    }
    local.selectedTokenId = local.selectedTokenId === tid ? null : tid;
    onSelectToken?.(tid, map);
    renderTabletopBoard(container, opts);
  };

  if (use3D) {
    const host3d = container.querySelector('[data-tb-3d-host]');
    const mounted = mountDioramaBoard(host3d, slotKey || 'default-board', map, {
      characters,
      images,
      initiative,
      interactive,
      world,
      unitStep,
      unitLabel,
      aoeSet,
      localState: local,
      isCellRevealed,
      onMoveToken: (tid, nx, ny, m) => {
        local.selectedTokenId = null;
        onMoveToken?.(tid, nx, ny, m);
      },
      onClickCell3D: handleCellAction,
      onClickToken3D: handleTokenClick,
      onBoardDiceRolled: opts.onBoardDiceRolled
    });
    if (!mounted) {
      local.viewMode = '2d';
      renderTabletopBoard(container, opts);
      return;
    }
  }

  if (!interactive) {
    if (!use3D && opts.onInspectCell) {
      container.querySelectorAll('.tb-cell').forEach(cell => {
        cell.addEventListener('click', () => fireInspect(Number(cell.dataset.x), Number(cell.dataset.y)));
      });
      container.querySelectorAll('.tb-figurine').forEach(fig => {
        fig.addEventListener('click', e => { e.stopPropagation(); fireInspect(Number(fig.dataset.x), Number(fig.dataset.y)); });
      });
    }
    return;
  }

  // Bind toolbar controls
  container.querySelectorAll('[data-tb-tool]').forEach(btn => {
    btn.addEventListener('click', () => {
      local.tool = btn.dataset.tbTool;
      if (local.tool !== 'move') local.selectedTokenId = null;
      renderTabletopBoard(container, opts);
    });
  });
  container.querySelector('[data-tb-aoe]')?.addEventListener('change', e => {
    local.aoeShape = e.target.value;
    renderTabletopBoard(container, opts);
  });
  container.querySelector('[data-tb-terrain]')?.addEventListener('change', e => {
    local.terrainType = e.target.value;
  });
  container.querySelector('[data-tb-add-kind]')?.addEventListener('change', e => {
    local.addKind = e.target.value;
  });
  container.querySelector('[data-tb-remove-token]')?.addEventListener('click', e => {
    const id = e.currentTarget.dataset.tbRemoveToken;
    local.selectedTokenId = null;
    onRemoveToken?.(id, map);
  });

  // Bind figurine selection & HTML5 drag-drop
  container.querySelectorAll('.tb-figurine').forEach(fig => {
    const tid = fig.dataset.tokenId;
    fig.addEventListener('click', e => {
      e.stopPropagation();
      if (local.tool === 'ruler') {
        const pt = { x: Number(fig.dataset.x), y: Number(fig.dataset.y) };
        if (!local.rulerStart || local.rulerEnd) { local.rulerStart = pt; local.rulerEnd = null; }
        else local.rulerEnd = pt;
        renderTabletopBoard(container, opts);
        return;
      }
      if (local.tool === 'fog' || local.tool === 'terrain') {
        const x = Number(fig.dataset.x), y = Number(fig.dataset.y);
        if (local.tool === 'fog') onToggleFogCell?.(x, y, !isCellRevealed(x, y), map);
        else onPaintTerrain?.(x, y, local.terrainType, map);
        return;
      }
      local.selectedTokenId = local.selectedTokenId === tid ? null : tid;
      onSelectToken?.(tid, map);
      renderTabletopBoard(container, opts);
    });
    fig.addEventListener('dragstart', e => {
      e.dataTransfer.setData('text/plain', tid);
      e.dataTransfer.effectAllowed = 'move';
      local.selectedTokenId = tid;
    });
  });

  // Bind grid cells click & drop
  const stage = container.querySelector('.tb-stage');
  stage?.querySelectorAll('.tb-cell').forEach(cell => {
    const x = Number(cell.dataset.x);
    const y = Number(cell.dataset.y);
    cell.addEventListener('dragover', e => {
      if (local.tool !== 'move') return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      cell.classList.add('tb-drop-hover');
    });
    cell.addEventListener('dragleave', () => cell.classList.remove('tb-drop-hover'));
    cell.addEventListener('drop', e => {
      e.preventDefault();
      cell.classList.remove('tb-drop-hover');
      const tid = e.dataTransfer.getData('text/plain') || local.selectedTokenId;
      if (tid) {
        local.selectedTokenId = null;
        onMoveToken?.(tid, x, y, map);
      }
    });
    cell.addEventListener('click', () => {
      if (local.tool === 'move' && local.selectedTokenId) {
        const tid = local.selectedTokenId;
        local.selectedTokenId = null;
        onMoveToken?.(tid, x, y, map);
        return;
      }
      if (local.tool === 'ruler') {
        if (!local.rulerStart || local.rulerEnd) { local.rulerStart = { x, y }; local.rulerEnd = null; }
        else local.rulerEnd = { x, y };
        renderTabletopBoard(container, opts);
        return;
      }
      if (local.tool === 'aoe') {
        if (!local.rulerStart) local.rulerStart = heroTokens[0] || { x: Math.floor(w / 2), y: Math.floor(h / 2) };
        local.rulerEnd = { x, y };
        renderTabletopBoard(container, opts);
        return;
      }
      if (local.tool === 'fog' && map.fogOfWar) {
        onToggleFogCell?.(x, y, !isCellRevealed(x, y), map);
        return;
      }
      if (local.tool === 'terrain') {
        onPaintTerrain?.(x, y, local.terrainType, map);
        return;
      }
      if (local.tool === 'add') {
        const input = container.querySelector('[data-tb-add-label]');
        const label = (input?.value || '').trim() || (local.addKind === 'enemy' ? 'Враг' : local.addKind === 'object' ? 'Сундук' : local.addKind === 'marker' ? 'Точка' : 'Путник');
        onUpsertToken?.({ label, kind: local.addKind, x, y }, map);
      }
    });
  });
}
