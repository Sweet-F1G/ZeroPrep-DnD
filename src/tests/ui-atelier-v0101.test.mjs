import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeCampaign, acceptReply } from '../engine.mjs';
import { applyActions } from '../actions.mjs';
import { cachedCampaignContext } from '../openai-context.mjs';
import { readResponseStream } from '../response-stream.mjs';
import { generate, defaults } from '../providers.mjs';
import { buildSystem } from '../prompts.mjs';
import { createD20GeometryAndFaces, quaternionForFaceUp } from '../public/dice3d.mjs';

const SRC_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('v0.10.1 Atelier UI: consistent metadata version across app files and CSS/DOM structure', async () => {
  const pkg = JSON.parse(await fs.readFile(path.join(SRC_DIR, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '0.10.1');

  const html = await fs.readFile(path.join(SRC_DIR, 'public/index.html'), 'utf8');
  assert.ok(html.includes('v0.10.1'));
  assert.ok(html.includes('id="ragQuickBtn"'));
  assert.ok(html.includes('id="zenFocusBtn"'));
  assert.ok(html.includes('id="partyDeckToggleBtn"'));
  assert.ok(html.includes('id="visionEngineBadge"'));

  const playerHtml = await fs.readFile(path.join(SRC_DIR, 'public/player.html'), 'utf8');
  assert.ok(playerHtml.includes('v0.10.1'));

  const css = await fs.readFile(path.join(SRC_DIR, 'public/studio.css'), 'utf8');
  assert.ok(css.includes('SKAZITEL ATELIER UI v0.10.1'));
  assert.ok(css.includes('right: 0 !important;'));
  assert.ok(css.includes('details.telemetry-cluster'));
  assert.ok(css.includes('.entry-roll-strip'));
  assert.ok(css.includes('.vision-popover[hidden]'));
});

test('v0.10.1 macOS Vision priority & live server UI assets respond 200', async (t) => {
  const serverSource = await fs.readFile(path.join(SRC_DIR, 'server.mjs'), 'utf8');
  assert.ok(serverSource.includes('...nativeCandidates,...pythonCandidates'), 'Native VisionHelper must take priority over Python fallback');
  assert.ok(serverSource.indexOf("path.join(root,'..','VisionHelper')") < serverSource.indexOf("path.join(root,'vision_helper.py')"));

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'skazitel-atelier-'));
  const token = 'atelier-test-token';
  const serverProc = spawn(process.execPath, [path.join(SRC_DIR, 'server.mjs')], {
    cwd: path.dirname(SRC_DIR),
    env: { ...process.env, PORT: '0', SKAZITEL_DATA: dir, SKAZITEL_TOKEN: token }
  });

  const baseUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('Server timeout: ' + buf)), 10000);
    serverProc.stdout.on('data', d => {
      buf += d.toString();
      const m = buf.match(/SKAZITEL_URL=(http:\/\/127\.0\.0\.1:\d+)\r?\n/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    serverProc.stderr.on('data', d => { buf += d.toString(); });
  });

  t.after(() => {
    serverProc.kill('SIGTERM');
    fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  });

  for (const p of ['/', '/studio.css', '/app.js', '/i18n.mjs', '/board', '/three.mjs', '/board3d.mjs', '/dice3d.mjs']) {
    const r = await fetch(`${baseUrl}${p}`);
    assert.equal(r.status, 200, `Expected 200 for ${p}`);
  }

  // Verify /api/vision/analyze runs native VisionHelper on macOS without pip/Windows fallback message
  if (process.platform === 'darwin') {
    // 1x1 valid JPEG header+EOI minimum (~283 bytes) to reach VisionHelper cleanly
    const minJpeg = Buffer.from(
      '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
      'base64'
    );
    const vRes = await fetch(`${baseUrl}/api/vision/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-app-token': token },
      body: JSON.stringify({ image: `data:image/jpeg;base64,${minJpeg.toString('base64')}` })
    });
    assert.equal(vRes.status, 200);
    const vData = await vRes.json();
    assert.equal(vData.ok, true);
    assert.ok(!String(vData.summary || '').includes('mediapipe'), `Unexpected mediapipe fallback on macOS: ${vData.summary}`);
  }
});

test('v0.10.1 mechanics & token trim: resource.restore works and state omits static character tables / no-op HP ticks', () => {
  const c = makeCampaign({
    name: 'Кэш и ресурсы',
    characters: [{
      name: 'Теон',
      resources: [{ id: 'cannon', name: 'Магическая пушка', max: 2, current: 0, recovery: 'longRest' }]
    }]
  });
  c.journal = [
    { id: 'j0', role: 'user', text: 'Игрок подтвердил операцию с листом, памятью или вещами.' },
    { id: 'j1', role: 'user', text: '❤️ Теон: ОЗ 20 → 21 (+1)' },
    { id: 'j2', role: 'user', text: '❤️ Теон: ОЗ 21 → 23 (+2)' },
    { id: 'j3', role: 'user', text: '❤️ Теон: ОЗ 23 → 23 (0)' },
    { id: 'j4', role: 'assistant', text: 'Пушка заряжена.' }
  ];
  const hId = c.characters[0].id;
  const msgs = applyActions(c, [{ type: 'resource.restore', characterId: hId, resourceId: 'cannon', amount: 1 }], 's1');
  assert.equal(c.characters[0].resources[0].current, 1);
  assert.match(msgs[0], /\+1, осталось 1\/2/);

  applyActions(c, [{ type: 'resource.restore', characterId: hId, resourceId: 'cannon', toMax: true }], 's2');
  assert.equal(c.characters[0].resources[0].current, 2);

  const ctx = cachedCampaignContext(c);
  assert.ok(ctx.reference.characters[0].abilityScores);
  assert.ok(ctx.reference.characters[0].bonuses);
  assert.equal(ctx.state.characters[0].abilityScores, undefined);
  assert.equal(ctx.state.characters[0].bonuses, undefined);
  assert.ok(!ctx.state.journal.some(e => String(e.text).includes('Игрок подтвердил')));
  assert.ok(ctx.state.journal.some(e => String(e.text).includes('ОЗ 20 → 23')));
});

test('v0.10.1 stream diagnostics & Session Zero max_output_tokens headroom', async () => {
  const incompletePayload = {
    status: 'incomplete',
    incomplete_details: { reason: 'max_output_tokens' },
    usage: { input_tokens: 11000, output_tokens: 3500, output_tokens_details: { reasoning_tokens: 3400 } }
  };
  const sseBody = 'data: ' + JSON.stringify({ type: 'response.incomplete', response: incompletePayload }) + '\n\n';
  let loggedData = null;
  await assert.rejects(
    readResponseStream(
      new Response(sseBody, { headers: { 'Content-Type': 'text/event-stream' } }),
      (_res, data) => { loggedData = data; }
    ),
    /max_output_tokens/
  );
  assert.equal(loggedData?.usage?.output_tokens, 3500);
  assert.equal(loggedData?.incomplete_details?.reason, 'max_output_tokens');

  const c = makeCampaign({ name: 'Нулевая сессия' });
  c.sessionZero = { version: 1, step: 0, answers: {}, draft: [], complete: false, editing: false };
  const originalFetch = globalThis.fetch;
  let capturedBody = null;
  globalThis.fetch = async (_url, options) => {
    capturedBody = JSON.parse(options.body);
    return Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: '{"narration":"Готово!","actions":[]}' }] }]
    });
  };
  try {
    await generate(
      { ...defaults, provider: 'openai', model: 'gpt-6.2-sol', reasoningEffort: 'low', sessionZeroBoost: 'on', autoModelMode: 'hybrid_sol_terra', language: 'ru' },
      { openai: 'fake-openai-key' },
      c
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(capturedBody.reasoning.effort, 'high');
  assert.ok(capturedBody.max_output_tokens >= 12000, `Expected max_output_tokens >= 12000, got ${capturedBody.max_output_tokens}`);
  assert.match(buildSystem(c, { language: 'ru' }), /ПОЛНЫЙ КОНТРОЛЬ/);
});

test('v0.10.1 Session Zero full DM control: >25 ops, assisted override, hero.create complete sheets & name-resolved map tokens', () => {
  const c = makeCampaign({ name: 'Полный контроль', edition: '2024' });
  c.sessionZero = { version: 1, step: 0, answers: {}, draft: [], complete: false, editing: false };
  c.dm.autonomy = 'assisted';

  const bulkWorld = Array.from({ length: 24 }, (_, idx) => ({
    type: 'world.update',
    entry: { id: `npc-${idx}`, kind: 'npc', name: `Горожанин ${idx}` }
  }));

  acceptReply(c, {
    narration: 'Отряд собран, карта разложена, приключение начинается!',
    actions: [
      { type: 'dm.configure', autonomy: 'automatic', hints: 'contextual' },
      {
        type: 'hero.create',
        replaceParty: true,
        character: {
          name: 'Кайрен',
          className: 'Следопыт',
          species: 'Эльф',
          level: 3,
          maxHp: 28,
          hp: 28,
          ac: 15,
          abilityScores: { strength: 10, dexterity: 16, constitution: 14, intelligence: 12, wisdom: 14, charisma: 10 },
          training: { perception: 1, stealth: 2 },
          features: [{ name: 'Избранный враг', description: 'Следопытское чутьё' }],
          spells: [{ name: 'Метка охотника', level: 1, prepared: true }],
          resources: [{ name: 'Ячейки 1 круга', max: 3, current: 2, recovery: 'longRest', slotLevel: 1 }],
          items: [{ name: 'Длинный лук', category: 'weapon', quantity: 1, equipped: true }],
          walletCp: 2500
        }
      },
      { type: 'progression.configure', characterId: 'Кайрен', mode: 'xp', xp: 900 },
      { type: 'resource.restore', characterId: 'Кайрен', resourceId: 'Ячейки 1 круга', amount: 1 },
      {
        type: 'map.update',
        map: {
          id: 'start-map',
          name: 'Оловянная Отмель',
          width: 10,
          height: 10,
          tokens: [{ id: 't-kairen', label: 'Кайрен', characterId: 'Кайрен', kind: 'hero', x: 2, y: 3 }]
        }
      },
      ...bulkWorld,
      { type: 'session.complete' }
    ]
  });

  assert.equal(c.dm.autonomy, 'automatic');
  assert.equal(c.actionProposals.length, 0);
  assert.equal(c.characters.length, 1);
  assert.equal(c.characters[0].bio.species, 'Эльф');
  assert.equal(c.characters[0].bonuses.stealth, 7); // +3 DEX + 2*2 PB
  assert.equal(c.characters[0].progression.mode, 'xp');
  assert.equal(c.characters[0].progression.xp, 900);
  assert.equal(c.characters[0].resources[0].current, 3);
  assert.equal(c.inventory.length, 1);
  assert.equal(c.wallet[c.characters[0].id], 2500);
  assert.equal(c.maps[0].tokens[0].characterId, c.characters[0].id);
  assert.equal(c.dm.world.length, 24);
  assert.equal(c.sessionZero.complete, true);
});

test('v0.10.1 gameplay bugfixes: map editor with hero tokens, river/altar/npc/marker preservation, combat HP sync & dead-skip, LAN RAG', async (t) => {
  const serverSource = await fs.readFile(path.join(SRC_DIR, 'server.mjs'), 'utf8');
  assert.ok(serverSource.includes('{roll,isWhisper,ragStore:campaignStore.rag}'), 'LAN /api/player/turn must pass ragStore');

  const html = await fs.readFile(path.join(SRC_DIR, 'public/index.html'), 'utf8');
  assert.ok(html.includes('id="completeSessionZeroBtn"'));
  assert.ok(html.includes('id="headerCompleteSzBtn"'));
  assert.ok(html.includes('id="skipVoiceBtn"'));
  assert.ok(html.includes('id="roll3dDiceBtn"'));

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'skazitel-bugfixes-'));
  const token = 'bugfix-test-token';
  const serverProc = spawn(process.execPath, [path.join(SRC_DIR, 'server.mjs')], {
    cwd: path.dirname(SRC_DIR),
    env: { ...process.env, PORT: '0', SKAZITEL_DATA: dir, SKAZITEL_TOKEN: token }
  });

  const baseUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('Server timeout: ' + buf)), 10000);
    serverProc.stdout.on('data', d => {
      buf += d.toString();
      const m = buf.match(/SKAZITEL_URL=(http:\/\/127\.0\.0\.1:\d+)\r?\n/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    serverProc.stderr.on('data', d => { buf += d.toString(); });
  });

  t.after(() => {
    serverProc.kill('SIGTERM');
    fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  });

  const post = async (route, body) => {
    const r = await fetch(`${baseUrl}/api/${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-app-token': token },
      body: JSON.stringify(body)
    });
    const data = await r.json();
    assert.equal(r.status, 200, `POST /api/${route} failed: ${JSON.stringify(data)}`);
    return data;
  };

  // 1. Create campaign with a hero and a map linking characterId
  const created = await post('create', {
    name: 'Проверка карты и боя',
    edition: '2024',
    characters: [{ name: 'Теон', className: 'Artificer', level: 4, maxHp: 31, hp: 31, ac: 15 }]
  });
  const cid = created.activeId;
  const heroId = created.campaigns[0].characters[0].id;

  await post('actions', {
    id: cid,
    actions: [{
      type: 'map.update',
      map: {
        id: 'm1',
        name: 'Руины у реки',
        width: 12,
        height: 10,
        tokens: [
          { id: 'tok-hero', label: 'Теон', characterId: heroId, kind: 'hero', x: 2, y: 2 },
          { id: 'tok-ogre', label: 'Огр-страж', kind: 'enemy', hp: 59, maxHp: 59, ac: 11, x: 6, y: 4 }
        ]
      }
    }]
  });

  // 2. Edit terrain ('river' & 'altar') and upsert 'npc' & 'marker' tokens while hero token is present
  await post('map/token', { id: cid, mapId: 'm1', action: 'terrain', terrainCell: { x: 4, y: 4, type: 'river' } });
  const afterAltar = await post('map/token', { id: cid, mapId: 'm1', action: 'terrain', terrainCell: { x: 5, y: 5, type: 'altar' } });
  assert.ok(afterAltar.map.terrain.some(c => c.x === 4 && c.y === 4 && c.type === 'river'));
  assert.ok(afterAltar.map.terrain.some(c => c.x === 5 && c.y === 5 && c.type === 'altar'));

  const afterNpc = await post('map/token', {
    id: cid,
    mapId: 'm1',
    action: 'upsert',
    token: { id: 'tok-npc', label: 'Староста', kind: 'npc', x: 3, y: 3 }
  });
  const afterMarker = await post('map/token', {
    id: cid,
    mapId: 'm1',
    action: 'upsert',
    token: { id: 'tok-flag', label: 'Тайник', kind: 'marker', x: 8, y: 7 }
  });
  assert.equal(afterNpc.map.tokens.find(t => t.id === 'tok-npc')?.kind, 'npc');
  assert.equal(afterMarker.map.tokens.find(t => t.id === 'tok-flag')?.kind, 'marker');

  // 3. Start combat from map tokens -> must preserve Ogre's 59 HP and AC 11 (not reset to 15/12!)
  await post('map/token', {
    id: cid,
    mapId: 'm1',
    action: 'upsert',
    token: { id: 'tok-gob', label: 'Гоблин', kind: 'enemy', hp: 7, maxHp: 7, ac: 13, x: 7, y: 4 }
  });

  const started = await post('combat/start', { id: cid, heroRolls: { [heroId]: 20 } });
  const ogreCb = started.initiative.combatants.find(x => x.id === 'tok-ogre');
  const gobCb = started.initiative.combatants.find(x => x.id === 'tok-gob');
  assert.equal(ogreCb.hp, 59);
  assert.equal(ogreCb.ac, 11);
  assert.equal(gobCb.hp, 7);

  // Advance until it's hero's turn, kill Goblin, verify map token HP syncs to 0 & combat/next skips dead Goblin
  let cur = started.initiative.combatants[started.initiative.turnIndex];
  while (cur.id !== heroId) {
    const nxt = await post('combat/next', { id: cid });
    cur = nxt.current;
  }
  await post('combat/attack', {
    id: cid,
    actorId: heroId,
    targetId: 'tok-gob',
    rolls: [19],
    attackBonus: 6,
    damage: 12,
    label: 'Выстрел из пушки'
  });

  const stAfterKill = await (await fetch(`${baseUrl}/api/state`, { headers: { 'x-app-token': token } })).json();
  const mapGob = stAfterKill.campaigns[0].maps[0].tokens.find(t => t.id === 'tok-gob');
  assert.equal(mapGob.hp, 0, 'Enemy map token HP must sync after combat damage');

  // Next 3 turns must cycle only between living Hero and living Ogre, never landing on 0-HP Goblin
  for (let i = 0; i < 3; i++) {
    const nxt = await post('combat/next', { id: cid });
    assert.notEqual(nxt.current.id, 'tok-gob', 'combat/next must skip defeated 0-HP combatants');
  }
});

test('v0.10.1 3D d20 geometry: all 20 faces mapped, opposite faces sum to 21, and quaternionForFaceUp aligns exact face to +Y', () => {
  const { faceMap } = createD20GeometryAndFaces(0.72);
  assert.equal(faceMap.size, 20);

  for (let v = 1; v <= 20; v++) {
    assert.ok(faceMap.has(v), `Missing d20 face ${v}`);
    const f = faceMap.get(v);
    const opp = faceMap.get(21 - v);
    // Opposite faces on an icosahedron have anti-parallel outward normals (dot ≈ -1)
    assert.ok(f.normal.dot(opp.normal) < -0.999, `Faces ${v} and ${21 - v} must be opposite`);

    const q = quaternionForFaceUp(faceMap, v, 0.15);
    const worldNormal = f.normal.clone().applyQuaternion(q);
    assert.ok(Math.abs(worldNormal.x) < 1e-5 && Math.abs(worldNormal.z) < 1e-5 && worldNormal.y > 0.99999, `Face ${v} did not align upward: ${JSON.stringify(worldNormal)}`);
  }
});
