import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCampaignStore } from '../campaign-store.mjs';
import { chunkDocument, computeSparseVector, cosineSimilarity, hybridSearchChunks } from '../rag.mjs';
import { runOfflineEvals } from '../evals/run-evals.mjs';
import { makeCampaign, character } from '../engine.mjs';
import { campaignContext } from '../context.mjs';
import { cachedCampaignContext } from '../openai-context.mjs';
import { spawn } from 'node:child_process';

test('rag: chunkDocument preserves markdown section breadcrumbs & deterministic L2 vectors', () => {
  const chunks = chunkDocument({
    id: 'doc-test',
    scope: 'global',
    title: 'House Rules',
    edition: '2024',
    content: '# Chapter 1\n## Silver Alchemy\nMixing moonash doubles healing.\n\n# Chapter 2\n' + 'Shadow step '.repeat(90)
  });
  assert.ok(chunks.length >= 2);
  assert.equal(chunks[0].section, 'Silver Alchemy');
  const normSq = chunks[0].sparseVec.reduce((s, v) => s + v * v, 0);
  assert.ok(Math.abs(normSq - 1) < 0.01);
  const v2 = computeSparseVector('Silver Alchemy healing potion');
  assert.ok(cosineSimilarity(chunks[0].sparseVec, v2) > 0.15);
});

test('rag: SQLite auto-syncs campaign history, isolates GM secrets & injects context without breaking OpenAI cache reference', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'skazitel-rag-test-'));
  const store = await createCampaignStore(dir);
  try {
    const camp = makeCampaign({
      name: 'Тайны Северного Тракта',
      edition: '2024',
      source: 'Древний обет: колокол звонит только в полнолуние.',
      characters: [character({ name: 'Теон', className: 'Паладин', level: 4, ac: 16, maxHp: 32, hp: 32 })]
    });
    for (let i = 0; i < 16; i++) {
      camp.journal.push({ id: `j-${i}`, role: 'assistant', text: i === 0 ? 'В таверне упоминался артефакт Солнечный Кубок.' : `Переход по лесу шаг ${i}`, at: new Date().toISOString() });
    }
    camp.journal.push({ id: 'j-last', role: 'user', text: 'Что мы слышали про Солнечный Кубок и истощение 2024?', at: new Date().toISOString() });
    camp.dm.world.push({ id: 'gm-secret', kind: 'npc', name: 'Валтор', description: 'СЕКРЕТ ГМ: предатель ордена Солнечный Кубок.', visibility: 'gm' });

    await store.save([camp]);

    const playerSearch = store.rag.query({ campaignId: camp.id, query: 'Солнечный Кубок истощение', includeGm: false, topK: 8 });
    assert.ok(playerSearch.rules.some(r => r.docId === 'srd-conditions-exhaustion-grapple'));
    assert.ok(!playerSearch.hits.some(h => /предатель ордена/i.test(h.content)));

    const dmCtx = campaignContext(camp, { ragStore: store.rag });
    assert.ok(dmCtx.rag?.rules?.length >= 1);
    assert.ok(dmCtx.rag?.campaign?.some(c => /Солнечный Кубок/.test(c.text)));

    // OpenAI prompt cache separation check: reference stays free of dynamic rag hits, state carries them cleanly
    const cached = cachedCampaignContext(camp, { ragStore: store.rag });
    assert.equal(cached.reference.rag, undefined);
    assert.ok(cached.state.rag?.rules?.length >= 1);
  } finally {
    store.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('evals: reproducible offline benchmark suite meets strict RAG Recall, secret isolation & guardrail thresholds', async () => {
  const report = await runOfflineEvals();
  assert.ok(report.metrics.recallAt3 >= 0.85, `Expected Recall@3 >= 0.85, got ${report.metrics.recallAt3}`);
  assert.ok(report.metrics.recallAt5 >= 0.90, `Expected Recall@5 >= 0.90, got ${report.metrics.recallAt5}`);
  assert.ok(report.metrics.mrrAt5 >= 0.75, `Expected MRR@5 >= 0.75, got ${report.metrics.mrrAt5}`);
  assert.equal(report.metrics.gmSecretLeakRate, 0);
  assert.equal(report.metrics.campaignAutoRagPass, true);
  assert.equal(report.metrics.guardrailPassRate, 1);
});

test('HTTP API: /api/knowledge endpoints upload, query, delete docs and reject deleting built-in SRD', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'skazitel-rag-http-'));
  const token = 'test-rag-token';
  const serverEntry = fileURLToPath(new URL('../server.mjs', import.meta.url));
  const serverProc = spawn(process.execPath, [serverEntry], {
    cwd: path.dirname(path.dirname(serverEntry)),
    env: { ...process.env, PORT: '0', SKAZITEL_DATA: dir, SKAZITEL_TOKEN: token }
  });

  const baseUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('Server start timeout: ' + buf)), 10000);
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

  const headers = { 'Content-Type': 'application/json', 'x-app-token': token };

  // List built-in SRD compendium
  const listRes = await fetch(`${baseUrl}/api/knowledge`, { headers });
  assert.equal(listRes.status, 200);
  const listData = await listRes.json();
  assert.ok(listData.docs.some(d => d.id === 'srd-conditions-exhaustion-grapple' && d.builtin === true));

  // Upload custom rulebook document
  const upRes = await fetch(`${baseUrl}/api/knowledge/upload`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      requestId: 'up-1',
      title: 'Tactician Codex',
      edition: '2024',
      scope: 'global',
      sourceType: 'rules',
      content: '## Shield Wall Formation\nAllies adjacent gain +1 AC against ranged volley attacks.'
    })
  });
  assert.equal(upRes.status, 200);
  const upData = await upRes.json();
  assert.equal(upData.ok, true);
  assert.ok(upData.doc.id);

  // Query newly uploaded doc
  const qRes = await fetch(`${baseUrl}/api/knowledge/query`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ requestId: 'q-1', query: 'Shield Wall ranged volley AC', edition: '2024' })
  });
  assert.equal(qRes.status, 200);
  const qData = await qRes.json();
  assert.ok(qData.hits.some(h => /Shield Wall Formation/.test(h.content)));

  // Reject deleting built-in SRD doc
  const badDel = await fetch(`${baseUrl}/api/knowledge/delete`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ requestId: 'del-bad', docId: 'srd-key-spells' })
  });
  assert.equal(badDel.status, 400);

  // Delete custom doc cleanly
  const okDel = await fetch(`${baseUrl}/api/knowledge/delete`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ requestId: 'del-ok', docId: upData.doc.id })
  });
  assert.equal(okDel.status, 200);
});
