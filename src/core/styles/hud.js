    // ============================================================
    // STYLES — часть hud.js (v11.7.2.1)
    // ============================================================
    STYLES_PARTS.push(`        /* ============================================================
           HUD ПРОФИЛЯ (v11.7.2): 260px, прокручиваемое тело и полосы HP/XP.
           Карточка никогда не вылезает за экран: max-height 82vh, а скролл
           живёт в .player-hud-body, шапка с кнопками остаётся сверху.
           ============================================================ */
        #${DOM_IDS.playerHud}, #legion-player-hud { position: fixed; top: 100px; right: 20px; width: 260px; max-width: 92vw; max-height: 82vh; background: #1d1620; border: 2px solid #caa55c; border-radius: 12px; z-index: 10001; box-shadow: 0 8px 24px rgba(0,0,0,0.85); display: flex; flex-direction: column; overflow: hidden; font-family: 'Nunito', sans-serif; box-sizing: border-box; }
        .player-hud-header { display: flex; justify-content: space-between; align-items: center; gap: 6px; padding: 6px 10px; background: #2a2030; border-bottom: 1px solid #444; cursor: move; user-select: none; touch-action: none; flex: none; }
        .player-hud-title { display: flex; align-items: center; gap: 5px; min-width: 0; font-size: 12px; font-weight: bold; color: #ffcf6a; }
        .player-hud-class-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
        .player-hud-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 108px; }
        .player-hud-guild { color: #cbb6ff; font-size: 10.5px; font-weight: bold; flex: none; }
        .player-hud-level { color: #b9ac9c; font-size: 10px; font-weight: normal; white-space: nowrap; flex: none; }
        .player-hud-actions { display: flex; align-items: center; gap: 5px; flex: none; }
        .player-hud-status { font-size: 9.5px; padding: 1px 6px; border-radius: 4px; background: rgba(255, 90, 122, 0.12); border: 1px solid #ff5a7a; white-space: nowrap; }
        .player-hud-close { background: none; border: none; color: #ff8fa3; font-size: 14px; cursor: pointer; padding: 0 2px; line-height: 1; }
        .player-hud-close:hover { color: #fff; }
        .player-hud-body { padding: 8px 10px 10px; display: flex; flex-direction: column; gap: 6px; font-size: 12px; overflow-y: auto; min-height: 0; scrollbar-width: thin; scrollbar-color: #44374a transparent; }
        .player-hud-body::-webkit-scrollbar { width: 5px; }
        .player-hud-body::-webkit-scrollbar-thumb { background: #44374a; border-radius: 3px; }
        .player-hud-body::-webkit-scrollbar-thumb:hover { background: #caa55c; }
        .player-hud-classline { display: flex; align-items: center; }
        .player-hud-class-badge { font-size: 10.5px; font-weight: bold; padding: 1px 7px; border: 1px solid currentColor; border-radius: 999px; background: rgba(255,255,255,0.04); }
        .player-hud-bar-block { display: flex; flex-direction: column; gap: 3px; }
        .player-hud-bar-head { display: flex; justify-content: space-between; align-items: baseline; font-size: 11px; color: #cfc4b8; gap: 6px; }
        .player-hud-bar-head b { color: #ffcf6a; font-size: 10px; }
        .player-hud-bar-track { height: 9px; background: #111; border: 1px solid #333; border-radius: 5px; overflow: hidden; }
        .player-hud-bar-fill { height: 100%; border-radius: 4px; transition: width 0.3s ease, background 0.3s ease; }
        .player-hud-bar-note { font-size: 9.5px; color: #8a8090; line-height: 1.2; }
        .player-hud-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 11.5px; }
        .player-hud-row-label { color: #aaa; white-space: nowrap; }
        .player-hud-row > span:last-child { font-weight: bold; text-align: right; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
        .player-hud-debt > span:last-child { color: #ff5a7a; }
        .player-hud-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; background: #16121a; border: 1px solid #2b2233; padding: 6px; border-radius: 6px; }
        .player-hud-stat { display: flex; justify-content: space-between; align-items: baseline; gap: 4px; font-size: 10.5px; white-space: nowrap; }
        .player-hud-stat b { font-size: 11.5px; color: #fff; font-variant-numeric: tabular-nums; }
        .player-hud-pills { display: flex; flex-wrap: wrap; gap: 4px; }
        .player-hud-pill { display: inline-flex; align-items: center; gap: 3px; padding: 2px 6px; background: rgba(159, 208, 255, 0.08); border: 1px solid #3a4a5c; border-radius: 999px; color: #b9c9d8; font-size: 9.5px; white-space: nowrap; }
        .player-hud-pill b { color: #e6f1ff; font-size: 10px; }
        .player-hud-pill-ico { font-size: 9px; }
        .player-hud-buffs { display: flex; gap: 4px; flex-wrap: wrap; }
        .player-hud-buff { background: rgba(202,165,92,0.2); border: 1px solid #caa55c; color: #ffcf6a; font-size: 10px; padding: 2px 6px; border-radius: 4px; }
        .player-hud-quick { display: flex; gap: 4px; margin-top: 2px; }
        .player-hud-quick-btn { flex: 1 1 0; min-width: 0; padding: 5px 2px; background: #241b2d; border: 1px solid #caa55c; border-radius: 6px; color: #ffcf6a; font-family: inherit; font-size: 9.5px; line-height: 1.15; font-weight: bold; letter-spacing: -0.1px; text-align: center; white-space: nowrap; overflow: visible; text-overflow: clip; cursor: pointer; transition: background 0.15s, color 0.15s; }
        .player-hud-quick-btn:hover { background: #caa55c; color: #1d1620; }
        @media (max-height: 800px) {
            #${DOM_IDS.playerHud}, #legion-player-hud { max-height: 88vh; }
        }
        /* ── Пати (v11.6.0g-2): модалка, HP-панель и журнал ──
           Раньше формы окна «Пати» рисовались инлайном (серые рамки #444) —
           теперь это классы: тёмный фон, золотистые акценты #caa55c/#ffcf6a
           и hover-эффекты как у кнопки «Создать пати». */
        .party-modal h2 { border-bottom-color: #3a3040; }
        .party-muted { font-size: 11px; color: #c9b184; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 6px; }
        .party-input { width: 100%; box-sizing: border-box; background: #16121a; border: 1px solid #4a3c56; color: #f7eadf; padding: 8px 10px; border-radius: 6px; font-size: 13px; outline: none; transition: border-color 0.2s, box-shadow 0.2s; }
        .party-input::placeholder { color: #7d7189; }
        .party-input:focus { border-color: #caa55c; box-shadow: 0 0 0 2px rgba(202, 165, 92, 0.15); }
        .party-input.party-token { font-family: monospace; font-size: 11px; }
        .party-btn { padding: 8px 12px; background: #2a2030; border: 1px solid #caa55c; color: #ffcf6a; border-radius: 6px; cursor: pointer; font-size: 13px; white-space: nowrap; transition: background 0.2s, color 0.2s, border-color 0.2s, box-shadow 0.2s; }
        .party-btn:hover:not(:disabled) { background: #caa55c; color: #1d1620; border-color: #e0bb6b; box-shadow: 0 0 10px rgba(202, 165, 92, 0.35); }
        .party-btn:active:not(:disabled) { transform: translateY(1px); }
        .party-btn:disabled { opacity: 0.55; cursor: default; }
        .party-btn-sm { padding: 4px 8px; border-radius: 5px; font-size: 11px; }
        .party-btn-lg { padding: 8px 12px; font-size: 13px; }
        .party-btn-danger { background: #3a1f28; border-color: #ff5a7a; color: #ff5a7a; }
        .party-btn-danger:hover:not(:disabled) { background: #ff5a7a; border-color: #ff8fa3; color: #1d1620; box-shadow: 0 0 10px rgba(255, 90, 122, 0.35); }
        .party-sep { border-top: 1px solid #3a3040; padding-top: 12px; }
        .party-field { display: flex; gap: 6px; }
        .party-self-nick { color: #ffcf6a; }
        /* Ошибка модалки: пустой блок не занимает места (раньше он всегда
           висел с display:none и текст ошибки был не виден). */
        .party-error { color: #ff8fa3; font-size: 12px; line-height: 1.35; }
        .party-error:empty { display: none; }
`);
