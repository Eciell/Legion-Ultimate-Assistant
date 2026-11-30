    // ============================================================
    // STYLES — часть pocket-city.js (v11.7.3)
    //
    // v11.7.3: оверлей и стилизация нативных кнопок сборов удалены вместе с
    // поллером. Присоединение к сборам теперь делает компактная кнопка
    // .lgu-ga-join, которую modules/pocket-city.js встраивает прямо в
    // овальную плашку сбора HUD (#gu-hud .gu-ga).
    // Здесь же живут новые стили мини-виджета «Карманный Город»
    // (ориентация 2×4/4×2 и прозрачность); базовая рамка/шапка виджета —
    // в styles/skillmap.js.
    // ============================================================
    STYLES_PARTS.push(`        /* ============================================================
           11.7.3: МИНИ-ВИДЖЕТ «КАРМАННЫЙ ГОРОД» — ОРИЕНТАЦИЯ И ПРОЗРАЧНОСТЬ
           modules/pocket-city.js ставит на .lg-pocket-city-widget:
             data-orient="vertical|horizontal" — раскладка сетки;
             --lg-pc-opacity (0.4–1)          — прозрачность из настроек.
           На :hover / :focus-within прозрачность плавно возвращается к 1,
           чтобы кнопки всегда читались, даже если виджет «притушен».
           ============================================================ */
        .lg-pocket-city-widget {
            opacity: var(--lg-pc-opacity, 1);
            transition: opacity 0.18s ease;
        }
        .lg-pocket-city-widget:hover,
        .lg-pocket-city-widget:focus-within {
            opacity: 1;
        }
        /* Горизонтально: 8 зданий в 4 колонки (4×2). Ширина ограничена
           шириной окна, чтобы виджет не выходил за край экрана. */
        .lg-pocket-city-widget[data-orient="horizontal"] {
            width: min(380px, calc(100vw - 24px));
        }
        .lg-pocket-city-widget[data-orient="horizontal"] .lg-pc-widget-grid {
            grid-template-columns: repeat(4, minmax(0, 1fr));
        }
        /* Кнопка ↔/↕ в шапке — компактнее ⛶/✖, но в том же золотом стиле. */
        .lg-pc-widget-orient {
            font-size: 12px;
            letter-spacing: 0.02em;
        }

        /* ============================================================
           11.7.3: КНОПКА «ПРИСОЕДИНИТЬСЯ» НА ПЛАШКЕ СБОРА (.gu-ga)
           modules/pocket-city.js добавляет в овальную плашку сбора третий
           flex-элемент — span.lgu-ga-join, и класс .lgu-has-join на саму
           плашку. Плашка у игры — <button>, поэтому наша кнопка сделана
           span'ом с role="button" (вложенный <button> — невалидный HTML).
           Расширяем max-width плашки, чтобы строка «ник · элитный «...»»
           не обрезалась, а кнопка помещалась справа. Оформление — в тон
           оранжево-золотой обводке плашки (#e0603a).
           ============================================================ */
        #gu-hud .gu-ga.lgu-has-join {
            max-width: min(440px, calc(100vw - 24px));
            padding-right: 6px;
        }
        #gu-hud .gu-ga .lgu-ga-join {
            flex: 0 0 auto;
            pointer-events: auto;
            cursor: pointer;
            align-self: center;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            height: 32px;
            padding: 0 13px;
            border: 0;
            border-radius: 999px;
            white-space: nowrap;
            font: 700 12px/1 'Golos Text', system-ui, sans-serif;
            text-shadow: none;
            color: #fff;
            background: linear-gradient(180deg, #f07449, #d9532b);
            box-shadow: inset 0 0 0 1px rgba(255, 224, 184, 0.45), 0 2px 6px rgba(0, 0, 0, 0.35);
            transition: filter 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease;
        }
        #gu-hud .gu-ga .lgu-ga-join:hover {
            filter: brightness(1.08);
        }
        #gu-hud .gu-ga .lgu-ga-join:active {
            filter: brightness(0.96);
            transform: scale(0.96);
        }
        #gu-hud .gu-ga .lgu-ga-join:focus-visible {
            outline: 2px solid #ffd9a8;
            outline-offset: 2px;
        }
        #gu-hud .gu-ga .lgu-ga-join[aria-disabled="true"] {
            opacity: 0.6;
            filter: grayscale(0.25);
            cursor: default;
            transform: none;
            box-shadow: inset 0 0 0 1px rgba(255, 224, 184, 0.3);
        }
        @media (max-width: 640px) {
            #gu-hud .gu-ga .lgu-ga-join {
                height: 28px;
                padding: 0 10px;
                font-size: 11px;
            }
        }
    `);
