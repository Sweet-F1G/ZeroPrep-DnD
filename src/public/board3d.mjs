// 3D Tabletop Diorama Renderer (Three.js, self-hosted, Demeo / TaleSpire style)
import * as THREE from './three.mjs';
import { createD20Mesh, quaternionForFaceUp } from './dice3d.mjs';

let webglChecked = null;
export function isWebGLSupported() {
  if (webglChecked !== null) return webglChecked;
  try {
    const c = document.createElement('canvas');
    webglChecked = Boolean(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch {
    webglChecked = false;
  }
  return webglChecked;
}

const BIOME_PALETTES = {
  dungeon:   { bg: 0x0e0d14, plinth: 0x261c16, tileA: 0x353540, tileB: 0x2d2d37, rim: 0xb98d4c, amb: 0xc5cbe3, key: 0xffe4bc, fog: 0x161726 },
  cavern:    { bg: 0x0b0e14, plinth: 0x211a16, tileA: 0x2e333d, tileB: 0x262a33, rim: 0x8ea4b8, amb: 0x9fb8d4, key: 0xd9ecff, fog: 0x121824 },
  tavern:    { bg: 0x16100c, plinth: 0x3b2313, tileA: 0x5c3c24, tileB: 0x51341e, rim: 0xd9a453, amb: 0xffd7a8, key: 0xffdfb8, fog: 0x221711 },
  forest:    { bg: 0x0c1410, plinth: 0x2c1f14, tileA: 0x344c2e, tileB: 0x2d4328, rim: 0xc49a52, amb: 0xc7e6c9, key: 0xfff3cf, fog: 0x15221b },
  city:      { bg: 0x11131a, plinth: 0x2d2118, tileA: 0x4b4a52, tileB: 0x414048, rim: 0xd4a359, amb: 0xd8dce8, key: 0xfff0d4, fog: 0x1b1e29 },
  mountains: { bg: 0x0f141c, plinth: 0x29211b, tileA: 0x4b5059, tileB: 0x40454e, rim: 0xc7b28c, amb: 0xd6e4f5, key: 0xffffff, fog: 0x1a2230 },
  coast:     { bg: 0x0d161f, plinth: 0x332417, tileA: 0x786952, tileB: 0x6d5f49, rim: 0xd9b066, amb: 0xcce8f8, key: 0xfff6dc, fog: 0x152533 },
  ruins:     { bg: 0x101116, plinth: 0x2a2018, tileA: 0x464542, tileB: 0x3b3a37, rim: 0xc29958, amb: 0xd1d4c8, key: 0xffe9c4, fog: 0x191b22 },
  shelter:   { bg: 0x0d0f11, plinth: 0x242629, tileA: 0x3a3f42, tileB: 0x313639, rim: 0x9aa3ab, amb: 0xc2d1d9, key: 0xe6f2f5, fog: 0x14191c },
  overworld: { bg: 0x11161d, plinth: 0x362415, tileA: 0x475c3a, tileB: 0x3e5232, rim: 0xdab063, amb: 0xddebd8, key: 0xfff3d1, fog: 0x1a232e },
  world:     { bg: 0x11161d, plinth: 0x362415, tileA: 0x475c3a, tileB: 0x3e5232, rim: 0xdab063, amb: 0xddebd8, key: 0xfff3d1, fog: 0x1a232e }
};

function colLetter(x) {
  let n = x;
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

const textureLoader = new THREE.TextureLoader();
const portraitTexCache = new Map();
const cardTexCache = new Map();

function makeStandeeCardTexture({ label, kind, ac, hp, maxHp, isDead, className }) {
  const key = `${label}|${kind}|${ac || ''}|${hp ?? ''}/${maxHp ?? ''}|${isDead ? 1 : 0}|${className || ''}`;
  if (cardTexCache.has(key)) return cardTexCache.get(key);

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');

  const palettes = {
    hero:   ['#2b2214', '#614720', '#eab965', '#fff4d9'],
    enemy:  ['#2b1115', '#631d25', '#ef5350', '#ffe3e3'],
    npc:    ['#132620', '#214f3f', '#4db6ac', '#e0f7f4'],
    object: ['#261e17', '#4a3828', '#c49a6c', '#f5e8d8'],
    marker: ['#1f1930', '#3f2e66', '#b388ff', '#efe6ff']
  };
  const [c0, c1, border, textCol] = palettes[kind] || palettes.npc;

  // Rounded acrylic standee silhouette
  const r = 28;
  ctx.beginPath();
  ctx.moveTo(r, 8);
  ctx.lineTo(256 - r, 8);
  ctx.quadraticCurveTo(248, 8, 248, 8 + r);
  ctx.lineTo(248, 312 - 14);
  ctx.quadraticCurveTo(248, 312, 234, 312);
  ctx.lineTo(22, 312);
  ctx.quadraticCurveTo(8, 312, 8, 298);
  ctx.lineTo(8, 8 + r);
  ctx.quadraticCurveTo(8, 8, r, 8);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, 8, 0, 312);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c0);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.lineWidth = 7;
  ctx.strokeStyle = isDead ? '#6b7280' : border;
  ctx.stroke();

  // Inner gothic arch frame
  ctx.beginPath();
  ctx.arc(128, 126, 74, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255, 235, 190, 0.35)';
  ctx.stroke();

  // Emblem or initials
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (isDead) {
    ctx.font = '76px serif';
    ctx.fillText('💀', 128, 128);
  } else if (kind === 'hero') {
    const initials = String(label || 'Г')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(s => s[0] || '')
      .join('')
      .toUpperCase() || 'Г';
    ctx.font = '800 66px "Cinzel", Georgia, serif';
    ctx.fillStyle = textCol;
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 10;
    ctx.fillText(initials, 128, 128);
    ctx.shadowBlur = 0;
  } else {
    const glyph = kind === 'enemy' ? '👹' : kind === 'object' ? '📦' : kind === 'marker' ? '🚩' : '🧙';
    ctx.font = '74px serif';
    ctx.fillText(glyph, 128, 128);
  }

  // AC shield badge top-right
  if (ac) {
    ctx.fillStyle = '#16131c';
    ctx.beginPath();
    ctx.arc(214, 46, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = border;
    ctx.stroke();
    ctx.font = '700 21px "JetBrains Mono", monospace';
    ctx.fillStyle = '#fff5dc';
    ctx.fillText(String(ac), 214, 47);
  }

  // Name banner
  ctx.fillStyle = 'rgba(10, 9, 14, 0.82)';
  ctx.fillRect(16, 224, 224, 72);
  ctx.strokeStyle = 'rgba(255, 224, 166, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(16, 224, 224, 72);

  const cleanName = String(label || 'Фигурка').slice(0, 16);
  ctx.font = '700 23px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillStyle = textCol;
  ctx.fillText(cleanName, 128, 250);

  if (Number.isFinite(hp) && Number.isFinite(maxHp) && maxHp > 0) {
    const pct = Math.max(0, Math.min(1, hp / maxHp));
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(32, 272, 192, 12);
    ctx.fillStyle = pct > 0.55 ? '#34d399' : pct > 0.25 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(32, 272, Math.round(192 * pct), 12);
  } else if (className) {
    ctx.font = '500 17px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255, 238, 205, 0.78)';
    ctx.fillText(String(className).slice(0, 20), 128, 277);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (cardTexCache.size > 160) {
    const oldest = cardTexCache.keys().next().value;
    cardTexCache.get(oldest)?.dispose();
    cardTexCache.delete(oldest);
  }
  cardTexCache.set(key, tex);
  return tex;
}

function makeCoordLabelSprite(txt) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.font = '700 30px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(226, 196, 142, 0.72)';
  ctx.fillText(txt, 32, 32);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), mat);
  plane.rotation.x = -Math.PI / 2;
  return plane;
}

