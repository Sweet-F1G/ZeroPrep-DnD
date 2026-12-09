// Physical 3D d20 Dice Roller (Three.js, self-hosted, cryptographically fair)
import * as THREE from './three.mjs';

// Standard opposite-sum-21 values paired across icosahedron opposite normals
const D20_VALUES = [20, 2, 14, 8, 12, 6, 18, 4, 16, 10, 11, 5, 17, 3, 15, 9, 13, 7, 19, 1];

function cryptoRollD20() {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / 20) * 20;
    do {
      crypto.getRandomValues(buf);
    } while (buf[0] >= limit);
    return (buf[0] % 20) + 1;
  }
  return Math.floor(Math.random() * 20) + 1;
}

function buildD20AtlasTexture(palette = 'obsidian') {
  const cols = 5;
  const rows = 4;
  const cellW = 256;
  const cellH = 256;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cellW;
  canvas.height = rows * cellH;
  const ctx = canvas.getContext('2d');

  const themes = {
    obsidian: {
      bgInner: '#2a2136',
      bgOuter: '#120e18',
      edge: '#d8a95b',
      num: '#f7e3b5',
      crit: '#ffe082',
      fumble: '#ff6b6b'
    },
    crimson: {
      bgInner: '#561923',
      bgOuter: '#24090e',
      edge: '#e7ba6a',
      num: '#fff0d4',
      crit: '#ffe57f',
      fumble: '#ff8a80'
    }
  };
  const th = themes[palette] || themes.obsidian;

  // Equilateral triangle vertices inside each cell (matching UV assignment below)
  const cx = cellW * 0.5;
  const cy = cellH * 0.54;
  const r = cellW * 0.42;
  const tri = [
    [cx, cy - r],
    [cx - r * Math.sin(Math.PI / 3), cy + r * Math.cos(Math.PI / 3)],
    [cx + r * Math.sin(Math.PI / 3), cy + r * Math.cos(Math.PI / 3)]
  ];

  for (let i = 0; i < 20; i++) {
    const num = D20_VALUES[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const ox = col * cellW;
    const oy = row * cellH;

    ctx.save();
    ctx.translate(ox, oy);

    const grad = ctx.createRadialGradient(cx, cy - 10, 8, cx, cy, cellW * 0.52);
    grad.addColorStop(0, num === 20 ? '#3f2e16' : th.bgInner);
    grad.addColorStop(1, th.bgOuter);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cellW, cellH);

    // Outer metallic bevel triangle
    ctx.beginPath();
    ctx.moveTo(tri[0][0], tri[0][1]);
    ctx.lineTo(tri[1][0], tri[1][1]);
    ctx.lineTo(tri[2][0], tri[2][1]);
    ctx.closePath();
    ctx.lineWidth = 10;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = th.edge;
    ctx.stroke();

    // Subtle inner filigree triangle
    ctx.save();
    ctx.translate(cx, cy - r * 0.16);
    ctx.scale(0.84, 0.84);
    ctx.translate(-cx, -(cy - r * 0.16));
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(245, 214, 150, 0.34)';
    ctx.stroke();
    ctx.restore();

    // Numeral centered at triangle centroid (cx, cy - r/6 + ...)
    // Centroid of tri: y = (cy - r + cy + 0.5r + cy + 0.5r) / 3 = cy!
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = num >= 10 ? 64 : 70;
    ctx.font = `800 ${fontSize}px "Cinzel", Georgia, serif`;
    ctx.shadowColor = num === 20 ? 'rgba(255, 215, 100, 0.75)' : 'rgba(0, 0, 0, 0.75)';
    ctx.shadowBlur = num === 20 ? 16 : 8;
    ctx.fillStyle = num === 20 ? th.crit : num === 1 ? th.fumble : th.num;
    ctx.fillText(String(num), cx, cy + 2);

    // Orientation dot under 6 and 9
    if (num === 6 || num === 9) {
      ctx.beginPath();
      ctx.arc(cx, cy + 38, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Star accent above 20
    if (num === 20) {
      ctx.font = '700 20px Georgia, serif';
      ctx.fillText('✦', cx, cy - 42);
    }

    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function createD20GeometryAndFaces(radius = 0.72) {
  const base = new THREE.IcosahedronGeometry(radius, 0);
  const geom = base.index ? base.toNonIndexed() : base;
  geom.computeVertexNormals();

  const pos = geom.attributes.position;
  const cols = 5;
  const rows = 4;
  const uvs = new Float32Array(20 * 3 * 2);

  // Pair opposite faces so opposite faces genuinely sum to 21
  const rawFaces = [];
  for (let f = 0; f < 20; f++) {
    const a = new THREE.Vector3().fromBufferAttribute(pos, f * 3);
    const b = new THREE.Vector3().fromBufferAttribute(pos, f * 3 + 1);
    const c = new THREE.Vector3().fromBufferAttribute(pos, f * 3 + 2);
    const centroid = new THREE.Vector3().add(a).add(b).add(c).divideScalar(3);
    const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    if (normal.dot(centroid) < 0) normal.negate();
    rawFaces.push({ index: f, a, b, c, centroid, normal, assigned: -1 });
  }

  const pairOrder = [
    [20, 1], [19, 2], [18, 3], [17, 4], [16, 5],
    [15, 6], [14, 7], [13, 8], [12, 9], [11, 10]
  ];
  let pIdx = 0;
  for (let i = 0; i < 20; i++) {
    if (rawFaces[i].assigned !== -1) continue;
    let bestJ = -1;
    let bestDot = 1;
    for (let j = i + 1; j < 20; j++) {
      if (rawFaces[j].assigned !== -1) continue;
      const d = rawFaces[i].normal.dot(rawFaces[j].normal);
      if (d < bestDot) {
        bestDot = d;
        bestJ = j;
      }
    }
    const [hi, lo] = pairOrder[pIdx++] || [20, 1];
    rawFaces[i].assigned = D20_VALUES.indexOf(hi);
    if (bestJ >= 0) rawFaces[bestJ].assigned = D20_VALUES.indexOf(lo);
  }

  // Canvas cell UV coordinates (remember WebGL V=1 is top of canvas, V=0 is bottom!)
  const cx = 0.5;
  const cy = 0.54;
  const rr = 0.42;
  const localTri = [
    [cx, cy - rr], // apex (top of numeral)
    [cx - rr * Math.sin(Math.PI / 3), cy + rr * Math.cos(Math.PI / 3)], // bottom-left
    [cx + rr * Math.sin(Math.PI / 3), cy + rr * Math.cos(Math.PI / 3)]  // bottom-right
  ];

  const faceMap = new Map(); // value (1..20) -> { normal, upTangent }

  for (let f = 0; f < 20; f++) {
    const face = rawFaces[f];
    const atlasSlot = face.assigned >= 0 ? face.assigned : f;
    const value = D20_VALUES[atlasSlot];
    const col = atlasSlot % cols;
    const row = Math.floor(atlasSlot / cols);

    // Vertex 0 is apex ("up" direction of the numeral on this face)
    const upTangent = new THREE.Vector3().subVectors(face.a, face.centroid).normalize();
    // Ensure winding (a -> b -> c around outward normal) matches UV (top -> bottom-left -> bottom-right)
    const crossCheck = new THREE.Vector3().subVectors(face.b, face.a).cross(new THREE.Vector3().subVectors(face.c, face.a));
    const swapBC = crossCheck.dot(face.normal) < 0;
    const triPts = [
      localTri[0],
      swapBC ? localTri[2] : localTri[1],
      swapBC ? localTri[1] : localTri[2]
    ];

    for (let v = 0; v < 3; v++) {
      const u = (col + triPts[v][0]) / cols;
      const vCoord = 1 - (row + triPts[v][1]) / rows;
      uvs[(f * 3 + v) * 2] = u;
      uvs[(f * 3 + v) * 2 + 1] = vCoord;
    }

    faceMap.set(value, { normal: face.normal.clone(), upTangent });
  }

  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return { geometry: geom, faceMap };
}

export function quaternionForFaceUp(faceMap, value, yawAngle = 0) {
  const info = faceMap.get(value) || faceMap.get(20);
  // Step 1: rotate face outward normal to +Y (0, 1, 0)
  const worldUp = new THREE.Vector3(0, 1, 0);
  const q1 = new THREE.Quaternion().setFromUnitVectors(info.normal, worldUp);
  // Step 2: align numeral's top apex toward -Z (away from camera, so reader sees upright digits)
  const rotatedUp = info.upTangent.clone().applyQuaternion(q1);
  rotatedUp.y = 0;
  if (rotatedUp.lengthSq() > 1e-5) rotatedUp.normalize();
  else rotatedUp.set(0, 0, -1);
  const desiredApex = new THREE.Vector3(Math.sin(yawAngle), 0, -Math.cos(yawAngle));
  const q2 = new THREE.Quaternion().setFromUnitVectors(rotatedUp, desiredApex);
  return q2.multiply(q1);
}

const cachedAtlas = new Map();
function getAtlas(palette) {
  if (!cachedAtlas.has(palette)) cachedAtlas.set(palette, buildD20AtlasTexture(palette));
  return cachedAtlas.get(palette);
}

export function createD20Mesh(radius = 0.72, palette = 'obsidian') {
  const { geometry, faceMap } = createD20GeometryAndFaces(radius);
  const material = new THREE.MeshStandardMaterial({
    map: getAtlas(palette),
    roughness: 0.28,
    metalness: 0.35,
    flatShading: true
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  // Crisp gold wireframe edge highlight
  const edges = new THREE.EdgesGeometry(geometry, 12);
  const wire = new THREE.LineSegments(
    edges,
    new THREE.LineBasicMaterial({ color: 0xe6be74, transparent: true, opacity: 0.55 })
  );
  mesh.add(wire);
  mesh.userData.faceMap = faceMap;
  mesh.userData.radius = radius;
  return mesh;
}

// Persistent single WebGL tray renderer for #rollPanel so repeated rolls never leak WebGL contexts
let trayInstance = null;

function ensureTray(mountEl) {
  if (trayInstance && trayInstance.renderer) {
    if (trayInstance.canvas.parentElement !== mountEl) {
      mountEl.innerHTML = '';
      mountEl.appendChild(trayInstance.canvas);
    }
    return trayInstance;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x131018);

  const camera = new THREE.PerspectiveCamera(36, 2.4, 0.1, 40);
  camera.position.set(0, 5.4, 3.6);
  camera.lookAt(0, 0, 0.15);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  // Velvet dice tray floor + carved wooden rim
  const feltMat = new THREE.MeshStandardMaterial({ color: 0x1e1826, roughness: 0.92, metalness: 0.05 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 8), feltMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const rimMat = new THREE.MeshStandardMaterial({ color: 0x4a321f, roughness: 0.55, metalness: 0.18 });
  const borderPositions = [
    [0, 0.25, -2.15, 7.6, 0.5, 0.28],
    [0, 0.25, 2.15, 7.6, 0.5, 0.28],
    [-3.75, 0.25, 0, 0.28, 0.5, 4.55],
    [3.75, 0.25, 0, 0.28, 0.5, 4.55]
  ];
  for (const [x, y, z, w, h, d] of borderPositions) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), rimMat);
    b.position.set(x, y, z);
    b.castShadow = true;
    b.receiveShadow = true;
    scene.add(b);
  }

  scene.add(new THREE.AmbientLight(0xf6e6c8, 0.85));
  const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.1);
  keyLight.position.set(3.2, 6.8, 3.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(512, 512);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 16;
  const d = 4.5;
  keyLight.shadow.camera.left = -d;
  keyLight.shadow.camera.right = d;
  keyLight.shadow.camera.top = d;
  keyLight.shadow.camera.bottom = -d;
  scene.add(keyLight);

  const rimLight = new THREE.PointLight(0xd4a359, 1.4, 12);
  rimLight.position.set(-3, 3.2, -2);
  scene.add(rimLight);

  const diceGroup = new THREE.Group();
  scene.add(diceGroup);

  mountEl.innerHTML = '';
  mountEl.appendChild(renderer.domElement);
  renderer.domElement.className = 'roll-dice-3d-canvas';

  trayInstance = { scene, camera, renderer, canvas: renderer.domElement, diceGroup, animId: 0 };
  return trayInstance;
}

export async function rollDiceInTray(mountEl, { mode = 'normal', values = null, onBounce = null } = {}) {
  if (!mountEl) return [cryptoRollD20()];
  mountEl.hidden = false;

  let tray;
  try {
    tray = ensureTray(mountEl);
  } catch {
    // Graceful non-WebGL fallback
    const count = (mode === 'advantage' || mode === 'disadvantage') ? 2 : 1;
    return values || Array.from({ length: count }, () => cryptoRollD20());
  }

  if (tray.animId) cancelAnimationFrame(tray.animId);

  const width = Math.max(260, mountEl.clientWidth || 360);
  const height = Math.max(150, mountEl.clientHeight || 168);
  tray.renderer.setSize(width, height, false);
  tray.camera.aspect = width / height;
  tray.camera.updateProjectionMatrix();

  while (tray.diceGroup.children.length) {
    tray.diceGroup.remove(tray.diceGroup.children[0]);
  }

  const count = (mode === 'advantage' || mode === 'disadvantage') ? 2 : 1;
  const rolled = Array.isArray(values) && values.length === count
    ? values
    : Array.from({ length: count }, () => cryptoRollD20());

  const chosenIndex = count === 1
    ? 0
    : mode === 'advantage'
      ? (rolled[0] >= rolled[1] ? 0 : 1)
      : (rolled[0] <= rolled[1] ? 0 : 1);

  const states = rolled.map((val, idx) => {
    const palette = idx === 1 ? 'crimson' : 'obsidian';
    const mesh = createD20Mesh(0.72, palette);
    tray.diceGroup.add(mesh);

    const restX = count === 1 ? (Math.random() * 0.5 - 0.25) : (idx === 0 ? -1.15 : 1.15);
    const restZ = (Math.random() * 0.4 - 0.2);
    const startX = count === 1 ? -2.9 : (idx === 0 ? -3.1 : 3.1);
    const startZ = 1.45 - idx * 0.5;
    const yaw = (Math.random() * 0.44 - 0.22);
    const targetQ = quaternionForFaceUp(mesh.userData.faceMap, val, yaw);

    const spinAxis = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    const spinQ = new THREE.Quaternion().setFromAxisAngle(spinAxis, Math.random() * Math.PI * 2);

    // Subtle halo ring for winner / crit / fumble
    const haloColor = val === 20 ? 0xffd54f : val === 1 ? 0xef4444 : 0xd4a359;
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.76, 0.96, 32),
      new THREE.MeshBasicMaterial({ color: haloColor, side: THREE.DoubleSide, transparent: true, opacity: 0 })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(restX, 0.02, restZ);
    tray.diceGroup.add(halo);

    return {
      val,
      idx,
      mesh,
      halo,
      startX,
      startZ,
      restX,
      restZ,
      spinQ,
      spinAxis,
      targetQ,
      bounced1: false,
      bounced2: false
    };
  });

  const duration = 1050;
  const startAt = performance.now();

  return new Promise(resolve => {
    const step = now => {
      const t = Math.min(1, (now - startAt) / duration);
      const easeOut = 1 - Math.pow(1 - t, 3);

      for (const st of states) {
        const x = THREE.MathUtils.lerp(st.startX, st.restX, easeOut);
        const z = THREE.MathUtils.lerp(st.startZ, st.restZ, easeOut);

        // 3 realistic bounces along y
        let bounceH = 0;
        if (t < 0.42) {
          const lt = t / 0.42;
          bounceH = Math.cos(lt * Math.PI * 0.5) * 2.1;
        } else if (t < 0.72) {
          if (!st.bounced1) { st.bounced1 = true; onBounce?.(1); }
          const lt = (t - 0.42) / 0.30;
          bounceH = Math.sin(lt * Math.PI) * 0.82;
        } else if (t < 0.90) {
          if (!st.bounced2) { st.bounced2 = true; onBounce?.(2); }
          const lt = (t - 0.72) / 0.18;
          bounceH = Math.sin(lt * Math.PI) * 0.24;
        }

        const inradius = st.mesh.userData.radius * 0.795;
        st.mesh.position.set(x, inradius + bounceH, z);

        // Energetic tumble transitioning smoothly to exact face-up orientation
        const tumbleAngle = (1 - easeOut) * 15.5;
        const deltaSpin = new THREE.Quaternion().setFromAxisAngle(st.spinAxis, tumbleAngle);
        const rawSpin = deltaSpin.multiply(st.spinQ);
        const blend = t < 0.45 ? 0 : Math.min(1, Math.pow((t - 0.45) / 0.55, 1.85));
        st.mesh.quaternion.copy(rawSpin).slerp(st.targetQ, blend);

        if (t > 0.85 && st.idx === chosenIndex) {
          st.halo.position.set(x, 0.02, z);
          st.halo.material.opacity = Math.min(0.82, ((t - 0.85) / 0.15) * 0.82);
        }
      }

      tray.renderer.render(tray.scene, tray.camera);
      if (t < 1) {
        tray.animId = requestAnimationFrame(step);
      } else {
        tray.animId = 0;
        resolve(rolled);
      }
    };
    tray.animId = requestAnimationFrame(step);
  });
}
