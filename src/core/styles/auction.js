    // ============================================================
    // STYLES — часть auction.js (v11.7.2.1)
    // ============================================================
    STYLES_PARTS.push(`        #lg-auction-full-scan {
            min-height: 0;
            padding: 5px 12px;
            background: #2a2030;
            border: 1px solid #caa55c;
            border-radius: 6px;
            color: #ffcf6a;
            font-family: inherit;
            font-size: 12px;
            font-weight: bold;
            cursor: pointer;
            white-space: nowrap;
            transition: background 0.2s, opacity 0.2s;
        }
        #lg-auction-full-scan:hover:not(:disabled) { background: #3d2f44; }
        #lg-auction-full-scan:disabled { cursor: not-allowed; opacity: 0.55; }
        .lg-market-median {
            margin-top: 6px;
            padding-top: 6px;
            border-top: 1px solid rgba(255,255,255,0.1);
            color: #ffcf6a;
            font-size: 13px;
            font-weight: bold;
            pointer-events: none;
        }
        .loader { display: flex; justify-content: center; align-items: center; height: 100px; font-size: 16px; color: #caa55c; font-weight: bold; }`);
