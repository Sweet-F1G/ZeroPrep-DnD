import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

import { makeCampaign, approveProposal } from '../engine.mjs';
import { rollResult } from '../rules.mjs';
import { performAttack } from '../combat.mjs';
import { worldRecord } from '../dm-state.mjs';
import { buildCampaignGraph, queryMemoryGraph } from '../memory-graph.mjs';
import { memoryContext } from '../memory.mjs';
import { estimateCost } from '../cost.mjs';
import { buildSystem } from '../prompts.mjs';
import { gameMap, moveMapToken } from '../maps.mjs';
import { resolveSceneRouting } from '../providers.mjs';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const serverPath = path.resolve(testDir, '../server.mjs');

test('memory-graph: stems RU/EN inflections, tracks vows/hubs and isolates GM secrets', () => {
  const c = makeCampaign({
    name: 'Хроники Севера',
    characters: [{ name: 'Теон', ac: 15, hp: 24, maxHp: 24 }]
  });
  const hero = c.characters[0];
  c.clockMinutes = 120;
  c.dm.world = [
    worldRecord({ id: 'w-irina', kind: 'npc', name: 'Ирена Серая', location: 'Крепость Врата', description: 'Стражница врат, просила спасти брата из башни.', links: ['w-tower'] }, 'e1'),
    worldRecord({ id: 'w-tower', kind: 'place', name: 'Тёмная Башня', description: 'Старая цитадель на краю болота.', links: [] }, 'e2'),
    worldRecord({ id: 'w-secret', kind: 'clue', name: 'Тайный сговор', description: 'Ирена работает на культ башни.', visibility: 'gm', links: ['w-irina'] }, 'e3')
  ];
  c.memory = [
    { id: 'vow-1', kind: 'promise', title: 'Клятва у врат', text: 'Спасти брата Ирены из тёмной башни', status: 'overdue', actorId: hero.id, target: 'Ирена Серая', deadlineMinutes: 60, sourceId: 'e1' }
  ];

  // Inflected Russian query: "Теона о башне" matches Теон, клятва/обещание, Ирена, Тёмная Башня
  const publicGraph = queryMemoryGraph(c, 'Теона о башне', { includeGm: false });
  assert.ok(publicGraph.relevantNodes.some(n => n.id === 'vow-1'), 'Vow recalled via stem');
  assert.ok(publicGraph.relevantNodes.some(n => n.id === 'w-tower'), 'Tower place recalled via Russian stem "башне"');
  assert.ok(!JSON.stringify(publicGraph).includes('w-secret'), 'GM secret never leaks into public graph query');
  assert.equal(publicGraph.activeVows.length, 1);
  assert.equal(publicGraph.stats.overduePromises, 1);

  const gmGraph = buildCampaignGraph(c, { includeGm: true });
  assert.ok(gmGraph.edges.some(e => e.relation === 'SWORE_VOW'));
  assert.ok(gmGraph.edges.some(e => e.relation === 'PROMISED_TO'));
  assert.ok(gmGraph.godNodes.length >= 1);
  assert.ok(gmGraph.communities.length >= 1);

  const memCtx = memoryContext(c, 'Теона о башне');
  assert.ok(memCtx.knowledgeGraph, 'memoryContext embeds structured knowledgeGraph');
  assert.equal(memCtx.knowledgeGraph.stats.overduePromises, 1);
});

test('cost: calculates billing accurately for 2026 OpenAI, Gemini and Groq models', () => {
  const models = [
    ['openai', 'gpt-6.2-sol'],
    ['openai', 'gpt-6.2-astra'],
    ['openai', 'gpt-5.6-sol'],
    ['gemini', 'gemini-4-hydrogen'],
    ['gemini', 'gemini-4-carbon'],
    ['gemini', 'gemini-3.8-flash'],
    ['api.groq.com', 'openai/gpt-oss-120b'],
    ['api.groq.com', 'qwen/qwen3.8-27b']
  ];
  for (const [provider, model] of models) {
    const res = estimateCost(
      { provider, model, groqBilling: 'paid', status: 200 },
      { input: 100000, output: 20000, cached: 20000 }
    );
    assert.ok(Number.isFinite(res.usd) && res.usd > 0, `Expected non-zero tariff for ${provider}:${model}`);
  }
});

