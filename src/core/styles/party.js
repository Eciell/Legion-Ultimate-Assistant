    // ============================================================
    // STYLES — часть party.js (v11.7.2.1)
    // ============================================================
    STYLES_PARTS.push(`        /* ============================================================
           HUD ПАТИ (modules/party.js): карточки HP, журнала и чата (v11.7.0)
           ============================================================ */
        .party-hud-container {
            position: fixed;
            top: 20px;
            right: 20px;
            z-index: 9999;
            display: flex;
            flex-direction: column;
            gap: 8px;
            align-items: stretch;
            width: 276px;
            box-sizing: border-box;
            pointer-events: none;
        }
        .party-panel, .party-log-panel, .party-chat-panel {
            display: none;
            position: relative;
            box-sizing: border-box;
            width: 276px;
            background: rgba(18, 15, 24, 0.94);
            border: 1px solid rgba(202, 165, 92, 0.35);
            border-radius: 10px;
            padding: 8px 10px;
            box-shadow: 0 8px 22px rgba(0, 0, 0, 0.5);
            font: 12px/1.4 system-ui, "Segoe UI", sans-serif;
            color: #e8e8ea;
            pointer-events: none;
        }
        .party-drag-handle {
            pointer-events: auto;
            cursor: grab;
            user-select: none;
            -webkit-user-select: none;
            touch-action: none;
        }
        .party-drag-handle:active, .party-hud-container.party-dragging .party-drag-handle {
            cursor: grabbing;
        }

        /* Карточка HP */
        .party-panel-title {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            font-size: 10px;
            letter-spacing: 0.06em;
            text-transform: uppercase;
            color: #c9b184;
            font-weight: bold;
            margin-bottom: 6px;
        }
        .party-member-row {
            padding: 3px 4px;
            border-radius: 6px;
            margin-bottom: 4px;
            transition: background 0.15s ease;
            border-bottom: 1px dashed rgba(255, 255, 255, 0.06);
        }
        .party-member-row:hover {
            background: rgba(255, 255, 255, 0.04);
        }
        .party-member-row:last-child {
            border-bottom: none;
            margin-bottom: 0;
        }
        .party-member-info {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 8px;
        }
        .party-member-name {
            color: #ffcf6a;
            font-weight: bold;
            font-size: 11.5px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .party-member-hp-val {
            display: flex;
            align-items: center;
            gap: 5px;
            white-space: nowrap;
        }
        .party-hp-num {
            color: #d8c9a8;
            font-size: 11px;
            font-variant-numeric: tabular-nums;
        }
        .party-hp-track {
            height: 5px;
            margin-top: 3px;
            border-radius: 3px;
            background: #251d2c;
            overflow: hidden;
        }
        .party-hp-fill {
            height: 5px;
            border-radius: 3px;
            transition: width 0.25s ease, background 0.2s ease;
        }

        /* Кнопка лечения */
        .party-heal-btn {
            pointer-events: auto;
            flex: none;
            padding: 1px 6px;
            background: #1c2b22;
            border: 1px solid #4ade80;
            color: #4ade80;
            border-radius: 4px;
            font-size: 10.5px;
            line-height: 14px;
            cursor: pointer;
            transition: background 0.15s, color 0.15s, transform 0.1s;
        }
        .party-heal-btn:hover:not(:disabled) {
            background: #4ade80;
            color: #120f18;
            transform: scale(1.05);
        }
        .party-heal-btn.copied {
            background: #ffcf6a !important;
            border-color: #ffcf6a !important;
            color: #120f18 !important;
            font-weight: bold;
        }
        .party-heal-btn:disabled {
            opacity: 0.5;
            cursor: default;
        }

        /* Карточка Журнала */
        .party-log-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            font-size: 10px;
            letter-spacing: 0.06em;
            text-transform: uppercase;
            color: #c9b184;
            font-weight: bold;
        }
        .party-log-body {
            pointer-events: auto;
            max-height: 150px;
            overflow-y: auto;
            margin-top: 6px;
        }
        .party-log-body::-webkit-scrollbar { width: 4px; }
        .party-log-body::-webkit-scrollbar-thumb { background: #44374a; border-radius: 3px; }
        .party-log-body::-webkit-scrollbar-thumb:hover { background: #caa55c; }
        .party-log-toggle {
            pointer-events: auto;
            background: none;
            border: none;
            padding: 0 4px;
            color: #ffcf6a;
            cursor: pointer;
            font-size: 13px;
            font-weight: bold;
            line-height: 1;
        }
        .party-log-toggle:hover { color: #fff; }

        /* Карточка Чата пати */
        .party-chat-panel {
            flex-direction: column;
        }
        .party-chat-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        }
        .party-chat-title {
            display: flex;
            align-items: center;
            gap: 6px;
            font-size: 10px;
            letter-spacing: 0.06em;
            text-transform: uppercase;
            color: #c9b184;
            font-weight: bold;
        }
        .party-chat-badge {
            background: #e03e52;
            color: #fff;
            border-radius: 8px;
            padding: 0 5px;
            font-size: 9px;
            font-weight: bold;
            line-height: 13px;
        }
        .party-chat-toggle {
            pointer-events: auto;
            background: none;
            border: none;
            padding: 0 4px;
            color: #ffcf6a;
            cursor: pointer;
            font-size: 13px;
            font-weight: bold;
            line-height: 1;
        }
        .party-chat-toggle:hover { color: #fff; }
        .party-chat-content {
            display: flex;
            flex-direction: column;
            gap: 6px;
            margin-top: 6px;
        }
        .party-chat-body {
            pointer-events: auto;
            max-height: 140px;
            min-height: 50px;
            overflow-y: auto;
            display: flex;
            flex-direction: column;
            gap: 4px;
            padding-right: 2px;
        }
        .party-chat-body::-webkit-scrollbar { width: 4px; }
        .party-chat-body::-webkit-scrollbar-thumb { background: #44374a; border-radius: 3px; }
        .party-chat-body::-webkit-scrollbar-thumb:hover { background: #caa55c; }
        .party-chat-empty {
            color: #777;
            font-style: italic;
            font-size: 11px;
            text-align: center;
            padding: 10px 0;
        }
        .party-chat-msg {
            font-size: 11px;
            line-height: 1.35;
            word-break: break-word;
        }
        .party-chat-time {
            color: #7f7389;
            font-size: 9.5px;
            margin-right: 4px;
            font-variant-numeric: tabular-nums;
        }
        .party-chat-nick {
            color: #ffcf6a;
            font-weight: bold;
            margin-right: 4px;
        }
        .party-chat-nick.party-chat-self {
            color: #8ff2a0;
        }
        .party-chat-text {
            color: #ece5f0;
        }
        .party-chat-form {
            display: flex;
            align-items: center;
            gap: 4px;
            pointer-events: auto;
            margin-top: 2px;
        }
        .party-chat-input {
            flex: 1 1 auto;
            min-width: 0;
            background: #120d17;
            border: 1px solid #3d2f44;
            border-radius: 5px;
            padding: 4px 7px;
            font-size: 11px;
            color: #fff;
            outline: none;
            box-sizing: border-box;
        }
        .party-chat-input:focus {
            border-color: #caa55c;
        }
        .party-chat-send {
            flex: none;
            background: #caa55c;
            border: none;
            color: #120f18;
            border-radius: 5px;
            padding: 4px 8px;
            font-size: 10px;
            font-weight: bold;
            cursor: pointer;
            transition: filter 0.15s;
        }
        .party-chat-send:hover {
            filter: brightness(1.15);
        }
`);
