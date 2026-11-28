    // ============================================================
    // STYLES — часть guild.js (v11.7.2.1)
    // ============================================================
    STYLES_PARTS.push(`        /* ============================================================
           «СТАТИСТИКА ГИЛЬДИИ» (modules/guild-summary.js)
           Четвёртая вкладка в НАТИВНОМ окне гильдии (.gl-modal ->
           .gl-tabs.gl-tabs1 -> .gl-pane). Палитра — переменные темы
           reference/LegionFrontSRC/site/guilds.css / guilds2.css:
           --gw-card, --gw-sep, --gw-line, --gw-rc, --gw-bt, --gw-title,
           --gw-sel, --gw-acc. Своих цветов не вводим, чтобы сводка
           совпадала с нативной карточкой в любом скине.
           ============================================================ */
        .gl-tabs1 .lgu-gl-tab { display: inline-flex; align-items: center; }
        .gl-tabs1 .lgu-gl-tab > svg.i {
            width: 18px; height: 18px; flex: none; margin-right: 5px;
            display: block;
        }
        /* Нативная панель скрывается только на время показа нашей вкладки;
           селектор повторяет .gl-wide .gl-pane, поэтому !important нужен. */
        .gl-body > .gl-pane.lgu-gl-pane-hidden { display: none !important; }

        .gl-pane.lgu-gl-stats-pane {
            box-sizing: border-box;
            padding: 14px 16px 18px;
            color: var(--gw-ink, #2b1d18);
            font-family: var(--gw-tx, system-ui, sans-serif);
        }

        .lgu-gl-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
            gap: 10px;
            align-items: start;
        }
        .lgu-gl-card {
            min-width: 0;
            padding: 14px 18px;
            border: 2px solid var(--gw-sep, rgba(43, 29, 24, .15));
            border-radius: var(--gw-rc, 12px);
            background: var(--gw-card, #fff);
        }
        .lgu-gl-card-wide { grid-column: 1 / -1; }

        .lgu-gl-h4 {
            display: flex; align-items: center; justify-content: space-between;
            gap: 8px; margin: 0 0 8px; padding-bottom: 6px;
            border-bottom: 2px dashed var(--gw-sep, rgba(43, 29, 24, .15));
            font-family: var(--gw-bt, 'Russo One', system-ui, sans-serif);
            font-weight: var(--gw-btw, 400);
            font-size: 15px;
            letter-spacing: 0.2px;
            color: var(--gw-title, #5a3458);
        }
        .lgu-gl-h4 > span {
            font-family: var(--gw-bt, 'Russo One', system-ui, sans-serif);
            font-weight: var(--gw-btw, 400);
            font-size: 14px;
            color: var(--gw-mute, #6b5148);
            white-space: nowrap;
        }

        /* Строки метрик: подпись слева, значение справа. */
        .lgu-gl-rows { display: flex; flex-direction: column; }
        .lgu-gl-row {
            display: flex; align-items: baseline; justify-content: space-between;
            gap: 10px; padding: 4px 0; font-size: 13.5px;
            border-bottom: 1px dashed var(--gw-sep, rgba(43, 29, 24, .15));
        }
        .lgu-gl-row:last-child { border-bottom: 0; }
        .lgu-gl-row > span { color: var(--gw-mute, #6b5148); font-weight: 600; }
        .lgu-gl-row > b {
            font-family: var(--gw-bt, 'Russo One', system-ui, sans-serif);
            font-weight: var(--gw-btw, 400);
            font-size: 14px;
            white-space: nowrap;
        }
        .lgu-gl-row > b.on { color: var(--gw-sel, #5a3458); }
        .lgu-gl-row > b.warn { color: var(--gw-hot, #b2442c); }

        /* Классы: название, доля и прогресс-бар (заливка --gw-sel). */
        .lgu-gl-classes {
            list-style: none; margin: 0; padding: 0;
            display: flex; flex-direction: column; gap: 7px;
        }
        .lgu-gl-cl-head {
            display: flex; align-items: baseline; justify-content: space-between;
            gap: 8px; font-size: 13px;
        }
        .lgu-gl-cl-head > b {
            font-family: var(--gw-bt, 'Russo One', system-ui, sans-serif);
            font-weight: 600;
            font-size: 13.5px;
            color: var(--gw-title, #5a3458);
        }
        .lgu-gl-cl-head > span {
            font-family: var(--gw-bt, 'Russo One', system-ui, sans-serif);
            font-weight: var(--gw-btw, 400);
            font-size: 14px;
            color: var(--gw-mute, #6b5148);
            white-space: nowrap;
        }
        .lgu-gl-bar {
            height: 10px; margin-top: 3px; overflow: hidden;
            border: 2px solid var(--gw-line, #2b1d18);
            border-radius: 999px;
            background: var(--gw-chip, rgba(43, 29, 24, .12));
        }
        .lgu-gl-bar > i {
            display: block; height: 100%; width: 0; border-radius: 999px;
            background: var(--gw-sel, #5a3458);
            transition: width .25s;
        }

        /* Топ-5 по силе и список неактивных. */
        .lgu-gl-top, .lgu-gl-idle {
            list-style: none; margin: 0; padding: 0;
            display: flex; flex-direction: column; gap: 4px;
        }
        .lgu-gl-toprow, .lgu-gl-idlerow {
            display: flex; align-items: center; gap: 9px;
            padding: 5px 7px;
            border: 2px solid transparent;
            border-radius: calc(var(--gw-rc, 12px) * .6);
            background: var(--gw-soft, rgba(43, 29, 24, .04));
        }
        .lgu-gl-toprow.first {
            border-color: var(--gw-acc, #ffcf4a);
            background: var(--gw-hi, rgba(255, 207, 74, .2));
        }
        .lgu-gl-rank {
            flex: none; display: grid; place-items: center;
            width: 24px; height: 24px; border-radius: 50%;
            background: var(--gw-sel, #5a3458);
            color: var(--gw-on-sel, #fff1d6);
            font-family: var(--gw-bt, 'Russo One', system-ui, sans-serif);
            font-weight: var(--gw-btw, 400);
            font-size: 14px;
        }
        .lgu-gl-toprow.first .lgu-gl-rank {
            background: var(--gw-acc, #ffcf4a);
            color: var(--gw-on-acc, #2b1d18);
        }
        .lgu-gl-who { display: flex; flex-direction: column; min-width: 0; flex: 1 1 auto; }
        .lgu-gl-who > b {
            font-family: var(--gw-bt, 'Russo One', system-ui, sans-serif);
            font-weight: 600;
            font-size: 13.5px;
            overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        }
        .lgu-gl-who > small { font-size: 11.5px; color: var(--gw-mute, #6b5148); }
        .lgu-gl-power {
            flex: none; white-space: nowrap;
            font-family: var(--gw-bt, 'Russo One', system-ui, sans-serif);
            font-weight: var(--gw-btw, 400);
            font-size: 14px;
            color: var(--gw-title, #5a3458);
        }
        .lgu-gl-idledays {
            flex: none; white-space: nowrap;
            font-family: var(--gw-bt, 'Russo One', system-ui, sans-serif);
            font-weight: var(--gw-btw, 400);
            font-size: 14px;
            color: var(--gw-hot, #b2442c);
        }

        .lgu-gl-note { margin: 6px 0 0; font-size: 12.5px; color: var(--gw-mute, #6b5148); }
        .lgu-gl-foot { margin-top: 10px; text-align: right; }

        /* v11.7: кликабельные строки участников (инспектор героя). */
        .lgu-gl-hero-row { cursor: pointer; }
        .lgu-gl-hero-row:hover, .lgu-gl-hero-row:focus-visible {
            border-color: var(--gw-sel, #5a3458);
            background: var(--gw-chip, rgba(43, 29, 24, .12));
            outline: none;
        }
        .lgu-gl-hero-row:focus-visible { box-shadow: 0 0 0 2px var(--gw-acc, #ffcf4a); }
        .lgu-gl-hero-row > .lgu-gl-who > b { text-decoration: underline dotted transparent; }
        .lgu-gl-hero-row:hover > .lgu-gl-who > b { text-decoration-color: currentColor; }

        /* v11.7: оверлей-карточка героя участника (GET /api/guilds/hero).
           Палитра — переменные guilds2.css, чтобы карточка совпадала с
           нативной сводкой в любом скине. */
        .lgu-gl-hero {
            position: fixed; inset: 0; z-index: 9998;
            display: flex; align-items: center; justify-content: center;
            padding: 18px;
            background: rgba(20, 13, 10, .42);
        }
        .lgu-gl-hero-box {
            box-sizing: border-box;
            width: min(420px, 96vw); max-height: min(78vh, 720px); overflow: auto;
            padding: 12px 14px 14px;
            border: 2px solid var(--gw-line, #2b1d18);
            border-radius: calc(var(--gw-rc, 12px) * 1.1);
            background: var(--gw-card, #fffaf2);
            color: var(--gw-ink, #2b1d18);
            box-shadow: 0 16px 40px rgba(20, 13, 10, .38);
            font-family: var(--gw-tx, system-ui, sans-serif);
        }
        .lgu-gl-hero-head { display: flex; align-items: flex-start; gap: 8px; margin-bottom: 8px; }
        .lgu-gl-hero-head > div { display: flex; flex-direction: column; min-width: 0; flex: 1 1 auto; }
        .lgu-gl-hero-head b {
            font: 700 15px var(--gw-bt, 'Russo One', sans-serif);
            color: var(--gw-title, #5a3458);
            overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        }
        .lgu-gl-hero-head span { font-size: 11.5px; color: var(--gw-mute, #6b5148); }
        .lgu-gl-hero-x {
            flex: none; width: 26px; height: 26px; padding: 0;
            border-radius: 8px; cursor: pointer;
            border: 2px solid var(--gw-line, #2b1d18);
            background: var(--gw-soft, rgba(43, 29, 24, .05));
            color: var(--gw-hot, #b2442c);
            font-size: 13px; line-height: 1;
        }
        .lgu-gl-hero-x:hover { background: var(--gw-hi, rgba(255, 207, 74, .2)); }
        .lgu-gl-hero-meta {
            margin-bottom: 6px; font-size: 12px; color: var(--gw-mute, #6b5148);
        }
        .lgu-gl-hero-stats {
            display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
            gap: 4px; margin-bottom: 8px;
        }
        .lgu-gl-hero-stats > span {
            display: flex; flex-direction: column; gap: 1px;
            padding: 4px 6px; border-radius: 7px;
            background: var(--gw-soft, rgba(43, 29, 24, .05));
            border: 1px solid var(--gw-sep, rgba(43, 29, 24, .2));
        }
        .lgu-gl-hero-stats small { font-size: 10.5px; color: var(--gw-mute, #6b5148); }
        .lgu-gl-hero-stats b { font: 700 13px var(--gw-bt, 'Russo One', sans-serif); }
        .lgu-gl-hero-items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 3px; }
        .lgu-gl-hero-items > li {
            display: grid; grid-template-columns: 82px minmax(0, 1fr);
            grid-template-areas: 'slot name' 'slot stat';
            column-gap: 7px; align-items: baseline;
            padding: 4px 6px; border-radius: 7px;
            background: var(--gw-soft, rgba(43, 29, 24, .05));
            border-left: 3px solid var(--gw-sep, rgba(43, 29, 24, .2));
        }
        .lgu-gl-hero-items > li.empty { opacity: .62; }
        .lgu-gl-hero-items > li[data-r="uncommon"] { border-left-color: #3f9e46; }
        .lgu-gl-hero-items > li[data-r="rare"] { border-left-color: #3a7fd0; }
        .lgu-gl-hero-items > li[data-r="epic"] { border-left-color: #8a4fd0; }
        .lgu-gl-hero-items > li[data-r="legendary"] { border-left-color: #d9921f; }
        .lgu-gl-hero-slot { grid-area: slot; font-size: 11px; color: var(--gw-mute, #6b5148); white-space: nowrap; }
        .lgu-gl-hero-name {
            grid-area: name; min-width: 0; font-weight: 600;
            overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        }
        .lgu-gl-hero-name > b { color: #b07b16; }
        .lgu-gl-hero-items > li > small { grid-area: stat; font-size: 10.5px; color: var(--gw-mute, #6b5148); }
        .lgu-gl-hero-abs { display: flex; flex-direction: column; gap: 2px; margin-top: 8px; font-size: 11.5px; }
        .lgu-gl-hero-abs > span { display: flex; gap: 5px; align-items: baseline; }
        .lgu-gl-hero-abs > span > i { font-style: normal; }
        .lgu-gl-hero-abs > span.off { opacity: .6; }
        .lgu-gl-hero-abs > span > b { color: var(--gw-title, #5a3458); }
        .lgu-gl-hero-abs em { font-style: normal; font-size: 10.5px; opacity: .85; }

        @media (max-width: 560px) {
            .lgu-gl-grid { grid-template-columns: minmax(0, 1fr); }
        }
`);