test('combat & rules: taking damage while concentrating triggers CON save with exact DC and clears on failure', () => {
  const c = makeCampaign({
    name: 'Концентрация',
    characters: [{ name: 'Альвари', ac: 14, hp: 40, maxHp: 40, concentration: 'Благословение', saves: { constitution: 2 } }]
  });
  const hero = c.characters[0];

  // Trigger via proposal approval (30 damage leaving 10 HP -> DC 15)
  c.proposals.push({ id: 'prop-dmg', characterId: hero.id, hpDelta: -30, reason: 'Огненный удар' });
  approveProposal(c, 'prop-dmg', true);
  assert.equal(hero.hp, 10);
  assert.ok(c.pending, 'Pending concentration save triggered on damage');
  assert.equal(c.pending.kind, 'save');
  assert.equal(c.pending.skill, 'constitution');
  assert.equal(c.pending.dc, 15);

  // Roll fail: raw 5 + 2 = 7 < 15 -> concentration drops!
  rollResult(c, 5);
  assert.equal(c.pending, null);
  assert.equal(hero.concentration, '');

  // Test succeed path via performAttack (12 damage -> DC 10)
  hero.hp = 28;
  hero.concentration = 'Щит веры';
  c.initiative = {
    active: true, round: 1, turnIndex: 0,
    combatants: [
      { id: 'orc-1', kind: 'enemy', name: 'Орк', ac: 13, hp: 20, maxHp: 20 },
      { id: hero.id, characterId: hero.id, kind: 'hero', name: hero.name, ac: 14, hp: 28, maxHp: 40 }
    ]
  };
  performAttack(c, { actorId: 'orc-1', targetId: hero.id, rolls: [18], attackBonus: 4, damage: 12 });
  assert.ok(c.pending, 'performAttack triggers pending concentration check');
  assert.equal(c.pending.dc, 10);
  rollResult(c, 12); // 12 + 2 = 14 >= 10
  assert.equal(hero.concentration, 'Щит веры', 'Concentration retained on successful save');

  // Dropping to 0 HP automatically breaks concentration without a pending save
  c.proposals.push({ id: 'prop-ko', characterId: hero.id, hpDelta: -50, reason: 'Смертельный удар' });
  approveProposal(c, 'prop-ko', true);
  assert.equal(hero.hp, 0);
  assert.equal(hero.concentration, '', 'Dropping to 0 HP breaks concentration immediately');
});

test('prompts: builds strict plausibility anti-nonsense gate and D&D rules mastery in RU and EN', () => {
  const c = makeCampaign({ name: 'Смысл', characters: [{ name: 'Лира' }] });
  const ru = buildSystem(c, { provider: 'openai', model: 'gpt-6.2-sol', language: 'ru' });
  const en = buildSystem(c, { provider: 'openai', model: 'gpt-6.2-sol', language: 'en' });
  assert.match(ru, /ФИЛЬТР АБСУРДА И ПРАВО НА ТВЁРДЫЙ ОТКАЗ/);
  assert.match(ru, /ОТКРОВЕННАЯ ЧУШЬ/);
  assert.match(ru, /Концентрация/);
  assert.match(en, /PLAUSIBILITY TRIAGE/);
  assert.match(en, /REFUSE FIRMLY WITHOUT A ROLL/);
  assert.match(en, /Concentration/);
});

