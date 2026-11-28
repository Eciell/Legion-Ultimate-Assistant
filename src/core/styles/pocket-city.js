    // ============================================================
    // STYLES — часть pocket-city.js (v11.7.2.1)
    // ============================================================
    STYLES_PARTS.push(`        /* ============================================================
           11.7.0: СБОР ГИЛЬДИИ НА ЭЛИТНОГО МОНСТРА (modules/pocket-city.js)
           Плавающее уведомление о чужом открытом сборе (POST /api/citymon/act
           { op: 'elist' }) с кнопкой «Присоединиться» (op: 'ejoin').
           Палитра — как у остальных плашек аддона: тёмная панель, золотая
           рамка, золотая кнопка. Позиция: правый нижний угол.
           ============================================================ */
        /* v11.7.0: нижний ряд круглых кнопок игры («Аддон», «Герой»,
           «Гильдия», «Поход») занимает нижние ~95px экрана,
           поэтому плашку держим выше него: bottom: 108px фиксирует нижний
           край над навигацией, а сама плашка растёт вверх. */
        #lg-citymon-gather {
            position: fixed;
            right: 16px;
            bottom: 108px;
            z-index: 99999 !important;
            display: none;
            pointer-events: none;
        }
        #lg-citymon-gather.on { display: block !important; }
        .lg-cm-gather {
            background: rgba(29, 22, 32, 0.96);
            border: 2px solid #caa55c;
            border-radius: 10px;
            padding: 10px 14px;
            display: flex;
            flex-direction: column;
            gap: 6px;
            align-items: center;
            pointer-events: auto;
            font: bold 14px Arial;
            color: #f7eadf;
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.6);
            min-width: 260px;
            max-width: min(560px, 92vw);
            text-align: center;
        }
        .lg-cm-gather-head { color: #9fe3ff; font-size: 14px; line-height: 1.3; }
        /* Подпись с обратным отсчётом: цифры не «прыгают» (tabular-nums). */
        .lg-cm-gather-sub { color: #b9aec6; font-size: 12px; font-weight: normal; font-variant-numeric: tabular-nums; }
        .lg-cm-gather-row { display: flex; align-items: center; gap: 8px; }
        .lg-cm-gather-join {
            background: #ffcf6a; color: #16121a; border: none; padding: 6px 14px;
            border-radius: 6px; font-weight: bold; font-size: 13px; cursor: pointer;
            transition: transform 0.1s, filter 0.15s;
        }
        .lg-cm-gather-join:hover:not(:disabled) { filter: brightness(1.1); }
        .lg-cm-gather-join:active:not(:disabled) { transform: scale(0.95); }
        .lg-cm-gather-join:disabled { opacity: 0.55; cursor: default; }
        .lg-cm-gather-close {
            background: transparent; border: 1px solid #4a3b55; color: #9c8fa8;
            border-radius: 6px; padding: 5px 10px; font: bold 13px Arial;
            cursor: pointer; transition: color 0.15s, border-color 0.15s;
        }
        .lg-cm-gather-close:hover { color: #ff8fa3; border-color: #ff8fa3; }

        /* Размер M (~82-85% от L) */
        #lg-citymon-gather.lg-cm-size-m .lg-cm-gather {
            padding: 7px 11px;
            gap: 4px;
            border-radius: 8px;
            min-width: 220px;
            max-width: min(460px, 92vw);
        }
        #lg-citymon-gather.lg-cm-size-m .lg-cm-gather-head { font-size: 12.5px; line-height: 1.25; }
        #lg-citymon-gather.lg-cm-size-m .lg-cm-gather-sub { font-size: 11px; }
        #lg-citymon-gather.lg-cm-size-m .lg-cm-gather-row { gap: 6px; }
        #lg-citymon-gather.lg-cm-size-m .lg-cm-gather-join { padding: 4px 11px; font-size: 11.5px; border-radius: 5px; }
        #lg-citymon-gather.lg-cm-size-m .lg-cm-gather-close { padding: 4px 8px; font-size: 11.5px; border-radius: 5px; }

        /* Размер S (~68-72% от L, мини-плашка) */
        #lg-citymon-gather.lg-cm-size-s .lg-cm-gather {
            padding: 5px 8px;
            gap: 3px;
            border-radius: 6px;
            border-width: 1.5px;
            min-width: 180px;
            max-width: min(360px, 92vw);
        }
        #lg-citymon-gather.lg-cm-size-s .lg-cm-gather-head { font-size: 11px; line-height: 1.2; }
        #lg-citymon-gather.lg-cm-size-s .lg-cm-gather-sub { font-size: 10px; line-height: 1.2; }
        #lg-citymon-gather.lg-cm-size-s .lg-cm-gather-row { gap: 4px; }
        #lg-citymon-gather.lg-cm-size-s .lg-cm-gather-join { padding: 3px 8px; font-size: 10.5px; border-radius: 4px; }
        #lg-citymon-gather.lg-cm-size-s .lg-cm-gather-close { padding: 3px 6px; font-size: 10px; border-radius: 4px; }

        /* v11.7.0: базовый отступ фиксируем для всех трёх размеров (S/M/L).
           Модификаторы выше меняют только габариты и шрифт, но позицию не
           переопределяют; дублируем right/bottom явно, чтобы нижний край
           плашки в любом размере оставался строго над кнопками навигации
           (плашка растёт вверх, а не вниз под кнопки). */
        #lg-citymon-gather.lg-cm-size-l { right: 16px; bottom: 108px; }
        #lg-citymon-gather.lg-cm-size-m { right: 16px; bottom: 108px; }
        #lg-citymon-gather.lg-cm-size-s { right: 16px; bottom: 108px; }
`);