function buildTerrainProp(type, elevation = 0, seed = 0) {
  const group = new THREE.Group();
  const hBoost = Math.max(-0.2, Math.min(1.8, (Number(elevation) || 0) * 0.08));

  switch (type) {
    case 'wall': {
      const mat = new THREE.MeshStandardMaterial({ color: 0x52525e, roughness: 0.85, metalness: 0.08 });
      const capMat = new THREE.MeshStandardMaterial({ color: 0x676675, roughness: 0.75, metalness: 0.12 });
      const block = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.96 + hBoost, 0.92), mat);
      block.position.y = (0.96 + hBoost) * 0.5;
      block.castShadow = true;
      block.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.1, 0.98), capMat);
      cap.position.y = 0.96 + hBoost + 0.04;
      cap.castShadow = true;
      group.add(block, cap);
      break;
    }
    case 'door': {
      const stoneMat = new THREE.MeshStandardMaterial({ color: 0x5d5b66, roughness: 0.8 });
      const woodMat = new THREE.MeshStandardMaterial({ color: 0x734621, roughness: 0.72 });
      const brassMat = new THREE.MeshStandardMaterial({ color: 0xe6b85c, roughness: 0.3, metalness: 0.8 });
      const pL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.95, 0.28), stoneMat);
      pL.position.set(-0.36, 0.475, 0);
      const pR = pL.clone();
      pR.position.x = 0.36;
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.16, 0.32), stoneMat);
      lintel.position.set(0, 0.98, 0);
      const slab = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.88, 0.14), woodMat);
      slab.position.set(0, 0.44, 0);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), brassMat);
      knob.position.set(0.16, 0.44, 0.09);
      for (const m of [pL, pR, lintel, slab]) { m.castShadow = true; m.receiveShadow = true; }
      group.add(pL, pR, lintel, slab, knob);
      break;
    }
    case 'forest': {
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x543822, roughness: 0.9 });
      const leafMat1 = new THREE.MeshStandardMaterial({ color: 0x2a663b, roughness: 0.82, flatShading: true });
      const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x377d49, roughness: 0.8, flatShading: true });
      const offsets = [[-0.18, -0.14, 1.0], [0.22, 0.18, 0.78]];
      offsets.forEach(([ox, oz, sc], idx) => {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * sc, 0.09 * sc, 0.32 * sc, 7), trunkMat);
        trunk.position.set(ox, 0.16 * sc, oz);
        const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.32 * sc, 0.56 * sc, 7), idx ? leafMat2 : leafMat1);
        c1.position.set(ox, 0.50 * sc, oz);
        const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.24 * sc, 0.46 * sc, 7), leafMat2);
        c2.position.set(ox, 0.78 * sc, oz);
        c1.castShadow = true;
        c2.castShadow = true;
        trunk.castShadow = true;
        group.add(trunk, c1, c2);
      });
      break;
    }
    case 'water':
    case 'deep-water':
    case 'river': {
      const col = type === 'deep-water' ? 0x164e78 : 0x2684b8;
      const waterMat = new THREE.MeshStandardMaterial({
        color: col,
        roughness: 0.16,
        metalness: 0.25,
        transparent: true,
        opacity: 0.86
      });
      const pool = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.09, 0.95), waterMat);
      pool.position.y = 0.02;
      pool.userData.isWater = true;
      pool.userData.phase = seed * 1.7;
      group.add(pool);
      break;
    }
    case 'bridge': {
      const wood = new THREE.MeshStandardMaterial({ color: 0x7c532d, roughness: 0.8 });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.1, 0.76), wood);
      deck.position.y = 0.12;
      deck.castShadow = true;
      deck.receiveShadow = true;
      const rail1 = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.18, 0.06), wood);
      rail1.position.set(0, 0.22, -0.34);
      const rail2 = rail1.clone();
      rail2.position.z = 0.34;
      group.add(deck, rail1, rail2);
      break;
    }
    case 'fire': {
      const stoneMat = new THREE.MeshStandardMaterial({ color: 0x4b4846, roughness: 0.9 });
      for (let i = 0; i < 7; i++) {
        const ang = (i / 7) * Math.PI * 2;
        const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.085, 0), stoneMat);
        st.position.set(Math.cos(ang) * 0.26, 0.06, Math.sin(ang) * 0.26);
        group.add(st);
      }
      const flameMatOuter = new THREE.MeshBasicMaterial({ color: 0xff6d1a });
      const flameMatInner = new THREE.MeshBasicMaterial({ color: 0xffe066 });
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.54, 7), flameMatOuter);
      outer.position.y = 0.3;
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.36, 6), flameMatInner);
      inner.position.y = 0.24;
      outer.userData.isFlame = true;
      outer.userData.phase = seed * 2.3;
      group.add(outer, inner);
      group.userData.emitLight = { color: 0xff8c38, intensity: 1.9, distance: 4.8 };
      break;
    }
    case 'altar': {
      const baseMat = new THREE.MeshStandardMaterial({ color: 0x373047, roughness: 0.5, metalness: 0.3 });
      const step1 = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 0.76), baseMat);
      step1.position.y = 0.07;
      const step2 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.28, 0.5), baseMat);
      step2.position.y = 0.28;
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.17, 0),
        new THREE.MeshStandardMaterial({ color: 0xb388ff, emissive: 0x7c4dff, emissiveIntensity: 0.9, roughness: 0.2 })
      );
      crystal.position.y = 0.68;
      crystal.userData.isCrystal = true;
      crystal.userData.phase = seed;
      step1.castShadow = true;
      step2.castShadow = true;
      group.add(step1, step2, crystal);
      group.userData.emitLight = { color: 0xa78bfa, intensity: 1.35, distance: 3.8 };
      break;
    }
    case 'mountain':
    case 'stone': {
      const sc = type === 'mountain' ? 1.25 : 0.72;
      const rockMat = new THREE.MeshStandardMaterial({ color: 0x6b6a68, roughness: 0.88, flatShading: true });
      const peak = new THREE.Mesh(new THREE.ConeGeometry(0.4 * sc, (0.78 + hBoost) * sc, 6), rockMat);
      peak.position.y = ((0.78 + hBoost) * sc) * 0.5;
      peak.rotation.y = seed;
      peak.castShadow = true;
      peak.receiveShadow = true;
      group.add(peak);
      if (type === 'mountain') {
        const snow = new THREE.Mesh(
          new THREE.ConeGeometry(0.18 * sc, 0.28 * sc, 6),
          new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.6, flatShading: true })
        );
        snow.position.y = (0.78 + hBoost) * sc - 0.14 * sc;
        snow.rotation.y = seed;
        group.add(snow);
      }
      break;
    }
    case 'ruins': {
      const colMat = new THREE.MeshStandardMaterial({ color: 0x87837b, roughness: 0.82 });
      const c1 = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.72, 10), colMat);
      c1.position.set(-0.2, 0.36, -0.16);
      const c2 = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.36, 10), colMat);
      c2.position.set(0.22, 0.18, 0.18);
      c1.castShadow = true;
      c2.castShadow = true;
      group.add(c1, c2);
      break;
    }
    case 'settlement': {
      const wallMat = new THREE.MeshStandardMaterial({ color: 0xd6c3a3, roughness: 0.82 });
      const roofMat = new THREE.MeshStandardMaterial({ color: 0x8c3b2b, roughness: 0.75, flatShading: true });
      const winMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.38, 0.52), wallMat);
      body.position.y = 0.19;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.34, 4), roofMat);
      roof.position.y = 0.55;
      roof.rotation.y = Math.PI / 4;
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.11), winMat);
      win.position.set(0, 0.2, 0.265);
      body.castShadow = true;
      roof.castShadow = true;
      group.add(body, roof, win);
      break;
    }
    case 'pit': {
      const pitMat = new THREE.MeshBasicMaterial({ color: 0x050508 });
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.38, 16), pitMat);
      hole.rotation.x = -Math.PI / 2;
      hole.position.y = 0.082;
      group.add(hole);
      break;
    }
    case 'road': {
      const stone = new THREE.MeshStandardMaterial({ color: 0x7b6b57, roughness: 0.9 });
      const slab = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.04, 0.86), stone);
      slab.position.y = 0.075;
      slab.receiveShadow = true;
      group.add(slab);
      break;
    }
    default:
      break;
  }
  return group;
}

