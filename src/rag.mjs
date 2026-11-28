// Hybrid RAG Engine: Incremental Campaign Auto-Indexing + Official D&D 2014/2024 SRD + Custom Docs
// Combines BM25 (stemmed RU/EN lexical matching) + Sparse/Dense Vector Cosine Similarity via Reciprocal Rank Fusion (RRF).

import { createHash, randomUUID } from 'node:crypto';
import { extractTerms, normalizeText, stemToken } from './memory-graph.mjs';
import { SRD_COMPENDIUM_DOCS } from './srd-compendium.mjs';
import { keyPool } from './credentials.mjs';

const DEFAULT_SPARSE_DIM = 256;

export function contentSha256(text) {
  return createHash('sha256').update(String(text || '')).digest('hex');
}

function fnv1aHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministic L2-normalized local feature-hashing vector over RU/EN stems & character 3-grams.
 * Gives zero-dependency sub-millisecond fuzzy/morphological vector similarity even completely offline.
 */
export function computeSparseVector(text, dim = DEFAULT_SPARSE_DIM) {
  const vec = new Float32Array(dim);
  const norm = normalizeText(text);
  if (!norm) return vec;
  const words = norm.split(/\s+/).filter(Boolean);

  for (const w of words) {
    if (w.length < 2) continue;
    const stem = stemToken(w);
    // Exact stem (higher weight) + original normalized token
    const hStem = fnv1aHash('s:' + stem);
    const signS = (hStem & 1) ? 1 : -1;
    vec[hStem % dim] += signS * 2.4;

    if (w !== stem) {
      const hExact = fnv1aHash('w:' + w);
      vec[hExact % dim] += ((hExact & 1) ? 1 : -1) * 1.4;
    }

    // Overlapping char trigrams catch spelling variants & cross-form roots
    const padded = `_${stem}_`;
    if (padded.length >= 3) {
      for (let i = 0; i <= padded.length - 3; i++) {
        const tri = padded.slice(i, i + 3);
        const hTri = fnv1aHash('g:' + tri);
        vec[hTri % dim] += ((hTri & 1) ? 1 : -1) * 0.65;
      }
    }
  }

  let sq = 0;
  for (let i = 0; i < dim; i++) sq += vec[i] * vec[i];
  const mag = Math.sqrt(sq);
  if (mag > 0) {
    for (let i = 0; i < dim; i++) vec[i] /= mag;
  }
  return vec;
}

export function vectorToBlob(vec) {
  return Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength);
}

export function blobToVector(blob) {
  if (!blob) return null;
  const u8 = blob instanceof Uint8Array ? blob : new Uint8Array(blob);
  const copy = new Uint8Array(u8.length);
  copy.set(u8);
  return new Float32Array(copy.buffer);
}

