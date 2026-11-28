// Modular HTTP Route Handler for Hybrid RAG & D&D Knowledge Base (/api/knowledge*)
import { fetchDenseEmbeddings } from './rag.mjs';

export async function handleKnowledgeRoute(req, res, url, { campaignStore, campaigns, config, keys, body, json }) {
  const rag = campaignStore?.rag;
  if (!rag) return false;

  if (req.method === 'GET' && url.pathname === '/api/knowledge') {
    const cid = url.searchParams.get('id') || config.activeCampaignId || campaigns[0]?.id || null;
    const docs = rag.listDocs(cid);
    const sample = rag.query({ campaignId: cid, query: 'D&D', topK: 1, includeGm: false });
    json(res, {
      ok: true,
      campaignId: cid,
      docs,
      stats: sample.stats
    });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/knowledge/upload') {
    const b = await body(req);
    const cid = b.campaignId || config.activeCampaignId || campaigns[0]?.id || null;
    const saved = rag.upsertCustomDoc({
      id: b.id,
      scope: b.scope === 'campaign' ? 'campaign' : 'global',
      campaignId: b.scope === 'campaign' ? cid : null,
      sourceType: b.sourceType || 'rules',
      title: b.title,
      edition: b.edition || 'both',
      content: b.content,
      visibility: b.visibility === 'gm' ? 'gm' : 'party'
    });
    let denseEmbedded = false;
    if (b.useDenseEmbeddings && config?.provider && config.provider !== 'demo') {
      const vecs = await fetchDenseEmbeddings(config, keys, [String(b.content || '').slice(0, 4000)]).catch(() => null);
      denseEmbedded = Boolean(Array.isArray(vecs) && vecs.length);
    }
    json(res, { ok: true, doc: saved, denseEmbedded, docs: rag.listDocs(cid) });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/knowledge/delete') {
    const b = await body(req);
    const cid = b.campaignId || config.activeCampaignId || campaigns[0]?.id || null;
    if (!b.docId) throw Error('Укажите docId для удаления');
    rag.deleteDoc(String(b.docId));
    json(res, { ok: true, docs: rag.listDocs(cid) });
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/knowledge/query') {
    const b = await body(req);
    const cid = b.campaignId || config.activeCampaignId || campaigns[0]?.id || null;
    const q = String(b.query || '').trim().slice(0, 500);
    if (!q) throw Error('Введите поисковый запрос для RAG');
    const c = campaigns.find(x => x.id === cid);
    const edition = b.edition || (c?.edition === '2014' || c?.edition === '2024' ? c.edition : 'both');
    const resRag = rag.query({
      campaignId: cid,
      query: q,
      edition,
      topK: Math.max(1, Math.min(20, Number(b.topK) || 6)),
      includeGm: b.includeGm !== false
    });
    json(res, { ok: true, query: q, edition, ...resRag });
    return true;
  }

  return false;
}
