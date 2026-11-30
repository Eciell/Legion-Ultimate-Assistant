    // ============================================================
    // STYLES — часть combat.js (v11.7.2.1)
    // ============================================================
    STYLES_PARTS.push(`        /* ============================================================
           11.7.0: РУЧНАЯ ВСТАВКА В ПОЛЕ КОМАНДЫ ПОХОДА (#qSayIn)
           Игра глушит вставку (noPaste на paste/drop/beforeinput), а слово
           механики босса в походе (.q-nc — canvas) отдаётся с
           user-select: none и pointer-events: none: выделить и скопировать
           его было нельзя. !important перебивает правила site/quest.css
           (специфичность у них такая же, поэтому без !important не выйдет).
           Обработчики вставки дополнительно глушит перехватчик из
           modules/combat-assistant.js (stopImmediatePropagation, БЕЗ
           preventDefault) — нативная вставка браузера остаётся рабочей.
           ============================================================ */
        .q-nc, .q-ncw {
            user-select: text !important;
            -webkit-user-select: text !important;
            pointer-events: auto !important;
        }

        /* ============================================================
           11.6.2b: БОЕВОЙ АССИСТЕНТ (modules/combat-assistant.js)
           Контейнер висит по центру сверху и прозрачен для мыши, чтобы не
           перекрывать нативный UI похода; кликабельны только карточка
           подсказки (pointer-events: auto) — заголовок «Внимание: …» и
           бейдж команды (v11.7.1: кнопка «Вставить» убрана). Баннер сбора
           отряда отсюда убран в 11.7.0. v11.7.3: оверлей гильдейских сборов
           на элитных монстров тоже удалён — присоединение делают нативные
           кнопки игры, аддон их только подсвечивает (styles/pocket-city.js).
           ============================================================ */
        #lg-combat-assistant {
            position: fixed;
            top: 10px;
            left: 50%;
            transform: translateX(-50%);
            z-index: 10000;
            display: flex;
            flex-direction: column;
            gap: 8px;
            pointer-events: none;
        }
        .lg-combat-banner {
            background: #c81e1e; color: #fff; font: 900 24px/1.2 Arial; padding: 12px 24px;
            border: 3px solid #ff5a5a; border-radius: 12px; box-shadow: 0 0 30px rgba(255,50,50,0.8);
            text-transform: uppercase; animation: lgPulse 1s infinite alternate;
        }
        @keyframes lgPulse { from { transform: scale(1); opacity: 0.9; } to { transform: scale(1.05); opacity: 1; } }
        .lg-combat-suggest {
            background: rgba(18,26,22,0.95); border: 2px solid #ffcf6a; color: #fff; padding: 8px 16px;
            border-radius: 8px; display: flex; gap: 12px; align-items: center; pointer-events: auto; font: bold 14px Arial;
            box-shadow: 0 4px 12px rgba(0,0,0,0.5);
        }
        /* v11.6.3: заметка о дебаффе отряда (v.wk) — не блокирует ввод. */
        .lg-combat-note {
            background: rgba(60, 48, 18, 0.95); border: 2px solid #ffcf6a; color: #ffe6a8;
            padding: 8px 14px; border-radius: 8px; font: bold 13px Arial;
            box-shadow: 0 4px 12px rgba(0,0,0,0.5); pointer-events: none;
            max-width: min(560px, 90vw); text-align: center;
        }
        /* v11.7.0: команда — кликабельный бейдж (копирование в буфер). */
        .lg-combat-info { display: flex; flex-direction: column; gap: 4px; align-items: flex-start; }
        /* v11.7.1: заголовок «Внимание: {что происходит}» — главный текст
           уведомления, поэтому чуть крупнее и контрастнее. */
        .lg-combat-hint { font-size: 13px; line-height: 1.3; color: #ffe6a8; max-width: min(520px, 88vw); }
        .lg-combat-cmd {
            background: #241d10; border: 1px dashed #ffcf6a; color: #ffcf6a;
            border-radius: 6px; padding: 4px 10px; font: bold 15px Arial;
            cursor: pointer; transition: background 0.15s, color 0.15s;
        }
        .lg-combat-cmd:hover { background: #ffcf6a; color: #000; }
        .lg-combat-cmd.copied { background: #4cc95a; border-color: #4cc95a; color: #16121a; }`);