export function cosineSimilarity(a, b) {
  if (!a || !b || a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

/**
 * Splits Markdown or plain-text documents into overlapping semantic chunks keeping heading breadcrumbs.
 */
export function chunkDocument(doc, { maxChars = 680, overlap = 120 } = {}) {
  const raw = String(doc?.content || '').trim();
  if (!raw) return [];
  const docId = String(doc.id || randomUUID());
  const title = String(doc.title || doc.titleEn || 'Untitled').slice(0, 160);
  const scope = doc.scope === 'global' ? 'global' : 'campaign';
  const campaignId = doc.campaignId ? String(doc.campaignId) : null;
  const sourceType = String(doc.sourceType || doc.category || 'lore');
  const edition = ['2014', '2024', 'both'].includes(doc.edition) ? doc.edition : 'both';
  const visibility = doc.visibility === 'gm' ? 'gm' : 'party';

  const lines = raw.split(/\r?\n/);
  const sections = [];
  let curSection = title;
  let buf = [];

  for (const line of lines) {
    const headingMatch = /^\s*#{1,4}\s+(.+)$/.exec(line);
    if (headingMatch) {
      const hasBody = buf.some(l => l.trim() && !/^\s*#{1,4}\s+/.test(l));
      if (hasBody) {
        sections.push({ section: curSection, text: buf.join('\n').trim() });
        buf = [];
      }
      curSection = headingMatch[1].trim().slice(0, 140);
      buf.push(line);
    } else {
      buf.push(line);
    }
  }
  if (buf.length) sections.push({ section: curSection, text: buf.join('\n').trim() });

  const chunks = [];
  let chunkIndex = 0;

  for (const sec of sections) {
    if (!sec.text) continue;
    if (sec.text.length <= maxChars) {
      const fullText = sec.text;
      const hashInput = `${title}\n${sec.section}\n${fullText}`;
      const contentHash = contentSha256(hashInput);
      chunks.push({
        id: `${docId}::${chunkIndex++}`,
        docId,
        scope,
        campaignId,
        sourceType,
        title,
        section: sec.section,
        content: fullText,
        edition,
        visibility,
        contentHash,
        sparseVec: computeSparseVector(`${title} ${sec.section} ${fullText}`)
      });
      continue;
    }

    let pos = 0;
    while (pos < sec.text.length) {
      let end = Math.min(sec.text.length, pos + maxChars);
      if (end < sec.text.length) {
        const nl = sec.text.lastIndexOf('\n', end);
        const sp = sec.text.lastIndexOf(' ', end);
        const cut = nl > pos + maxChars * 0.45 ? nl : sp > pos + maxChars * 0.55 ? sp : end;
        end = cut;
      }
      const slice = sec.text.slice(pos, end).trim();
      if (slice) {
        const hashInput = `${title}\n${sec.section}\n${slice}`;
        chunks.push({
          id: `${docId}::${chunkIndex++}`,
          docId,
          scope,
          campaignId,
          sourceType,
          title,
          section: sec.section,
          content: slice,
          edition,
          visibility,
          contentHash: contentSha256(hashInput),
          sparseVec: computeSparseVector(`${title} ${sec.section} ${slice}`)
        });
      }
      if (end >= sec.text.length) break;
      pos = Math.max(pos + 80, end - overlap);
    }
  }

  return chunks;
}

/**
 * Converts active campaign state into incremental RAG documents (journal, memory, world, source, hero notes).
 */
export function collectCampaignDocuments(c) {
  if (!c?.id) return [];
  const docs = [];

  for (const e of c.journal || []) {
    if (!e?.id || !e.text) continue;
    if (e.role === 'system' && String(e.text).startsWith('VERIFIED_ROLL ')) continue;
    docs.push({
      id: `camp:${c.id}:journal:${e.id}`,
      scope: 'campaign',
      campaignId: c.id,
      sourceType: 'history',
      title: e.role === 'assistant' ? 'Хроника Мастера' : e.role === 'user' ? 'Действие игрока' : 'Событие',
      content: String(e.text).slice(0, 3000),
      edition: c.edition === '2014' || c.edition === '2024' ? c.edition : 'both',
      visibility: e.isWhisper ? 'gm' : 'party'
    });
  }

  for (const m of c.memory || []) {
    if (!m?.id || !m.text) continue;
    docs.push({
      id: `camp:${c.id}:memory:${m.id}`,
      scope: 'campaign',
      campaignId: c.id,
      sourceType: 'memory',
      title: `[${m.kind || 'fact'} · ${m.status || 'active'}] ${m.title || ''}`.trim(),
      content: String(m.text),
      edition: 'both',
      visibility: 'party'
    });
  }

  for (const w of c.dm?.world || []) {
    if (!w?.id || !w.name) continue;
    const body = [
      `${w.kind || 'npc'}: ${w.name}`,
      Array.isArray(w.aliases) && w.aliases.length ? `Алиасы: ${w.aliases.join(', ')}` : '',
      w.location ? `Локация: ${w.location}` : '',
      w.attitude ? `Отношение: ${w.attitude}` : '',
      w.stage ? `Этап: ${w.stage}` : '',
      w.description || ''
    ].filter(Boolean).join('\n');
    docs.push({
      id: `camp:${c.id}:world:${w.id}`,
      scope: 'campaign',
      campaignId: c.id,
      sourceType: 'lore',
      title: `${w.name}`,
      content: body,
      edition: 'both',
      visibility: w.visibility === 'gm' ? 'gm' : 'party'
    });
  }

  if (String(c.source || '').trim()) {
    docs.push({
      id: `camp:${c.id}:source`,
      scope: 'campaign',
      campaignId: c.id,
      sourceType: 'lore',
      title: `Материалы кампании: ${c.name || ''}`.trim(),
      content: String(c.source),
      edition: c.edition === '2014' || c.edition === '2024' ? c.edition : 'both',
      visibility: 'party'
    });
  }

  for (const h of c.characters || []) {
    if (!h?.id || !String(h.notes || '').trim()) continue;
    docs.push({
      id: `camp:${c.id}:hero-notes:${h.id}`,
      scope: 'campaign',
      campaignId: c.id,
      sourceType: 'lore',
      title: `Заметки героя: ${h.name || ''}`,
      content: String(h.notes),
      edition: 'both',
      visibility: 'party'
    });
  }

  return docs;
}

/**
 * Pure in-memory Hybrid BM25 + Cosine Vector + RRF Search (usable both standalone in evals & backed by SQLite).
 */
export function hybridSearchChunks(chunks, query, {
  topK = 8,
  includeGm = false,
  edition = 'both',
  sourceTypes = null,
  excludeDocIds = null,
  queryApiVector = null
} = {}) {
  const qText = String(query || '').trim();
  if (!qText || !Array.isArray(chunks) || !chunks.length) return [];

  const candidates = chunks.filter(ch => {
    if (!ch) return false;
    if (!includeGm && ch.visibility === 'gm') return false;
    if (Array.isArray(sourceTypes) && sourceTypes.length && !sourceTypes.includes(ch.sourceType)) return false;
    if (excludeDocIds && excludeDocIds.has(ch.docId)) return false;
    if (edition && edition !== 'both' && ch.edition && ch.edition !== 'both' && ch.edition !== edition) return false;
    return true;
  });
  if (!candidates.length) return [];

  const qTerms = extractTerms(qText);
  const qStems = [...new Set([...qTerms.stems, ...qTerms.exact.map(stemToken)])];
  const qVec = computeSparseVector(qText);

  // Build document frequencies for BM25
  const N = candidates.length;
  const docTokensList = new Array(N);
  const df = new Map();
  let totalLen = 0;

  for (let i = 0; i < N; i++) {
    const ch = candidates[i];
    const combined = `${ch.title || ''} ${ch.title || ''} ${ch.section || ''} ${ch.content || ''}`;
    const terms = extractTerms(combined);
    const bag = [...terms.exact.map(stemToken)];
    totalLen += bag.length || 1;
    docTokensList[i] = bag;
    for (const s of new Set(bag)) df.set(s, (df.get(s) || 0) + 1);
  }

  const avgdl = Math.max(1, totalLen / N);
  const k1 = 1.5;
  const b = 0.75;

  const scored = candidates.map((ch, i) => {
    const bag = docTokensList[i];
    const dl = bag.length || 1;
    const tf = new Map();
    for (const tok of bag) tf.set(tok, (tf.get(tok) || 0) + 1);

    let bm25 = 0;
    for (const qs of qStems) {
      const freq = tf.get(qs) || 0;
      if (!freq) continue;
      const docFreq = df.get(qs) || 0;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      const num = freq * (k1 + 1);
      const den = freq + k1 * (1 - b + b * (dl / avgdl));
      bm25 += idf * (num / den);
    }

    const sparseVec = ch.sparseVec || computeSparseVector(`${ch.title} ${ch.section} ${ch.content}`);
    const sparseCos = Math.max(0, cosineSimilarity(qVec, sparseVec));
    const denseCos = (queryApiVector && ch.apiVec && ch.apiVec.length === queryApiVector.length)
      ? Math.max(0, cosineSimilarity(queryApiVector, ch.apiVec))
      : 0;
    const vecScore = denseCos > 0 ? (denseCos * 0.75 + sparseCos * 0.25) : sparseCos;

    const editionBonus = (edition && edition !== 'both' && ch.edition === edition) ? 0.005 : 0;
    return { chunk: ch, bm25, vecScore, sparseCos, denseCos, editionBonus };
  });

  const bm25Order = [...scored].filter(x => x.bm25 > 0).sort((a, b) => b.bm25 - a.bm25);
  const vecOrder = [...scored].filter(x => x.vecScore > 0.04).sort((a, b) => b.vecScore - a.vecScore);

  const bm25Rank = new Map(bm25Order.map((x, idx) => [x.chunk.id, idx + 1]));
  const vecRank = new Map(vecOrder.map((x, idx) => [x.chunk.id, idx + 1]));

  const RRF_K = 60;
  const fused = scored
    .map(item => {
      const rB = bm25Rank.get(item.chunk.id);
      const rV = vecRank.get(item.chunk.id);
      if (!rB && !rV) return null;
      const rrf = (rB ? 1 / (RRF_K + rB) : 0) + (rV ? 1 / (RRF_K + rV) : 0) + item.editionBonus;
      return {
        ...item.chunk,
        score: Number(rrf.toFixed(5)),
        bm25: Number(item.bm25.toFixed(3)),
        vectorSimilarity: Number(item.vecScore.toFixed(3))
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);

  const cap = Math.max(1, Math.min(30, Number(topK) || 8));
  return fused.slice(0, cap);
}

/**
 * Optional Dense Embeddings client (OpenAI / Gemini / Ollama OpenAI-compatible) with silent safe fallback.
 */
export async function fetchDenseEmbeddings(config, keys, texts) {
  const list = (Array.isArray(texts) ? texts : []).map(t => String(t || '').slice(0, 6000)).filter(Boolean);
  if (!list.length || !config || config.provider === 'demo') return null;

  const provider = config.provider;
  try {
    if (provider === 'openai') {
      const k = keyPool(keys, 'openai')[0]?.key;
      if (!k) return null;
      const res = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${k}` },
        body: JSON.stringify({ model: 'text-embedding-3-small', input: list }),
        signal: AbortSignal.timeout(8000)
      });
      if (!res.ok) return null;
      const json = await res.json();
      return (json.data || []).map(d => Float32Array.from(d.embedding || []));
    }
    if (provider === 'gemini') {
      const k = keyPool(keys, 'gemini')[0]?.key;
      if (!k) return null;
      const out = [];
      for (const text of list.slice(0, 12)) {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${encodeURIComponent(k)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: { parts: [{ text }] } }),
          signal: AbortSignal.timeout(6000)
        });
        if (!res.ok) return null;
        const json = await res.json();
        out.push(Float32Array.from(json.embedding?.values || []));
      }
      return out;
    }
  } catch {
    return null;
  }
  return null;
}

export function ensureKnowledgeTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS knowledge_docs(
      id TEXT PRIMARY KEY,
      scope TEXT NOT NULL,
      campaign_id TEXT,
      source_type TEXT NOT NULL,
      title TEXT NOT NULL,
      edition TEXT NOT NULL,
      content TEXT NOT NULL,
      visibility TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS rag_chunks(
      id TEXT PRIMARY KEY,
      doc_id TEXT NOT NULL,
      scope TEXT NOT NULL,
      campaign_id TEXT,
      source_type TEXT NOT NULL,
      title TEXT NOT NULL,
      section TEXT NOT NULL,
      content TEXT NOT NULL,
      edition TEXT NOT NULL,
      visibility TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      vec_dim INTEGER NOT NULL,
      vector_blob BLOB NOT NULL,
      api_vec_dim INTEGER NOT NULL DEFAULT 0,
      api_vector_blob BLOB,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_rag_scope_camp ON rag_chunks(scope, campaign_id);
    CREATE INDEX IF NOT EXISTS idx_rag_doc ON rag_chunks(doc_id);
  `);
}

/**
 * SQLite-backed Hybrid RAG Store attached cleanly to campaigns.sqlite.
 */
export function createSqliteRagStore(db) {
  ensureKnowledgeTables(db);

  const selectChunksByDoc = db.prepare('SELECT id, content_hash, api_vec_dim, api_vector_blob FROM rag_chunks WHERE doc_id = ?');
  const upsertChunkStmt = db.prepare(`
    INSERT INTO rag_chunks(id, doc_id, scope, campaign_id, source_type, title, section, content, edition, visibility, content_hash, vec_dim, vector_blob, api_vec_dim, api_vector_blob, updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET
      scope=excluded.scope, campaign_id=excluded.campaign_id, source_type=excluded.source_type,
      title=excluded.title, section=excluded.section, content=excluded.content,
      edition=excluded.edition, visibility=excluded.visibility, content_hash=excluded.content_hash,
      vec_dim=excluded.vec_dim, vector_blob=excluded.vector_blob,
      api_vec_dim=excluded.api_vec_dim, api_vector_blob=excluded.api_vector_blob,
      updated_at=excluded.updated_at
  `);

  function indexDocumentChunks(doc) {
    const chunks = chunkDocument(doc);
    const existing = new Map(selectChunksByDoc.all(doc.id).map(r => [r.id, r]));
    const newIds = new Set(chunks.map(c => c.id));
    const now = new Date().toISOString();

    for (const oldId of existing.keys()) {
      if (!newIds.has(oldId)) db.prepare('DELETE FROM rag_chunks WHERE id = ?').run(oldId);
    }

    for (const ch of chunks) {
      const prev = existing.get(ch.id);
      if (prev && prev.content_hash === ch.contentHash) continue; // Hash unchanged — zero work
      upsertChunkStmt.run(
        ch.id, ch.docId, ch.scope, ch.campaignId, ch.sourceType, ch.title,
        ch.section, ch.content, ch.edition, ch.visibility, ch.contentHash,
        ch.sparseVec.length, vectorToBlob(ch.sparseVec),
        prev?.api_vec_dim || 0, prev?.api_vector_blob || null, now
      );
    }
    return chunks.length;
  }

  function seedBuiltinCompendium() {
    const now = new Date().toISOString();
    const upsertDoc = db.prepare(`
      INSERT INTO knowledge_docs(id, scope, campaign_id, source_type, title, edition, content, visibility, created_at, updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET
        title=excluded.title, edition=excluded.edition, source_type=excluded.source_type,
        content=excluded.content, updated_at=excluded.updated_at
    `);
    for (const item of SRD_COMPENDIUM_DOCS) {
      upsertDoc.run(item.id, 'global', null, item.category || 'rules', item.title, item.edition || 'both', item.content, 'party', now, now);
      indexDocumentChunks({
        id: item.id,
        scope: 'global',
        campaignId: null,
        sourceType: item.category || 'rules',
        title: item.title,
        edition: item.edition || 'both',
        content: item.content,
        visibility: 'party'
      });
    }
  }

  seedBuiltinCompendium();

  function upsertCustomDoc({ id, scope = 'global', campaignId = null, sourceType = 'rules', title, edition = 'both', content, visibility = 'party' }) {
    const docId = String(id || ('doc-' + randomUUID())).slice(0, 100);
    const cleanTitle = String(title || 'Custom Knowledge').trim().slice(0, 160);
    const cleanContent = String(content || '').trim();
    if (!cleanTitle || !cleanContent) throw Error('Укажите название и текст документа для базы знаний');
    if (cleanContent.length > 500000) throw Error('Документ базы знаний не должен превышать 500 КБ');
    const cleanScope = scope === 'campaign' && campaignId ? 'campaign' : 'global';
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO knowledge_docs(id, scope, campaign_id, source_type, title, edition, content, visibility, created_at, updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET
        scope=excluded.scope, campaign_id=excluded.campaign_id, source_type=excluded.source_type,
        title=excluded.title, edition=excluded.edition, content=excluded.content,
        visibility=excluded.visibility, updated_at=excluded.updated_at
    `).run(docId, cleanScope, cleanScope === 'campaign' ? String(campaignId) : null, String(sourceType || 'rules'), cleanTitle, ['2014', '2024', 'both'].includes(edition) ? edition : 'both', cleanContent, visibility === 'gm' ? 'gm' : 'party', now, now);

    const chunkCount = indexDocumentChunks({ id: docId, scope: cleanScope, campaignId: cleanScope === 'campaign' ? campaignId : null, sourceType, title: cleanTitle, edition, content: cleanContent, visibility });
    return { id: docId, title: cleanTitle, scope: cleanScope, sourceType, edition, chunkCount };
  }

  function deleteDoc(docId) {
    if (SRD_COMPENDIUM_DOCS.some(d => d.id === docId)) throw Error('Встроенный справочник SRD нельзя удалить');
    db.prepare('DELETE FROM knowledge_docs WHERE id = ?').run(docId);
    db.prepare('DELETE FROM rag_chunks WHERE doc_id = ?').run(docId);
  }

  function listDocs(campaignId = null) {
    const docs = campaignId
      ? db.prepare("SELECT id, scope, campaign_id, source_type, title, edition, length(content) AS chars, visibility, updated_at FROM knowledge_docs WHERE scope='global' OR campaign_id=? ORDER BY scope DESC, updated_at DESC").all(campaignId)
      : db.prepare("SELECT id, scope, campaign_id, source_type, title, edition, length(content) AS chars, visibility, updated_at FROM knowledge_docs WHERE scope='global' ORDER BY updated_at DESC").all();
    const counts = new Map(db.prepare('SELECT doc_id, COUNT(*) AS n FROM rag_chunks GROUP BY doc_id').all().map(r => [r.doc_id, Number(r.n)]));
    return docs.map(d => ({ ...d, builtin: SRD_COMPENDIUM_DOCS.some(s => s.id === d.id), chunks: counts.get(d.id) || 0 }));
  }

  function syncCampaign(c) {
    if (!c?.id) return 0;
    const docs = collectCampaignDocuments(c);
    const activeDocIds = new Set(docs.map(d => d.id));
    const prefix = `camp:${c.id}:`;
    const existingCampDocs = db.prepare('SELECT DISTINCT doc_id FROM rag_chunks WHERE campaign_id = ? AND doc_id LIKE ?').all(c.id, prefix + '%').map(r => r.doc_id);
    for (const oldDocId of existingCampDocs) {
      if (!activeDocIds.has(oldDocId)) db.prepare('DELETE FROM rag_chunks WHERE doc_id = ?').run(oldDocId);
    }
    let total = 0;
    for (const d of docs) total += indexDocumentChunks(d);
    return total;
  }

  function deleteCampaignChunks(campaignId) {
    db.prepare('DELETE FROM knowledge_docs WHERE campaign_id = ?').run(campaignId);
    db.prepare('DELETE FROM rag_chunks WHERE campaign_id = ?').run(campaignId);
  }

  function query({ campaignId = null, query: q, edition = 'both', topK = 6, includeGm = false, excludeDocIds = null, queryApiVector = null } = {}) {
    const rows = campaignId
      ? db.prepare("SELECT id, doc_id AS docId, scope, campaign_id AS campaignId, source_type AS sourceType, title, section, content, edition, visibility, content_hash AS contentHash, vector_blob, api_vector_blob FROM rag_chunks WHERE scope='global' OR campaign_id=?").all(campaignId)
      : db.prepare("SELECT id, doc_id AS docId, scope, campaign_id AS campaignId, source_type AS sourceType, title, section, content, edition, visibility, content_hash AS contentHash, vector_blob, api_vector_blob FROM rag_chunks WHERE scope='global'").all();

    const chunks = rows.map(r => ({
      ...r,
      sparseVec: blobToVector(r.vector_blob),
      apiVec: r.api_vector_blob ? blobToVector(r.api_vector_blob) : null
    }));

    const rules = hybridSearchChunks(chunks, q, {
      topK: Math.min(4, topK),
      includeGm,
      edition,
      sourceTypes: ['rules', 'spells', 'plausibility'],
      queryApiVector
    }).map(stripVec);

    const campaignHits = campaignId
      ? hybridSearchChunks(chunks, q, {
          topK,
          includeGm,
          edition,
          sourceTypes: ['lore', 'memory', 'history'],
          excludeDocIds,
          queryApiVector
        }).map(stripVec)
      : [];

    const allHits = [...rules, ...campaignHits]
      .sort((a, b) => b.score - a.score)
      .slice(0, topK + 2);

    return {
      rules,
      campaign: campaignHits,
      hits: allHits,
      stats: { totalIndexedChunks: chunks.length }
    };
  }

  return {
    upsertCustomDoc,
    deleteDoc,
    listDocs,
    syncCampaign,
    deleteCampaignChunks,
    query
  };
}

function stripVec({ sparseVec, apiVec, vector_blob, api_vector_blob, ...rest }) {
  return rest;
}
