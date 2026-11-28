# ZeroPrep-DnD v0.9.6 — 13" Studio UI, Multi-Window VTT Board, Graphify Memory & Hybrid Sol/Terra Routing

November 2026 major release. This milestone reimagines Skazitel's interface for 13-inch laptops and desktop screens, replaces the cramped map popup with a real separate macOS/browser Tabletop & Graph window, upgrades campaign memory into an associative Graphify-style Knowledge Graph, enforces stricter D&D 2024/5e rules & plausibility checks, and introduces intelligent scene routing across 2026 OpenAI and Gemini models.

---

## 🌟 What's New in v0.9.6

### 1. 🖥️ Studio UI Redesign for 13" Screens & Separate Multi-Window Board (`/board`)
- **Space-Maximized 13" Studio Layout (`1280×800`):** Replaces oversized headers, permanent campaign banners, and multi-row composers with a unified **46px header bar**, collapsible brief drawer, auto-collapsing sidebar, sleek **2-row composer**, and a **horizontal Party Ribbon** (`#partyRibbon`) during board views.
- **Stage Switcher:** Instant switching between **Chronicle**, **Board + Chat**, **Full Board**, **Memory Graph**, and **↗ Window**.
- **True Separate Board Window (`/board` & macOS `MacApp.swift`):** Pops out the Tabletop Game Board and Knowledge Graph into a dedicated native secondary macOS window (`1080×740`) or standalone browser window synchronized live via SSE (`/api/events`) and `localStorage` — move it onto a second display or Split View while keeping the main game open.

### 2. 🎲 2.5D Tabletop Game Board & Antique Regional World Map
- **Unified Tabletop Canvas:** Interactive coordinate grid with token figurines showing AC badges & HP rings, drag-and-drop movement, distance ruler (`5 ft` / regional miles), spell AoE overlays (`20 ft` sphere, `15 ft` cone, `30 ft` line), and terrain brush tools (walls, forest, water, fire, mountains, roads, doors, ruins).
- **Antique Regional Cartography:** Switch to regional World Map mode featuring curved SVG routes, compass rose, and location labels.
- **Server-Filtered Fog of War & One-Click Encounter Generator:** Draw/clear fog cells interactively with server-side redaction for LAN companion phones, plus procedural scene/encounter/loot generation.

### 3. 🧠 Graphify-Inspired Associative Knowledge Graph & World Diary
- **Associative Recall (`src/memory-graph.mjs`):** Extracts entities, vows, quest threads, hubs, and cross-references across turns with bilingual Russian & English inflection stemming (`-а/-у/-ом/-ам...`).
- **Interactive SVG Graph Explorer (`src/public/graph-view.mjs`):** Inspect party connections, active oaths, NPCs, locations, and plot threads visually in the **World Diary / Graph** tab with filter pills (`All / Vows / NPCs / Locations / GM Secrets`). Strict secret isolation ensures GM notes remain hidden from players.

### 4. ⚡ Hybrid Model Auto-Router & 2026 AI Models
- **Hybrid Scene Auto-Routing (`hybrid_sol_terra`):** Automatically routes heavy narrative turns (Session Zero, NPC dialogues, private whispers, story twists) to **`gpt-6.2-sol`** and fast tactical combat / exploration scenes to **`gpt-6.1-terra`** for optimal latency and cost, with ultra-cheap summaries on **`gpt-6-luna`** (\$0.10 / \$0.50 per 1M).
- **Expanded 2026 Model Catalog & Billing (`src/cost.mjs`, `src/providers.mjs`):** Full support for **`gpt-6.2-sol`**, **`gpt-6.2-astra`**, **`gpt-6.1-terra`**, **`gpt-6-luna`**, Google Gemini 4 (**`gemini-4-hydrogen`**, **`gemini-4-carbon`**, **`gemini-3.8-flash`**), Groq (**`openai/gpt-oss-120b`**), and free OpenRouter fallback.

### 5. ⚖️ Stricter D&D 2024 & 5e Rules, Plausibility Gate & Auto Concentration
- **Plausibility Anti-Nonsense Gate (`src/prompts.mjs`):** Refuses physically impossible actions or mechanics-breaking stunts cleanly ("cannot be done") while rewarding genuinely clever plans with realistic difficulty and stakes.
- **Automatic Concentration Saves (`src/combat.mjs`, `src/rules.mjs`):** Taking damage while concentrating automatically prompts/evaluates `CON Save` against `DC = max(10, floor(damage / 2))` and clears lost concentration cleanly on failure.
- **Verified Stability:** Covered by **156 automated tests** (`node --test src/tests/*.test.mjs`).

---

## 🇷🇺 Русская версия (Russian)

### 🌟 Что нового в версии 0.9.6

- **Студийный интерфейс под 13" и настоящее отдельное окно карты (`/board`):**
  - Компактная **верхняя панель `46px`** с переключателем режимов **`Хроника | Доска + Чат | Вся доска | Граф | ↗ Окно`**, сворачиваемой справкой кампании, авто-сворачиванием сайдбара на узких экранах, горизонтальной лентой партии (`#partyRibbon`) и тонким **2-строчным композитором**.
  - Кнопка **`↗ Окно`** открывает игровое поле и граф в **отдельном нативном окне macOS (`1080×740`)** или отдельном окне браузера с живой синхронизацией по SSE (тема и кампания подтягиваются автоматически, закрытие карты не завершает игру).
- **Тактическая доска с 2.5D-фигурками и античной картой мира:**
  - Перетаскивание фигурок (значки КД и кольца HP), линейка дистанций (в футах и милях), шаблоны заклинаний (сфера 20 фт, конус 15 фт, линия 30 фт), кисть ландшафта и тумана войны, античная региональная карта с маршрутами и розой ветров, генератор сцен и энкаунтеров.
- **Ассоциативный граф памяти (по идее Graphify):**
  - Автоматический граф сущностей, клятв, сюжетных нитей и связей со стеммингом русских и английских падежей + интерактивный SVG-просмотр **«Граф / Дневник мира»** с фильтрами и строгой изоляцией тайн Мастера.
- **Гибридный авто-роутер моделей и поддержка линейки 2026 года:**
  - Режим **Гибрид (`gpt-6.2-sol` ↔ `gpt-6.1-terra`)**: глубокий отыгрыш в Нулевой сессии, диалогах и шёпоте идёт на `gpt-6.2-sol`, а бои и рутинное изучение — на быстрой `gpt-6.1-terra`; сводки хроники работают на сверхбыстрой `gpt-6-luna` (\$0.10 / \$0.50).
  - Поддержка **OpenAI 6.2** (`gpt-6.2-sol`, `gpt-6.2-astra`), **Google Gemini 4** (`gemini-4-hydrogen`, `gemini-4-carbon`, `gemini-3.8-flash`), **Groq** (`openai/gpt-oss-120b`) и резерва OpenRouter.
- **Строгие правила D&D 2024/5e, контроль правдоподобности и концентрация:**
  - Мастер отсекает невозможный абсурд и физически невыполнимые заявки, при этом честно поддерживает реальные тактические задумки.
  - Автоматические спасброски **Концентрации** при получении урона (`КС = max(10, floor(урон / 2))`) со сбросом заклинания при провале.
  - Надёжность подтверждена **156 автотестами** без сбоев.
