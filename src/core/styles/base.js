    // ============================================================
    // STYLES — часть base.js (v11.7.2.1)
    // ============================================================
    const STYLES_PARTS = [];
    STYLES_PARTS.push(`
        /* Глобальные переменные игры (нативные цвета дерева навыков, v11.6.1). */
        :root {
            --tb-slate: #25302c; --tb-slate2: #313f39; --tb-slate3: #19211e;
            --tb-wood: #a8754f; --tb-woodD: #6e4a2f;
            --tb-chalk: #f4f1e4; --tb-chalk2: #c9d2c3;
            --tb-ink: #2b1d18; --tb-gold: #ffcf4a;
            --br1: #84d4ff; --br2: #ffa982; --br3: #d6b4ff;
        }
        .${DOM_IDS.customModal}, .custom-modal { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); background: rgba(20, 16, 26, 0.98); border: 2px solid #caa55c; border-radius: 12px; padding: 20px; z-index: 10000; color: #f7eadf; width: 1200px; max-width: 98vw; max-height: 88vh; display: flex; flex-direction: column; box-shadow: 0 10px 40px rgba(0,0,0,0.85); font-family: 'Nunito', sans-serif; backdrop-filter: blur(4px); }
        .${DOM_IDS.customModal}.modal-compact, .custom-modal.modal-compact { width: 450px; max-width: 95vw; max-height: 82vh; padding: 16px; box-sizing: border-box; overflow: hidden; }
        .${DOM_IDS.customModal} h2, .custom-modal h2 { margin-top: 0; color: #ffcf6a; border-bottom: 1px solid #555; padding-bottom: 10px; display: flex; justify-content: space-between; align-items: center; cursor: grab; user-select: none; }
        .${DOM_IDS.customModal} h2:active, .custom-modal h2:active { cursor: grabbing; }
        .${DOM_IDS.customModal} ::-webkit-scrollbar, .custom-modal ::-webkit-scrollbar { width: 6px; height: 6px; }
        .${DOM_IDS.customModal} ::-webkit-scrollbar-track, .custom-modal ::-webkit-scrollbar-track { background: rgba(0,0,0,0.2); border-radius: 4px; }
        .${DOM_IDS.customModal} ::-webkit-scrollbar-thumb, .custom-modal ::-webkit-scrollbar-thumb { background: #44374a; border-radius: 4px; }
        .${DOM_IDS.customModal} ::-webkit-scrollbar-thumb:hover, .custom-modal ::-webkit-scrollbar-thumb:hover { background: #caa55c; }
        .custom-close { background: none; border: none; color: #ff8fa3; font-size: 24px; cursor: pointer; transition: color 0.2s; user-select: none; }
        .custom-close:hover { color: #fff; }
        /* Тумблеры в окне настроек (патч 11.6.2a): кастомный switch вместо
           нативного чекбокса. appearance: none убирает UA-отрисовку, дорожка
           красится фоном, бегунок — псевдоэлементом ::after.
           Включённое состояние — золотое, как кнопки аддона. */
        .lg-toggle { appearance: none; -webkit-appearance: none; width: 36px; height: 20px; flex: none; margin: 0; background: #444; border: none; border-radius: 10px; position: relative; cursor: pointer; outline: none; transition: background 0.2s; }
        .lg-toggle::after { content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; background: #fff; border-radius: 50%; transition: transform 0.2s; }
        .lg-toggle:checked { background: #ffcf6a; }
        .lg-toggle:checked::after { transform: translateX(16px); }
        .lg-toggle:focus-visible { box-shadow: 0 0 0 2px #caa55c; }
        /* ============================================================
           НАСТРОЙКИ АДДОНА (v11.7.2): аккуратные секции вместо «простыни».
           Заголовок модалки зафиксирован сверху (h2 flex:none), тело
           .lg-settings-body — единственный scrollport внутри рамки.
           ============================================================ */
        .custom-modal.modal-compact h2 { flex: none; margin-bottom: 0; }
        .lg-settings-body {
            flex: 1 1 auto;
            min-height: 0;
            overflow-y: auto;
            padding-right: 4px;
            display: flex;
            flex-direction: column;
            gap: 12px;
            margin-top: 10px;
            scrollbar-width: thin;
            scrollbar-color: #44374a transparent;
        }
        .lg-settings-body::-webkit-scrollbar { width: 5px; }
        .lg-settings-body::-webkit-scrollbar-track { background: transparent; }
        .lg-settings-body::-webkit-scrollbar-thumb { background: #44374a; border-radius: 3px; }
        .lg-settings-body::-webkit-scrollbar-thumb:hover { background: #caa55c; }
        .lg-settings-group { display: flex; flex-direction: column; gap: 6px; }
        .lg-settings-group-title {
            font-size: 10.5px;
            font-weight: bold;
            letter-spacing: 0.06em;
            text-transform: uppercase;
            color: #caa55c;
            padding: 0 2px;
        }
        .lg-setting-card {
            display: flex;
            flex-direction: column;
            gap: 4px;
            padding: 8px 10px;
            background: #1e1724;
            border: 1px solid #33293c;
            border-radius: 8px;
        }
        .lg-setting-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 8px;
            font-size: 12px;
            color: #eee;
            min-height: 20px;
        }
        .lg-setting-desc {
            font-size: 10px;
            line-height: 1.35;
            color: #8a8090;
        }
        /* v11.7.3: компактный select и ползунок для настроек мини-виджета
           «Карманный Город» (ориентация и прозрачность). */
        .lg-select {
            background: #16121a;
            border: 1px solid #4a3b55;
            border-radius: 5px;
            color: #ffcf6a;
            font-family: inherit;
            font-size: 11px;
            font-weight: bold;
            padding: 3px 5px;
            cursor: pointer;
        }
        .lg-select:focus { outline: none; border-color: #caa55c; }
        .lg-setting-value {
            font-size: 11px;
            font-weight: bold;
            color: #ffcf6a;
            font-variant-numeric: tabular-nums;
        }
        .lg-range {
            width: 100%;
            height: 16px;
            margin: 0;
            accent-color: #caa55c;
            cursor: pointer;
        }
        /* Рекордер хоткея: обычное состояние — золотая рамка, запись —
           красная пульсация. Кнопка «✕» сбрасывает бинд. */
        .lg-bind-wrap { display: flex; align-items: center; gap: 4px; flex: none; }
        .lg-bind-btn {
            min-width: 116px;
            max-width: 170px;
            padding: 4px 9px;
            background: #16121a;
            border: 1px solid #4a3b55;
            border-radius: 5px;
            color: #ffcf6a;
            font-family: inherit;
            font-size: 11px;
            font-weight: bold;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            cursor: pointer;
            transition: border-color 0.15s, color 0.15s, background 0.15s;
        }
        .lg-bind-btn:hover { border-color: #caa55c; background: #241b2d; }
        .lg-bind-btn.recording {
            border-color: #ff5a7a;
            color: #ff8fa3;
            background: #2a1620;
            animation: lg-bind-pulse 1s ease-in-out infinite;
        }
        @keyframes lg-bind-pulse {
            0%, 100% { box-shadow: 0 0 0 0 rgba(255, 90, 122, 0.35); }
            50% { box-shadow: 0 0 0 4px rgba(255, 90, 122, 0); }
        }
        .lg-bind-clear {
            width: 22px;
            height: 22px;
            flex: none;
            padding: 0;
            background: transparent;
            border: 1px solid #4a3b55;
            border-radius: 5px;
            color: #ff8fa3;
            font-size: 11px;
            line-height: 1;
            cursor: pointer;
            transition: background 0.15s, border-color 0.15s;
        }
        .lg-bind-clear:hover { background: rgba(255, 90, 122, 0.16); border-color: #ff5a7a; }
        /* Хоткеи 8 зданий: компактная 2-колоночная сетка внутри карточки
           настроек. Название слева, кнопка бинда и «✕» справа. */
        .lg-room-binds { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 8px; margin-top: 2px; }
        .lg-room-bind-row { display: flex; align-items: center; justify-content: space-between; gap: 4px; min-width: 0; padding: 4px 6px; background: #16121a; border: 1px solid #302637; border-radius: 6px; }
        .lg-room-bind-name { font-size: 10px; color: #d7cfe0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
        .lg-room-bind-controls { display: flex; align-items: center; gap: 3px; flex: none; }
        .lg-room-bind-btn { min-width: 50px; max-width: 82px; padding: 3px 5px; font-size: 9.5px; }
        .lg-room-bind-clear { width: 18px; height: 18px; font-size: 9px; border-radius: 4px; }
        @media (max-width: 430px) {
            .lg-room-binds { grid-template-columns: 1fr; }
        }
        /* Низкие экраны: отдаём модалке больше высоты, отступы ещё компактнее. */
        @media (max-height: 800px) {
            .custom-modal.modal-compact { max-height: 94vh; padding: 12px; }
            .lg-settings-body { gap: 9px; margin-top: 8px; }
            .lg-setting-card { padding: 6px 9px; }
        }
        /* Пати: компактный крестик в правом верхнем углу заголовка (v11.6.0a). */
        .party-close { border-radius: 5px; transition: color 0.2s, background 0.2s; }
        .party-close:hover { color: #fff; background: rgba(255, 143, 163, 0.14); }
        /* Планировщик билдов: модалка BuildSim.open() в UI не используется
           (HeroPlanner монтирует дерево в #hp-buildsim-container), поэтому
           нерабочие правила для .sim-modal / #buildsim-modal-body удалены
           в v11.6.2a.3. Живые правила скролла — в конце этого файла,
           блок «ПЛАНИРОВЩИК БИЛДОВ — СКРОЛЛ». */
        .modal-tabs { display: flex; gap: 10px; margin-bottom: 15px; border-bottom: 1px solid #444; padding-bottom: 10px; flex-wrap: wrap; }
        .modal-tab { background: #2a2030; border: 1px solid #555; color: #ccc; padding: 8px 16px; border-radius: 6px; cursor: pointer; font-weight: bold; transition: all 0.2s; }
        .modal-tab:hover { background: #3a2c40; color: #fff; }
        .modal-tab.active { background: #caa55c; color: #1d1620; border-color: #caa55c; }
        .tab-content { display: none; flex: 1; overflow: hidden; position: relative; }
        .tab-content.active { display: flex; gap: 20px; }`);
