    // ============================================================
    // STYLES — часть planner-arena.js (v11.7.2.1)
    // ============================================================
    STYLES_PARTS.push(`        /* ============================================================
           11.6.5c: СПОСОБНОСТИ АРЕНЫ (modules/hero-planner.js)
           Вкладка «⚔️ Арена»: шапка с жетонами навыков, ветки класса,
           два слота (способность 3-го хода / ульта 5-го хода) и
           локальная симуляция прокачки.
           ============================================================ */
        /* Вкладка арены скроллится сама: контента много (ветки + два слота).
           display задаём только .active, иначе перебьём
           .tab-content { display: none } и вкладка не будет скрываться. */
        #tab-hero-arena.active {
            display: flex !important;
            flex-direction: column !important;
            flex: 1 1 auto !important;
            min-height: 0 !important;
            overflow-y: auto !important;
            overflow-x: hidden !important;
        }
        /* ── Шапка: баланс жетонов + недельный прогресс ── */
        .hp-token-badge {
            display: inline-flex; align-items: center; gap: 8px;
            background: rgba(202, 165, 92, 0.12); border: 1px solid rgba(202, 165, 92, 0.45);
            border-radius: 999px; padding: 4px 14px; color: #d8c9a8; font-size: 12px; white-space: nowrap;
        }
        .hp-token-badge b { color: #ffcf6a; font-size: 18px; font-variant-numeric: tabular-nums; }
        .hp-week-bar {
            display: block; height: 8px; border-radius: 999px; overflow: hidden;
            background: #2a2030; border: 1px solid #44374a;
        }
        .hp-week-bar > i {
            display: block; height: 100%; border-radius: 999px;
            background: linear-gradient(90deg, #caa55c, #ffcf4a);
            box-shadow: 0 0 8px rgba(255, 207, 74, 0.45);
        }
        /* 11.6.5c.7: селектор класса на вкладке «Арена». */
        .arena-class-tabs { display: flex; gap: 6px; flex-wrap: wrap; }
        .arena-class-btn {
            background: #2a2030; border: 1px solid #44374a; color: #d8c9a8;
            padding: 5px 12px; border-radius: 999px; font: inherit; font-size: 12px;
            font-weight: bold; cursor: pointer; white-space: nowrap;
            transition: background 0.15s, border-color 0.15s, color 0.15s;
        }
        .arena-class-btn:hover:not(:disabled) { background: #352941; border-color: #caa55c; }
        .arena-class-btn.active {
            background: #caa55c; border-color: #caa55c; color: #1d1620;
            box-shadow: 0 0 8px rgba(202, 165, 92, 0.35);
        }
        .arena-class-btn:disabled { opacity: 0.45; cursor: not-allowed; }
        /* ── Ветки класса ── */
        .hp-branch-ic { flex: none; font-size: 22px; line-height: 1; }
        .hp-branch-lines { display: flex; flex-direction: column; gap: 3px; flex: 1; min-width: 0; }
        .hp-branch-line {
            display: flex; align-items: baseline; gap: 6px; font-size: 12px; color: #d8c9a8;
            white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .hp-branch-line small {
            flex: none; font-size: 10px; color: #7f7389; text-transform: uppercase; letter-spacing: 0.4px;
        }
        .hp-branch-line i { flex: none; font-style: normal; font-size: 11px; color: #8ff2a0; }
        .hp-branch-active {
            flex: none; font-style: normal; font-size: 10px; font-weight: bold;
            color: #1d1620; background: #caa55c; border-radius: 999px; padding: 2px 8px;
        }
        /* ── Два слота: способность (ab) и ульта (ult) ── */
        /* stretch + height:100% + flex:1 у строк выравнивают карточки по
           высоте: подвал «Вложено X из Y» прижимается к низу обеих. */
        .hp-slot-text { margin: 0; font-size: 11px; color: #9c8fa8; line-height: 1.45; }
        /* 11.6.5c.4: бонусы способности (s.lines из /api/abtokens) — чипы
           под описанием: «Урон: 140%», «Кровотечение: 25%» и т.п. */
        .hp-ab-bonuses { display: flex; flex-wrap: wrap; gap: 6px; }
        .hp-ab-bonus {
            font-size: 11px; line-height: 1.4; color: #9fdcff;
            background: rgba(122, 209, 255, 0.10); border: 1px solid rgba(122, 209, 255, 0.35);
            border-radius: 999px; padding: 1px 8px; font-variant-numeric: tabular-nums;
        }
        .hp-ab-rows { display: flex; flex-direction: column; gap: 6px; flex: 1; }
        /* Строка категории: название · пипсы · значение · «+» · описание.
           Описание — во всю ширину второй строкой (grid-column: 1 / -1). */
        .hp-ab-row {
            display: grid; grid-template-columns: 92px 1fr auto auto auto; align-items: center; gap: 6px 8px;
            padding: 5px 8px; border-radius: 6px;
            background: #241c2b; border: 1px solid #33283d;
        }
        .hp-ab-name { font-size: 12px; font-weight: bold; color: #e8dfd0; }
        .hp-ab-pips { display: flex; gap: 3px; flex-wrap: wrap; }
        .hp-ab-pips i {
            width: 9px; height: 9px; border-radius: 50%;
            background: #3a2f44; border: 1px solid #4a3b55;
        }
        /* 11.6.5c.8: пипсы — золотые уровни плана, синие купленные в игре. */
        .hp-ab-pips i.on { background: #caa55c; border-color: #ffcf4a; box-shadow: 0 0 6px rgba(255, 207, 74, 0.55); }
        .hp-ab-pips i.sim { background: #4aa3ff; border-color: #7ad1ff; box-shadow: 0 0 6px rgba(74, 163, 255, 0.55); }
        .hp-ab-val { font-size: 11px; color: #9c8fa8; white-space: nowrap; font-variant-numeric: tabular-nums; }
        .hp-ab-val b { color: #ffcf6a; font-size: 12px; }
        .hp-ab-btn {
            width: 26px; height: 26px; padding: 0; line-height: 1;
            border-radius: 6px; border: 1px solid #caa55c;
            background: rgba(202, 165, 92, 0.16); color: #ffcf6a;
            font-weight: bold; font-size: 15px; cursor: pointer;
            transition: background 0.15s, transform 0.1s, opacity 0.15s;
        }
        .hp-ab-btn:hover:not(:disabled) { background: rgba(202, 165, 92, 0.34); }
        .hp-ab-btn:active:not(:disabled) { transform: scale(0.94); }
        .hp-ab-btn:disabled {
            opacity: 0.35; cursor: not-allowed;
            border-color: #4a3d55; color: #8b7f96; background: rgba(255, 255, 255, 0.04);
        }
        /* 11.6.5c.2: «−» — нейтральная кнопка отката шага плана. */
        .hp-ab-btn.minus { border-color: #6b5570; background: rgba(255, 255, 255, 0.05); color: #d8c9a8; }
        .hp-ab-btn.minus:hover:not(:disabled) { background: rgba(255, 255, 255, 0.14); }
        .hp-ab-desc { grid-column: 1 / -1; font-size: 10px; color: #7f7389; line-height: 1.4; }
        /* ── Панель действий ── */
        /* 11.6.5c.2: сводка плана — кошелёк, стоимость плана, дефицит.
           Дефицит ничего не блокирует: это подсказка «сколько фармить». */
        .arena-plan-summary {
            display: flex; align-items: center; gap: 14px; flex-wrap: wrap;
            background: #1e1724; border: 1px solid #3d2f44; border-radius: 8px;
            padding: 8px 14px; font-size: 12px; color: #d8c9a8;
        }
        .arena-plan-summary b { color: #ffcf6a; font-variant-numeric: tabular-nums; }
        .arena-deficit { color: #ffb3a0; font-weight: bold; }
        .arena-deficit b { color: #ff8f7a; }
        .arena-ready { color: #8ff2a0; font-weight: bold; }
        .hp-arena-btn {
            background: #2a2030; border: 1px solid #44374a; color: #d8c9a8;
            padding: 7px 14px; border-radius: 6px; font-weight: bold; font-size: 13px; cursor: pointer;
            transition: background 0.15s, border-color 0.15s, opacity 0.15s;
        }
        .hp-arena-btn:hover:not(:disabled) { background: #352941; border-color: #caa55c; }
        .hp-arena-btn:disabled { opacity: 0.45; cursor: not-allowed; }
        /* ── Подвал карточки/вкладки ── */
        .hp-card-foot { font-size: 11px; color: #8b7f96; line-height: 1.5; }
        .hp-card-foot b { color: #ffcf6a; font-variant-numeric: tabular-nums; }

        /* Редизайн заточки: Split-view (11.6.5f).
           Слева — таблица уровней, справа — карточка выбранной цели (+N).
           minmax(0, 1fr) у первой колонки обязателен: иначе таблица
           распирает грид-колонку по min-content и правая карточка уезжает
           за край модалки. */
        /* 11.6.5f.1: слева карточка цели (40%), справа таблица уровней (60%).
           flex-basis в сумме даёт >100% из-за gap 12px, поэтому колонки чуть
           поджимаются flex-shrink — пропорция 40:60 сохраняется, а вторая
           колонка не переносится на новую строку. */
        .hp-ench-split {
            display: flex;
            gap: 12px;
            align-items: flex-start;
            min-height: 0;
        }
        .hp-ench-left {
            flex: 1 1 40%; min-width: 280px;
            display: flex; flex-direction: column; gap: 10px;
            background: #1e1724; border: 1px solid #3d2f44; border-radius: 8px;
            padding: 10px 12px;
        }
        /* Таблица уровней: без вертикального скроллбара, чтобы 16 строк помещались в окне. */
        .hp-ench-right {
            flex: 1 1 auto; min-width: 0;
            overflow-x: auto;
            overflow-y: visible;
        }
        /* Узкая модалка/маленькое окно — таблица уезжает под карточку цели. */
        @media (max-width: 980px) {
            .hp-ench-split { flex-direction: column; }
            .hp-ench-left, .hp-ench-right, .hp-ench-rightcol { flex: 1 1 auto; width: 100%; min-width: 0; }
        }
        /* Таблица уровней: компактнее общих правил .custom-modal th/td и без
           псевдоэлемента сортировки «↕» (здесь сортировки нет). Запрещаем
           вертикальное растяжение таблицы и строк (без пустых зазоров). */
        .custom-modal .hp-ench-table {
            height: auto !important;
            align-self: start;
            border-collapse: collapse;
        }
        .hp-ench-table tbody, .hp-ench-table tr {
            height: auto !important;
        }
        .custom-modal .hp-ench-table th, .custom-modal .hp-ench-table td {
            padding: 3px 8px !important;
            line-height: 1.2 !important;
            height: auto !important;
            font-size: 12px;
        }
        .custom-modal .hp-ench-table th { cursor: default; white-space: nowrap; }
        .custom-modal .hp-ench-table th::after { content: ''; }
        /* Строка уровня — кликабельный ВЫБОР уровня просмотра (v11.7.1: все
           строки +0…+15 кликабельны, в том числе пройденные). */
        .hp-ench-table .hp-ench-row { cursor: pointer; transition: background 0.12s; }
        .hp-ench-table .hp-ench-row:hover { background: rgba(202, 165, 92, 0.08); }
        .hp-ench-table .hp-ench-row.passed { cursor: default; opacity: 0.45; }
        .hp-ench-table .hp-ench-row.passed:hover { background: transparent; }
        .hp-ench-table .hp-ench-row.cur { opacity: 1; background: rgba(202, 165, 92, 0.12); }
        .hp-ench-table .hp-ench-row.target { background: rgba(122, 209, 255, 0.12); }
        .hp-ench-table .hp-ench-row.target td:first-child { box-shadow: inset 2px 0 0 #7ad1ff; }
        /* v11.7.1: строка ВЫБРАННОГО уровня просмотра (может быть и ниже
           текущей заточки) — голубая подсветка слева. */
        .hp-ench-table .hp-ench-row.preview { background: rgba(122, 209, 255, 0.1); }
        .hp-ench-table .hp-ench-row.preview td:first-child { box-shadow: inset 2px 0 0 #7ad1ff; }
        /* Колонка «Статы»: значения предмета на уровне этой строки. */
        .custom-modal .hp-ench-table td.hp-ench-stats {
            font-size: 11px; line-height: 1.35; color: #b9adc6;
            min-width: 140px; font-variant-numeric: tabular-nums;
        }
        /* Чипы усилителей (⭐ звезда / 🌐 сфера) в колонке «Усилители». */
        .hp-mats-cell { white-space: nowrap; }
        .hp-mat-chip {
            display: inline-flex; align-items: center; gap: 3px;
            font-size: 12px; line-height: 1; padding: 3px 6px; margin: 0 2px;
            border-radius: 6px; border: 1px solid #4a3b55; background: #241c2b;
            cursor: pointer; user-select: none;
        }
        .hp-mat-chip input { margin: 0; cursor: pointer; accent-color: #caa55c; }
        .hp-mat-chip.star { border-color: rgba(202, 165, 92, 0.5); }
        .hp-mat-chip.sphere { border-color: rgba(122, 209, 255, 0.45); }
        /* В режиме «Идеально» усилители не участвуют в расчёте — чипы-подсказки. */
        .hp-mat-chip.muted { cursor: default; opacity: 0.35; }
        /* v11.7.1: кнопки-переключатели ресурсов ⭐/🌐 в строках уровней
           (заменили браузерные чекбоксы). Активное состояние подсвечивается:
           звезда — золотым, сфера — голубым. */
        .hp-mat-btn {
            display: inline-flex; align-items: center; justify-content: center;
            width: 24px; height: 22px; margin: 0 2px; padding: 0;
            font: inherit; font-size: 12px; line-height: 1;
            border-radius: 6px; border: 1px solid #4a3b55; background: #241c2b;
            cursor: pointer; user-select: none;
            transition: background 0.15s, border-color 0.15s, transform 0.1s;
        }
        .hp-mat-btn:hover { background: #352941; border-color: #6b5a7a; }
        .hp-mat-btn:active { transform: scale(0.94); }
        .hp-mat-btn.star:hover { border-color: rgba(202, 165, 92, 0.7); }
        .hp-mat-btn.sphere:hover { border-color: rgba(122, 209, 255, 0.7); }
        .hp-mat-btn.star.active {
            background: rgba(202, 165, 92, 0.28); border-color: #caa55c;
            box-shadow: 0 0 6px rgba(202, 165, 92, 0.45);
        }
        .hp-mat-btn.sphere.active {
            background: rgba(122, 209, 255, 0.22); border-color: #7ad1ff;
            box-shadow: 0 0 6px rgba(122, 209, 255, 0.4);
        }
        /* ── Шапка карточки: «Просмотр: +N» + пресеты уровней ── */
        .hp-target-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .hp-target-title { font-size: 13px; color: #d8c9a8; }
        .hp-target-title b { color: #ffcf6a; font-size: 19px; font-variant-numeric: tabular-nums; }
        .hp-target-presets { display: flex; gap: 4px; margin-left: auto; }
        .hp-target-preset {
            background: #2a2030; border: 1px solid #44374a; color: #d8c9a8;
            padding: 3px 9px; border-radius: 999px; font: inherit; font-size: 12px;
            font-weight: bold; cursor: pointer;
            transition: background 0.15s, border-color 0.15s, color 0.15s, opacity 0.15s;
        }
        .hp-target-preset:hover:not(:disabled) { background: #352941; border-color: #caa55c; }
        .hp-target-preset.active { background: #caa55c; border-color: #caa55c; color: #1d1620; }
        .hp-target-preset:disabled { opacity: 0.35; cursor: not-allowed; }
        /* v11.7.1: пройденный уровень — приглушён, но КЛИКАБЕЛЕН (можно
           посмотреть статы на уже достигнутой заточке). */
        .hp-target-preset.done { opacity: 0.55; border-style: dashed; }
        .hp-target-preset.done:hover { opacity: 1; }
        /* ── Секции карточки: статы и стоимость ── */
        .hp-target-section {
            display: flex; flex-direction: column; gap: 6px;
            border-top: 1px solid #33283d; padding-top: 8px;
        }
        .hp-target-sub {
            font-size: 11px; text-transform: uppercase; letter-spacing: 0.4px; color: #9c8fa8;
        }
        .hp-stat-grid { display: flex; flex-direction: column; gap: 4px; }
        .hp-stat-row { display: flex; align-items: baseline; gap: 8px; font-size: 12px; color: #d8c9a8; }
        .hp-stat-name {
            flex: 1; min-width: 0; color: #9c8fa8;
            overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        }
        .hp-stat-val { white-space: nowrap; font-variant-numeric: tabular-nums; }
        .hp-stat-val b { color: #ffcf6a; }
        .hp-stat-gain { color: #9c8fa8; font-size: 11px; }
        /* v11.7.1: значение на текущей заточке (когда смотрим другой уровень). */
        .hp-stat-cur { color: #9c8fa8; font-size: 11px; }
        .hp-cost-total { font-size: 20px; font-weight: bold; color: #ffcf6a; font-variant-numeric: tabular-nums; }
        .hp-cost-sub { font-size: 11px; color: #9c8fa8; line-height: 1.45; }
        .hp-cost-row { font-size: 12px; color: #d8c9a8; font-variant-numeric: tabular-nums; }
        .hp-cost-note { font-size: 11px; color: #888; line-height: 1.5; margin-top: 10px; }

        /* ── Компактный верх вкладки «Заточка» (11.6.5f.1) ──
           Было 5 полос подряд (режимы, инпуты ресурсов, цены, штраф
           экипировки, локации) — стало 2:
             1) topbar: режимы | инпуты | цены;
             2) суббар: локации + плитка предметов в один ряд.
           Статус экипировки ушёл в иконку рядом с названием предмета. */
        .hp-ench-topbar {
            display: flex; align-items: center; justify-content: space-between;
            gap: 8px 16px; flex-wrap: wrap;
            background: #1e1724; border: 1px solid #3d2f44; border-radius: 8px;
            padding: 5px 10px;
        }
        .hp-mode-switch {
            display: flex; gap: 3px; flex: none;
            background: #241c2b; border: 1px solid #3d2f44; border-radius: 6px; padding: 3px;
        }
        .hp-ench-topbar .hp-mode-btn { padding: 5px 12px; font-size: 12px; line-height: 1.2; }
        .hp-mat-inputs { display: flex; align-items: center; gap: 12px; flex: 1 1 auto; }
        .hp-mat-inputs label {
            display: flex; align-items: center; gap: 6px;
            color: #ffcf6a; font-weight: bold; font-size: 12px; white-space: nowrap;
        }
        .hp-mat-inputs input {
            width: 44px; background: #111; border: 1px solid #555; color: #fff;
            padding: 2px 4px; border-radius: 4px; text-align: center;
            font-weight: bold; font-size: 12px;
        }
        .hp-mat-prices {
            display: flex; align-items: center; gap: 16px; margin-left: auto;
            font-size: 12px; color: #ccc; flex-wrap: wrap;
        }
        /* Вторая строка: локации слева, плитка предметов справа (скролл по X). */
        .hp-ench-subbar {
            display: flex; align-items: center; gap: 10px;
            border-bottom: 1px solid #44374a; padding-bottom: 6px; min-height: 0;
        }
        .hp-loc-tabs { display: flex; gap: 6px; flex: none; }
        .hp-loc-tabs .hp-loc-btn { padding: 4px 9px; font-size: 12px; line-height: 1.2; border-radius: 4px; }
        /* Плитка предметов: компактные иконки (было min-height:120px на контейнере
           и 32px арт с паддингом 8px — теперь ~44px по высоте). */
        .hp-item-grid {
            display: flex; align-items: center; gap: 6px;
            flex: 1 1 auto; min-width: 0; overflow-x: auto; padding: 2px 0;
        }
        .hp-item-grid .hp-item-card { min-width: 52px; padding: 4px 3px; }
        .hp-item-grid .hp-item-art {
            width: 24px; height: 24px; margin-bottom: 2px;
            display: flex; align-items: center; justify-content: center; overflow: hidden;
        }
        /* SVG-арт игры не имеет собственных размеров — растягиваем по контейнеру,
           как это делает <img> из getItemArtHtml (max-width/max-height:100%). */
        .hp-item-grid .hp-item-art > svg { width: 100%; height: 100%; display: block; }
        /* 11.6.5f.1: статус экипировки — маленькая иконка у названия предмета. */
        .hp-gear-pill {
            display: inline-flex; align-items: center; justify-content: center;
            width: 16px; height: 16px; margin-left: 4px; vertical-align: middle;
            border-radius: 50%; font-size: 11px; line-height: 1; cursor: help;
        }
        .hp-gear-pill.ok { color: #1d1620; background: #8ff2a0; }
        .hp-gear-pill.bad { color: #1d1620; background: #ffb3a0; }
        /* v11.7.1: шапка выбранного предмета — мини-арт + название/статус. */
        .hp-item-head { display: flex; align-items: flex-start; gap: 8px; }
        .hp-item-head-art {
            flex: none; width: 28px; height: 28px;
            display: flex; align-items: center; justify-content: center; overflow: hidden;
        }
        .hp-item-head-art > svg { width: 100%; height: 100%; display: block; }
        .hp-item-head-art > img { max-width: 100%; max-height: 100%; object-fit: contain; display: block; }

        /* ============================================================
           v11.7.0: ПЛАНИРОВЩИК ГЕРОЯ — ОКНО И БОКОВАЯ ПАНЕЛЬ СТАТОВ
           Модалка — min(1520px, 96vw) и не выше 92vh. Вкладки «Билды»
           и «Заточка» занимают 100% ширины. Двухколоночная сетка 1fr 320px
           с панелью характеристик рендерится строго внутри «Примерки».
           !important обязателен: общее правило некомпактных модалок
           задаёт width/height с !important.
           ============================================================ */
        .custom-modal.hp-planner-modal {
            width: min(1520px, 96vw) !important;
            max-height: 92vh !important;
        }
        /* v11.7.0: двухколоночная сетка строго внутри вкладки «Примерка» */
        .hp-fit-layout {
            display: grid;
            grid-template-columns: minmax(0, 1fr) 320px;
            gap: 12px;
            flex: 1 1 auto;
            min-height: 0;
            width: 100%;
        }
        .hp-fit-main {
            display: flex;
            flex-direction: column;
            gap: 10px;
            min-height: 0;
            overflow-y: auto;
            overflow-x: hidden;
        }
        #tab-hero-fit.active {
            display: flex !important;
            flex-direction: column !important;
            flex: 1 1 auto !important;
            min-height: 0 !important;
            max-height: 100% !important;
            overflow: hidden !important;
        }
        /* Узкое окно — панель характеристик уезжает под слоты примерки */
        @media (max-width: 1100px) {
            .hp-fit-layout { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto; overflow-y: auto; }
            .hp-fit-layout > .hp-side { max-height: 40vh; }
        }

        /* Бейдж ТЕСТ на кнопке вкладки и внутри вкладки «Примерка» */
        .hp-test-badge {
            display: inline-block;
            padding: 1px 5px;
            font-size: 10px;
            font-weight: bold;
            letter-spacing: 0.5px;
            line-height: 1.2;
            border-radius: 4px;
            background: rgba(255, 107, 107, 0.2);
            color: #ff6b6b;
            border: 1px solid rgba(255, 107, 107, 0.6);
            vertical-align: middle;
            margin-left: 5px;
            text-transform: uppercase;
        }
        .modal-tab.active .hp-test-badge {
            background: #1d1620;
            color: #ff6b6b;
            border-color: #ff6b6b;
        }
        .hp-fit-head {
            display: flex;
            align-items: center;
            gap: 8px;
            margin-bottom: 2px;
        }
        .hp-fit-title {
            font-size: 14px;
            font-weight: bold;
            color: #ffcf6a;
        }

        /* ── Постоянная панель характеристик ── */
        .hp-side {
            display: flex; flex-direction: column; gap: 2px;
            min-height: 0; overflow-y: auto;
            background: #1e1724; border: 1px solid #3d2f44; border-radius: 8px;
            padding: 10px 12px; font-size: 12px;
        }
        .hp-side-head {
            font-size: 12px; text-transform: uppercase; letter-spacing: 0.4px;
            color: #ffcf6a; font-weight: bold; margin-bottom: 4px;
        }
        .hp-side-cols, .hp-side-row {
            display: grid; grid-template-columns: 1fr auto 46px;
            align-items: baseline; gap: 6px;
        }
        .hp-side-cols {
            font-size: 10px; color: #7f7389; text-transform: uppercase;
            letter-spacing: 0.3px; border-bottom: 1px solid #33283d; padding-bottom: 4px;
        }
        .hp-side-cols span:nth-child(2), .hp-side-cols span:nth-child(3) { text-align: right; }
        .hp-side-row {
            padding: 2px 0; color: #d8c9a8;
            border-bottom: 1px dashed rgba(255, 255, 255, 0.04);
        }
        .hp-side-row.strong { color: #f7eadf; font-weight: bold; }
        .hp-side-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        /* v11.7.1: «ⓘ» у индекса билда — подсказка по наведению. */
        .hp-side-info { color: #b9a7d6; font-size: 10px; cursor: help; }
        .hp-side-vals { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
        .hp-side-vals b { color: #ffcf6a; }
        .hp-side-delta { text-align: right; font-weight: bold; font-variant-numeric: tabular-nums; }
        .hp-side-delta.up { color: #8ff2a0; }
        .hp-side-delta.down { color: #ff9a8a; }
        .hp-side-delta.same { color: #6f6380; }
        .hp-side-sep { border-top: 1px solid #44374a; margin: 5px 0 3px; }
        .hp-side-foot { margin-top: 6px; font-size: 10px; color: #8b7f96; line-height: 1.4; }

        /* ── Вкладка «👗 Примерка» ── */
        .hp-fit-top {
            display: flex; align-items: center; gap: 8px 14px; flex-wrap: wrap;
            background: #1e1724; border: 1px solid #3d2f44; border-radius: 8px;
            padding: 6px 10px;
        }
        .hp-fit-field {
            display: flex; align-items: center; gap: 6px;
            font-size: 12px; color: #d8c9a8; white-space: nowrap;
        }
        .hp-fit-field select, .hp-fit-field input {
            background: #111; border: 1px solid #555; color: #fff;
            padding: 3px 6px; border-radius: 4px; font-weight: bold; font-size: 12px;
        }
        .hp-fit-field input { width: 58px; text-align: center; }
        .hp-fit-chk {
            display: flex; align-items: center; gap: 5px;
            font-size: 12px; color: #d8c9a8; cursor: pointer;
        }
        .hp-fit-rows { display: flex; flex-direction: column; gap: 6px; }
        .hp-fit-row {
            display: grid; grid-template-columns: 132px minmax(0, 1fr) 76px;
            align-items: center; gap: 8px;
            background: #1e1724; border: 1px solid #3d2f44; border-radius: 6px;
            padding: 5px 8px;
        }
        .hp-fit-slot { font-size: 12px; color: #d8c9a8; white-space: nowrap; }
        .hp-fit-row select {
            min-width: 0; width: 100%;
            background: #241c2b; border: 1px solid #44374a; color: #e8dfd0;
            border-radius: 4px; padding: 3px 6px; font-size: 12px;
        }
        .hp-fit-row select:focus { outline: none; border-color: #caa55c; }
        .hp-fit-en { font-variant-numeric: tabular-nums; text-align: center; }

        /* ── Компактная «Заточка»: справка справа снизу ── */
        .hp-cost-min { font-size: 11px; color: #8ff2a0; font-variant-numeric: tabular-nums; }
        .hp-ench-rightcol {
            flex: 1 1 60%; min-width: 0; min-height: 0;
            display: flex; flex-direction: column; gap: 6px;
            align-self: start;
        }
        /* v11.7.0: без вертикального скроллбара — таблица +0…+15 и справка помещаются целиком */
        .hp-ench-rightcol > .hp-ench-right {
            flex: 0 0 auto;
            max-height: none;
            overflow-x: auto;
            overflow-y: visible;
        }
        .hp-ench-hint {
            flex: none;
            background: #1e1724; border: 1px solid #3d2f44; border-radius: 6px;
            padding: 6px 9px; font-size: 10px; line-height: 1.45; color: #8b7f96;
        }
        .hp-ench-hint code { color: #d8c9a8; }
        .hp-ench-hint-prices {
            display: flex; flex-wrap: wrap; gap: 4px 14px;
            margin-bottom: 3px; font-size: 11px; color: #ccc;
        }

        /* «Арена» (modules/arena.js): бейдж шанса победы, плашка
           согильдейцев и подсветка слотов. Палитра — нативная светлая
           карточка новой арены (reference/LegionFrontSRC/site/arena2.css:
           --gw-sep, --gw-soft, --gw-line, --gw-bt, --ar-win/--ar-lose). */

        /* Бейдж шанса победы — в стиле .av-gain: светлая «пилюля» с рамкой,
           шрифт заголовков арены. */
        .lgu-win-chance {
            display: flex;
            align-items: center;
            border-radius: 999px;
            border: 2px solid var(--gw-sep, rgba(43, 29, 24, .2));
            background: var(--gw-soft, rgba(255, 255, 255, .7));
            font: 800 13px var(--gw-bt, 'Russo One', sans-serif);
            padding: 5px 12px;
            text-align: center;
            justify-content: center;
            cursor: help;
        }
        .lgu-win-chance.high {
            background: #eef8e8;
            border-color: rgba(47, 107, 26, .35);
            color: var(--ar-win, #2f6b1a);
        }
        .lgu-win-chance.mid {
            background: #fff8e2;
            border-color: rgba(176, 118, 12, .35);
            color: #8a5800;
        }
        .lgu-win-chance.low {
            background: #fdeceb;
            border-color: rgba(163, 48, 28, .35);
            color: var(--ar-lose, #a3301c);
        }
        /* .av-panel.av-off — блочная карточка с padding 12px, поэтому бейдж
           встаёт отдельной строкой перед .av-gain без своего отступа. */
        .av-panel.av-off > .lgu-win-chance { margin: 2px 0 0; }

        /* Плашка «Согильдейцы» — нативная «пилюля» .av-chip в зелёной гамме,
           чтобы не спорить с чипом рейтинга. margin-left: auto прижимает пару
           «бейдж + чип» вправо в .av-oh (display:flex;
           justify-content:space-between). Текст компактный (arena.js),
           полный список имён — всегда в title. */
        .lgu-guild-foe-warn {
            background: #e0f2d8;
            color: #1e4a12;
            border: 2px solid var(--gw-line, #2b1d18);
            border-radius: 999px;
            font: 800 12px var(--gw-bt, 'Russo One', sans-serif);
            padding: 3px 9px;
            white-space: nowrap;
            flex-shrink: 0;
            margin-left: auto;
            cursor: help;
        }

        /* Контейнер бейджей окна боя (.av-fwin): встаёт перед .av-fbtns. */
        .lgu-arena-card-badge {
            display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
            margin: 4px 0 8px;
        }
        .lgu-arena-card-badge .lgu-win-chance { margin: 0; }
        .lgu-arena-card-badge .lgu-guild-foe-warn { margin-left: 0; }

        /* Подсветка согильдейца на мини-сцене карточки (.av-mh.av-pN),
           на поле боя (.av-hero.av-foe), в своём отряде на главном экране
           (.av-mine .av-mh), в модалке состава обороны (.av-sqg .av-hero)
           и в legacy-клиенте (.ar-sw-h). Класс ставится только на контейнер:
           textContent, отступы и --fs внутри .av-nm не трогаем — иначе
           сломается нативный подбор размера шрифта ника (nm() в arena2.js). */
        .av-mh.lgu-ally-slot .av-nm,
        .av-sqg .av-hero.lgu-ally-slot .av-nm {
            background: rgba(34, 98, 26, .92) !important;
            box-shadow: 0 0 0 1.5px #86efac;
        }
        .av-mh.lgu-ally-slot .av-nm span,
        .av-sqg .av-hero.lgu-ally-slot .av-nm span { color: #bbf7d0 !important; }
        .av-mh.lgu-ally-slot .av-f, .av-hero.av-foe.lgu-ally-slot .av-f,
        .av-mineScene .av-mh.lgu-ally-slot .av-f,
        .av-sqg .av-hero.lgu-ally-slot .av-f {
            filter: drop-shadow(0 0 5px rgba(74, 222, 128, .9));
        }
        .av-hero.av-foe.lgu-ally-slot .av-nm {
            background: rgba(34, 98, 26, .92) !important;
            box-shadow: 0 0 0 1.5px #86efac;
        }
        /* Legacy-арена: подпись слота .ar-sw-lb в клине своего отряда. */
        .ar-sw-h.lgu-ally-slot .ar-sw-lb {
            background: rgba(34, 98, 26, .92) !important;
            color: #bbf7d0 !important;
            box-shadow: 0 0 0 1.5px #86efac;
            border-radius: 4px;
        }

        /* v11.7: тултип снаряжения соперника (modules/arena.js).
           Появляется по наведению (250 мс) или клику на фигурку бойца на
           мини-сцене карточки (.av-scene .av-mh) и в окне боя (.av-fwin
           .av-hero). Палитра — нативная светлая карточка арены (arena2.css:
           --gw-card/--gw-line/--gw-bt/--gw-mute), поэтому не спорит с игрой. */
        .lgu-arena-gear-tip {
            position: fixed; z-index: 100000; pointer-events: none;
            width: min(300px, 92vw); padding: 9px 11px 10px;
            border: 2px solid var(--gw-line, #2b1d18);
            border-radius: calc(var(--gw-rc, 12px) * .9);
            background: var(--gw-card, #fffaf2);
            color: var(--gw-ink, #2b1d18);
            box-shadow: 0 10px 26px rgba(43, 29, 24, .22);
            font: 12px/1.35 var(--gw-tx, system-ui, sans-serif);
        }
        .lgu-agit-head { display: flex; flex-direction: column; gap: 1px; margin-bottom: 6px; }
        .lgu-agit-head > b {
            font: 700 13.5px var(--gw-bt, 'Russo One', sans-serif);
            color: var(--gw-title, #5a3458);
        }
        .lgu-agit-head > span, .lgu-agit-head > div > span { font-size: 11.5px; color: var(--gw-mute, #6b5148); }
        .lgu-agit-items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 3px; }
        .lgu-agit-items > li {
            display: grid;
            grid-template-columns: 82px minmax(0, 1fr);
            grid-template-areas: 'slot name' 'slot stat';
            column-gap: 7px; align-items: baseline;
            padding: 3px 5px; border-radius: 6px;
            background: var(--gw-soft, rgba(43, 29, 24, .05));
            border-left: 3px solid var(--gw-sep, rgba(43, 29, 24, .2));
        }
        .lgu-agit-items > li.empty { opacity: .62; }
        .lgu-agit-items > li[data-r="uncommon"] { border-left-color: #3f9e46; }
        .lgu-agit-items > li[data-r="rare"] { border-left-color: #3a7fd0; }
        .lgu-agit-items > li[data-r="epic"] { border-left-color: #8a4fd0; }
        .lgu-agit-items > li[data-r="legendary"] { border-left-color: #d9921f; }
        .lgu-agit-slot { grid-area: slot; font-size: 11px; color: var(--gw-mute, #6b5148); white-space: nowrap; }
        .lgu-agit-name {
            grid-area: name; min-width: 0;
            font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        }
        .lgu-agit-name > b { color: #b07b16; }
        .lgu-agit-items > li > small { grid-area: stat; font-size: 10.5px; color: var(--gw-mute, #6b5148); }
        .lgu-agit-abs { display: flex; flex-direction: column; gap: 2px; margin-top: 7px; font-size: 11px; }
        .lgu-agit-abs > span { display: flex; gap: 4px; align-items: baseline; }
        .lgu-agit-abs > span > i { font-style: normal; }
        .lgu-agit-abs > span.off { opacity: .6; }
        .lgu-agit-abs > span > b { color: var(--gw-title, #5a3458); }
        .lgu-agit-abs em { font-style: normal; font-size: 10.5px; opacity: .85; }

`);