class DioramaBoardEngine {
  constructor(slotKey) {
    this.slotKey = slotKey;
    this.wrapper = document.createElement('div');
    this.wrapper.className = 'tb3d-viewport';

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1.6, 0.2, 160);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.domElement.className = 'tb3d-canvas';
    this.wrapper.appendChild(this.renderer.domElement);

    // Floating 3D camera & dice overlay controls
    this.hudOverlay = document.createElement('div');
    this.hudOverlay.className = 'tb3d-hud';
    this.hudOverlay.innerHTML = `
      <button type="button" class="tb3d-btn" data-act="reset" title="Сбросить ракурс камеры">🎥 Ракурс</button>
      <button type="button" class="tb3d-btn" data-act="tilt" title="Переключить: Диорама 45° / Тактический вид сверху">📐 Наклон</button>
      <button type="button" class="tb3d-btn tb3d-dice-btn" data-act="roll-d20" title="Бросить физический 3D-кубик d20 прямо на игровой стол">🎲 d20</button>
    `;
    this.wrapper.appendChild(this.hudOverlay);

    this.diceBanner = document.createElement('div');
    this.diceBanner.className = 'tb3d-dice-banner';
    this.diceBanner.hidden = true;
    this.wrapper.appendChild(this.diceBanner);

    this.tooltip = document.createElement('div');
    this.tooltip.className = 'tb3d-tooltip';
    this.tooltip.hidden = true;
    this.wrapper.appendChild(this.tooltip);

    // Scene lighting
    this.ambientLight = new THREE.AmbientLight(0xd8dce8, 0.78);
    this.hemiLight = new THREE.HemisphereLight(0xe6eefc, 0x261d16, 0.55);
    this.keyLight = new THREE.DirectionalLight(0xffeacc, 1.85);
    this.keyLight.position.set(9, 16, 10);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.bias = -0.0006;
    this.scene.add(this.ambientLight, this.hemiLight, this.keyLight);

    this.boardRoot = new THREE.Group();
    this.tilesGroup = new THREE.Group();
    this.propsGroup = new THREE.Group();
    this.fogGroup = new THREE.Group();
    this.overlayGroup = new THREE.Group();
    this.tokensGroup = new THREE.Group();
    this.diceGroup = new THREE.Group();
    this.boardRoot.add(this.tilesGroup, this.propsGroup, this.fogGroup, this.overlayGroup, this.tokensGroup, this.diceGroup);
    this.scene.add(this.boardRoot);