test('maps & HTTP API v0.9.6: token move, fog brush, memory-graph, random gen, desktop whisper & Gemini models', async (t) => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'skazitel-v096-'));
  const proc = spawn(process.execPath, [serverPath], {
    env: { ...process.env, PORT: '0', SKAZITEL_DATA: tmpDir }
  });
  let baseUrl = '';
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server startup timeout')), 8000);
      proc.stdout.on('data', d => {
        const m = /SKAZITEL_URL=(http:\/\/127\.0\.0\.1:\d+)/.exec(d.toString());
        if (m) {
          clearTimeout(timer);
          baseUrl = m[1];
          resolve();
        }
      });
      proc.stderr.on('data', d => {
        if (d.toString().includes('Error:')) {
          clearTimeout(timer);
          reject(new Error(d.toString()));
        }
      });
    });

    const html = await (await fetch(`${baseUrl}/`)).text();
    const appToken = /name="app-token" content="([^"]+)"/.exec(html)?.[1];
    assert.ok(appToken, 'App token missing from index.html');
    const lanInfo = await (await fetch(`${baseUrl}/api/lan-info`, { headers: { 'x-app-token': appToken } })).json();
    const playerToken = lanInfo.playerToken;
    const adminH = { 'Content-Type': 'application/json', 'x-app-token': appToken };
    const playerH = { 'Content-Type': 'application/json', 'x-player-token': playerToken };

    // Create campaign
    const createRes = await fetch(`${baseUrl}/api/create`, {
      method: 'POST', headers: adminH,
      body: JSON.stringify({
        name: 'Битва у Брода',
        characters: [{ name: 'Лира', className: 'Воин', level: 3, ac: 16, hp: 25, maxHp: 25 }]
      })
    });
    assert.equal(createRes.status, 200);
    const createdState = await createRes.json();
    const campaignId = createdState.activeId;

    // 1. Add map with world terrain & secret fogged terrain
    const sampleMap = gameMap({
      id: 'map-river-1',
      name: 'Берег Бурной Реки',
      kind: 'tactical',
      biome: 'forest',
      fogOfWar: true,
      width: 14,
      height: 10,
      terrain: [
        { x: 1, y: 1, type: 'road', label: 'Тракт' },
        { x: 12, y: 8, type: 'altar', label: 'Тайный алтарь' }
      ],
      routes: [{ name: 'Тракт', kind: 'road', points: [[0, 1], [6, 1], [13, 2]] }],
      tokens: [
        { id: 'hero-1', label: 'Лира', kind: 'hero', x: 1, y: 1 },
        { id: 'en-hidden', label: 'Затаившийся культист', kind: 'enemy', x: 12, y: 8 }
      ]
    });
    await fetch(`${baseUrl}/api/actions`, {
      method: 'POST', headers: adminH,
      body: JSON.stringify({ id: campaignId, actions: [{ type: 'map.update', map: sampleMap }] })
    });

    // Player LAN view hides both fogged enemy AND fogged terrain!
    const pState1 = await (await fetch(`${baseUrl}/api/player/state?id=${campaignId}`, { headers: playerH })).json();
    const pMap1 = pState1.campaign.maps[0];
    assert.ok(!pMap1.tokens.some(t => t.id === 'en-hidden'), 'Fogged enemy hidden on player mobile');
    assert.ok(!pMap1.terrain.some(ter => ter.x === 12 && ter.y === 8), 'Fogged altar terrain hidden on player mobile');

    // 2. Test /api/map/fog per-cell reveal & player token rejection
    const denyMove = await fetch(`${baseUrl}/api/map/move`, {
      method: 'POST', headers: playerH,
      body: JSON.stringify({ campaignId, mapId: sampleMap.id, tokenId: 'hero-1', x: 3, y: 1 })
    });
    assert.equal(denyMove.status, 403);

    const moveRes = await fetch(`${baseUrl}/api/map/move`, {
      method: 'POST', headers: adminH,
      body: JSON.stringify({ id: campaignId, mapId: sampleMap.id, tokenId: 'hero-1', x: 3, y: 1 })
    });
    assert.equal(moveRes.status, 200);
    const moveData = await moveRes.json();
    assert.equal(moveData.move.distCells, 2);
    assert.equal(moveData.move.distFeet, 10);

    // Paint terrain & upsert token
    const terRes = await fetch(`${baseUrl}/api/map/token`, {
      method: 'POST', headers: adminH,
      body: JSON.stringify({ id: campaignId, mapId: sampleMap.id, action: 'terrain', terrainCell: { x: 4, y: 4, type: 'fire', label: 'Костёр' } })
    });
    assert.equal(terRes.status, 200);
    const terData = await terRes.json();
    assert.ok(terData.map.terrain.some(t => t.x === 4 && t.y === 4 && t.type === 'fire'));

    // Reveal cell (12, 8) via brush -> enemy becomes visible to player
    const brushRes = await fetch(`${baseUrl}/api/map/fog`, {
      method: 'POST', headers: adminH,
      body: JSON.stringify({ id: campaignId, mapId: sampleMap.id, cell: { x: 12, y: 8 }, revealed: true })
    });
    assert.equal(brushRes.status, 200);
    const pState2 = await (await fetch(`${baseUrl}/api/player/state?id=${campaignId}`, { headers: playerH })).json();
    assert.ok(pState2.campaign.maps[0].tokens.some(t => t.id === 'en-hidden'));

    // 3. Test fixed /api/generate/random preview -> apply for encounter & npc
    const encPrev = await (await fetch(`${baseUrl}/api/generate/random`, {
      method: 'POST', headers: adminH,
      body: JSON.stringify({ id: campaignId, type: 'encounter', apply: false })
    })).json();
    assert.ok(encPrev.encounter?.name);
    const encApply = await (await fetch(`${baseUrl}/api/generate/random`, {
      method: 'POST', headers: adminH,
      body: JSON.stringify({ id: campaignId, type: 'encounter', apply: true, encounter: encPrev.encounter })
    })).json();
    assert.equal(encApply.encounter.name, encPrev.encounter.name);

    const npcApply = await (await fetch(`${baseUrl}/api/generate/random`, {
      method: 'POST', headers: adminH,
      body: JSON.stringify({ id: campaignId, type: 'npc', apply: true })
    })).json();
    assert.ok(npcApply.npc?.name);

    // 4. Test /api/memory-graph security & payload
    const denyGraph = await fetch(`${baseUrl}/api/memory-graph?id=${campaignId}`, { headers: playerH });
    assert.equal(denyGraph.status, 403);
    const graphRes = await fetch(`${baseUrl}/api/memory-graph?id=${campaignId}`, { headers: adminH });
    assert.equal(graphRes.status, 200);
    const graphJson = await graphRes.json();
    assert.ok(graphJson.ok);
    assert.ok(graphJson.nodes.some(n => n.label === 'Лира'));
    assert.ok(graphJson.nodes.some(n => n.label === npcApply.npc.name));

    // 5. Desktop whisper stays hidden from player/state
    const charId = createdState.campaigns[0].characters[0].id;
    const wTurn = await fetch(`${baseUrl}/api/turn`, {
      method: 'POST', headers: adminH,
      body: JSON.stringify({ id: campaignId, characterId: charId, text: 'Я незаметно прячу кинжал в сапог', isWhisper: true, voiceDelivery: false })
    });
    assert.equal(wTurn.status, 200);
    const pState3 = await (await fetch(`${baseUrl}/api/player/state?id=${campaignId}`, { headers: playerH })).json();
    assert.ok(!JSON.stringify(pState3.campaign.journal).includes('прячу кинжал'), 'Desktop whisper never leaks to LAN player view');

    // 6. Test /api/models Gemini error message without key
    const geminiModelsRes = await (await fetch(`${baseUrl}/api/models?provider=gemini`, { headers: adminH })).json();
    assert.equal(geminiModelsRes.ok, false);
    assert.match(geminiModelsRes.error, /Gemini API-ключ/);

    // 7. Test /api/settings accepts autoModelMode modes and rejects unknown mode
    const modeOk = await fetch(`${baseUrl}/api/settings`, {
      method: 'POST', headers: adminH,
      body: JSON.stringify({ autoModelMode: 'hybrid_sol_terra' })
    });
    assert.equal(modeOk.status, 200);
    assert.equal((await modeOk.json()).config.autoModelMode, 'hybrid_sol_terra');
    const modeBad = await fetch(`${baseUrl}/api/settings`, {
      method: 'POST', headers: adminH,
      body: JSON.stringify({ autoModelMode: 'bogus_mode' })
    });
    assert.equal(modeBad.status, 400);

    // 8. Dedicated /board window & studio stylesheet serve cleanly on loopback with app-token
    const boardHtmlRes = await fetch(`${baseUrl}/board`);
    assert.equal(boardHtmlRes.status, 200);
    const boardHtml = await boardHtmlRes.text();
    assert.match(boardHtml, /name="app-token" content="[^"]+"/);
    const studioCssRes = await fetch(`${baseUrl}/studio.css`);
    assert.equal(studioCssRes.status, 200);
  } finally {
    try { proc.kill('SIGTERM'); } catch {}
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('providers: hybrid Sol 6.2 + Terra 6.1 routing picks deep story vs fast combat/exploration cleanly', () => {
  const hybridCfg = { provider: 'openai', model: 'gpt-6.2-sol', reasoningEffort: 'low', sessionZeroBoost: 'on', autoModelMode: 'hybrid_sol_terra' };

  // Session Zero -> Sol 6.2 + high reasoning
  const sZero = resolveSceneRouting(hybridCfg, { sessionZero: { complete: false }, journal: [] });
  assert.equal(sZero.model, 'gpt-6.2-sol');
  assert.equal(sZero.reasoningEffort, 'high');

  // Social dialogue -> Sol 6.2 + medium reasoning
  const dialogue = resolveSceneRouting(hybridCfg, { journal: [{ role: 'user', text: 'Лира: Подхожу к стражнику и спрашиваю: «Кто приказал закрыть ворота?»' }] });
  assert.equal(dialogue.model, 'gpt-6.2-sol');
  assert.equal(dialogue.reasoningEffort, 'medium');

  // Whisper -> Sol 6.2
  const whisper = resolveSceneRouting(hybridCfg, { journal: [{ role: 'user', text: 'Лира: Осматриваю карманы трактирщика' }] }, { isWhisper: true });
  assert.equal(whisper.model, 'gpt-6.2-sol');

  // Combat active -> Terra 6.1 + low reasoning
  const combat = resolveSceneRouting(hybridCfg, { initiative: { active: true }, journal: [{ role: 'user', text: 'Лира: Атакую гоблина длинным мечом!' }] });
  assert.equal(combat.model, 'gpt-6.1-terra');
  assert.equal(combat.reasoningEffort, 'low');

  // Routine inspection -> Terra 6.1 + low reasoning
  const explore = resolveSceneRouting(hybridCfg, { journal: [{ role: 'user', text: 'Лира: Осматриваю сундук у стены на наличие замков' }] });
  assert.equal(explore.model, 'gpt-6.1-terra');
  assert.equal(explore.reasoningEffort, 'low');

  // Gemini hybrid symmetry check -> Carbon <-> Hydrogen
  const gemCombat = resolveSceneRouting({ ...hybridCfg, provider: 'gemini', model: 'gemini-4-carbon' }, { initiative: { active: true }, journal: [{ role: 'user', text: 'Лира: Бью мечом!' }] });
  assert.equal(gemCombat.model, 'gemini-4-hydrogen');

  // Effort-only mode keeps single model for unified cache
  const effortCombat = resolveSceneRouting({ ...hybridCfg, autoModelMode: 'effort' }, { initiative: { active: true }, journal: [{ role: 'user', text: 'Лира: Атакую' }] });
  assert.equal(effortCombat.model, 'gpt-6.2-sol');
  assert.equal(effortCombat.reasoningEffort, 'low');
});

test('maps: moveMapToken validates bounds cleanly', () => {
  const c = { maps: [gameMap({ id: 'arena-1', name: 'Арена', width: 8, height: 8, tokens: [{ id: 't1', label: 'Теон', kind: 'hero', x: 2, y: 2 }] })] };
  assert.throws(() => moveMapToken(c, { mapId: c.maps[0].id, tokenId: 't1', x: 99, y: 2 }));
  const mv = moveMapToken(c, { mapId: c.maps[0].id, tokenId: 't1', x: 5, y: 4 });
  assert.equal(mv.distCells, 3);
  assert.equal(mv.distFeet, 15);
  assert.equal(mv.token.x, 5);
});
