    // ============================================================
    // STYLES — часть planner.js (v11.7.2.1)
    // ============================================================
    STYLES_PARTS.push(`
        /* Верхняя панель: ровно одна строка 38px (очки / билды / обмен). */
        .sim-top-bar { display: flex; align-items: center; gap: 8px; height: 38px; min-height: 38px; margin-bottom: 10px; padding: 0 8px; background: #1e1724; border: 1px solid #3d2f44; border-radius: 8px; position: relative; z-index: 10; }
        .sim-free-pts { font-size: 12px; color: var(--tb-chalk2, #c9d2c3); white-space: nowrap; }
        .sim-free-pts b { color: var(--tb-gold, #ffcf4a); font-size: 16px; margin: 0 2px; font-variant-numeric: tabular-nums; }
        .sim-bar-sep { width: 1px; height: 20px; background: #3d2f44; flex: none; }
        .sim-top-bar input, .sim-top-bar select, .sim-top-bar button { height: 26px; box-sizing: border-box; border-radius: 6px; font-size: 12px; font-weight: 700; font-family: inherit; }
        .sim-top-bar input, .sim-top-bar select { background: #0f0f15; border: 1px solid #3d2f44; color: #fff; padding: 0 8px; outline: none; min-width: 0; }
        .sim-top-bar input { width: 120px; flex: 0 1 120px; }
        .sim-top-bar select { width: 150px; flex: 0 1 150px; cursor: pointer; }
        .sim-top-bar button { padding: 0 10px; cursor: pointer; white-space: nowrap; flex: none; transition: filter 0.15s, background 0.15s; }
        .sim-top-bar button:hover { filter: brightness(1.15); }
        .sim-save-btn { background: #caa55c; color: #1d1620; border: 1px solid #caa55c; }
        .sim-del-btn { background: transparent; color: #ff5a7a; border: 1px solid #ff5a7a; padding: 0 8px; }
        .sim-share-btn, .sim-import-btn { background: transparent; color: #caa55c; border: 1px solid #caa55c; }
        /* v11.6.5b.1: «⟲ От вложенного» — старт плана от текущих очков героя.
           Цвет нейтральный (не конфликтует с золотом «Поделиться» и красным
           «Сбросить всё»), чтобы в панели 38px кнопки различались. */
        .sim-keep-btn { background: transparent; color: #9fd0ff; border: 1px solid #9fd0ff; }
        .sim-keep-btn:hover { background: rgba(159, 208, 255, 0.14); }
        /* Инлайн-имя билда (патч 11.6.2a): поле и OK встают на место кнопки
           «Сохранить» внутри панели 38px. Селекторы с .sim-top-bar нужны,
           чтобы перебить общие правила панели (height: 26px, width: 120px). */
        .sim-top-bar .sim-save-name { width: 150px; flex: 0 1 150px; height: 28px; font-size: 12px; }
        .sim-top-bar .sim-save-ok { height: 28px; background: #caa55c; color: #1d1620; border: 1px solid #caa55c; }
        .sim-reset-btn { background: rgba(255, 90, 122, 0.1); color: #ff5a7a; border: 1px solid #ff5a7a; margin-left: auto; }
        .sim-reset-btn:hover { background: rgba(255, 90, 122, 0.22); }
        @keyframes simNodePulse { 0% { transform: scale(0.88); opacity: 0.9; } 70%, 100% { transform: scale(1.22); opacity: 0; } }
        /* ============================================================
           ПЛАНИРОВЩИК БИЛДОВ — ВЕРТИКАЛЬНЫЙ САЙДБАР КЛАССОВ (v11.6.3b)
           Горизонтальная строка табов заменена slim-сайдбаром слева
           (Вариант А): освобождает 50–60px по высоте под дерево навыков.
           Раскладка: .sim-layout (flex-строка) -> .sim-sidebar (170px) +
           .sim-main-content (дерево + панель статов, своя прокрутка).
           ============================================================ */
        .sim-layout {
            display: flex !important;
            align-items: stretch;     /* main-content тянется по высоте — иначе не скроллится */
            gap: 12px;
            flex: 1 !important;       /* занимает всю высоту контейнера BuildSim */
            min-height: 0 !important; /* без этого flex-потомок не даст внутренний скролл */
            width: 100%;
        }
        .sim-sidebar {
            display: flex;
            flex-direction: column;
            gap: 6px;
            flex: 0 0 170px;         /* фиксированная ширина: дерево не сжимает сайдбар */
            width: 170px;
            min-width: 0;
            max-height: 100%;
            overflow-y: auto;        /* страховка, если классов станет больше, чем влезает */
            overflow-x: hidden;
            align-self: flex-start;  /* не растягиваем по высоте дерева */
            position: sticky;        /* сайдбар «прилипает»: скроллится только дерево */
            top: 0;
            padding: 2px 6px 2px 0;
            box-sizing: border-box;
        }
        /* Правая часть: дерево + панель статов. Прокрутка живёт ЗДЕСЬ, чтобы
           модалка не скроллилась целиком (v11.6.3b). */
        .sim-main-content {
            flex: 1 1 auto;
            display: flex;
            flex-direction: column;
            min-width: 0;
            min-height: 0;
            overflow-y: auto !important;
            overflow-x: hidden !important;
            padding-right: 2px;
        }
        /* Разделитель «Экипировка | классы» в сайдбаре. */
        .sim-sidebar-sep {
            flex: none;
            height: 1px;
            margin: 2px;
            background: linear-gradient(90deg, transparent, #3d2f44 15%, #3d2f44 85%, transparent);
        }
        /* Кнопка класса в сайдбаре: вертикальный список, цветная полоска слева.
           Цвет класса в --c (инлайн-стиль таба из BuildSim.classColors),
           цвет текста на заливке — в --ct (BuildSim.classTextColors):
           неактивный — тёмная подложка + цветная полоска/текст,
           активный — заливка цветом класса; текст тёмный на светлых цветах
           (Жрец, Паладин, Разбойник) и белый на тёмных (Некромант). */
        .sim-sidebar .modal-tab.sim-tab {
            display: flex;
            align-items: center;
            justify-content: flex-start;
            gap: 8px;
            width: 100%;
            height: 34px;
            min-height: 34px;
            padding: 0 10px;
            box-sizing: border-box;
            border: 1px solid rgba(255, 255, 255, 0.08);
            border-left: 3px solid var(--c, #caa55c);
            border-radius: 6px;
            background: rgba(0, 0, 0, 0.25);
            color: var(--c, #ffcf6a);
            font-size: 13px;
            font-weight: 700;
            font-family: inherit;
            text-align: left;
            white-space: nowrap;
            overflow: hidden;
            cursor: pointer;
            transition: background 0.15s, color 0.15s, border-color 0.15s;
        }
        .sim-sidebar .modal-tab.sim-tab:hover {
            background: rgba(0, 0, 0, 0.45);
            border-color: rgba(255, 255, 255, 0.14);
            border-left-color: var(--c, #caa55c);
            color: var(--c, #ffcf6a);
        }
        .sim-sidebar .modal-tab.sim-tab.active {
            background: var(--c, #caa55c);
            border-color: var(--c, #caa55c);
            border-left-color: var(--c, #caa55c);
            color: var(--ct, #12100e);
        }
        .build-right { width: 250px; flex-shrink: 0; background: #1e1724; padding: 15px; border-radius: 8px; border: 1px solid #3d2f44; height: fit-content; }
        /* Панель статов справа */
        .stats-panel { background: #1e1724; border: 1px solid #3d2f44; border-radius: 8px; padding: 15px; }
        .stats-panel h3 { color: #ffcf6a; margin-top: 0; font-size: 14px; border-bottom: 1px solid #3d2f44; padding-bottom: 10px; }
        .stat-line { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 13px; }
        .stat-line span { color: #aaa; }
        .stat-line b { color: #d8c9a8; }
        .search-bar { width: 100%; padding: 10px; margin-bottom: 15px; background: #111; border: 1px solid #555; color: #fff; border-radius: 6px; font-size: 14px; outline: none; box-sizing: border-box; }
        .table-container { overflow-y: auto; flex: 1; border: 1px solid #333; border-radius: 6px; }
        .${DOM_IDS.customModal} table, .custom-modal table { width: 100%; border-collapse: collapse; font-size: 14px; }
        .${DOM_IDS.customModal} th, .${DOM_IDS.customModal} td, .custom-modal th, .custom-modal td { padding: 8px 12px; text-align: left; border-bottom: 1px solid #333; }
        .${DOM_IDS.customModal} th, .custom-modal th { background: #2a2030; color: #ffcf6a; position: sticky; top: 0; cursor: pointer; user-select: none; z-index: 2; }
        .${DOM_IDS.customModal} th::after, .custom-modal th::after { content: ' ↕'; font-size: 10px; opacity: 0.5; }
        .${DOM_IDS.customModal} th.sort-asc::after, .custom-modal th.sort-asc::after { content: ' ↑'; opacity: 1; }
        .${DOM_IDS.customModal} th.sort-desc::after, .custom-modal th.sort-desc::after { content: ' ↓'; opacity: 1; }
        .stat-up { color: #4cc95a; font-weight: bold; }
        .stat-down { color: #ff5a7a; font-weight: bold; }
        .stat-eq { color: #888; }
        .deal-great { color: #4cc95a; font-weight: bold; text-shadow: 0 0 5px rgba(76, 201, 90, 0.5); }
        .deal-good { color: #8bc34a; font-weight: bold; }
        .deal-bad { color: #ff5a7a; }
        /* 11.6.2c.2: медиана сети в витрине аукциона и строка медианы в
           нативных тултипах предметов (#lg-tip игры и #lgi-tip инвентаря).
           Порог подсветки: цена за штуку ниже медианы на 15% и больше —
           зелёный, выше на 15% и больше — красный. */
        .auction-deal { color: #6fd49a !important; font-weight: bold; }
        .auction-overpriced { color: #ff5a7a !important; }
        .auction-median-col { font-size: 12px; opacity: 0.8; }
        /* 11.6.2c.4: кнопка «📡 Сканировать весь аукцион» в шапке сканера.
           class="btn" — родной класс игры, но у него нет фона/рамки, поэтому
           цвета аддона задаём по id (специфичность выше класса). :disabled —
           кулдаун 5 минут или идущее сканирование. */`);
