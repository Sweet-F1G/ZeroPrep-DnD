// Skazitel Internationalization (i18n) - Russian & English Dictionary
export const translations = {
  ru: {
    resumeCampaign: "Продолжить кампанию",
    combatAttack: "⚔ Атака", attackTitle: "Физическая атака", attackTarget: "Цель", attackMode: "Режим броска", attackNormal: "Обычный", attackAdvantage: "Преимущество", attackDisadvantage: "Помеха", attackDie: "Результат d20", attackDie2: "Второй d20", attackBonus: "Бонус атаки", attackDamage: "Полный урон", attackLabel: "Описание атаки (необязательно)", attackHelp: "Бросьте физические кубики. При критическом попадании включите дополнительные кости в общий урон. Типы урона и сопротивления учитывайте вручную.", attackClose: "Закрыть", attackApply: "Проверить и применить",

    // Brand & Header
    brandTitle: "СКАЗИТЕЛЬ",
    brandSubtitle: "ИИ-МАСТЕР ИГРОВОГО СТОЛА",
    sidebarStories: "ВАШИ ИСТОРИИ",
    newGame: "＋ Новая игра",
    modelsAndVoice: "⚙ Модели и голос",
    tableSettings: "Вид и звук",
    tableAppearance: "Оформление стола",
    tableScale: "Масштаб",
    localApp: "Локальное приложение · v0.10.1",
    gameTable: "ИГРОВОЙ СТОЛ",
    newStory: "Новая история",
    sessionCostLabel: "Сессия",
    toggleTacticalHud: "Карта",
    ragQuick: "Знания",
    zenMode: "Фокус",
    sfxToggle: "🔊 SFX",
    lanCompanion: "📱 Игроки (LAN)",
    themeToggle: "Тема",
    campaignTools: "Кампания",
    undoTurn: "↶ Отменить ход",
    undoShort: "↶ Отменить",
    langToggle: "🌐 Язык",
    tableVision: "👁️ Зрение стола",
    visionTitle: "Зрение Мастера",
    visionEngineNote: "Apple Neural Engine · 0% облако",
    visionActiveLabel: "Зрение активно",
    visionOff: "Зрение выкл",
    visionSnap: "Снимок ↻",
    visionAttention: "Внимание",
    visionCalm: "Спокоен / фокус",
    visionTense: "Напряжение / саспенс",
    visionSurprised: "Шок / удивление",
    visionSmile: "Улыбка / азарт",
    visionTired: "Усталость",
    visionPhone: "Вниз / телефон",
    visionAway: "Отвлёкся",
    visionSpeaking: "Говорит",
    visionInit: "Инициализация локального зрения…",
    testVisionBtn: "👁️ Проверить зрение Мастера",

    // Welcome Screen
    welcomeEyebrow: "ПРИКЛЮЧЕНИЕ НАЧИНАЕТСЯ С ВАС",
    welcomeTitle: "У каждого стола<br>есть своя <em>история.</em>",
    welcomeDesc: "Соберите героев. Возьмите кубики.<br>Остальное начнётся с первых слов.",
    welcomeNew: "Создать кампанию",
    welcomeSeed: "Продолжить историю Теона и Альвари",
    welcomeFoot: "ГОЛОС ПО КНОПКЕ ✦ ФИЗИЧЕСКИЕ КУБИКИ ✦ HYBRID RAG",

    // Table & Story
    yourCampaign: "ВАША КАМПАНИЯ",
    demoMode: "ДЕМО БЕЗ ИИ",
    showSceneArt: "Иллюстрация текущей сцены",
    combatBadge: "⚔️ БОЙ",
    combatRound: "Раунд",
    combatNextTurn: "Ход ➔",
    combatEnd: "✕ Завершить бой",
    storyChronicle: "ХРОНИКА ПРИКЛЮЧЕНИЯ",
    eventsCount: "СОБЫТИЙ",
    rollAwaiting: "МАСТЕР ОЖИДАЕТ БРОСОК",
    rawDieLabel: "Число на грани d20",
    secondDieLabel: "Второй физический d20",
    confirmRoll: "Подтвердить бросок ↗",
    rollNote: "Бонус добавится автоматически. Тип броска и преимущество показаны выше. Называйте числа с граней без бонуса.",
    startHintTitle: "За столом пока тихо",
    startHintDesc: "Представьте героя и попросите мастера начать сцену.",
    startHintBtn: "«Опиши, где мы находимся» ↗",
    reactionEyebrow: "✋ СЦЕНА НА ПАУЗЕ · МОЖНО ВМЕШАТЬСЯ",
    reactNow: "Вмешаться",
    passReaction: "Никто не вмешивается — продолжить →",
    resumeReaction: "▶ Возобновить отсчёт",

    // Tactical HUD / Map Window
    stageChronicle: "История",
    stageSplit: "Стол 50/50",
    stageBoard: "Карта",
    stageGraph: "Связи",
    stagePopout: "↗ Окно",
    hudMapTab: "🗺️ Карта",
    hudDiaryTab: "📜 Дневник мира",
    hudInventoryTab: "🎒 Снаряжение",
    mapFitBtn: "⛶ Вписать",
    mapZoom100: "🔍 100%",
    hudCombatBtn: "⚔️ Бой",
    hudFogBtn: "🌫️ Туман",
    hudRandomGenBtn: "🎲 Генератор",
    hudWideBtn: "⤢ Широкий",
    hudDockBtn: "◧ Встроить",
    hudUndockBtn: "❐ Окно",
    hudCloseBtn: "✕",
    mapWindowTitle: "🗺️ Тактическая карта",
    mapWindowMinibar: "🗺️ Карта развернуть ↗",

    // Party Roster
    partyHeading: "ОТРЯД ЗА СТОЛОМ",
    partyInventoryBtn: "▣ Общий инвентарь и казна",
    partyHintSelect: "Выберите героя перед репликой. Назовите его имя вслух, если говорите голосом.",
    partyHintRolls: "Проверки и спасброски считает приложение.",
    partyCompact: "Компактно",

    // Composer & Microphone
    micLabel: "Микрофон",
    micPtt: "По кнопке / пробелу",
    micContinuous: "Постоянное прослушивание",
    focusVoice: "К голосу ↗",
    statusIdle: "Мастер слушает по кнопке",
    statusBusy: "Мастер обдумывает ваш ход…",
    stopVoice: "✋ Перебить",
    whisperBtn: "Шёпот",
    autoVoice: "Озвучивать",
    visionOn: "Зрение",
    liveMicBtn: "🎙 Включить микрофон",
    composerPlaceholder: "Что делает ваш герой? Удерживайте Пробел для голоса или ⌘Enter для отправки.",
    composerHint: "Пробел: нажать — перебить, удерживать — говорить. ⌘ / Ctrl + Enter — отправить · v0.10.1",
    spaceKey: "ПРОБЕЛ",

    // Dialogs & Tools
    campaignHeading: "Кампания",
    newCampaign: "＋ Новая кампания",
    importJson: "↗ Открыть сохранение JSON",
    seedPrompt: "↗ Импортировать Теона и Альвари",
    dangerZone: "Опасная зона",
    deleteCampaignBtn: "🗑 Удалить текущую кампанию безвозвратно",
    settingsTitle: "Модели и голос",
    saveSettings: "Сохранить настройки",
    clearKeys: "Забыть ключи",
    factsHeading: "Факты и обещания",
    dmToolsHeading: "Учёт и подсказки мастера",
    heroSheetTitle: "Лист героя",
    saveSheet: "Сохранить лист",

    // Splitter & Scaling
    splitResizerTooltip: "Перетащите мышью, чтобы изменить ширину колонок",
    uiScaleTooltip: "Масштаб интерфейса",
    tableNote: "Настоящие кубики.<br>Ваши решения.<br>Общая история."
  },
  en: {
    resumeCampaign: "Resume campaign",
    combatAttack: "⚔ Attack", attackTitle: "Physical attack", attackTarget: "Target", attackMode: "Roll mode", attackNormal: "Normal", attackAdvantage: "Advantage", attackDisadvantage: "Disadvantage", attackDie: "d20 result", attackDie2: "Second d20", attackBonus: "Attack bonus", attackDamage: "Total damage", attackLabel: "Attack description (optional)", attackHelp: "Roll physical dice. For a critical hit, include the extra dice in total damage. Apply damage types and resistances manually.", attackClose: "Close", attackApply: "Check and apply",

    // Brand & Header
    brandTitle: "SKAZITEL",
    brandSubtitle: "YOUR AI TABLETOP DM",
    sidebarStories: "YOUR CAMPAIGNS",
    newGame: "＋ New Game",
    modelsAndVoice: "⚙ Models & Voice",
    tableSettings: "View & sound",
    tableAppearance: "Table appearance",
    tableScale: "Scale",
    localApp: "Local App · v0.10.1",
    gameTable: "GAME TABLE",
    newStory: "New Story",
    sessionCostLabel: "Session",
    toggleTacticalHud: "Map",
    ragQuick: "Lore & Rules",
    zenMode: "Focus",
    sfxToggle: "🔊 SFX",
    lanCompanion: "📱 Players (LAN)",
    themeToggle: "Theme",
    campaignTools: "Campaign",
    undoTurn: "↶ Undo Turn",
    undoShort: "↶ Undo",
    langToggle: "🌐 Language",
    tableVision: "👁️ Table Vision",
    visionTitle: "DM Table Vision",
    visionEngineNote: "Apple Neural Engine · On-Device",
    visionActiveLabel: "Vision Active",
    visionOff: "Vision Off",
    visionSnap: "Snap ↻",
    visionAttention: "Attention",
    visionCalm: "Calm / Focused",
    visionTense: "Tense / Suspense",
    visionSurprised: "Shock / Surprised",
    visionSmile: "Smile / Excited",
    visionTired: "Fatigued",
    visionPhone: "Looking Down / Phone",
    visionAway: "Looking Away",
    visionSpeaking: "Speaking",
    visionInit: "Initializing local vision…",
    testVisionBtn: "👁️ Test DM Vision",

    // Welcome Screen
    welcomeEyebrow: "THE ADVENTURE BEGINS WITH YOU",
    welcomeTitle: "Every table has<br>its own <em>story.</em>",
    welcomeDesc: "Gather your heroes. Grab your dice.<br>The rest begins with your first words.",
    welcomeNew: "Create Campaign",
    welcomeSeed: "Continue Theon & Alvari's Story",
    welcomeFoot: "VOICE ON TAP ✦ PHYSICAL DICE ✦ HYBRID RAG",

    // Table & Story
    yourCampaign: "YOUR CAMPAIGN",
    demoMode: "DEMO NO-AI",
    showSceneArt: "Scene illustration",
    combatBadge: "⚔️ COMBAT",
    combatRound: "Round",
    combatNextTurn: "Next ➔",
    combatEnd: "✕ End Combat",
    storyChronicle: "ADVENTURE CHRONICLE",
    eventsCount: "EVENTS",
    rollAwaiting: "DUNGEON MASTER AWAITS A ROLL",
    rawDieLabel: "Natural d20 roll",
    secondDieLabel: "Second physical d20",
    confirmRoll: "Confirm Roll ↗",
    rollNote: "Modifiers apply automatically. Roll type and advantage/disadvantage are shown above. Call the natural face number.",
    startHintTitle: "It is quiet at the table",
    startHintDesc: "Introduce your hero and ask the Dungeon Master to set the opening scene.",
    startHintBtn: "«Describe where we are» ↗",
    reactionEyebrow: "✋ SCENE PAUSED · INTERVENTION WINDOW",
    reactNow: "Intervene",
    passReaction: "Nobody intervenes — continue →",
    resumeReaction: "▶ Resume countdown",

    // Tactical HUD / Map Window
    stageChronicle: "Story",
    stageSplit: "Table 50/50",
    stageBoard: "Board",
    stageGraph: "Graph",
    stagePopout: "↗ Window",
    hudMapTab: "🗺️ Map",
    hudDiaryTab: "📜 World Diary",
    hudInventoryTab: "🎒 Inventory",
    mapFitBtn: "⛶ Fit",
    mapZoom100: "🔍 100%",
    hudCombatBtn: "⚔️ Combat",
    hudFogBtn: "🌫️ Fog",
    hudRandomGenBtn: "🎲 Generator",
    hudWideBtn: "⤢ Wide",
    hudDockBtn: "◧ Dock",
    hudUndockBtn: "❐ Pop out",
    hudCloseBtn: "✕",
    mapWindowTitle: "🗺️ Tactical Map",
    mapWindowMinibar: "🗺️ Map restore ↗",

    // Party Roster
    partyHeading: "PARTY AT THE TABLE",
    partyInventoryBtn: "▣ Party Inventory & Treasury",
    partyHintSelect: "Select your active hero before speaking or call their name out loud.",
    partyHintRolls: "Checks and saves are computed by the app.",
    partyCompact: "Compact",

    // Composer & Microphone
    micLabel: "Microphone",
    micPtt: "Push-to-talk / Space",
    micContinuous: "Continuous listening",
    focusVoice: "To voice ↗",
    statusIdle: "DM is listening on tap",
    statusBusy: "DM is pondering your move…",
    stopVoice: "✋ Interrupt",
    whisperBtn: "Whisper",
    autoVoice: "Voice Narration",
    visionOn: "Vision",
    liveMicBtn: "🎙 Enable Mic",
    composerPlaceholder: "What does your hero do? Hold Space to speak or ⌘Enter to send.",
    composerHint: "Space: tap to interrupt, hold to speak. ⌘ / Ctrl + Enter — send · v0.10.1",
    spaceKey: "SPACE",

    // Dialogs & Tools
    campaignHeading: "Campaign",
    newCampaign: "＋ New Campaign",
    importJson: "↗ Open JSON Save",
    seedPrompt: "↗ Import Theon & Alvari",
    dangerZone: "Danger Zone",
    deleteCampaignBtn: "🗑 Delete Current Campaign Permanently",
    settingsTitle: "Models & Voice",
    saveSettings: "Save Settings",
    clearKeys: "Forget Keys",
    factsHeading: "Facts & Promises",
    dmToolsHeading: "DM Tracking & Hints",
    heroSheetTitle: "Hero Sheet",
    saveSheet: "Save Sheet",

    // Splitter & Scaling
    splitResizerTooltip: "Drag to adjust column widths",
    uiScaleTooltip: "UI & Font Scale",
    tableNote: "Real physical dice.<br>Your decisions.<br>A shared story."
  }
};

