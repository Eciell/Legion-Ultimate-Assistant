    // ============================================================
    // STYLES — часть planner-scroll.js (v11.7.2.1)
    // ============================================================
    STYLES_PARTS.push(`        /* ============================================================
           ПЛАНИРОВЩИК БИЛДОВ — СКРОЛЛ ДЕРЕВА + ГРАНИЦЫ МОДАЛКИ (v11.6.3b)
           v11.6.3a: высота модалки = min(контент, 100vh - 40px).
           v11.6.3b: прокрутка переехала ВНУТРЬ (.sim-main-content) — модалка
           больше не скроллится целиком, поэтому заголовок и сайдбар классов
           всегда остаются на месте, а дерево едет отдельно.
           Чтобы внутренний скролл включился, ограничение высоты должно
           доходить до .sim-main-content: каждое звено цепочки
           модалка -> #tab-hero-build -> #hp-buildsim-container -> .sim-layout
           обязано иметь min-height: 0 (иначе flex-потомок не даст себя сжать).
           ============================================================ */
        /* 1. Модалка: высота по контенту, но не выше окна минус 40px.
           box-sizing: border-box обязателен: padding 20px + рамка 2px должны
           входить в calc(100vh - 40px), иначе окно вылезает за экран на 44px
           и низ обрезается (именно это видел Firefox на 125%).
           v11.6.3b: overflow-y у модалки убран — скроллит .sim-main-content.
           overflow задан ЯВНО как hidden на обе оси: если оставить один
           overflow-x: hidden, CSS до-считает overflow-y как auto и модалка
           снова начнёт скроллиться сама (двойной скролл).
           Компактные окна (.modal-compact: настройки, пати, разведка) не
           растягиваем — иначе их 450px-раскладка ломается. */
        .${DOM_IDS.customModal}:not(.modal-compact), .custom-modal:not(.modal-compact) {
            max-height: calc(100vh - 40px) !important; /* Жёсткий потолок по высоте окна */
            height: auto !important;                   /* Тянется по контенту, а не 96vh */
            overflow: hidden !important;               /* Модалка не скроллится: скролл — внутри */
            display: flex !important;
            flex-direction: column !important;
            box-sizing: border-box !important;
            max-width: 95vw !important;
            width: 1400px !important;    /* Шире, чтобы ветки не сжимались */
        }
        /* 2. Вкладки планировщика и контейнер BuildSim — звенья flex-колонки.
           Главное здесь: flex: 1 1 auto + min-height: 0, чтобы ограничение
           высоты модалки доходило до .sim-layout и .sim-main-content — иначе
           внутренний скролл «не включается» и низ дерева обрезается.
           display/flex-direction задаём ТОЛЬКО активной вкладке (селектор с
           .active): правило по одному #id перебило бы
           .tab-content { display: none } и вкладка «Билды» оставалась бы
           видимой при переключении на «Заточку». */
        #tab-hero-build.active, #tab-hero-ench.active, #hp-buildsim-container {
            display: flex !important;
            flex-direction: column !important;
            flex: 1 1 auto !important;
            min-height: 0 !important;
            height: auto !important;
            /* v11.6.9: было max-height: none — теперь потолок = высота вкладки
               внутри модалки, иначе контент уезжает под нижнюю границу окна. */
            max-height: 100% !important;
            overflow: hidden !important;
        }
        /* v11.6.9: контейнер BuildSim — собственный scrollport. При штатной
           работе скроллит .sim-main-content (там sticky-сайдбар классов), но
           если браузер не сожмёт flex-цепочку, колесо всё равно прокрутит
           вкладку до «Навыков Арены» и сводки статов, а не обрежет низ. */
        #hp-buildsim-container {
            padding-bottom: 10px !important;
            overflow-y: auto !important;
            overflow-x: hidden !important;
        }
        #hp-buildsim-container .tab-content.active {
            overflow: visible !important;
            flex: none !important;
            height: auto !important;
        }
`);
