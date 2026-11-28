# ZeroPrep-DnD v0.10.0 — Hybrid RAG Engine, Built-in D&D 2014/2024 SRD, Custom Rulebooks, Offline AI Evals & GitHub Actions CI

November 2026 architecture & retrieval milestone. Elevates Skazitel from a lexically matched tabletop companion into a full local-first **Hybrid RAG Orchestrator** backed by SQLite, bundled with official D&D 2014 & 2024 SRD mechanics, custom rulebook uploads, reproducible offline AI benchmarks (`Recall@K`, `MRR`, `Secret Leak Rate`), and automated GitHub Actions verification.

---

## 🌟 What's New in v0.10.0

### 1. 🧠 Local-First Hybrid RAG Engine (`src/rag.mjs` + SQLite ACID Sync)
- **Incremental Campaign Auto-Indexing:** Every campaign save automatically chunks and indexes new journal events, active vows/promises, `dm.world` records, hero notes, and source documents inside `campaigns.sqlite` using SHA-256 deduplication (`O(1)` skip for unchanged content).
- **Hybrid Ranking (BM25 + Dense/Sparse Vectors via Reciprocal Rank Fusion):**
  - Built-in deterministic **256-dim stem + char-trigram vector index** paired with stemmed RU/EN **BM25** fusion delivers sub-3ms semantic/fuzzy recall offline with zero external API calls.
  - Supports optional dense API embeddings (`text-embedding-3-small` / Gemini `text-embedding-004`) cleanly without mutating OpenAI prompt cache breakpoints (`reference` stays untouched while `state.rag` injects per-turn hits).
- **Strict GM Secret & Private Whisper Isolation:** Player queries, mobile archive search (`/api/archive`), and public endpoints strip both `visibility === 'gm'` world secrets and private player whispers (`0.0%` secret leak rate).

### 2. 📚 Built-in D&D 2014 & 2024 SRD Compendium + Custom Rulebooks (`src/srd-compendium.mjs`, `/api/knowledge*`)
- **Pre-Indexed Bilingual SRD Reference (`CC BY 4.0`):** Exact adjudicated rules for *Exhaustion (2024 vs 2014)*, *Grappled (2024 saves vs 2014 contests)*, *Conditions*, *Cover (+2/+5/Total)*, *Concentration (`DC = max(10, floor(dmg/2))`)*, *Two-Weapon Fighting & Nick Mastery*, *One Spell Slot per Turn*, *Death Saves*, *Long Rest Hit Dice recovery*, *Darkvision*, *Key Spells (`Shield`, `Counterspell`, `Revivify`, `Fireball`)*, and *Plausibility DC thresholds*.
- **In-App Rules & Lore Manager (`📚 Rules & Knowledge RAG`):** Upload custom `.md`/`.txt` rulebooks, house rules, or world lore scoped either globally or to a specific campaign, and test live Hybrid RAG retrieval directly inside the UI.

### 3. 📊 Reproducible AI Evals (`src/evals/`) & Automated CI (`.github/workflows/ci.yml`)
- **Offline Benchmark Harness (`node src/evals/run-evals.mjs`):**
  - 12 curated RU/EN SRD retrieval queries: **`Recall@3: 100.0%`**, **`Recall@5: 100.0%`**, **`MRR@5: 0.9028`**, **`Avg Query Time: < 3 ms`**;
  - Campaign auto-RAG + custom rulebook verification + **`0.0%` GM/whisper leak rate**;
  - Deterministic Guardrails & Hybrid `gpt-6.2-sol ↔ gpt-6.1-terra` Routing checks: **`100.0%`**.
- **GitHub Actions CI:** Syntax checks, full deterministic Node 24 test suite (**160 tests**), and benchmark gate running automatically on `push` and `pull_request` to `main`.

---

## 🇷🇺 Русская версия (Russian)

### 🌟 Что нового в версии 0.10.0

- **Локальный гибридный RAG-движок (`src/rag.mjs` + SQLite):**
  - **Автоиндексация по ходу кампании:** все новые события хроники, обещания/клятвы, карточки `dm.world`, заметки героев и приложенные тексты автоматически нарезаются по заголовкам/абзацам и индексируются в `campaigns.sqlite` (инкрементально по SHA-256).
  - **Гибридный поиск BM25 + Векторное косинусное сходство (RRF):** работает мгновенно и полностью офлайн (`256-dim` стемы + триграммы символов) и поддерживает опциональные плотные эмбеддинги OpenAI / Gemini, не ломая 3-уровневый кэш промптов.
  - **Жёсткая изоляция тайн ГМ и шёпота:** скрытые записи ведущего и тайный шёпот игроков никогда не утекают в игрокский поиск и архив (`0.0%` утечек).
- **Встроенный справочник правил D&D 2014 и 2024 (SRD) + Загрузка своих книг:**
  - Готовая база правил: различия редакций (Истощение, Захват, Отдых, Заклинания за ход, *Nick*, *Counterspell*), укрытия, концентрация, темновое зрение, спасброски от смерти и шкала сложностей.
  - Новое окно **«📚 База правил (RAG)»** в меню «Кампания» для загрузки собственных `.md`/`.txt` рулбуков и хоумрулов и проверки RAG-поиска в реальном времени.
- **Бенчмарки (AI Evals) и GitHub Actions CI:**
  - Воспроизводимый прогон `node src/evals/run-evals.mjs` (`Recall@5: 100.0%`, `MRR@5: 0.9028`, `0.0%` утечки секретов, `100%` guardrails).
  - Настроен CI в GitHub Actions на Node 24 (**160 автотестов** + автопрогон eval-бенчмарков).