    // Hover & drag cell highlight ring
    this.hoverHighlight = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.45, 28),
      new THREE.MeshBasicMaterial({ color: 0xf5c469, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
    );
    this.hoverHighlight.rotation.x = -Math.PI / 2;
    this.hoverHighlight.position.y = 0.1;
    this.hoverHighlight.visible = false;
    this.boardRoot.add(this.hoverHighlight);

    // Camera spherical orbit state around target
    this.target = new THREE.Vector3(0, 0, 0);
    this.spherical = { theta: 0.0, phi: 0.82, radius: 15 };
    this.topDownMode = false;
    this.initializedForMapId = null;

    // Caches for smooth animations
    this.tokenPrevCells = new Map(); // tokenId -> { x, y }
    this.activeHops = [];
    this.animatedProps = [];
    this.pointLights = [];
    this.boardDieAnim = null;

    // Interaction state
    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.08);
    this.dragMode = null; // 'orbit' | 'pan' | 'token'
    this.dragStart = { x: 0, y: 0 };
    this.dragMoved = false;
    this.draggedTokenMesh = null;
    this.dragTargetCell = null;

    this.opts = {};
    this.local = {};
    this.map = null;
    this.mapW = 12;
    this.mapH = 10;

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.wrapper);

    this.running = false;
    this.tick = this.tick.bind(this);
  }

  cellToWorld(gx, gy, size = 1) {
    const wx = (gx - this.mapW / 2) + (size * 0.5);
    const wz = (gy - this.mapH / 2) + (size * 0.5);
    return { wx, wz };
  }

  worldToCell(wx, wz) {
    const gx = Math.floor(wx + this.mapW / 2);
    const gy = Math.floor(wz + this.mapH / 2);
    if (gx < 0 || gy < 0 || gx >= this.mapW || gy >= this.mapH) return null;
    return { x: gx, y: gy };
  }

  resetCamera(mapW = this.mapW, mapH = this.mapH) {
    const span = Math.max(mapW, mapH);
    this.target.set(0, 0, 0.35);
    this.spherical.theta = 0;
    this.spherical.phi = this.topDownMode ? 0.24 : 0.80;
    this.spherical.radius = Math.max(9.5, span * 1.16);
    this.applyCamera();
  }

  applyCamera() {
    const { theta, phi, radius } = this.spherical;
    const sinPhi = Math.sin(phi);
    this.camera.position.set(
      this.target.x + radius * sinPhi * Math.sin(theta),
      this.target.y + radius * Math.cos(phi),
      this.target.z + radius * sinPhi * Math.cos(theta)
    );
    this.camera.lookAt(this.target);
  }

  resize() {
    const rect = this.wrapper.getBoundingClientRect();
    const w = Math.max(280, Math.floor(rect.width || this.wrapper.clientWidth || 640));
    const h = Math.max(260, Math.floor(rect.height || this.wrapper.clientHeight || 420));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderOnce();
  }

  renderOnce() {
    this.renderer.render(this.scene, this.camera);
  }

  startLoop() {
    if (this.running) return;
    this.running = true;
    requestAnimationFrame(this.tick);
  }

  tick(now) {
    if (!this.wrapper.isConnected) {
      this.running = false;
      return;
    }

    const t = now * 0.001;

    // Flicker torches, bob crystals & shimmer water
    for (const item of this.animatedProps) {
      if (item.userData.isFlame) {
        const s = 0.92 + Math.sin(t * 9.5 + item.userData.phase) * 0.12;
        item.scale.set(s, 0.88 + Math.cos(t * 12 + item.userData.phase) * 0.16, s);
      } else if (item.userData.isCrystal) {
        item.rotation.y = t * 1.4 + item.userData.phase;
        item.position.y = 0.68 + Math.sin(t * 2.5 + item.userData.phase) * 0.06;
      } else if (item.userData.isWater) {
        item.position.y = 0.02 + Math.sin(t * 2.2 + item.userData.phase) * 0.012;
      } else if (item.userData.isFog) {
        item.position.y = 0.34 + Math.sin(t * 1.1 + item.userData.phase) * 0.04;
      } else if (item.userData.isActiveRing) {
        item.rotation.z = t * 1.6;
      } else if (item.userData.isConcRing) {
        item.rotation.z = -t * 2.1;
        item.position.y = 0.55 + Math.sin(t * 3) * 0.04;
      }
    }

    for (const pl of this.pointLights) {
      pl.light.intensity = pl.base * (0.9 + Math.sin(t * 10.3 + pl.phase) * 0.12);
    }

    // Billboard standees gently toward camera yaw so portraits stay readable from any angle
    for (const tokMesh of this.tokensGroup.children) {
      const standee = tokMesh.userData.standee;
      if (standee) {
        standee.rotation.y = this.spherical.theta * 0.65;
      }
    }

    // Parabolic hop animations for moved miniatures
    if (this.activeHops.length) {
      this.activeHops = this.activeHops.filter(hop => {
        const p = Math.min(1, (now - hop.startAt) / hop.duration);
        const ease = 1 - Math.pow(1 - p, 3);
        hop.group.position.x = THREE.MathUtils.lerp(hop.fromX, hop.toX, ease);
        hop.group.position.z = THREE.MathUtils.lerp(hop.fromZ, hop.toZ, ease);
        hop.group.position.y = hop.baseY + Math.sin(p * Math.PI) * 0.62;
        return p < 1;
      });
    }

    // Board 3D d20 throw animation
    if (this.boardDieAnim) {
      const anim = this.boardDieAnim;
      const p = Math.min(1, (now - anim.startAt) / anim.duration);
      const ease = 1 - Math.pow(1 - p, 3);
      const x = THREE.MathUtils.lerp(anim.startX, anim.restX, ease);
      const z = THREE.MathUtils.lerp(anim.startZ, anim.restZ, ease);
      let bounce = 0;
      if (p < 0.45) bounce = Math.cos((p / 0.45) * Math.PI * 0.5) * 2.6;
      else if (p < 0.76) bounce = Math.sin(((p - 0.45) / 0.31) * Math.PI) * 0.95;
      else if (p < 0.92) bounce = Math.sin(((p - 0.76) / 0.16) * Math.PI) * 0.26;
      anim.mesh.position.set(x, 0.08 + anim.mesh.userData.radius * 0.795 + bounce, z);

      const spinDelta = new THREE.Quaternion().setFromAxisAngle(anim.spinAxis, (1 - ease) * 16.0);
      const rawQ = spinDelta.multiply(anim.spinQ);
      const blend = p < 0.46 ? 0 : Math.min(1, Math.pow((p - 0.46) / 0.54, 1.85));
      anim.mesh.quaternion.copy(rawQ).slerp(anim.targetQ, blend);

      if (p >= 1) {
        this.boardDieAnim = null;
        anim.onDone?.();
      }
    }

    this.renderer.render(this.scene, this.camera);

    const needsContinuous =
      this.animatedProps.length > 0 ||
      this.activeHops.length > 0 ||
      Boolean(this.boardDieAnim) ||
      Boolean(this.dragMode);

    if (needsContinuous && !document.hidden) {
      requestAnimationFrame(this.tick);
    } else {
      this.running = false;
    }
  }

  throwD20OnBoard() {
    while (this.diceGroup.children.length) {
      this.diceGroup.remove(this.diceGroup.children[0]);
    }
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const val = (buf[0] % 20) + 1;

    const die = createD20Mesh(0.56, val === 20 ? 'crimson' : 'obsidian');
    this.diceGroup.add(die);

    const targetQ = quaternionForFaceUp(die.userData.faceMap, val, (Math.random() - 0.5) * 0.5);
    const spinAxis = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    const spinQ = new THREE.Quaternion().setFromAxisAngle(spinAxis, Math.random() * Math.PI * 2);

    this.diceBanner.hidden = false;
    this.diceBanner.className = 'tb3d-dice-banner rolling';
    this.diceBanner.textContent = '🎲 Бросок d20…';

    this.boardDieAnim = {
      mesh: die,
      val,
      startX: -Math.min(4, this.mapW * 0.32),
      startZ: Math.min(3, this.mapH * 0.28),
      restX: (Math.random() - 0.5) * 1.4,
      restZ: (Math.random() - 0.5) * 1.2,
      spinAxis,
      spinQ,
      targetQ,
      startAt: performance.now(),
      duration: 1050,
      onDone: () => {
        const tag = val === 20 ? ' ✦ КРИТ!' : val === 1 ? ' ☠ ПРОВАЛ!' : '';
        this.diceBanner.className = `tb3d-dice-banner ${val === 20 ? 'is-crit' : val === 1 ? 'is-fumble' : 'is-done'}`;
        this.diceBanner.textContent = `🎲 На грани d20: ${val}${tag}`;
        this.opts.onBoardDiceRolled?.(val);
      }
    };
    this.startLoop();
  }

  updatePointerRay(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
  }

  raycastCell(clientX, clientY) {
    this.updatePointerRay(clientX, clientY);
    const hitPt = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hitPt)) return null;
    return this.worldToCell(hitPt.x, hitPt.z);
  }

  raycastToken(clientX, clientY) {
    this.updatePointerRay(clientX, clientY);
    const hits = this.raycaster.intersectObjects(this.tokensGroup.children, true);
    for (const h of hits) {
      let cur = h.object;
      while (cur && !cur.userData?.tokenId) cur = cur.parent;
      if (cur?.userData?.tokenId) return cur;
    }
    return null;
  }

  bindEvents() {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('contextmenu', e => e.preventDefault());

    this.hudOverlay.addEventListener('click', e => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      e.stopPropagation();
      const act = btn.dataset.act;
      if (act === 'reset') {
        this.resetCamera();
        this.renderOnce();
      } else if (act === 'tilt') {
        this.topDownMode = !this.topDownMode;
        this.spherical.phi = this.topDownMode ? 0.22 : 0.80;
        this.applyCamera();
        this.renderOnce();
      } else if (act === 'roll-d20') {
        this.throwD20OnBoard();
      }
    });

    canvas.addEventListener('pointerdown', e => {
      this.dragStart = { x: e.clientX, y: e.clientY };
      this.dragMoved = false;
      canvas.setPointerCapture?.(e.pointerId);

      const interactive = Boolean(this.opts.interactive);
      const tool = this.local.tool || 'move';

      if (e.button === 2 || e.altKey) {
        this.dragMode = 'orbit';
        return;
      }
      if (e.button === 1 || e.shiftKey) {
        this.dragMode = 'pan';
        return;
      }

      if (interactive && tool === 'move') {
        const tokGroup = this.raycastToken(e.clientX, e.clientY);
        if (tokGroup) {
          this.dragMode = 'token';
          this.draggedTokenMesh = tokGroup;
          this.dragTargetCell = { x: tokGroup.userData.gx, y: tokGroup.userData.gy };
          this.startLoop();
          return;
        }
      }

      // Left-drag on empty table orbits smoothly; simple click triggers cell action on pointerup
      this.dragMode = 'orbit';
    });

    canvas.addEventListener('pointermove', e => {
      const dx = e.clientX - this.dragStart.x;
      const dy = e.clientY - this.dragStart.y;
      if (Math.hypot(dx, dy) > 4) this.dragMoved = true;

      if (this.dragMode === 'orbit' && this.dragMoved) {
        this.spherical.theta -= (e.movementX || 0) * 0.0075;
        this.spherical.phi = Math.max(0.18, Math.min(1.34, this.spherical.phi - (e.movementY || 0) * 0.0065));
        this.applyCamera();
        this.renderOnce();
        return;
      }

      if (this.dragMode === 'pan' && this.dragMoved) {
        const panScale = this.spherical.radius * 0.0016;
        const right = new THREE.Vector3(Math.cos(this.spherical.theta), 0, -Math.sin(this.spherical.theta));
        const forward = new THREE.Vector3(Math.sin(this.spherical.theta), 0, Math.cos(this.spherical.theta));
        this.target.addScaledVector(right, -(e.movementX || 0) * panScale);
        this.target.addScaledVector(forward, -(e.movementY || 0) * panScale);
        this.applyCamera();
        this.renderOnce();
        return;
      }

      if (this.dragMode === 'token' && this.draggedTokenMesh) {
        const cell = this.raycastCell(e.clientX, e.clientY);
        if (cell) {
          this.dragTargetCell = cell;
          const size = this.draggedTokenMesh.userData.size || 1;
          const { wx, wz } = this.cellToWorld(cell.x, cell.y, size);
          this.draggedTokenMesh.position.set(wx, 0.42, wz);
          this.hoverHighlight.visible = true;
          this.hoverHighlight.position.set(wx, 0.11, wz);

          const distCells = Math.max(
            Math.abs(cell.x - this.draggedTokenMesh.userData.gx),
            Math.abs(cell.y - this.draggedTokenMesh.userData.gy)
          );
          const step = this.opts.unitStep || 5;
          const unit = this.opts.unitLabel || 'фт';
          this.showTooltip(e.clientX, e.clientY, `${this.draggedTokenMesh.userData.label} → ${colLetter(cell.x)}${cell.y + 1} (${distCells * step} ${unit})`);
          this.renderOnce();
        }
        return;
      }

      // Hover tooltip when idle
      const tok = this.raycastToken(e.clientX, e.clientY);
      if (tok) {
        const { wx, wz } = this.cellToWorld(tok.userData.gx, tok.userData.gy, tok.userData.size || 1);
        this.hoverHighlight.visible = true;
        this.hoverHighlight.position.set(wx, 0.11, wz);
        this.showTooltip(e.clientX, e.clientY, tok.userData.tooltip || tok.userData.label);
        this.renderOnce();
      } else {
        const cell = this.raycastCell(e.clientX, e.clientY);
        if (cell) {
          const { wx, wz } = this.cellToWorld(cell.x, cell.y, 1);
          this.hoverHighlight.visible = true;
          this.hoverHighlight.position.set(wx, 0.1, wz);
          const ter = this.terrainByKey?.get(`${cell.x},${cell.y}`);
          this.showTooltip(e.clientX, e.clientY, `${colLetter(cell.x)}${cell.y + 1}${ter ? ' · ' + (ter.label || ter.type) : ''}`);
          this.renderOnce();
        } else {
          this.hoverHighlight.visible = false;
          this.tooltip.hidden = true;
          this.renderOnce();
        }
      }
    });

    const finishPointer = e => {
      if (!this.dragMode) return;
      const mode = this.dragMode;
      this.dragMode = null;

      if (mode === 'token' && this.draggedTokenMesh) {
        const tokMesh = this.draggedTokenMesh;
        const target = this.dragTargetCell;
        this.draggedTokenMesh = null;
        this.dragTargetCell = null;

        if (this.dragMoved && target && (target.x !== tokMesh.userData.gx || target.y !== tokMesh.userData.gy)) {
          this.tokenPrevCells.set(tokMesh.userData.tokenId, { x: target.x, y: target.y });
          this.opts.onMoveToken?.(tokMesh.userData.tokenId, target.x, target.y, this.map);
        } else {
          const { wx, wz } = this.cellToWorld(tokMesh.userData.gx, tokMesh.userData.gy, tokMesh.userData.size || 1);
          tokMesh.position.set(wx, 0.08, wz);
          this.opts.onClickToken3D?.(tokMesh.userData.tokenId, tokMesh.userData.gx, tokMesh.userData.gy);
          this.renderOnce();
        }
        return;
      }

      if (!this.dragMoved && e.button === 0) {
        const tok = this.raycastToken(e.clientX, e.clientY);
        if (tok) {
          this.opts.onClickToken3D?.(tok.userData.tokenId, tok.userData.gx, tok.userData.gy);
          return;
        }
        const cell = this.raycastCell(e.clientX, e.clientY);
        if (cell) {
          this.opts.onClickCell3D?.(cell.x, cell.y);
        }
      }
    };

    canvas.addEventListener('pointerup', finishPointer);
    canvas.addEventListener('pointercancel', finishPointer);
    canvas.addEventListener('pointerleave', () => {
      if (!this.dragMode) {
        this.hoverHighlight.visible = false;
        this.tooltip.hidden = true;
        this.renderOnce();
      }
    });

    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.09 : 0.92;
      this.spherical.radius = Math.max(4.5, Math.min(48, this.spherical.radius * factor));
      this.applyCamera();
      this.renderOnce();
    }, { passive: false });
  }

  showTooltip(clientX, clientY, text) {
    if (!text) {
      this.tooltip.hidden = true;
      return;
    }
    const rect = this.wrapper.getBoundingClientRect();
    this.tooltip.textContent = text;
    this.tooltip.hidden = false;
    this.tooltip.style.left = `${Math.min(rect.width - 20, Math.max(12, clientX - rect.left + 12))}px`;
    this.tooltip.style.top = `${Math.max(12, clientY - rect.top - 30)}px`;
  }

  sync(map, opts) {
    this.map = map;
    this.opts = opts;
    this.local = opts.localState || {};

    const w = Math.max(4, Math.min(28, Number(map.width) || 12));
    const h = Math.max(4, Math.min(22, Number(map.height) || 8));
    this.mapW = w;
    this.mapH = h;

    const biome = map.biome || (opts.world ? 'world' : 'dungeon');
    const pal = BIOME_PALETTES[biome] || BIOME_PALETTES.dungeon;

    this.scene.background = new THREE.Color(pal.bg);
    this.scene.fog = new THREE.FogExp2(pal.fog, 0.016);
    this.ambientLight.color.setHex(pal.amb);
    this.keyLight.color.setHex(pal.key);

    const shadowSpan = Math.max(w, h) * 0.85;
    this.keyLight.shadow.camera.left = -shadowSpan;
    this.keyLight.shadow.camera.right = shadowSpan;
    this.keyLight.shadow.camera.top = shadowSpan;
    this.keyLight.shadow.camera.bottom = -shadowSpan;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 45;
    this.keyLight.shadow.camera.updateProjectionMatrix();

    if (this.initializedForMapId !== map.id) {
      this.initializedForMapId = map.id;
      this.tokenPrevCells.clear();
      this.resetCamera(w, h);
    } else {
      this.applyCamera();
    }

    // Clear dynamic scene groups cleanly
    for (const grp of [this.tilesGroup, this.propsGroup, this.fogGroup, this.overlayGroup, this.tokensGroup]) {
      while (grp.children.length) grp.remove(grp.children[0]);
    }
    this.animatedProps = [];
    for (const pl of this.pointLights) this.boardRoot.remove(pl.light);
    this.pointLights = [];

    // 1. Carved wooden/slate diorama plinth + surrounding dark table surface
    const tablePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 90),
      new THREE.MeshStandardMaterial({ color: 0x120e0c, roughness: 0.92, metalness: 0.04 })
    );
    tablePlane.rotation.x = -Math.PI / 2;
    tablePlane.position.y = -0.34;
    tablePlane.receiveShadow = true;
    this.tilesGroup.add(tablePlane);

    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.9, 0.32, h + 0.9),
      new THREE.MeshStandardMaterial({ color: pal.plinth, roughness: 0.72, metalness: 0.12 })
    );
    plinth.position.y = -0.16;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    this.tilesGroup.add(plinth);

    const brassTrim = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.98, 0.06, h + 0.98),
      new THREE.MeshStandardMaterial({ color: pal.rim, roughness: 0.35, metalness: 0.72 })
    );
    brassTrim.position.y = -0.02;
    this.tilesGroup.add(brassTrim);

    // Coordinate labels along top & left rim
    for (let x = 0; x < w; x += (w > 18 ? 2 : 1)) {
      const sp = makeCoordLabelSprite(colLetter(x));
      const { wx } = this.cellToWorld(x, 0, 1);
      sp.position.set(wx, 0.02, -h / 2 - 0.24);
      this.tilesGroup.add(sp);
    }
    for (let y = 0; y < h; y += (h > 16 ? 2 : 1)) {
      const sp = makeCoordLabelSprite(String(y + 1));
      const { wz } = this.cellToWorld(0, y, 1);
      sp.position.set(-w / 2 - 0.24, 0.02, wz);
      this.tilesGroup.add(sp);
    }

    // 2. Floor tiles + Terrain props + Fog of war
    this.terrainByKey = new Map();
    for (const cell of map.terrain || []) {
      this.terrainByKey.set(`${cell.x},${cell.y}`, cell);
    }

    const tileGeom = new THREE.BoxGeometry(0.95, 0.08, 0.95);
    const matA = new THREE.MeshStandardMaterial({ color: pal.tileA, roughness: 0.84, metalness: 0.06 });
    const matB = new THREE.MeshStandardMaterial({ color: pal.tileB, roughness: 0.86, metalness: 0.06 });
    const matAoe = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.55,
      roughness: 0.5
    });
    const matSelectedCell = new THREE.MeshStandardMaterial({
      color: 0xd4a359,
      emissive: 0xb47d2d,
      emissiveIntensity: 0.45,
      roughness: 0.5
    });

    const fogMat = new THREE.MeshStandardMaterial({
      color: 0x25293c,
      roughness: 0.95,
      transparent: true,
      opacity: opts.interactive ? 0.44 : 0.94
    });
    const fogGeom = new THREE.DodecahedronGeometry(0.52, 1);

    let lightBudget = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const key = `${x},${y}`;
        const { wx, wz } = this.cellToWorld(x, y, 1);
        const revealed = opts.isCellRevealed ? opts.isCellRevealed(x, y) : true;
        const inAoe = opts.aoeSet?.has(key);
        const isRuler =
          (this.local.rulerStart?.x === x && this.local.rulerStart?.y === y) ||
          (this.local.rulerEnd?.x === x && this.local.rulerEnd?.y === y);

        const tileMat = inAoe ? matAoe : isRuler ? matSelectedCell : ((x + y) % 2 === 0 ? matA : matB);
        const tile = new THREE.Mesh(tileGeom, tileMat);
        tile.position.set(wx, 0.04, wz);
        tile.receiveShadow = true;
        this.tilesGroup.add(tile);

        const ter = this.terrainByKey.get(key);
        if (ter && (revealed || opts.interactive)) {
          const prop = buildTerrainProp(ter.type, ter.elevation || 0, (x * 13 + y * 7) * 0.37);
          prop.position.set(wx, 0.08, wz);
          this.propsGroup.add(prop);

          prop.traverse(obj => {
            if (obj.userData?.isFlame || obj.userData?.isCrystal || obj.userData?.isWater) {
              this.animatedProps.push(obj);
            }
          });

          if (prop.userData.emitLight && lightBudget < 6) {
            lightBudget++;
            const spec = prop.userData.emitLight;
            const pl = new THREE.PointLight(spec.color, spec.intensity, spec.distance);
            pl.position.set(wx, 0.65, wz);
            this.boardRoot.add(pl);
            this.pointLights.push({ light: pl, base: spec.intensity, phase: x + y });
          }
        }

        if (!revealed) {
          const cloud = new THREE.Mesh(fogGeom, fogMat);
          cloud.scale.set(1.08, 0.48, 1.08);
          cloud.position.set(wx, 0.34, wz);
          cloud.userData.isFog = true;
          cloud.userData.phase = (x * 0.7 + y * 1.1);
          this.fogGroup.add(cloud);
          this.animatedProps.push(cloud);
        }
      }
    }

    // 3. World routes (roads / rivers)
    for (const rt of map.routes || []) {
      const pts = Array.isArray(rt.points) ? rt.points : (rt.from && rt.to ? [rt.from, rt.to] : []);
      if (pts.length < 2) continue;
      const vecs = pts.map(([px, py]) => {
        const { wx, wz } = this.cellToWorld(px, py, 1);
        return new THREE.Vector3(wx, 0.11, wz);
      });
      const curve = new THREE.CatmullRomCurve3(vecs);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, Math.max(8, pts.length * 6), 0.08, 6, false),
        new THREE.MeshStandardMaterial({
          color: (rt.style || rt.kind) === 'river' ? 0x38bdf8 : 0xc49a52,
          roughness: 0.55
        })
      );
      this.overlayGroup.add(tube);
    }

    // 4. Ruler 3D beam
    if (this.local.tool === 'ruler' && this.local.rulerStart && this.local.rulerEnd) {
      const a = this.cellToWorld(this.local.rulerStart.x, this.local.rulerStart.y, 1);
      const b = this.cellToWorld(this.local.rulerEnd.x, this.local.rulerEnd.y, 1);
      const mid = new THREE.Vector3((a.wx + b.wx) * 0.5, 0.65, (a.wz + b.wz) * 0.5);
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(a.wx, 0.18, a.wz),
        mid,
        new THREE.Vector3(b.wx, 0.18, b.wz)
      );
      const rulerTube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 20, 0.045, 8, false),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
      );
      this.overlayGroup.add(rulerTube);
    }

    // 5. Figurines / Miniatures
    const characters = opts.characters || [];
    const images = opts.images || [];
    const initiative = opts.initiative || null;

    for (const tok of map.tokens || []) {
      const revealed = opts.isCellRevealed ? opts.isCellRevealed(tok.x, tok.y) : true;
      if (!revealed && !opts.interactive && tok.kind !== 'hero') continue;

      const size = Math.max(1, Math.min(3, Number(tok.size) || 1));
      const kind = tok.kind || 'npc';
      const lblLow = String(tok.label || '').trim().toLowerCase();
      const hero =
        characters.find(c => c.id === tok.characterId || c.id === tok.id || c.name?.toLowerCase() === lblLow) ||
        (kind === 'hero' ? characters.find(c => lblLow && c.name?.toLowerCase().startsWith(lblLow.split(/\s+/)[0])) : null);

      const combatant = initiative?.combatants?.find(
        cb => (hero && cb.characterId === hero.id) || cb.id === tok.id || (tok.label && cb.name?.toLowerCase() === lblLow)
      );
      const hp = combatant?.hp ?? hero?.hp ?? tok.hp;
      const maxHp = combatant?.maxHp ?? hero?.maxHp ?? tok.maxHp;
      const tempHp = combatant?.tempHp ?? hero?.tempHp ?? 0;
      const ac = combatant?.ac ?? hero?.ac ?? tok.ac;
      const isDead = Number.isFinite(hp) && hp <= 0;
      const isActiveTurn = Boolean(
        initiative?.active &&
        combatant &&
        initiative.combatants?.[initiative.turnIndex]?.id === combatant.id
      );
      const concentrating = Boolean(hero?.concentration);
      const selected = this.local.selectedTokenId === tok.id;

      const figGroup = new THREE.Group();
      const baseR = 0.36 * size;

      // Sculpted metallic / obsidian pedestal base
      const baseColor = isDead
        ? 0x4b5563
        : kind === 'hero'
          ? 0xd4a359
          : kind === 'enemy'
            ? 0xb91c1c
            : kind === 'object'
              ? 0x8b5a2b
              : 0x2f855a;

      const pedestal = new THREE.Mesh(
        new THREE.CylinderGeometry(baseR * 0.88, baseR, 0.12, 24),
        new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.35, metalness: 0.65 })
      );
      pedestal.position.y = 0.06;
      pedestal.castShadow = true;
      pedestal.receiveShadow = true;
      figGroup.add(pedestal);

      // Top felt inlay on pedestal
      const inlay = new THREE.Mesh(
        new THREE.CylinderGeometry(baseR * 0.76, baseR * 0.76, 0.02, 24),
        new THREE.MeshStandardMaterial({ color: 0x18151f, roughness: 0.85 })
      );
      inlay.position.y = 0.125;
      figGroup.add(inlay);

      // 360° glowing HP arc around base
      if (Number.isFinite(hp) && Number.isFinite(maxHp) && maxHp > 0) {
        const pct = Math.max(0.02, Math.min(1, hp / maxHp));
        const hpColor = pct > 0.55 ? 0x34d399 : pct > 0.25 ? 0xf59e0b : 0xef4444;
        const hpArc = new THREE.Mesh(
          new THREE.RingGeometry(baseR + 0.03, baseR + 0.09, 28, 1, 0, Math.PI * 2 * pct),
          new THREE.MeshBasicMaterial({ color: hpColor, side: THREE.DoubleSide })
        );
        hpArc.rotation.x = -Math.PI / 2;
        hpArc.position.y = 0.03;
        figGroup.add(hpArc);
      }

      // Active turn pulsing ring / Selection ring
      if (isActiveTurn || selected) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(baseR + 0.11, baseR + 0.18, 28),
          new THREE.MeshBasicMaterial({
            color: isActiveTurn ? 0xfacc15 : 0x60a5fa,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.88
          })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.035;
        ring.userData.isActiveRing = true;
        figGroup.add(ring);
        this.animatedProps.push(ring);
      }

      if (concentrating) {
        const conc = new THREE.Mesh(
          new THREE.RingGeometry(baseR * 0.65, baseR * 0.74, 24),
          new THREE.MeshBasicMaterial({ color: 0xa78bfa, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
        );
        conc.rotation.x = -Math.PI / 2;
        conc.position.y = 0.55;
        conc.userData.isConcRing = true;
        figGroup.add(conc);
        this.animatedProps.push(conc);
      }

      // Upright Standee (or 3D Chest for objects)
      if (kind === 'object') {
        const chest = new THREE.Mesh(
          new THREE.BoxGeometry(0.46 * size, 0.34 * size, 0.34 * size),
          new THREE.MeshStandardMaterial({ color: 0x7c4d25, roughness: 0.72, metalness: 0.2 })
        );
        chest.position.y = 0.13 + 0.17 * size;
        chest.castShadow = true;
        const band = new THREE.Mesh(
          new THREE.BoxGeometry(0.48 * size, 0.08 * size, 0.36 * size),
          new THREE.MeshStandardMaterial({ color: 0xd4a359, roughness: 0.35, metalness: 0.8 })
        );
        band.position.y = chest.position.y + 0.05 * size;
        figGroup.add(chest, band);
      } else {
        const standeeHolder = new THREE.Group();
        const cardW = 0.64 * size;
        const cardH = 0.82 * size;

        const cardTex = makeStandeeCardTexture({
          label: tok.label,
          kind,
          ac,
          hp,
          maxHp,
          isDead,
          className: hero?.className || ''
        });

        const standeeMat = new THREE.MeshStandardMaterial({
          map: cardTex,
          transparent: true,
          alphaTest: 0.08,
          roughness: 0.32,
          metalness: 0.1,
          side: THREE.DoubleSide
        });

        // Overlay actual portrait image if hero has generated portrait or avatar
        const readyImg = hero
          ? [...images].reverse().find(im => im.kind === 'portrait' && im.characterId === hero.id && im.status === 'ready' && im.file)
          : null;
        const portraitUrl = hero?.portraitDataUrl || hero?.avatar || (readyImg ? `/images/${readyImg.file}` : '');
        if (portraitUrl && !isDead) {
          if (portraitTexCache.has(portraitUrl)) {
            standeeMat.map = portraitTexCache.get(portraitUrl);
          } else {
            textureLoader.load(
              portraitUrl,
              loaded => {
                loaded.colorSpace = THREE.SRGBColorSpace;
                portraitTexCache.set(portraitUrl, loaded);
                standeeMat.map = loaded;
                standeeMat.needsUpdate = true;
                this.renderOnce();
              },
              undefined,
              () => {}
            );
          }
        }

        const cardMesh = new THREE.Mesh(new THREE.PlaneGeometry(cardW, cardH), standeeMat);
        cardMesh.position.y = 0.13 + cardH * 0.5;
        cardMesh.castShadow = true;

        // Acrylic rim backing
        const rimFrame = new THREE.Mesh(
          new THREE.BoxGeometry(cardW + 0.04, cardH + 0.03, 0.035),
          new THREE.MeshStandardMaterial({
            color: baseColor,
            roughness: 0.3,
            metalness: 0.55,
            transparent: true,
            opacity: 0.45
          })
        );
        rimFrame.position.set(0, cardMesh.position.y, -0.02);
        standeeHolder.add(rimFrame, cardMesh);
        if (isDead) {
          standeeHolder.rotation.x = -Math.PI * 0.36;
          standeeHolder.position.y = -0.14;
        }
        figGroup.add(standeeHolder);
        figGroup.userData.standee = standeeHolder;
      }

      const { wx, wz } = this.cellToWorld(tok.x, tok.y, size);
      const prev = this.tokenPrevCells.get(tok.id);
      if (prev && (prev.x !== tok.x || prev.y !== tok.y)) {
        const fromWorld = this.cellToWorld(prev.x, prev.y, size);
        figGroup.position.set(fromWorld.wx, 0.08, fromWorld.wz);
        this.activeHops.push({
          group: figGroup,
          fromX: fromWorld.wx,
          fromZ: fromWorld.wz,
          toX: wx,
          toZ: wz,
          baseY: 0.08,
          startAt: performance.now(),
          duration: 340
        });
      } else {
        figGroup.position.set(wx, 0.08, wz);
      }
      this.tokenPrevCells.set(tok.id, { x: tok.x, y: tok.y });

      const hpText = Number.isFinite(hp) ? `ОЗ ${hp}${maxHp ? '/' + maxHp : ''}${tempHp ? ' +' + tempHp : ''}` : '';
      figGroup.userData.tokenId = tok.id;
      figGroup.userData.label = tok.label || 'Фигурка';
      figGroup.userData.gx = tok.x;
      figGroup.userData.gy = tok.y;
      figGroup.userData.size = size;
      figGroup.userData.tooltip = [tok.label, ac ? `КД ${ac}` : '', hpText, concentrating ? `Конц: ${hero.concentration}` : ''].filter(Boolean).join(' · ');

      this.tokensGroup.add(figGroup);
    }

    this.resize();
    this.startLoop();
  }
}

const enginesBySlot = new Map();

export function mountDioramaBoard(hostEl, slotKey, map, opts) {
  if (!hostEl || !isWebGLSupported()) return false;
  const key = slotKey || 'default-3d-slot';
  let engine = enginesBySlot.get(key);
  if (!engine) {
    try {
      engine = new DioramaBoardEngine(key);
      enginesBySlot.set(key, engine);
    } catch {
      return false;
    }
  }
  if (engine.wrapper.parentElement !== hostEl) {
    hostEl.innerHTML = '';
    hostEl.appendChild(engine.wrapper);
  }
  engine.sync(map, opts);
  return true;
}
