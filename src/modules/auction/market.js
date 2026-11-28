    // ============================================================
    // 5. МОДУЛЬ: СКАНЕР АУКЦИОНА
    //
    // v11.6.2c.1: статистика цен на нашем сервере. Каждое открытие витрины
    // даёт снимок цен (цена за штуку, свои лоты отброшены) — пачка уходит в
    // POST /market/scan не чаще раза в 5 минут, а медианы по всем игрокам с
    // аддоном подтягиваются GET /market/medians и кладутся в marketMedians
    // (тултип колонки «Медиана»). Расчёты выгоды по-прежнему локальные.
    //
    // v11.6.2d: медианы отдаются наружу через Auction.getMedian(id) — ими
    // пользуется Планировщик героя (цены звёзд и сфер заточки в калькуляторе).
    // ============================================================
    // v11.7.2.1: декомпозиция — базовый объект. Части дополняют его
    // через Object.assign в файлах того же каталога.
const Auction = {

        cityStockMap: new Map(),

        cityStockLoaded: false,

        cityStockLoading: null,


        // 11.5.5: уровень героя и порог торговли (hero.tml — минимальный
        // уровень, с которого сервер разрешает покупку/обмен у игроков).
        // Пока /api/me не ответил, считаем, что ограничений нет.
        myLevel: 1,

        tradeMinLevel: 0,


        // 11.5.5: пагинация витрины вместо жёсткого среза в 100 строк.
        // currentPage — индекс страницы с нуля, pageSize — строк на страницу.
        currentPage: 0,

        pageSize: 50,


        // 11.5.5: оповещения о выгодных лотах. alertThreshold — минимальная
        // скидка в процентах, при которой показываем тост и играем сигнал.
        alertThreshold: 50,

        // 11.6.2c.3: минимальная «Выгода» (в % от медианы сети, если она есть),
        // при которой лот проходит фильтр «Только выгодные». Раньше порог был
        // жёстко зашит числом 10 в update().
        dealFilterMin: 10,

        // Звук можно выключить чекбоксом «Звук» в фильтрах; выбор живёт в
        // localStorage. Чтение обёрнуто в try: в приватном режиме/при
        // запрете хранилища getItem бросает исключение и ронял бы модуль.
        alertSoundEnabled: Settings.get('auctionSound'),


        // 11.5.5: «Мои лоты» и «Избранное». favorites — Set id ПРЕДМЕТОВ
        // (в processed поле id — это id предмета, id лота живёт в lotId):
        // звезда стоит рядом с названием, история цен и фильтры тоже по
        // предмету. Список хранится в localStorage как JSON-массив.
        showMyLotsOnly: false,

        myNick: '',

        favorites: (() => {
            try {
                const arr = JSON.parse(localStorage.getItem('LEGION_AUC_FAVS') || '[]');
                return new Set(Array.isArray(arr) ? arr : []);
            } catch (e) {
                // Битый JSON или запрещённое хранилище — стартуем с пустого.
                return new Set();
            }
        })(),

        showFavoritesOnly: false,


        // Конфиг аукциона канала из /api/auction (feePct/feeMin/com/maxLots/hours).
        // Нужен справке (showInfo), чтобы не показывать чужие числа.
        cfg: null,


        // 11.6.2c.1: статистика цен на нашем сервере (legion.ctrlfree.host).
        // marketMedians — { id: медиана } из GET /market/medians, только для
        //   отображения (тултип колонки «Медиана»);
        // marketScanBuffer — наблюдения {id, price} (цена за штуку), ещё не
        //   отправленные в POST /market/scan. Копится между открытиями
        //   витрины, поэтому пачка содержит несколько снимков цен.
        marketMedians: {},

        // 11.6.2c.2: справочник предметов из последнего GET /api/auction —
        // нужен строкам тултипов, чтобы узнать название предмета по id.
        lastItemsMap: null,

        marketScanBuffer: [],

        marketScanSentAt: 0,

        marketScanPending: false,

        // Троттлинг отправки (ТЗ 11.6.2c.1: раз в 5 минут) и пределы, которые
        // ждёт сервер (см. MARKET_LIMITS в server/db.js).
        MARKET_SYNC_MS: 5 * 60 * 1000,

        MARKET_MAX_BATCH: 500,

        MARKET_MAX_IDS: 200,

        MARKET_TIMEOUT: 12000,

        MARKET_WAIT_MS: 1200,

        // 11.6.5a: как часто можно перезапрашивать медиану для одного
        // предмета из подсказки. Тултип проверяется на каждую мутацию DOM,
        // поэтому без троттлинга один и тот же id уходил бы в /market/medians
        // по нескольку раз в секунду.
        TIP_MEDIAN_RETRY_MS: 2 * 60 * 1000,

        // 11.6.5a.2: инлайн-стиль строки медианы для HTML-хука. Инлайн, а не
        // класс из styles.js, потому что строка рождается внутри строки
        // разметки игры и должна переживать её перерисовки без наших правок.
        TIP_MEDIAN_LINE_STYLE: 'margin-top:6px;padding-top:4px;border-top:1px dashed rgba(255,255,255,0.2);font-size:12px;color:#ffd700;font-weight:600;display:flex;align-items:center;gap:4px;',


        // 11.6.2c.4: полное сканирование витрины (кнопка «📡 Сканировать весь
        // аукцион»). Отметка о последнем скане живёт в localStorage, чтобы
        // кулдаун переживал перезагрузку страницы; FULL_SCAN_MAX_LOTS —
        // предохранитель «не заваливать сервер»: сервер принимает 500 записей
        // за POST (MARKET_LIMITS.maxLotsPerScan), поэтому снимок уходит пачками.
        FULL_SCAN_KEY: 'lgFullScanAt',

        FULL_SCAN_COOLDOWN_MS: 5 * 60 * 1000,

        FULL_SCAN_MAX_LOTS: 5000,

        FULL_SCAN_MAX_PAGES: 25,

        fullScanPending: false,

        _fullScanTimer: null,


        // 11.7.2.1: хуки генераторов карточек предметов и их таймеры.
        // Каждый хук живёт со своим флагом и ссылкой на нашу обёртку:
        // destroy() снимает только то, что реально поставил этот инстанс
        // (identity-check), и не затирает чужой/новый хук после перезапуска.
        _cardHtmlHooked: false,

        _itemBodyHooked: false,

        _cardTipHooked: false,

        _hookedCardHtml: null,

        _hookedItemBody: null,

        _hookedCardTip: null,

        _origCardHtml: null,

        _origItemBody: null,

        _origCardTip: null,

        _cardHtmlTimer: null,

        _itemBodyTimer: null,

        _tipObserver: null,


        // Базовая ценность (v) по редкости — фолбэк, если сервер не прислал
        // items[id].v (ивентовые и новые предметы). Значения из game-data.js
        // (RARITY_LIST) и применяются напрямую, без множителей по слоту.
        RARITY_BASE_V: {
            common: 200,
            uncommon: 3000,
            rare: 10000,
            epic: 40000,
            legendary: 200000
        },


        init() {
            (document.getElementById(DOM_IDS.btnAuctionScan) || document.getElementById('btn-auction-scan'))?.addEventListener('click', () => this.open());
            // 11.6.2c.2: дописываем «Медиана рынка» в нативные тултипы предметов
            // (экипировка/сумка героя и окно инвентаря).
            this.initItemTips();
        },


        // Загрузка ассортимента и официальных цен магазинов города (/api/city/stock)
        async fetchCityStock() {
            if (this.cityStockLoaded && this.cityStockMap.size > 0) return this.cityStockMap;
            if (this.cityStockLoading) return this.cityStockLoading;

            this.cityStockLoading = (async () => {
                const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
                let timeoutId = null;
                try {
                    // Жёсткий таймаут. Одного AbortController мало: Utils.fetchApi
                    // сначала пробует нативный ctx.api игры, которому signal не
                    // передать, поэтому гоняем запрос с таймером через
                    // Promise.race — Auction.open() не должен висеть навсегда
                    // на «Считаем цены...», если /api/city/stock молчит.
                    const timeout = new Promise((_, reject) => {
                        timeoutId = setTimeout(() => {
                            if (controller) {
                                try { controller.abort(); } catch (err) {}
                            }
                            reject(new Error('timeout 8000ms'));
                        }, 8000);
                    });

                    const res = await Promise.race([
                        Utils.fetchApi('/api/city/stock', null, controller ? controller.signal : undefined),
                        timeout
                    ]);
                    const data = res?.body || res;
                    if (data && (data.ok !== false)) {
                        const m = new Map();
                        const add = (it) => {
                            if (it && it.id && +it.coins > 0) {
                                const p = +it.coins;
                                if (!m.has(it.id) || m.get(it.id) > p) {
                                    m.set(it.id, p);
                                }
                            }
                        };
                        const walk = (v) => {
                            if (Array.isArray(v)) {
                                v.forEach(x => (x && x.id ? add(x) : walk(x)));
                            } else if (v && typeof v === 'object') {
                                Object.values(v).forEach(walk);
                            }
                        };
                        walk(data);
                        this.cityStockMap = m;
                        this.cityStockLoaded = true;
                        dbg('[AUCTION] База цен магазинов NPC успешно загружена:', m.size, 'товаров');
                        return m;
                    }
                } catch (e) {
                    dbg('[AUCTION] Таймаут или ошибка /api/city/stock:', e);
                } finally {
                    if (timeoutId) clearTimeout(timeoutId);
                    this.cityStockLoading = null;
                }
                return this.cityStockMap;
            })();

            return this.cityStockLoading;
        },


        /* ---------------------------------------------------------- */
        /* 11.6.2c.1: сканер цен и медианы нашего сервера              */
        /* ---------------------------------------------------------- */

        /**
         * Адрес и ключ нашего сервера.
         *
         * Хранятся в модуле «Пати» (Party.getBaseUrl / Party.API_KEY), поэтому
         * берём их оттуда, а фолбэки совпадают с DEFAULT_BASE_URL/API_KEY из
         * party.js. Модуль Party объявлен ниже в сборке, но Auction.open()
         * вызывается уже после инициализации всех модулей — TDZ не мешает.
         */
        marketServer() {
            let base = 'https://legion.ctrlfree.host';
            let key = 'LGU-default-secret-key-change-me';
            try {
                if (typeof Party !== 'undefined' && Party) {
                    if (typeof Party.getBaseUrl === 'function') base = Party.getBaseUrl() || base;
                    if (typeof Party.API_KEY === 'string' && Party.API_KEY) key = Party.API_KEY;
                }
            } catch (e) {
                // Нет модуля «Пати» (урезанная сборка) — работаем на фолбэках.
                dbg('[AUCTION] Party недоступен, берём адрес сервера по умолчанию:', e);
            }
            return { base: String(base).replace(/\/+$/, ''), key };
        },


        /**
         * Запрос к /market/* нашего сервера.
         *
         * Только GM_xmlhttpRequest: домен сервера чужой для игры, нативный
         * fetch упёрся бы в CSP `connect-src 'self'` (AGENTS.md §3). Заголовок
         * X-Legion-Key обязателен — без него сервер отвечает 401 ещё до
         * роутинга (Bearer здесь не нужен, статистика общая).
         *
         * @param {string} method
         * @param {string} path    например '/market/scan'
         * @param {object|null} body
         * @returns {Promise<object|null>}
         */
        _marketRequest(method, path, body = null) {
            const { base, key } = this.marketServer();
            return Utils.gmJson(method, base + path, {
                body,
                headers: {
                    'Content-Type': 'application/json',
                    'X-Legion-Key': key
                },
                timeout: this.MARKET_TIMEOUT
            });
        },


        /**
         * Один лот витрины -> наблюдение { id, price } для /market/scan.
         *
         * Вынесено из collectMarketPrices, чтобы полное сканирование
         * (11.6.2c.4) считало цену тем же правилом, но БЕЗ ограничения
         * marketScanBuffer (он не больше пачки сервера — 500 записей).
         *
         * @param {object} lot лот из GET /api/auction
         * @returns {{id: string, price: number}|null} null — лот не годится
         */
        lotObservation(lot) {
            const id = String((lot && lot.i) || '').trim();
            const total = Number(lot && lot.p);
            if (!id || !Number.isFinite(total) || total <= 0) return null;

            // Свои лоты не учитываем: иначе игрок сам себе двигал бы медиану.
            const myNick = String(this.myNick || '').toLowerCase();
            const seller = String((lot && lot.s) || '').toLowerCase();
            if (myNick && seller === myNick) return null;

            const qty = Math.max(1, Number(lot && lot.n) || 1);
            return { id, price: Math.max(1, Math.round(total / qty)) };
        },


        /**
         * Снимок витрины -> наблюдения цен для POST /market/scan.
         *
         * Цена берётся ЗА ШТУКУ (l.p / l.n): в l.p лежит сумма за стопку, а
         * медиана считается по одной единице — ровно так же, как локальная
         * статистика модуля (groups.prices). Свои лоты не учитываем: иначе
         * игрок сам себе двигал бы медиану, выставляя «удобные» цены.
         *
         * @param {Array<object>} lots лоты из GET /api/auction
         * @returns {string[]} id предметов снимка (для GET /market/medians)
         */
        collectMarketPrices(lots) {
            const ids = [];
            const seen = new Set();
            if (!Array.isArray(lots) || !lots.length) return ids;

            for (const lot of lots) {
                const obs = this.lotObservation(lot);
                if (!obs) continue;

                if (!seen.has(obs.id)) {
                    seen.add(obs.id);
                    ids.push(obs.id);
                }
                // Буфер ограничен размером пачки сервера: лишние наблюдения
                // просто не копим (следующее открытие витрины их повторит).
                if (this.marketScanBuffer.length < this.MARKET_MAX_BATCH) {
                    this.marketScanBuffer.push(obs);
                }
            }
            return ids;
        },


        /**
         * Отправка накопленных наблюдений в POST /market/scan.
         *
         * Троттлинг 5 минут (ТЗ 11.6.2c.1): витрину можно открывать сколько
         * угодно раз, а сервер получает не больше одной пачки в окно. Пока
         * запрос в полёте, новый не начинаем — иначе на медленной сети
         * получались бы дубли и лишние 429.
         */
        flushMarketScan() {
            if (this.marketScanPending || !this.marketScanBuffer.length) return;
            const now = Date.now();
            if (now - this.marketScanSentAt < this.MARKET_SYNC_MS) return;

            const lots = this.marketScanBuffer.slice(0, this.MARKET_MAX_BATCH);
            // Буфер очищаем сразу: даже при ошибке повторять эти же цены
            // бессмысленно — следующее открытие витрины принесёт свежие.
            this.marketScanBuffer = [];
            this.marketScanSentAt = now;
            this.marketScanPending = true;

            this._marketRequest('POST', '/market/scan', { lots })
                .then((res) => { dbg('[AUCTION] Цены отправлены на сервер:', res && res.count); })
                .catch((e) => { dbg('[AUCTION] Отправка цен не удалась:', e); })
                .finally(() => { this.marketScanPending = false; });
        },


        /**
         * GET /market/medians?ids=… — медианы по всем игрокам с аддоном.
         *
         * Результат МЕРДЖИМ в this.marketMedians ({ id: цена }). null от сервера
         * («наблюдений за 72 часа / последние 100 цен нет») в объект не попадает: отсутствие ключа
         * и означает «данных нет», тултип в этом случае не рисуется.
         *
         * 11.6.2d: раньше объект ЗАМЕНЯЛСЯ ответом на один запрос. Планировщик
         * героя запрашивает всего два id (звезда/сфера), и такая замена стёрла
         * бы медианы всех лотов витрины — тултипы «Медиана рынка» пропали бы до
         * следующего открытия аукциона. Мердж безопасен и для витрины: цены
         * живут 72 часа на сервере, поэтому старый ключ не «протухает» мгновенно.
         *
         * @param {string[]} ids
         */
        async fetchMarketMedians(ids) {
            const list = [];
            for (const raw of Array.isArray(ids) ? ids : []) {
                const id = String(raw || '').trim();
                if (!id || list.includes(id)) continue;
                list.push(id);
                if (list.length >= this.MARKET_MAX_IDS) break;
            }
            if (!list.length) return;

            // Запятые кодируются вместе со списком: сервер разбирает ids через
            // searchParams.get('ids') и получает исходную строку.
            const res = await this._marketRequest('GET', '/market/medians?ids=' + encodeURIComponent(list.join(',')));
            const medians = res && res.medians;
            if (!medians || typeof medians !== 'object') return;

            const next = { ...this.marketMedians };
            for (const id of list) {
                const price = Math.round(Number(medians[id]));
                if (Number.isFinite(price) && price > 0) next[id] = price;
            }
            this.marketMedians = next;
        },


        /**
         * Синхронизация статистики по снимку витрины (v11.6.2c.1):
         *   1) собираем наблюдения цен и раз в 5 минут шлём пачку на сервер;
         *   2) тянем медианы и кладём их в память модуля.
         *
         * Медианы ждём не дольше MARKET_WAIT_MS: если наш сервер молчит,
         * витрина всё равно откроется и покажет локальную медиану.
         *
         * @param {Array<object>} lots лоты из GET /api/auction
         */
        async syncMarketData(lots) {
            const ids = this.collectMarketPrices(lots);
            this.flushMarketScan();
            if (!ids.length) return;

            const medians = this.fetchMarketMedians(ids).catch((e) => {
                dbg('[AUCTION] Медианы сервера недоступны:', e);
            });
            await Promise.race([
                medians,
                new Promise((resolve) => setTimeout(resolve, this.MARKET_WAIT_MS))
            ]);
        },


        /* ---------------------------------------------------------- */
        /* 11.6.2c.4: полное сканирование витрины                     */
        /* ---------------------------------------------------------- */

        /**
         * Время последнего успешного полного сканирования (мс) или 0.
         * localStorage может быть запрещён (приватный режим) — тогда отметки
         * просто нет и кулдаун не работает: ограничение живёт в браузере.
         */
        getFullScanAt() {
            try {
                const at = Number(localStorage.getItem(this.FULL_SCAN_KEY));
                return Number.isFinite(at) && at > 0 ? at : 0;
            } catch (e) {
                return 0;
            }
        },


        /** Остаток кулдауна в мс (0 — сканировать можно). */
        getFullScanCooldownLeft() {
            const at = this.getFullScanAt();
            if (!at) return 0;
            const left = this.FULL_SCAN_COOLDOWN_MS - (Date.now() - at);
            return left > 0 ? left : 0;
        },


        /** Отметка кулдауна; при запрете хранилища молча пропускаем. */
        markFullScanDone() {
            try { localStorage.setItem(this.FULL_SCAN_KEY, String(Date.now())); }
            catch (e) { dbg('[AUCTION] не удалось сохранить отметку полного скана:', e); }
        },


        /**
         * Текст кнопки: «📡 Сканировать весь аукцион» / «⏳ Ждать N мин» /
         * «⏳ Сканирую...». Минуты округляем вверх, чтобы «Ждать 0 мин» не
         * появлялось за секунду до конца кулдауна.
         */
        fullScanButtonLabel() {
            if (this.fullScanPending) return '⏳ Сканирую...';
            const left = this.getFullScanCooldownLeft();
            if (left > 0) return `⏳ Ждать ${Math.ceil(left / 60000)} мин`;
            return '📡 Сканировать весь аукцион';
        },


        /** Приводит кнопку в шапке сканера к текущему состоянию. */
        refreshFullScanButton() {
            const btn = document.getElementById('lg-auction-full-scan');
            if (!btn) return;
            btn.textContent = this.fullScanButtonLabel();
            btn.disabled = this.fullScanPending || this.getFullScanCooldownLeft() > 0;
        },


        /**
         * Тикер кулдауна: раз в секунду пересчитывает текст кнопки. Запускается
         * при открытии сканера и сам останавливается, когда модалку закрыли
         * (кнопки нет в DOM) или кулдаун вышел — тогда кнопка уже активна.
         */
        startFullScanTick() {
            this.stopFullScanTick();
            if (this.getFullScanCooldownLeft() <= 0) {
                this.refreshFullScanButton();
                return;
            }
            this._fullScanTimer = setInterval(() => {
                if (!document.getElementById('lg-auction-full-scan')) {
                    this.stopFullScanTick();
                    return;
                }
                this.refreshFullScanButton();
                if (this.getFullScanCooldownLeft() <= 0) this.stopFullScanTick();
            }, 1000);
        },


        stopFullScanTick() {
            if (this._fullScanTimer) {
                clearInterval(this._fullScanTimer);
                this._fullScanTimer = null;
            }
        },


        /**
         * Лоты ВСЕГО аукциона одним снимком.
         *
         * Игра запрашивает витрину без пагинации: site/auction.js делает один
         * GET /api/auction и читает D.lots целиком, других страниц в клиенте
         * нет (docs/API.md §12 — в ответе тоже нет page/next). Поэтому основная
         * ветка — один fetch.
         *
         * Защита на будущее: если сервер когда-нибудь начнёт отдавать страницы
         * (pages/next/total > lots.length), добираем их циклом ?page=N, пока
         * приходят новые лоты. Дубли отсекаем по id лота, поэтому эндпоинт,
         * игнорирующий ?page, не зациклит нас: страница без новых лотов — конец.
         *
         * @returns {Promise<Array<object>>} лоты (не больше FULL_SCAN_MAX_LOTS)
         */
        async fetchAllAuctionLots() {
            const first = await Utils.fetchApi('/api/auction');
            if (!first || first.ok === false) {
                throw new Error((first && (first.error || first.message)) || 'аукцион не ответил');
            }

            const firstLots = first.lots || (first.body && first.body.lots) || [];
            const lots = Array.isArray(firstLots) ? firstLots.slice(0, this.FULL_SCAN_MAX_LOTS) : [];
            const seen = new Set(lots.map((l) => String((l && l.id) || '')));

            const body = first.body || {};
            const pages = Number(first.pages || body.pages) || 0;
            const total = Number(first.total || body.total) || 0;
            const hasNext = first.next !== undefined || body.next !== undefined;
            if (!(pages > 1 || total > lots.length || hasNext)) return lots;

            for (let page = 2; page <= this.FULL_SCAN_MAX_PAGES; page++) {
                if (lots.length >= this.FULL_SCAN_MAX_LOTS) break;
                const res = await Utils.fetchApi('/api/auction?page=' + page);
                const list = (res && (res.lots || (res.body && res.body.lots))) || [];
                if (!Array.isArray(list) || !list.length) break;

                let added = 0;
                for (const lot of list) {
                    const key = String((lot && lot.id) || '');
                    if (key && seen.has(key)) continue;
                    if (key) seen.add(key);
                    lots.push(lot);
                    added++;
                    if (lots.length >= this.FULL_SCAN_MAX_LOTS) break;
                }
                if (!added) break;
            }
            return lots;
        },


        /**
         * Наблюдения цен по полному снимку витрины: без ограничения буфера в
         * 500 записей, но не больше FULL_SCAN_MAX_LOTS лотов.
         */
        collectFullScanPrices(lots) {
            const out = [];
            if (!Array.isArray(lots)) return out;
            for (const lot of lots) {
                if (out.length >= this.FULL_SCAN_MAX_LOTS) break;
                const obs = this.lotObservation(lot);
                if (obs) out.push(obs);
            }
            return out;
        },


        /**
         * Отправка наблюдений пачками по MARKET_MAX_BATCH (500 — предел
         * POST /market/scan, MARKET_LIMITS.maxLotsPerScan). Последовательно,
         * а не параллельно: сервер пишет каждую пачку транзакцией, залп из
         * десяти запросов ему не нужен.
         *
         * @param {Array<{id: string, price: number}>} observations
         * @returns {Promise<number>} сколько наблюдений принял сервер
         */
        async sendFullScanLots(observations) {
            let sent = 0;
            for (let i = 0; i < observations.length; i += this.MARKET_MAX_BATCH) {
                const batch = observations.slice(i, i + this.MARKET_MAX_BATCH);
                const res = await this._marketRequest('POST', '/market/scan', { lots: batch });
                const counted = Number(res && res.count);
                sent += Number.isFinite(counted) ? counted : batch.length;
            }
            return sent;
        },


        /**
         * Свежие медианы для предметов полного снимка (GET /market/medians).
         *
         * Список режем по MARKET_MAX_IDS (200 — больше сервер за запрос не
         * принимает) и МЕРДЖИМ результат в marketMedians, а не заменяем его:
         * в памяти могут быть медианы предметов, которых в снимке уже нет.
         *
         * @param {string[]} ids
         */
        async refreshMediansForIds(ids) {
            const unique = [];
            const seen = new Set();
            for (const raw of Array.isArray(ids) ? ids : []) {
                const id = String(raw || '').trim();
                if (!id || seen.has(id)) continue;
                seen.add(id);
                unique.push(id);
            }

            const merged = { ...this.marketMedians };
            for (let i = 0; i < unique.length; i += this.MARKET_MAX_IDS) {
                const chunk = unique.slice(i, i + this.MARKET_MAX_IDS);
                const res = await this._marketRequest('GET', '/market/medians?ids=' + encodeURIComponent(chunk.join(',')));
                const medians = res && res.medians;
                if (!medians || typeof medians !== 'object') continue;
                for (const id of chunk) {
                    const price = Math.round(Number(medians[id]));
                    if (Number.isFinite(price) && price > 0) merged[id] = price;
                }
            }
            this.marketMedians = merged;
        },


        /**
         * Полное сканирование витрины (ТЗ 11.6.2c.4).
         *
         * 1. Кулдаун 5 минут (localStorage lgFullScanAt): повторный клик
         *    только показывает тост и ничего не отправляет.
         * 2. Один снимок /api/auction (в игре нет пагинации), максимум 5000 лотов.
         * 3. Цены уходят пачками по 500; после успеха — отметка кулдауна,
         *    свежие медианы и перерисовка таблицы через onRendered().
         *
         * @param {Function} [onRendered] перерисовать витрину (update из open())
         */
        async runFullScan(onRendered) {
            if (this.fullScanPending) return;
            if (this.getFullScanCooldownLeft() > 0) {
                UI.showToast('Сканирование доступно раз в 5 минут', true);
                this.refreshFullScanButton();
                this.startFullScanTick();
                return;
            }

            this.fullScanPending = true;
            this.refreshFullScanButton();
            try {
                const lots = await this.fetchAllAuctionLots();
                const observations = this.collectFullScanPrices(lots);
                if (!observations.length) {
                    UI.showToast('На аукционе нет лотов для сканирования', true);
                    return;
                }

                const sent = await this.sendFullScanLots(observations);

                // Отметку кулдауна ставим ТОЛЬКО после успешной отправки: если
                // наш сервер лежит, игрок не должен ждать 5 минут впустую.
                this.markFullScanDone();
                // Полный снимок уже ушёл — обычный флаш этих же цен не нужен.
                this.marketScanBuffer = [];
                this.marketScanSentAt = Date.now();

                UI.showToast(`✅ Просканировано ${observations.length} лотов (новых цен: ${sent})`, false);

                // Медианы ждём не дольше MARKET_WAIT_MS: перерисовка не должна
                // висеть на медленном сервере — тогда останутся старые медианы.
                const ids = [...new Set(observations.map((o) => o.id))];
                await Promise.race([
                    this.refreshMediansForIds(ids).catch((e) => {
                        dbg('[AUCTION] Медианы после полного скана недоступны:', e);
                    }),
                    new Promise((resolve) => setTimeout(resolve, this.MARKET_WAIT_MS))
                ]);

                if (typeof onRendered === 'function') {
                    try { onRendered(); } catch (e) { dbg('[AUCTION] Перерисовка после скана:', e); }
                }
            } catch (e) {
                dbg('[AUCTION] Полное сканирование не удалось:', e);
                UI.showToast('Не удалось просканировать аукцион: ' + (e && e.message ? e.message : e), true);
            } finally {
                this.fullScanPending = false;
                this.startFullScanTick();
                this.refreshFullScanButton();
            }
        },


        /**
         * 11.6.2c.2: медиана сети по предмету из marketMedians.
         * 0 — наблюдений за 72 часа / последние 100 цен нет (колонка показывает «—»).
         *
         * @param {string} itemId
         * @returns {number}
         */
        getMarketMedian(itemId) {
            if (!itemId) return 0;
            const price = +this.marketMedians[itemId] || 0;
            return price > 0 ? price : 0;
        },


        /**
         * 11.6.2d: публичный доступ к медиане для других модулей.
         *
         * Планировщик героя (вкладка «Заточка») берёт отсюда цены звёзд и сфер.
         * 0 означает «наблюдений за 72 часа / последние 100 цен нет» — вызывающий обязан подставить
         * свою базовую цену (фолбэк), иначе стоимость попытки обнулится.
         *
         * @param {string} itemId
         * @returns {number}
         */
        getMedian(itemId) {
            if (!itemId) return 0;
            const price = Number(this.marketMedians[itemId]);
            return Number.isFinite(price) && price > 0 ? price : 0;
        },


        /**
         * title для ячейки «Медиана»: медиана сети из памяти модуля.
         * Пустая строка, если по предмету наблюдений нет (v11.6.2c.2).
         *
         * @param {string} itemId
         * @returns {string}
         */
        marketMedianTitle(itemId) {
            const net = this.getMarketMedian(itemId);
            if (net <= 0) return '';
            return ` title="Медиана сети (72 часа / последние 100 цен): ${Utils.formatMoney(net)}"`;
        },


        /**
         * 11.7.2.1: снятие всех следов модуля при перезапуске скрипта.
         *
         * Восстанавливаем генераторы карточек ТОЛЬКО если на месте стоит
         * наша обёртка (identity-check): иначе игра/другой инстанс уже
         * заменили функцию, и затирать её нельзя. Флаги сбрасываем всегда,
         * чтобы повторный init() заново поставил хуки.
         */
        destroy() {
            // Тикер кулдауна полного сканирования.
            this.stopFullScanTick();

            if (this._cardHtmlTimer) {
                clearInterval(this._cardHtmlTimer);
                this._cardHtmlTimer = null;
            }
            if (this._itemBodyTimer) {
                clearInterval(this._itemBodyTimer);
                this._itemBodyTimer = null;
            }

            if (this._tipObserver) {
                try { this._tipObserver.disconnect(); } catch (e) {}
                this._tipObserver = null;
            }

            const inv = G.LGInventory;
            if (this._cardHtmlHooked && this._hookedCardHtml &&
                inv && inv.cardHtml === this._hookedCardHtml) {
                inv.cardHtml = this._origCardHtml;
            }
            if (this._itemBodyHooked && this._hookedItemBody &&
                G.itemBody === this._hookedItemBody) {
                G.itemBody = this._origItemBody;
            }
            if (this._cardTipHooked && this._hookedCardTip &&
                G.cardTip === this._hookedCardTip) {
                G.cardTip = this._origCardTip;
            }

            this._cardHtmlHooked = false;
            this._itemBodyHooked = false;
            this._cardTipHooked = false;
            this._hookedCardHtml = null;
            this._hookedItemBody = null;
            this._hookedCardTip = null;
            this._origCardHtml = null;
            this._origItemBody = null;
            this._origCardTip = null;
        }
    };
