import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeCampaign } from '../engine.mjs';
import { applyActions } from '../actions.mjs';
import { cachedCampaignContext } from '../openai-context.mjs';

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

  for (const p of ['/', '/studio.css', '/app.js', '/i18n.mjs', '/board']) {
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
