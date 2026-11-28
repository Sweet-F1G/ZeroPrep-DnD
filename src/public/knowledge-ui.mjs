// Modular Rules Compendium & Hybrid RAG Knowledge Base Dialog Controller

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function initKnowledgeUi({ api, getCurrentCampaign, getLanguage, toast, openTool }) {
  const isRu = () => (typeof getLanguage === 'function' ? getLanguage() : localStorage.getItem('skazitel-lang')) === 'ru';
  const T = (ru, en) => (isRu() ? ru : en);

  async function refreshKnowledgeList() {
    const c = getCurrentCampaign();
    const listEl = $('knowledgeDocList');
    const statEl = $('knowledgeStats');
    if (!listEl) return;
    listEl.innerHTML = `<p class="dialog-note">${T('Загрузка индекса RAG…', 'Loading RAG index…')}</p>`;
    try {
      const data = await api('knowledge' + (c?.id ? '?id=' + encodeURIComponent(c.id) : ''));
      if (statEl) {
        const chunks = data.stats?.totalIndexedChunks ?? 0;
        const docsN = data.docs?.length ?? 0;
        statEl.textContent = T(
          `Проиндексировано документов: ${docsN} · всего чанков в гибридном индексе (включая ходы кампании): ${chunks}`,
          `Indexed documents: ${docsN} · total hybrid RAG chunks (including live campaign history): ${chunks}`
        );
      }
      listEl.innerHTML = (data.docs || []).map(d => `
        <article class="knowledge-doc-card">
          <div class="kdc-head">
            <strong>${d.builtin ? '📘' : '📄'} ${esc(d.title)}</strong>
            <span class="kdc-meta">${esc(d.edition)} · ${esc(d.scope)} · ${d.chunks} ${T('ч.', 'chunks')}</span>
          </div>
          <div class="kdc-actions">
            ${!d.builtin ? `<button type="button" class="quiet kdc-del" data-del-doc="${esc(d.id)}">✕ ${T('Удалить', 'Delete')}</button>` : `<small class="dialog-note">${T('Встроенный SRD CC BY 4.0', 'Built-in SRD CC BY 4.0')}</small>`}
          </div>
        </article>
      `).join('');

      listEl.querySelectorAll('[data-del-doc]').forEach(btn => {
        btn.addEventListener('click', async () => {
          try {
            await api('knowledge/delete', { docId: btn.dataset.delDoc, campaignId: c?.id });
            toast(T('Документ удалён из базы знаний', 'Document removed from knowledge base'));
            await refreshKnowledgeList();
          } catch (e) {
            toast(e.message);
          }
        });
      });
    } catch (e) {
      listEl.innerHTML = `<p class="dialog-note">${esc(e.message)}</p>`;
    }
  }

  $('knowledgeRag')?.addEventListener('click', async () => {
    openTool('knowledgeDialog');
    await refreshKnowledgeList();
  });

  $('knowledgeFileInput')?.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 480000) return toast(T('Файл больше 480 КБ', 'File exceeds 480 KB'));
    const text = await file.text();
    const f = $('knowledgeUploadForm');
    if (f) {
      if (!f.elements.title.value.trim()) f.elements.title.value = file.name.replace(/\.[^.]+$/, '');
      f.elements.content.value = text;
    }
  });

  $('knowledgeUploadForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    const c = getCurrentCampaign();
    try {
      const res = await api('knowledge/upload', {
        title: f.elements.title.value.trim(),
        content: f.elements.content.value,
        edition: f.elements.edition.value,
        scope: f.elements.scope.value,
        sourceType: f.elements.sourceType.value,
        campaignId: c?.id || null
      });
      toast(T(`Добавлено в RAG: ${res.doc?.chunkCount || 1} чанков`, `Indexed into RAG: ${res.doc?.chunkCount || 1} chunks`));
      f.reset();
      await refreshKnowledgeList();
    } catch (err) {
      toast(err.message);
    }
  });

  $('knowledgeSearchForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const q = $('knowledgeSearchQuery')?.value?.trim();
    const out = $('knowledgeSearchResults');
    if (!q || !out) return;
    const c = getCurrentCampaign();
    out.innerHTML = `<p class="dialog-note">${T('Гибридный поиск (BM25 + Вектор + RRF)…', 'Hybrid RAG search (BM25 + Vector + RRF)…')}</p>`;
    try {
      const res = await api('knowledge/query', { campaignId: c?.id || null, query: q, topK: 6 });
      const hits = res.hits || [];
      out.innerHTML = hits.length
        ? hits.map(h => `
          <article class="knowledge-hit-card">
            <div class="khc-head">
              <strong>[${esc(h.sourceType)} · ${esc(h.edition)}] ${esc(h.title)}${h.section && h.section !== h.title ? ` — ${esc(h.section)}` : ''}</strong>
              <small>RRF ${h.score} · BM25 ${h.bm25} · Vec ${h.vectorSimilarity}</small>
            </div>
            <p>${esc(String(h.content || '').slice(0, 420))}${String(h.content || '').length > 420 ? '…' : ''}</p>
          </article>
        `).join('')
        : `<p class="dialog-note">${T('Ничего не найдено.', 'No matching passages found.')}</p>`;
    } catch (err) {
      out.innerHTML = `<p class="dialog-note">${esc(err.message)}</p>`;
    }
  });
}