let currentLang = 'en';

export function getLanguage(){
  return currentLang;
}

export function setLanguage(lang){
  currentLang = (lang === 'ru' ? 'ru' : 'en');
  document.documentElement.setAttribute('lang', currentLang);
  localStorage.setItem('skazitel-lang', currentLang);
  applyTranslations();
  return currentLang;
}

export function t(key){
  return translations[currentLang]?.[key] || translations['en']?.[key] || translations['ru']?.[key] || key;
}

export function initLanguage(){
  const saved = localStorage.getItem('skazitel-lang');
  setLanguage(saved || 'en');
}

export function applyTranslations(){
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    const text = t(key);
    if(el.tagName === 'INPUT' || el.tagName === 'TEXTAREA'){
      if(el.hasAttribute('placeholder')) el.placeholder = text;
    } else {
      const idChildren = el.querySelectorAll('[id]');
      if(idChildren.length > 0){
        const textNode = Array.from(el.childNodes).find(n => n.nodeType === 3);
        if(textNode) textNode.textContent = text + ' ';
      } else {
        el.innerHTML = text;
      }
    }
  });

  document.querySelectorAll('[data-i18n-title]').forEach(el => {
    const key = el.getAttribute('data-i18n-title');
    el.title = t(key);
  });

  const langLabel = document.getElementById('currentLangLabel');
  if(langLabel) langLabel.textContent = currentLang.toUpperCase();
}
