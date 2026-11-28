    // ============================================================
    // 9. МОДУЛЬ: ПАТИ (группы игроков, шаг 1)
    //
    // Клиент к собственному серверу (server/), а не к API игры: запросы
    // идут мимо /c/<канал>/ через GM_xmlhttpRequest (см. AGENTS.md, §3:
    // домен сервера чужой для игры, поэтому обычный fetch упёрся бы в CORS
    // и CSP страницы `connect-src 'self'`).
    //
    // Хранилище — GM_setValue/GM_getValue (@grant в шапке):
    //   lgPartyBaseUrl — адрес сервера (по умолчанию https://legion.ctrlfree.host, см. v11.6.0e/f);
    //   lgParty        — {groupId, inviteToken, sessionId, login}
    //                    (inviteToken — техническое имя поля сервера,
    //                     в интерфейсе это «Код приглашения»);
    //   lgPartyOwner   — создал ли этот клиент пати.
    // Если GM-хранилище недоступно (старая версия скрипта без @grant),
    // молча падаем на localStorage, иначе модуль падал бы на первом клике.
    //
    // Шаг 1 = только auth/token-gate: create/join/leave/rotate/kick/members.
    // v11.6.0a: вход — по коду приглашения (inviteToken, POST /party/join),
    // memberId отдельно от sessionId, серверный leave и lowercase-логины.
    // Ник читается из игры ТОЛЬКО в момент клика «Создать»/«Присоединиться».
    // v11.6.0a.2: ник и HP берутся из GET /api/me (user.login / hero.hpNow),
    // LG_CH.login — только фолбэк: в песочнице он бывает пустым.
    // v11.6.0a.3: пустое состояние рисуется синхронно, поэтому при первом
    // открытии «Вы: …» показывал фолбэк LG_CH.login (логин Twitch-канала).
    // Теперь open() дозапрашивает /api/me в фоне и обновляет ТОЛЬКО текстовый
    // узел ника (.party-self-nick): полная перерисовка сбила бы фокус в поле
    // кода приглашения.
    // v11.6.0b: HP-панель. Раз в 3 с (только когда мы в пати) клиент шлёт
    // POST /party/:id/state и перерисовывает список из GET /party/:id/state.
    // v11.6.0c: журнал боя. В том же тике сравниваем снимки /api/me и шлём
    // события в POST /party/:id/log (quest_start/quest_end/death/heal).
    // v11.6.0c.1: добавлен тип damage («HP -N») — урон уменьшением hp.
    // v11.6.0d: взаимный хил. В строке HP-панели у раненого союзника появляется
    // кнопка «❤». v11.6.2b.1: прямой POST /api/qact убран — кнопка теперь
    // подставляет в поле похода команду «лечить @ник» через общий хелпер
    // Utils.insertToQuestChat() (core/utils.js), отправляет игрок по Enter.
    // Кнопка только если цель не мы, цель ранена, свой герой в походе и наш
    // класс — жрец (v11.6.0g-2: _prevMe.role === 'priest').
    // Под HP-панелью — блок «Журнал» с ленивой догрузкой GET .../log?since=.
    // v11.6.0g-2: UI-патч. В интерфейсе «inviteToken» называется «Код
    // приглашения»; модалка переведена на классы core/styles.js (тёмный фон,
    // золотистые акценты, hover как у «Создать пати»); HP-панель и журнал
    // живут в общем контейнере .party-hud-container и перетаскиваются за
    // заголовки, позиция — GM_setValue('lgPartyHudPos').
    // v11.6.3c: HP-синхронизация переведена на события PerformanceObserver
    // (запросы игры к /api/me и /api/qact): панель обновляется сразу после
    // ответа игры, а не по таймеру. Интервал 3 с оставлен фолбэком и растянут
    // до 30 с (АФК, скрытая вкладка, игра перестала слать запросы). Серии
    // запросов при загрузке страницы гасит троттлинг 2 с в _hpTick().
    // v11.6.6: штатный источник HP — событие `me` живого канала игры
    // (LGLiveLink.open -> SSE/WS). Оно несёт полный стейт героя (hpNow,
    // stats.hp), поэтому свой GET /api/me на каждое изменение больше не
    // нужен: _onHeroUpdate() обновляет панель по кэшу и шлёт нашему серверу
    // снимок. PerformanceObserver остаётся резервом: он не запускается, если
    // канал подтверждён событием `me`, и работает, если LGLiveLink недоступен
    // или хук не успел к уже открытому каналу.
    // ============================================================
    const Party = {
        BASE_URL_KEY: 'lgPartyBaseUrl',
        STATE_KEY: 'lgParty',
        OWNER_KEY: 'lgPartyOwner',
        // Позиция HUD {left, top} после перетаскивания (v11.6.0g-2).
        DRAG_KEY: 'lgPartyHudPos',
        DEFAULT_BASE_URL: 'https://legion.ctrlfree.host',
        // v11.6.0g-6: ключ доступа к нашему серверу. Должен совпадать с API_KEY
        // в server/index.js (env LGU_API_KEY) — иначе любой запрос получит 401.
        API_KEY: 'LGU-default-secret-key-change-me',
        REQUEST_TIMEOUT: 12000,
        // v11.6.3c: штатный триггер — PerformanceObserver (ответы игры на
        // /api/me и /api/qact), поэтому интервал стал страховкой на случай,
        // когда игра перестала слать запросы (АФК, вкладка в фоне, зависший
        // бой). ТЗ 11.6.0b ставило здесь 3000 мс.
        HP_SYNC_MS: 30000,
        // Троттлинг _hpTick(): игра отдаёт несколько /api/me подряд при
        // загрузке страницы, а каждый тик — это POST + GET на наш сервер.
        // 3000, а не 2000 (11.6.3-release): наш собственный _fetchMe() тоже
        // пишет resource-запись /api/me, и при окне 2 с медленный ответ успевал
        // «дозреть» после тика — observer запускал следующий тик от нашего же
        // запроса. 3 с гарантированно больше латентности и совпадает со старым
        // периодом опроса.
        HP_TICK_MIN_MS: 3000,
        // v11.7.0: чат пати опрашивается СВОИМ таймером — независимо от
        // HP-синхронизации (30 с) и запросов /api/me. Раньше опрос был
        // привязан к _syncChatPanel() из _renderPanel(), поэтому у участника
        // пати (не лидера) новые сообщения появлялись только после отправки
        // своего или после сворачивания/разворачивания чата. 3.5 с —
        // компромисс между «сообщение видно почти сразу» и нагрузкой на
        // наш сервер (GET чата лимитером не ограничен, POST — 30/мин).
        CHAT_POLL_MS: 3500,
        // Сервер хранит ник только в нижнем регистре (server/index.js).
        LOGIN_RE: /^[a-z0-9_]{1,32}$/,
        // Код приглашения (inviteToken) = 16 случайных байт = 32 hex-символа
        // (server/db.js).
        INVITE_RE: /^[a-f0-9]{32}$/i,

        // Журнал боя (ТЗ 11.6.0c).
        LOG_LIMIT: 100,      // размер страницы догрузки (сервер: default 100, max 200)
        LOG_DOM_MAX: 500,    // столько же строк хранит сервер (trimLog, maxRows=500)
        // Цвет строки по типу события; остальные — обычный цвет текста панели.
        // damage — оранжевый, чтобы отличать урон от death (розовый);
        // heal_cast (хил по кнопке, v11.6.0d) — тот же зелёный, что и heal.
        LOG_COLORS: {
            damage: '#ff9a5a',
            heal_cast: '#5fd987',
            death: '#ff5a7a',
            heal: '#5fd987',
            drop: '#ffcf6a',
            system: '#888'
        },
        LOG_DEFAULT_COLOR: '#e8e8ea',

        // Рантайм-поля. Объявлены явно, чтобы в отладке не ловить undefined.
        _hpTimer: null,      // setInterval HP-синхронизации (фолбэк, 30 с)
        _hpBusy: false,      // тик уже в работе (медленная сеть)
        _lastHpTick: 0,      // Date.now() прошлого тика — троттлинг HP_TICK_MIN_MS
        _perfObserver: null, // PerformanceObserver: resource-записи /api/me, /api/qact
        // v11.6.6: живой канал игры (LGLiveLink) — штатный источник HP.
        _liveLinkHooked: false,  // обёртка LGLiveLink.open установлена
        _liveLinkSeen: false,    // пришло хотя бы одно событие `me`
        _liveLinkDead: false,    // инстанс выключен (destroy) — события игнорируем
        _liveLinkOrigOpen: null, // оригинальный LGLiveLink.open (для снятия хука)
        _liveLinkWrapper: null,  // наша обёртка (identity-проверка при unhook)
        _liveLinkInstance: null, // последний открытый инстанс канала
        _lastStates: null,       // последний GET /party/:id/state (кэш панели)
        _lastSelfHp: null,       // {hp, maxHp} последней отрисовки — фильтр повторов
        _cachedLogin: '',    // последний ник из /api/me — для синхронного рендера
        // Промис фонового /api/me для .party-self-nick: повторные open() не
        // должны плодить одинаковые запросы, пока первый ещё в полёте.
        _selfNickFetch: null,
        // Контейнер HUD (v11.6.0g-2): HP-панель и журнал — его дети, поэтому
        // перетаскивание за заголовок двигает оба блока сразу.
        HUD_ID: `${RAND_ID}-party-hud`,
        _hudResizeBound: false, // слушатель resize навешен (clamp при смене размера)
        _onHudResize: null,     // ссылка на обработчик resize — снимаем в destroy()
        // id панели с префиксом RAND_ID: чужие page-стили не должны её зацепить.
        PANEL_ID: `${RAND_ID}-party-hp-panel`,

        // Журнал боя: панель и состояние догрузки.
        LOG_PANEL_ID: `${RAND_ID}-party-log-panel`,
        _prevMe: null,       // предыдущий снимок /api/me для детектора событий
        _logOpen: true,      // панель развёрнута (свёрнутая не опрашивает сервер)
        _logBusy: false,     // GET/POST журнала уже в полёте
        _logSince: 0,        // nextSince с сервера (id последней известной строки)
        _logReady: false,    // первичная загрузка (limit=100) выполнена
        _logBodyEl: null,    // .party-log-body — кэш, чтобы не искать каждый тик

        // Чат пати (v11.7.0): панель и оперативное состояние
        CHAT_PANEL_ID: `${RAND_ID}-party-chat-panel`,
        _chatMessages: [],
        _chatSince: 0,
        _chatCollapsed: false,
        _chatUnread: 0,
        _chatBusy: false,
        _chatBodyEl: null,
        // v11.7.0: свой таймер опроса чата (CHAT_POLL_MS). Живёт, только пока
        // игрок состоит в пати, и не зависит от _hpTimer (HP — 30 с).
        _chatPollTimer: null,
        _chatRepoll: false,      // _pollChat() звали, пока тик был в полёте
        _chatFocusBound: false,  // слушатели focus/visibilitychange навешены
        _chatFocusHandler: null,
        _chatVisibilityHandler: null,

        // v11.6.0g-2: инлайн-стили форм заменены классами из core/styles.js —
        // только так работают hover/focus-эффекты (inline :hover невозможен).
        // Кнопка «❤»: pointer-events:auto обязателен, сама панель —
        // pointer-events:none, чтобы не перехватывать клики по игре.
        INPUT_CLASS: 'party-input',
        TOKEN_INPUT_CLASS: 'party-input party-token',
        BTN_CLASS: 'party-btn',
        DANGER_BTN_CLASS: 'party-btn party-btn-danger',
        HEAL_BTN_CLASS: 'party-heal-btn',
        MUTED_CLASS: 'party-muted',

        /* ---------------------------------------------------------- */
        /* Хранилище                                                   */
        /* ---------------------------------------------------------- */

        _gmGet(key, fallback = null) {
            try {
                if (typeof GM_getValue === 'function') {
                    const v = GM_getValue(key, fallback);
                    return v === undefined ? fallback : v;
                }
            } catch (e) {
                dbg('[PARTY] GM_getValue недоступен:', e);
            }
            try {
                const raw = localStorage.getItem(key);
                if (raw === null) return fallback;
                try { return JSON.parse(raw); } catch (e) { return raw; }
            } catch (e) {
                return fallback;
            }
        },

        _gmSet(key, value) {
            try {
                if (typeof GM_setValue === 'function') {
                    GM_setValue(key, value);
                    return;
                }
            } catch (e) {
                dbg('[PARTY] GM_setValue недоступен:', e);
            }
            try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
        },

        /** Сохранённое состояние пати либо null, если его нет/оно битое. */
        _readState() {
            let state = this._gmGet(this.STATE_KEY, null);
            if (typeof state === 'string') {
                // В localStorage значение лежит строкой — пробуем разобрать.
                try { state = JSON.parse(state); } catch (e) { return null; }
            }
            if (!state || typeof state !== 'object') return null;
            if (!state.groupId || !state.sessionId) return null;
            return state;
        },

        _writeState(party, isOwner) {
            const prev = this._readState();
            if (!party || (prev && prev.groupId !== party.groupId)) {
                this._resetChat();
            }
            this._gmSet(this.STATE_KEY, party);
            this._gmSet(this.OWNER_KEY, !!isOwner);
            // В пати появились/обновились данные — поднимаем HP-синхронизацию.
            // Повторный вызов безопасен: второй интервал не создаётся.
            this.startHpSync();
        },

        _isOwner() {
            return this._gmGet(this.OWNER_KEY, false) === true;
        },

        /**
         * Локальный сброс пати: чистит хранилище и перерисовывает модалку в
         * состояние «нет пати». Отдельного рендера не нужно: open() при
         * пустом состоянии сам показывает _modalHtmlEmpty().
         *
         * Используется и при выходе (partyLeave), и при 401 от сервера
         * (сессию убили киком или выходом владельца).
         */
        _resetLocalState() {
            // Интервал HP живёт только при активной пати: гасим его и прячем
            // панель до того, как перерисуем модалку (ТЗ 11.6.0b).
            this.stopHpSync();
            this._gmSet(this.STATE_KEY, null);
            this._gmSet(this.OWNER_KEY, false);
            // open() синхронно закроет текущую модалку и вставит новую.
            this.open().catch((e) => dbg('[PARTY] перерисовать модалку не удалось:', e));
        },

        /** База сервера без хвостовых слэшей. */
        getBaseUrl() {
            const saved = this._gmGet(this.BASE_URL_KEY, '');
            if (typeof saved === 'string' && saved.trim()) {
                return saved.trim().replace(/\/+$/, '');
            }
            // TODO (шаг 2+): поле «адрес сервера» в модалке для владельца пати.
            // Пока адрес меняется только через хранилище скрипта.
            return this.DEFAULT_BASE_URL;
        },

        /**
         * Канал игры (LG_CH.login). LG_CH живёт в page-context, поэтому читаем
         * строго через G (см. AGENTS.md §2). Нужен и для URL /api/me, и как
         * фолбэк-ник, если запрос к игре не удался.
         */
        _channelLogin() {
            try {
                return String(G?.LG_CH?.login || '').trim();
            } catch (e) {
                return '';
            }
        },

        /**
         * Ник и HP из игры: GET /c/<канал>/api/me (credentials: include).
         *
         * Источник истины для ника — user.login из ответа, а не LG_CH: в
         * песочнице Tampermonkey LG_CH бывает недоступен/устарел, и сервер
         * получал бы пустой логин. Запрос идёт обычным fetch: это тот же
         * origin (страница игры), поэтому CORS не при чём.
         *
         * Фолбэк: если /api/me упал — берём G.LG_CH.login и пишем console.warn
         * (ТЗ 11.6.0a.2). hp/maxHp в этом случае null, и HP-тик просто не
         * отправляет стейт, но панель продолжает работать по данным сервера.
         *
         * v11.6.0c: сюда же добавлены quest (ql из /api/me) и ghost — они
         * нужны детектору событий журнала. live=false означает фолбэк:
         * сравнивать такой снимок с предыдущим нельзя, иначе пропавший
         * /api/me выглядел бы как «вышел из похода» + «воскрес».
         *
         * v11.6.0g-2: добавлен role (hero.role) — кнопка «❤» рисуется только
         * жрецу, а роль видна только из /api/me.
         *
         * @returns {Promise<{login: string, hp: number|null, maxHp: number|null,
         *                    quest: object|null, ghost: boolean, role: string,
         *                    live: boolean}>}
         */
        async _fetchMe() {
            const channel = this._channelLogin();
            if (!channel) {
                console.warn('[PARTY] LG_CH.login недоступен — /api/me не запросить');
                return { login: '', hp: null, maxHp: null, quest: null, ghost: false, role: 'unknown', live: false };
            }

            try {
                const res = await fetch(`/c/${encodeURIComponent(channel)}/api/me`, {
                    credentials: 'include',
                    cache: 'no-store'
                });
                const data = await res.json().catch(() => null);
                const login = data?.user?.login;
                if (!res.ok || !login) {
                    throw new Error(`HTTP ${res.status}: нет user.login`);
                }

                // hero.stats.hp — максимум здоровья, hero.hpNow — текущее
                // (docs/API.md, §GET /api/me; в игре hpNow ?? stats.hp).
                const hp = Number(data.hero?.hpNow);
                const maxHp = Number(data.hero?.stats?.hp);
                // Класс героя (docs/API.md, §GET /api/me: "role": "priest").
                // 'unknown' — когда поля нет: хил тогда недоступен.
                const role = data.hero?.role || 'unknown';

                // ql — объект состояния похода (docs/API.md, §ql). При on:false
                // похода нет, поэтому нормализуем в null: детектору журнала
                // нужен простой признак «был/не был», а не форма снимка.
                const ql = data.ql;
                const quest = (ql && typeof ql === 'object' && ql.on !== false) ? ql : null;

                const me = {
                    login: String(login),
                    hp: Number.isFinite(hp) ? hp : null,
                    maxHp: Number.isFinite(maxHp) ? maxHp : null,
                    quest,
                    ghost: data.hero?.ghost === true,
                    role,
                    live: true
                };
                this._cachedLogin = me.login;
                return me;
            } catch (e) {
                console.warn('[PARTY] /api/me недоступен, берём LG_CH.login:', e);
                this._cachedLogin = channel;
                return { login: channel, hp: null, maxHp: null, quest: null, ghost: false, role: 'unknown', live: false };
            }
        },

        /**
         * Ник для показа в «нет пати». Синхронно (модалка рисуется сразу):
         * последний известный из /api/me, иначе LG_CH.login, иначе пусто.
         */
        _defaultNick() {
            return this._cachedLogin || this._channelLogin();
        },

        /**
         * Ник для отправки на сервер: читается из /api/me в момент клика,
         * чтобы не зафиксировать пустой/устаревший логин при открытии модалки.
         * @returns {Promise<string>} lowercase-логин
         */
        async _currentLogin() {
            const me = await this._fetchMe();
            if (!me.login) {
                throw new Error('Игра не загрузилась, попробуйте позже');
            }
            return this._normalizeLogin(me.login);
        },

        _normalizeLogin(login) {
            const nick = String(login ?? '').trim().toLowerCase();
            if (!this.LOGIN_RE.test(nick)) {
                throw new Error('Ник: 1–32 символа, только a–z, 0–9 и _');
            }
            return nick;
        },

        /** Человеческий текст ошибки по коду из ответа сервера. */
        _errorText(status, data, fallback) {
            const map = {
                bad_login: 'Ник: 1–32 символа, только a–z, 0–9 и _',
                bad_invite: 'Неверный код приглашения',
                bad_invite_token: 'Некорректный код приглашения',
                login_taken: 'Этот ник уже занят в пати',
                party_not_found: 'Пати с таким кодом приглашения не найдена — проверьте код',
                unauthorized: 'Сессия недействительна — войдите в пати заново',
                not_owner: 'Действие доступно только владельцу пати',
                not_member: 'Эта сессия не принадлежит пати',
                cannot_kick_self: 'Нельзя кикнуть себя',
                bad_member: 'Не указан участник для кика',
                member_not_found: 'Такого участника нет в пати',
                session_not_found: 'Такой сессии нет в пати',
                rate_limited: 'Слишком много попыток входа, подождите минуту',
                internal: 'Внутренняя ошибка сервера пати'
            };
            return map[data?.error] || data?.message || fallback || `HTTP ${status}`;
        },

        /* ---------------------------------------------------------- */
        /* HTTP                                                        */
        /* ---------------------------------------------------------- */

        _partyPath(action) {
            const state = this._readState();
            if (!state) throw new Error('Вы не в пати');
            return `/party/${encodeURIComponent(state.groupId)}/${action}`;
        },

        /**
         * Запрос к серверу пати через GM_xmlhttpRequest.
         * @param {string} method
         * @param {string} path   например '/party' или '/party/<id>/members'
         * @param {{body?: object|null, auth?: boolean}} options
         */
        _request(method, path, options = {}) {
            const auth = options.auth !== false;
            const url = this.getBaseUrl() + path;

            return new Promise((resolve, reject) => {
                if (typeof GM_xmlhttpRequest !== 'function') {
                    reject(new Error('GM_xmlhttpRequest недоступен: проверьте @grant в шапке'));
                    return;
                }

                const headers = { 'Content-Type': 'application/json' };
                // v11.6.0g-6: без этого заголовка сервер отвечает 401 — ключ
                // проверяется до роутинга, включая POST /party и /party/join.
                headers['X-Legion-Key'] = this.API_KEY;
                const state = this._readState();
                if (auth && state?.sessionId) {
                    headers.Authorization = 'Bearer ' + state.sessionId;
                }

                const data = options.body === undefined || options.body === null
                    ? null
                    : JSON.stringify(options.body);

                GM_xmlhttpRequest({
                    method,
                    url,
                    headers,
                    data: data === null ? undefined : data,
                    timeout: this.REQUEST_TIMEOUT,
                    onload: (res) => {
                        let payload = null;
                        try {
                            payload = res.responseText ? JSON.parse(res.responseText) : null;
                        } catch (e) {
                            payload = null;
                        }

                        if (res.status >= 200 && res.status < 300) {
                            resolve(payload);
                            return;
                        }

                        // 401, 403, 404 на bearer-эндпоинте = сессия мертва или группа не существует
                        // (кик, выход владельца, удалённая пати). POST /party и
                        // POST /party/join идут с auth:false и сюда не попадают.
                        // Локальное состояние чистим сразу, иначе клиент
                        // застрянет в «пати», которой уже нет.
                        if ((res.status === 401 || res.status === 403 || res.status === 404) && auth) {
                            this._resetLocalState();
                            if (state && !path.endsWith('/leave')) {
                                UI.showToast('Вы вышли из пати или группа распущена', true);
                            }
                        }

                        const err = new Error(this._errorText(res.status, payload, `HTTP ${res.status}`));
                        err.status = res.status;
                        err.code = payload?.error || null;
                        err.sessionExpired = payload?.code === 'session_expired';
                        reject(err);
                    },
                    onerror: () => reject(new Error(`Сервер пати недоступен: ${url}`)),
                    ontimeout: () => reject(new Error(`Сервер пати не ответил за ${this.REQUEST_TIMEOUT / 1000} с: ${url}`)),
                    onabort: () => reject(new Error('Запрос к серверу пати отменён'))
                });
            });
        },

        /* ---------------------------------------------------------- */
        /* Публичный API (шаг 1)                                       */
        /* ---------------------------------------------------------- */

        /**
         * POST /party — создать пати. Клиент становится владельцем.
         * Ник берётся из игры в момент вызова (не из поля ввода).
         * @returns {Promise<{groupId: string, inviteToken: string, sessionId: string, login: string}>}
         */
        async partyCreate() {
            const nick = await this._currentLogin();
            const res = await this._request('POST', '/party', { body: { login: nick }, auth: false });
            if (!res?.groupId || !res?.inviteToken || !res?.sessionId) {
                throw new Error('Сервер вернул неполный ответ при создании пати');
            }
            const party = {
                groupId: res.groupId,
                inviteToken: res.inviteToken,
                sessionId: res.sessionId,
                login: nick
            };
            this._writeState(party, true);
            return party;
        },

        /**
         * POST /party/join — войти по коду приглашения.
         * groupId на клиенте не нужен: сервер находит пати по токену и
         * возвращает groupId в ответе.
         * @param {string} inviteToken код приглашения: 32 hex-символа (пробелы обрезаются)
         * @returns {Promise<{groupId: string, inviteToken: string, sessionId: string, login: string}>}
         */
        async partyJoin(inviteToken) {
            const token = String(inviteToken ?? '').trim();
            if (!token) throw new Error('Укажите код приглашения');
            if (!this.INVITE_RE.test(token)) throw new Error('Код приглашения: 32 hex-символа');
            const nick = await this._currentLogin();

            const res = await this._request(
                'POST',
                '/party/join',
                { body: { inviteToken: token, login: nick }, auth: false }
            );
            if (!res?.groupId || !res?.sessionId) {
                throw new Error('Сервер вернул неполный ответ при входе в пати');
            }
            const party = {
                groupId: res.groupId,
                inviteToken: token,
                sessionId: res.sessionId,
                login: nick
            };
            this._writeState(party, false);
            return party;
        },

        /**
         * DELETE /party/:id/leave, затем локальный сброс состояния.
         *
         * Владелец удаляет пати целиком (сервер вернёт deleted: "party"),
         * участник — только свою сессию (deleted: "self"). Если сервер
         * недоступен, локальное состояние всё равно чистим через
         * _resetLocalState(), иначе клиент застрял бы в «пати», которой уже
         * нет; пользователь получает предупреждение, что ник мог остаться
         * занятым.
         *
         * @returns {Promise<boolean>} true, если сервер подтвердил выход
         */
        async partyLeave() {
            const state = this._readState();
            let serverFailed = false;
            let alreadyReset = false;

            if (state) {
                try {
                    await this._request('DELETE', `/party/${encodeURIComponent(state.groupId)}/leave`);
                } catch (e) {
                    const status = Number(e?.status) || 0;
                    // 401/403/404 — сессии или пати уже нет (кик, чужой выход):
                    // локальная чистка как раз то, что нужно, без пугалки.
                    // При 401/403/404 _request() уже вызвал _resetLocalState().
                    if (status === 401 || status === 403 || status === 404) alreadyReset = true;
                    else serverFailed = true;
                    dbg('[PARTY] leave на сервере не удался:', e);
                }
            }

            // Единственная точка очистки: и здесь, и в 401-обработчике.
            if (!alreadyReset) this._resetLocalState();

            if (serverFailed) {
                UI.showToast(
                    'Не удалось связаться с сервером, выход только локальный — ник может остаться занятым',
                    true
                );
            }
            return !serverFailed;
        },

        /** @returns {{party: object|null, isOwner: boolean}} */
        partyState() {
            return { party: this._readState(), isOwner: this._isOwner() };
        },

        /**
         * POST /party/:id/rotate — перевыпустить код приглашения (только владелец).
         * @returns {Promise<string>} новый код приглашения
         */
        async partyRotateToken() {
            const state = this._readState();
            if (!state) throw new Error('Вы не в пати');
            if (!this._isOwner()) throw new Error('Код приглашения может перевыпустить только владелец пати');

            const res = await this._request('POST', this._partyPath('rotate'), { body: {} });
            if (!res?.inviteToken) throw new Error('Сервер не вернул новый код приглашения');

            this._writeState({ ...state, inviteToken: res.inviteToken }, true);
            return res.inviteToken;
        },

        /**
         * POST /party/:id/kick — исключить участника (только владелец).
         * @param {string} memberId memberId участника из partyMembers()
         */
        async partyKick(memberId) {
            if (!this._isOwner()) throw new Error('Кикать может только владелец пати');
            const target = String(memberId ?? '').trim();
            if (!target) throw new Error('Не указан memberId участника');

            await this._request('POST', this._partyPath('kick'), {
                body: { memberId: target }
            });
            return true;
        },

        /**
         * GET /party/:id/members — список участников.
         * Сервер отдаёт только публичные поля: {login, joinedAt, memberId,
         * role, self}. sessionId не приходит никому и никогда (это bearer).
         * @returns {Promise<Array<{login: string, joinedAt: number, memberId: string, role: 'owner'|'member', self: boolean}>>}
         */
        async partyMembers() {
            const res = await this._request('GET', this._partyPath('members'));
            return Array.isArray(res?.members) ? res.members : [];
        },

        /* ---------------------------------------------------------- */
        /* HP-панель и синхронизация состояния (шаг 2, v11.6.0b)      */
        /* ---------------------------------------------------------- */

        /* ---------------------------------------------------------- */
        /* HUD: контейнер, перетаскивание, clamp (v11.6.0g-2)          */
        /* ---------------------------------------------------------- */

        /**
         * Контейнер HUD: HP-панель и журнал — его дети, поэтому drag за любой
         * заголовок двигает оба блока сразу (ТЗ 11.6.0g-2 п.1).
         * Позиция берётся из GM_setValue('lgPartyHudPos'); пока её нет —
         * работает CSS-якорь top/right из core/styles.js.
         * pointer-events:none у контейнера: клики по игре не перехватываются,
         * интерактивные узлы возвращают auto в CSS (.party-drag-handle и др.).
         */
        _ensureHud() {
            let hud = document.getElementById(this.HUD_ID);
            if (hud && hud.isConnected) {
                hud.style.display = 'flex';
                return hud;
            }

            hud = document.createElement('div');
            hud.id = this.HUD_ID;
            hud.className = 'party-hud-container';
            hud.style.display = 'flex';
            document.body.appendChild(hud);

            // Сохранённую позицию применяем сразу; clamp внутри проверит
            // размеры — пока панели display:none, rect нулевой и он no-op.
            this._applyHudPosition(hud);

            // Смена размера окна: панель могла уехать за границы (п.6).
            if (!this._hudResizeBound) {
                this._hudResizeBound = true;
                this._onHudResize = () => this._clampHud();
                window.addEventListener('resize', this._onHudResize);
            }
            return hud;
        },

        _hideHud() {
            const hud = document.getElementById(this.HUD_ID);
            if (hud) {
                hud.style.display = 'none';
                try { hud.remove(); } catch (e) {}
            }
        },

        /**
         * Применяет сохранённую позицию HUD {left, top}. Вызывается при
         * создании контейнера и на каждом рендере панели (ТЗ 11.6.0g-2 п.4).
         * Позиции нет — возвращаем CSS-якорь (right:20px, top:20px).
         */
        _applyHudPosition(hud = null) {
            const el = hud || document.getElementById(this.HUD_ID);
            if (!el) return;
            // Пока тащат, сохранённую позицию не навязываем: рендер приходит по
            // событиям игры и иначе дёргал бы панель из-под курсора.
            if (el.classList.contains('party-dragging')) return;

            const pos = this._gmGet(this.DRAG_KEY, null);
            const left = Number(pos?.left);
            const top = Number(pos?.top);
            if (!Number.isFinite(left) || !Number.isFinite(top)) {
                el.style.left = '';
                el.style.top = '';
                el.style.right = '20px';
                el.style.bottom = '';
                return;
            }

            el.style.left = `${Math.round(left)}px`;
            el.style.top = `${Math.round(top)}px`;
            el.style.right = 'auto';
            el.style.bottom = 'auto';
            this._clampHud(el);
        },

        /**
         * Возвращает HUD в пределы окна (ТЗ 11.6.0g-2 п.6): left/top
         * ограничиваются так, чтобы правый/нижний край не выходил за экран.
         * Скрытые панели имеют нулевые размеры — их не трогаем.
         */
        _clampHud(hud = null) {
            const el = hud || document.getElementById(this.HUD_ID);
            if (!el || !el.isConnected) return;

            const left = parseFloat(el.style.left);
            const top = parseFloat(el.style.top);
            // Панель ещё на CSS-якоре (right:20px) — двигать нечего.
            if (!Number.isFinite(left) || !Number.isFinite(top)) return;

            const rect = el.getBoundingClientRect();
            if (!rect.width && !rect.height) return; // оба блока скрыты

            const maxLeft = Math.max(0, (window.innerWidth || 0) - rect.width);
            const maxTop = Math.max(0, (window.innerHeight || 0) - rect.height);
            el.style.left = `${Math.round(Math.min(Math.max(0, left), maxLeft))}px`;
            el.style.top = `${Math.round(Math.min(Math.max(0, top), maxTop))}px`;
            el.style.right = 'auto';
            el.style.bottom = 'auto';
        },

        /**
         * Перетаскивание за заголовок (ТЗ 11.6.0g-2 п.2–3).
         * pointerdown/move/up покрывают и мышь, и тач (touch-action:none в CSS).
         * В GM-хранилище позиция пишется ТОЛЬКО на отпускании: запись на
         * каждый pointermove — лишние обращения к хранилищу Tampermonkey.
         * @param {HTMLElement|null} handle заголовок панели или журнала
         */
        _bindHudDrag(handle) {
            if (!handle || handle.dataset.partyDragBound === '1') return;
            handle.dataset.partyDragBound = '1';

            let drag = null;

            const onMove = (e) => {
                if (!drag) return;
                const hud = document.getElementById(this.HUD_ID);
                if (!hud) return;
                const rect = hud.getBoundingClientRect();
                const maxLeft = Math.max(0, (window.innerWidth || 0) - rect.width);
                const maxTop = Math.max(0, (window.innerHeight || 0) - rect.height);
                const left = Math.min(Math.max(0, drag.left + (e.clientX - drag.startX)), maxLeft);
                const top = Math.min(Math.max(0, drag.top + (e.clientY - drag.startY)), maxTop);
                hud.style.left = `${Math.round(left)}px`;
                hud.style.top = `${Math.round(top)}px`;
                hud.style.right = 'auto';
                hud.style.bottom = 'auto';
                if (e.cancelable) e.preventDefault();
            };

            const onUp = () => {
                if (!drag) return;
                drag = null;
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                window.removeEventListener('pointercancel', onUp);

                const hud = document.getElementById(this.HUD_ID);
                if (!hud) return;
                hud.classList.remove('party-dragging');

                const left = parseFloat(hud.style.left);
                const top = parseFloat(hud.style.top);
                if (Number.isFinite(left) && Number.isFinite(top)) {
                    this._gmSet(this.DRAG_KEY, { left: Math.round(left), top: Math.round(top) });
                }
            };

            handle.addEventListener('pointerdown', (e) => {
                // Только ЛКМ/касание; кнопки внутри заголовка (▾ журнала) не тащат.
                if (e.button) return;
                if (e.target && typeof e.target.closest === 'function' && e.target.closest('button')) return;

                const hud = document.getElementById(this.HUD_ID);
                if (!hud) return;
                const rect = hud.getBoundingClientRect();
                // Стартовые left/top — реальные координаты контейнера: он мог
                // стоять на CSS-якоре right:20px, а тащим уже в left/top.
                drag = { startX: e.clientX, startY: e.clientY, left: rect.left, top: rect.top };
                hud.classList.add('party-dragging');
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
                window.addEventListener('pointercancel', onUp);
                e.preventDefault();
            });
        },

        /**
         * HP-панель создаётся лениво внутри HUD-контейнера (v11.6.0g-2) и
         * живёт до перезагрузки страницы. Тёмный фон и скругления — класс
         * .party-panel из core/styles.js; заголовок «ПАТИ · HP» получает
         * .party-drag-handle (pointer-events:auto, cursor:grab).
         */
        _ensurePanel() {
            const hud = this._ensureHud();
            let el = document.getElementById(this.PANEL_ID);
            if (el && el.isConnected) {
                // После повторной инъекции скрипта панель могла остаться в body.
                if (el.parentElement !== hud) hud.appendChild(el);
                this._bindPanelClick(el);
                this._bindHudDrag(el.querySelector('.party-panel-title'));
                this._applyHudPosition(hud);
                return el;
            }

            el = document.createElement('div');
            el.id = this.PANEL_ID;
            el.className = 'party-panel';
            el.setAttribute('role', 'status');
            hud.appendChild(el);
            this._bindPanelClick(el);
            return el;
        },

        /**
         * Делегированный клик по кнопке «Хил» (v11.6.0d).
         *
         * Слушатель живёт на самой панели, а не на кнопках: _renderPanel()
         * переписывает innerHTML на каждом тике, и отдельные обработчики текли
         * бы/терялись. dataset-флаг не даёт навесить второй такой же слушатель,
         * если панель уже существовала в DOM (перезапуск скрипта на странице).
         */
        _bindPanelClick(el) {
            if (!el || el.dataset.partyHealBound === '1') return;
            el.dataset.partyHealBound = '1';
            el.addEventListener('click', (e) => {
                const target = e.target;
                const btn = (target && typeof target.closest === 'function')
                    ? target.closest('[data-party-heal]')
                    : null;
                if (!btn || btn.disabled) return;
                this._healMember(btn.getAttribute('data-party-heal'), btn);
            });
        },

        _hidePanel() {
            const el = document.getElementById(this.PANEL_ID);
            if (el) {
                el.style.display = 'none';
                try { el.remove(); } catch (e) {}
            }
        },

        /**
         * Перерисовка списка «ник: hp/maxHp» с цветовой полоской:
         * зелёный > 50%, жёлтый 20–50%, красный < 20% HP.
         * v11.6.0d: у раненого союзника в строке есть кнопка «❤» (_healMember).
         * v11.6.0g-2: кнопка — только жрецу (this._prevMe.role === 'priest');
         * заголовок панели стал drag-handle для перетаскивания HUD.
         * v11.6.6: opts.skipLog — не трогать журнал. Нужен _patchSelfHp():
         * событие `me` приходит часто, а _syncLogPanel() каждый раз делает
         * GET /party/:id/log. Журнал опрашивает тик синхронизации.
         * @param {Array<{login: string, hp: number, maxHp: number}>} states
         * @param {{skipLog?: boolean}} [opts]
         */
        _renderPanel(states, opts = {}) {
            const party = this._readState();
            if (!party || !party.groupId || !party.sessionId) {
                this._hidePanel();
                this._hideLogPanel();
                this._resetChat();
                this._hideHud();
                return;
            }

            const el = this._ensurePanel();
            const list = Array.isArray(states) ? states : [];

            // Свой ник берём из локального состояния: GET /party/:id/state
            // отдаёт только {login, hp, maxHp, updatedAt}, поля self там нет.
            const selfLogin = String(party.login || '').toLowerCase();
            // Лечить можно только из похода — вне похода игра отклоняет запрос.
            // _prevMe появляется после первого «живого» снимка /api/me в _hpTick();
            // пока его нет, кнопку не рисуем (заведомо провальный запрос).
            const inQuest = !!this._prevMe?.quest;
            // v11.6.0g-2: класс героя. Роль приходит из /api/me (hero.role) и
            // кэшируется в _prevMe; у остальных классов кнопки «❤» нет вообще.
            const isPriest = this._prevMe?.role === 'priest';

            const rows = list.map((s) => {
                const nick = String(s.login || '?');
                const login = Utils.escapeHtml(nick);
                const rawMax = Math.max(0, Number(s.maxHp) || 0);
                const rawHp = Math.max(0, Number(s.hp) || 0);
                // hp не может быть больше максимума; при maxHp = 0 (битые
                // данные) показываем hp как есть, полоска остаётся пустой.
                const hp = Math.min(rawMax > 0 ? rawMax : rawHp, rawHp);
                const pct = rawMax > 0 ? Math.max(0, Math.min(100, (hp / rawMax) * 100)) : 0;
                // Ровно 50% — уже не «зелёный» (ТЗ: зелёный строго > 50%).
                const color = pct > 50 ? '#5fd987' : (pct < 20 ? '#ff5a7a' : '#ffcf6a');

                // Кнопка «Хил» (ТЗ 11.6.0d) — только если: мы жрец, цель не мы,
                // цель ранена (hp < maxHp) и свой герой в походе.
                const showHeal = isPriest
                    && inQuest
                    && nick.toLowerCase() !== selfLogin
                    && rawMax > 0
                    && rawHp < rawMax;
                const healBtn = showHeal
                    ? `<button type="button" class="${this.HEAL_BTN_CLASS}" data-party-heal="${login}"`
                        + ' title="Скопировать команду лечения">❤</button>'
                    : '';

                return `<div class="party-member-row">
                    <div class="party-member-info">
                        <span class="party-member-name">${login}:</span>
                        <span class="party-member-hp-val">
                            <span class="party-hp-num">${hp}/${rawMax}</span>
                            ${healBtn}
                        </span>
                    </div>
                    <div class="party-hp-track">
                        <div class="party-hp-fill" style="width:${pct.toFixed(1)}%; background:${color};"></div>
                    </div>
                </div>`;
            }).join('');

            // Заголовок — drag-handle (ТЗ 11.6.0g-2 п.2): .party-drag-handle
            // даёт pointer-events:auto и cursor:grab, т.к. сама панель
            // pointer-events:none и клики по игре не перехватывает.
            el.innerHTML = '<div class="party-panel-title party-drag-handle" title="Перетащить панель">'
                + '<span>Пати · HP</span></div>'
                + (rows || '<div style="color:#888;">Нет данных</div>');
            el.style.display = 'block';

            // innerHTML пересоздал заголовок — слушатель drag вешаем заново
            // (dataset-флаг не даёт задвоить его на одном и том же узле).
            this._bindHudDrag(el.querySelector('.party-panel-title'));

            // Позиция из хранилища применяется на каждом рендере (п.4).
            this._applyHudPosition();

            // Журнал и чат — соседи по HUD-контейнеру; их видимость и догрузку
            // синхронизируем на каждом тике (v11.6.6: кроме быстрых
            // перерисовок из _patchSelfHp, иначе каждое `me` = GET журнала).
            if (!opts.skipLog) {
                this._syncLogPanel();
                this._syncChatPanel();
            }
        },

        /* ---------------------------------------------------------- */
        /* Журнал боя (шаг 3, v11.6.0c)                               */
        /* ---------------------------------------------------------- */

        /**
         * Скрыть и очистить журнал. Вызывается из stopHpSync() — то есть на
         * leave и на 401: список прошлой пати после выхода показывать нельзя.
         */
        _hideLogPanel() {
            const el = document.getElementById(this.LOG_PANEL_ID);
            if (el) {
                el.style.display = 'none';
                try { el.remove(); } catch (e) {}
            }

            this._clearLog();
            this._logSince = 0;
            this._logReady = false;
            this._prevMe = null;
            this._logBodyEl = null;
        },

        /**
         * Панель журнала создаётся лениво внутри HUD-контейнера (v11.6.0g-2):
         * раньше это был отдельный fixed-блок, который _positionLogPanel()
         * ставил вручную под HP-панель. Теперь оба блока — соседи по
         * flex-column с gap 8px, поэтому отступы считает CSS.
         */
        _ensureLogPanel() {
            const hud = this._ensureHud();
            let el = document.getElementById(this.LOG_PANEL_ID);
            if (el && el.isConnected) {
                if (el.parentElement !== hud) hud.appendChild(el);
                this._logBodyEl = el.querySelector('.party-log-body');
                this._bindHudDrag(el.querySelector('.party-log-head'));
                return el;
            }

            el = document.createElement('div');
            el.id = this.LOG_PANEL_ID;
            el.className = 'party-log-panel';

            // Заголовок статичный — innerHTML допустим. Строки событий
            // вставляются только через textContent (текст от других игроков).
            // .party-log-head — drag-handle: тянем за «Журнал», кнопка ▾
            // остаётся кликабельной (pointerdown по button игнорируется).
            el.innerHTML = '<div class="party-log-head party-drag-handle" title="Перетащить панель">'
                + '<span>Журнал</span>'
                + '<button type="button" class="party-log-toggle" title="Свернуть журнал">▾</button>'
                + '</div>'
                + '<div class="party-log-body">'
                + '<div class="party-log-empty" style="color:#888;">Пока пусто</div>'
                + '</div>';
            hud.appendChild(el);

            el.querySelector('.party-log-toggle')?.addEventListener('click', () => {
                this._setLogOpen(!this._logOpen);
            });
            this._bindHudDrag(el.querySelector('.party-log-head'));

            this._logBodyEl = el.querySelector('.party-log-body');
            return el;
        },

        /**
         * Раньше ставил журнал вплотную под HP-панелью вручную (top из
         * getBoundingClientRect). С v11.6.0g-2 оба блока лежат в общем
         * контейнере .party-hud-container (flex-column, gap 8px), поэтому
         * раскладку считает CSS. Метод оставлен ради вызова из
         * _syncLogPanel(): здесь применяем сохранённую позицию всего HUD.
         */
        _positionLogPanel() {
            this._applyHudPosition();
        },

        /**
         * Показывает журнал вместе с HP-панелью и запускает догрузку.
         * Вызывается из _renderPanel() на каждом тике синхронизации.
         */
        _syncLogPanel() {
            const party = this._readState();
            if (!party || !party.groupId || !party.sessionId) {
                this._hideLogPanel();
                return;
            }
            const el = this._ensureLogPanel();
            this._positionLogPanel();
            el.style.display = 'block';
            this._applyLogOpenState();

            // _pollLog() сам выберет режим: since=0 -> последние LOG_LIMIT,
            // since>0 -> только новые строки.
            if (this._logOpen) this._pollLog();
        },

        /** ▾/▸ и видимость тела журнала без полной перерисовки панели. */
        _applyLogOpenState() {
            const el = document.getElementById(this.LOG_PANEL_ID);
            if (!el) return;
            const body = el.querySelector('.party-log-body');
            const btn = el.querySelector('.party-log-toggle');
            if (body) body.style.display = this._logOpen ? 'block' : 'none';
            if (btn) {
                btn.textContent = this._logOpen ? '▾' : '▸';
                btn.title = this._logOpen ? 'Свернуть журнал' : 'Развернуть журнал';
            }
        },

        /**
         * Свернуть/развернуть журнал. Свёрнутый не опрашивает сервер
         * (экономия трафика), при разворачивании сразу догоняем пропущенное
         * через since=_logSince.
         */
        _setLogOpen(open) {
            this._logOpen = !!open;
            this._applyLogOpenState();
            if (this._logOpen) this._pollLog();
        },

        /**
         * GET /party/:id/log: since=_logSince > 0 — догрузка новых строк,
         * иначе первичная загрузка последних LOG_LIMIT (ТЗ 11.6.0c).
         */
        async _pollLog() {
            if (!this._logOpen || this._logBusy) return;
            const party = this._readState();
            if (!party || !party.groupId || !party.sessionId) {
                this._hideLogPanel();
                return;
            }
            const reqPartyId = party.groupId;
            const reqSessionId = party.sessionId;

            this._logBusy = true;
            try {
                const query = this._logSince > 0
                    ? `?since=${this._logSince}&limit=${this.LOG_LIMIT}`
                    : `?limit=${this.LOG_LIMIT}`;
                const res = await this._request(
                    'GET',
                    `/party/${encodeURIComponent(reqPartyId)}/log${query}`
                );

                // Пока ждали ответ, могли выйти или перезайти в другую пати:
                // чужие события в очищенную панель не дописываем.
                const cur = this._readState();
                if (!cur || cur.groupId !== reqPartyId || cur.sessionId !== reqSessionId) {
                    this._hideLogPanel();
                    return;
                }

                // Первая порция заменяет плейсхолдер, следующие — дописываются.
                if (!this._logReady) {
                    this._clearLog();
                    this._logReady = true;
                }

                const events = Array.isArray(res?.events) ? res.events : [];
                this._appendLogEvents(events);

                const next = Number(res?.nextSince);
                if (Number.isFinite(next) && next > this._logSince) this._logSince = next;
            } catch (e) {
                const status = Number(e?.status) || 0;
                if (status === 401 || status === 403 || status === 404) {
                    this._hideLogPanel();
                    this.stopHpSync();
                    return;
                }
                console.warn('[PARTY] журнал: GET не удался:', e?.message || e);
            } finally {
                this._logBusy = false;
            }
        },

        /** Плейсхолдер «Пока пусто» и сброс скролла. */
        _clearLog() {
            const body = this._logBodyEl
                || document.getElementById(this.LOG_PANEL_ID)?.querySelector('.party-log-body');
            if (!body) return;
            body.innerHTML = '<div class="party-log-empty" style="color:#888;">Пока пусто</div>';
            body.scrollTop = 0;
        },

        /** Дописывает события в конец; при переполнении — автоскролл вниз. */
        _appendLogEvents(events) {
            if (!Array.isArray(events) || !events.length) return;
            const body = this._logBodyEl
                || document.getElementById(this.LOG_PANEL_ID)?.querySelector('.party-log-body');
            if (!body) return;

            body.querySelector('.party-log-empty')?.remove();
            for (const ev of events) body.appendChild(this._logRowEl(ev));

            // Сервер хранит 500 строк (trimLog) — столько же держим в DOM,
            // чтобы долгая сессия не раздувала страницу.
            while (body.childElementCount > this.LOG_DOM_MAX) {
                body.firstElementChild?.remove();
            }

            if (body.scrollHeight > body.clientHeight) body.scrollTop = body.scrollHeight;
        },

        /**
         * Строка журнала: [HH:MM] login: text.
         * textContent, а не innerHTML: текст приходит от других игроков.
         */
        _logRowEl(ev) {
            const row = document.createElement('div');
            row.className = 'party-log-row';
            const color = this.LOG_COLORS[ev?.type] || this.LOG_DEFAULT_COLOR;
            row.style.cssText = `font-size:11px; line-height:1.45; word-break:break-word; color:${color};`;
            row.textContent = `[${this._formatLogTime(ev?.createdAt)}] ${ev?.login || '?'}: ${ev?.text || ''}`;
            return row;
        },

        /** createdAt (ms) -> HH:MM в локальной зоне браузера. */
        _formatLogTime(ts) {
            const value = Number(ts);
            const d = new Date(Number.isFinite(value) ? value : Date.now());
            if (Number.isNaN(d.getTime())) return '--:--';
            return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        },

        /* ---------------------------------------------------------- */
        /* Чат пати в RAM (v11.7.0)                                    */
        /* ---------------------------------------------------------- */

        /**
         * Панель чата пати создаётся лениво внутри HUD-контейнера под журналом.
         */
        _ensureChatPanel() {
            const hud = this._ensureHud();
            let el = document.getElementById(this.CHAT_PANEL_ID);
            if (el && el.isConnected) {
                if (el.parentElement !== hud) hud.appendChild(el);
                this._chatBodyEl = el.querySelector('.party-chat-body');
                this._bindHudDrag(el.querySelector('.party-chat-head'));
                return el;
            }

            el = document.createElement('div');
            el.id = this.CHAT_PANEL_ID;
            el.className = 'party-chat-panel';

            el.innerHTML = `
                <div class="party-chat-head party-drag-handle" title="Перетащить панель">
                    <div class="party-chat-title">
                        <span>💬 ЧАТ ПАТИ</span>
                        <span class="party-chat-badge" style="display:none;"></span>
                    </div>
                    <button type="button" class="party-chat-toggle" title="Свернуть/развернуть чат">−</button>
                </div>
                <div class="party-chat-content">
                    <div class="party-chat-body">
                        <div class="party-chat-empty">Сообщений пока нет</div>
                    </div>
                    <form class="party-chat-form">
                        <input type="text" class="party-chat-input" placeholder="Сообщение..." maxlength="300" autocomplete="off" />
                        <button type="submit" class="party-chat-send" title="Отправить">➤</button>
                    </form>
                </div>
            `;
            hud.appendChild(el);

            const toggleBtn = el.querySelector('.party-chat-toggle');
            toggleBtn?.addEventListener('click', () => {
                this._setChatCollapsed(!this._chatCollapsed);
            });

            const form = el.querySelector('.party-chat-form');
            const input = el.querySelector('.party-chat-input');
            if (input) {
                // Предотвращение срабатывания горячих клавиш игры
                const stopEv = (e) => e.stopPropagation();
                input.addEventListener('keydown', stopEv);
                input.addEventListener('keyup', stopEv);
                input.addEventListener('keypress', stopEv);
            }
            if (form && input) {
                form.addEventListener('submit', async (e) => {
                    e.preventDefault();
                    const text = input.value.trim();
                    if (!text) return;
                    input.value = '';
                    await this._sendChatMessage(text);
                });
            }

            this._bindHudDrag(el.querySelector('.party-chat-head'));
            this._chatBodyEl = el.querySelector('.party-chat-body');
            this._applyChatCollapsedState();
            return el;
        },

        _setChatCollapsed(collapsed) {
            this._chatCollapsed = !!collapsed;
            if (!this._chatCollapsed) {
                this._chatUnread = 0;
                // v11.7.0: развернули — сразу догружаем то, что пришло, пока
                // панель была свёрнута (не ждём тика CHAT_POLL_MS).
                this._pollChat();
            }
            this._applyChatCollapsedState();
        },

        _applyChatCollapsedState() {
            const el = document.getElementById(this.CHAT_PANEL_ID);
            if (!el) return;
            const content = el.querySelector('.party-chat-content');
            const toggleBtn = el.querySelector('.party-chat-toggle');
            const badge = el.querySelector('.party-chat-badge');
            if (content) content.style.display = this._chatCollapsed ? 'none' : 'flex';
            if (toggleBtn) toggleBtn.textContent = this._chatCollapsed ? '+' : '−';
            if (badge) {
                if (this._chatCollapsed && this._chatUnread > 0) {
                    badge.textContent = `+${this._chatUnread}`;
                    badge.style.display = 'inline-block';
                } else {
                    badge.style.display = 'none';
                }
            }
            if (!this._chatCollapsed) {
                this._scrollChatToBottom();
            }
        },

        async _sendChatMessage(text) {
            const party = this._readState();
            if (!party || !party.groupId || !party.sessionId) {
                this._resetChat();
                return;
            }
            const reqPartyId = party.groupId;
            const reqSessionId = party.sessionId;

            try {
                const res = await this._request(
                    'POST',
                    `/party/${encodeURIComponent(reqPartyId)}/chat`,
                    { body: { text } }
                );

                const cur = this._readState();
                if (!cur || cur.groupId !== reqPartyId || cur.sessionId !== reqSessionId) {
                    this._resetChat();
                    return;
                }

                if (res && res.ok) {
                    // v11.7.0: курсор _chatSince здесь НЕ перезаписываем: id
                    // нашего сообщения может быть не последним (кто-то написал
                    // параллельно), и перезапись в обход невычитанных
                    // сообщений «съела» бы их. Лента подтягивается опросом по
                    // since — все сообщения придут по порядку.
                    this._pollChat();
                }
            } catch (err) {
                const status = Number(err?.status) || 0;
                if (status === 401 || status === 403 || status === 404) {
                    this._resetChat();
                    this.stopHpSync();
                    return;
                }
                console.warn('[PARTY] чат: ошибка отправки', err);
                if (typeof UI !== 'undefined' && UI.showToast) {
                    UI.showToast(err?.message || 'Не удалось отправить сообщение', true);
                }
            }
        },

        async _pollChat() {
            if (this._chatBusy) {
                // Тик уже в полёте. Его ответ принесёт свежие сообщения, но
                // если запрос ушёл ДО отправки/события — попросим ещё круг,
                // иначе лента отстала бы на CHAT_POLL_MS.
                this._chatRepoll = true;
                return;
            }
            const party = this._readState();
            if (!party || !party.groupId || !party.sessionId) {
                this._resetChat();
                return;
            }
            const reqPartyId = party.groupId;
            const reqSessionId = party.sessionId;

            // Курсор устарел (комнату чата вычистила TTL-чистка сервера, id
            // пошли заново с 1): после ответа перечитываем ленту с since=0.
            let needResync = false;

            this._chatBusy = true;
            try {
                const query = this._chatSince > 0 ? `?since=${this._chatSince}` : '';
                const res = await this._request(
                    'GET',
                    `/party/${encodeURIComponent(reqPartyId)}/chat${query}`
                );

                const cur = this._readState();
                if (!cur || cur.groupId !== reqPartyId || cur.sessionId !== reqSessionId) {
                    this._resetChat();
                    return;
                }

                const msgs = Array.isArray(res?.messages) ? res.messages : [];
                const next = Number(res?.nextSince);
                const lastId = msgs.length ? Number(msgs[msgs.length - 1]?.id) : 0;

                // v11.7.0: сервер велел пересинхронизироваться (reset) либо
                // отдал nextSince МЕНЬШЕ нашего курсора — значит id комнаты
                // начинаются заново. Без сброса курсора фильтр `m.id > since`
                // навсегда отсёк бы новые сообщения (симптом «чат не
                // обновляется у участника»).
                if (res?.reset === true
                    || (Number.isFinite(next) && next > 0 && next < this._chatSince)) {
                    this._chatMessages = [];
                    this._chatSince = 0;
                    this._chatUnread = 0;
                    needResync = true;
                } else if (msgs.length > 0) {
                    const selfLogin = String(cur.login || '').toLowerCase();
                    let newForeign = 0;

                    const existingIds = new Set(this._chatMessages.map((m) => m.id));
                    for (const m of msgs) {
                        if (!existingIds.has(m.id)) {
                            this._chatMessages.push(m);
                            existingIds.add(m.id);
                            if (String(m.login || '').toLowerCase() !== selfLogin) {
                                newForeign++;
                            }
                        }
                    }

                    if (this._chatMessages.length > 50) {
                        this._chatMessages = this._chatMessages.slice(-50);
                    }

                    // Курсор двигаем строго вперёд: сначала nextSince сервера,
                    // иначе id последнего сообщения (страховка на битый ответ).
                    if (Number.isFinite(next) && next > this._chatSince) {
                        this._chatSince = next;
                    } else if (Number.isFinite(lastId) && lastId > this._chatSince) {
                        this._chatSince = lastId;
                    }

                    // Свёрнут — считаем непрочитанные чужие; развёрнут —
                    // перерисовываем .party-chat-body сразу, не дожидаясь
                    // ближайшего HP-тика (это и был баг «чат не обновляется»).
                    if (this._chatCollapsed && newForeign > 0) {
                        this._chatUnread += newForeign;
                    }
                    this._renderChatPanel();
                }
            } catch (err) {
                const status = Number(err?.status) || 0;
                if (status === 401 || status === 403 || status === 404) {
                    this._resetChat();
                    this.stopHpSync();
                    return;
                }
                console.warn('[PARTY] чат: GET не удался:', err?.message || err);
            } finally {
                this._chatBusy = false;
                if (needResync || this._chatRepoll) {
                    this._chatRepoll = false;
                    // setTimeout, а не прямой вызов: _chatBusy уже снят,
                    // стек свободен и повторный опрос не рекурсивен.
                    setTimeout(() => { this._pollChat(); }, 0);
                }
            }
        },

        /**
         * v11.7.0: перерисовать ленту чата.
         *
         * Развёрнут — переписываем .party-chat-body и прокручиваем вниз;
         * свёрнут — тело не трогаем (его не видно), обновляем только бейдж
         * непрочитанных. Вызывается из _pollChat() на каждое новое сообщение.
         */
        _renderChatPanel() {
            if (this._chatCollapsed) {
                this._applyChatCollapsedState();
                return;
            }
            this._renderChatMessages();
            this._applyChatCollapsedState();
        },

        _renderChatMessages() {
            const party = this._readState();
            if (!party || !party.groupId || !party.sessionId) {
                this._resetChat();
                return;
            }

            const el = this._ensureChatPanel();
            const body = el.querySelector('.party-chat-body');
            if (!body) return;

            if (!this._chatMessages.length) {
                body.innerHTML = '<div class="party-chat-empty">Сообщений пока нет</div>';
                return;
            }

            const selfLogin = String(party.login || '').toLowerCase();
            const esc = (s) => (typeof Utils !== 'undefined' && Utils.escapeHtml ? Utils.escapeHtml(s) : String(s || ''));

            body.innerHTML = this._chatMessages.map((m) => {
                const isSelf = String(m.login || '').toLowerCase() === selfLogin;
                const d = new Date(m.at || Date.now());
                const hh = String(d.getHours()).padStart(2, '0');
                const mm = String(d.getMinutes()).padStart(2, '0');
                const timeStr = `${hh}:${mm}`;
                const loginCls = isSelf ? 'party-chat-nick party-chat-self' : 'party-chat-nick';
                return `
                    <div class="party-chat-msg ${isSelf ? 'is-self' : ''}">
                        <span class="party-chat-time">${timeStr}</span>
                        <span class="${loginCls}">${esc(m.login)}:</span>
                        <span class="party-chat-text">${m.text || ''}</span>
                    </div>
                `;
            }).join('');

            this._scrollChatToBottom();
        },

        _scrollChatToBottom() {
            const body = this._chatBodyEl || document.querySelector('.party-chat-body');
            if (body) {
                body.scrollTop = body.scrollHeight;
            }
        },

        _syncChatPanel() {
            const party = this._readState();
            if (!party || !party.groupId || !party.sessionId) {
                this._resetChat();
                return;
            }
            const el = this._ensureChatPanel();
            el.style.display = 'block';
            // v11.7.0: панель есть — таймер опроса точно нужен (на случай,
            // если startHpSync() вышел раньше из-за живого _hpTimer).
            this._startChatPoll();
            this._pollChat();
        },

        _hideChatPanel() {
            const el = document.getElementById(this.CHAT_PANEL_ID);
            if (el) {
                const body = el.querySelector('.party-chat-body');
                if (body) body.innerHTML = '';
                const input = el.querySelector('.party-chat-input');
                if (input) input.value = '';
                el.style.display = 'none';
                try { el.remove(); } catch (e) {}
            }
            this._chatBodyEl = null;
        },

        _resetChat() {
            this._chatMessages = [];
            this._chatSince = 0;
            this._chatUnread = 0;
            this._chatBusy = false;
            this._hideChatPanel();
        },

        /**
         * v11.7.0: таймер опроса чата (CHAT_POLL_MS), независимый от HP-тика.
         *
         * Раньше лента обновлялась только из _syncChatPanel(), а её вызывал
         * _renderPanel() на редком HP-тике (30 с) или на запросе /api/me.
         * Поэтому у обычного участника (не лидера) новые сообщения «висели»
         * до отправки своего или до сворачивания/разворачивания чата.
         * Повторный вызов безопасен: второй интервал не создаётся.
         */
        _startChatPoll() {
            this._bindChatFocusSync();
            if (this._chatPollTimer) return;
            this._chatPollTimer = setInterval(() => {
                // Между тиками вышли из пати — гасим таймер.
                if (!this._readState()) {
                    this._stopChatPoll();
                    return;
                }
                this._pollChat();
            }, this.CHAT_POLL_MS);
        },

        /** v11.7.0: остановить опрос чата (выход из пати, 401, destroy). */
        _stopChatPoll() {
            if (this._chatPollTimer) {
                clearInterval(this._chatPollTimer);
                this._chatPollTimer = null;
            }
            this._chatRepoll = false;
        },

        /**
         * v11.7.0: мгновенный опрос при возврате фокуса на окно/вкладку.
         * Браузер душит setInterval в фоновой вкладке (до 1 раза в минуту),
         * поэтому при переключении между окнами основы и твинка сообщения
         * подтягиваются сразу, а не через CHAT_POLL_MS.
         */
        _bindChatFocusSync() {
            if (this._chatFocusBound) return;
            this._chatFocusBound = true;
            this._chatFocusHandler = () => {
                if (this._readState()) this._pollChat();
            };
            this._chatVisibilityHandler = () => {
                if (!document.hidden && this._readState()) this._pollChat();
            };
            window.addEventListener('focus', this._chatFocusHandler);
            document.addEventListener('visibilitychange', this._chatVisibilityHandler);
        },

        /** v11.7.0: снять слушатели focus/visibilitychange (destroy). */
        _unbindChatFocusSync() {
            if (!this._chatFocusBound) return;
            this._chatFocusBound = false;
            try { window.removeEventListener('focus', this._chatFocusHandler); } catch (e) {}
            try { document.removeEventListener('visibilitychange', this._chatVisibilityHandler); } catch (e) {}
            this._chatFocusHandler = null;
            this._chatVisibilityHandler = null;
        },

        /**
         * Запускает синхронизацию HP: отправляем свой hp/maxHp и перерисовываем
         * общую панель из GET /party/:id/state.
         *
         * v11.6.3c: тик запускается по событию (ответ игры на /api/me, /api/qact)
         * через PerformanceObserver; интервал HP_SYNC_MS (30 с) — только фолбэк.
         * v11.6.6: основной триггер — событие `me` из LGLiveLink (см.
         * _onHeroUpdate); observer поднимается только как резерв.
         * Повторный вызов безопасен: второй интервал и observer не создаются.
         * Вызывается из _writeState() (создали/вошли) и init() (перезагрузка).
         */
        startHpSync() {
            if (!this._readState()) {
                // Не в пати — панель не нужна.
                this.stopHpSync();
                return;
            }

            // v11.6.6: сначала вешаем хук на живой канал игры (он же снимает
            // флаг «мёртв» после возможного destroy старого инстанса), и
            // только потом решаем, нужен ли PerformanceObserver-фолбэк.
            this._hookLiveLink();

            // v11.7.0: чат опрашиваем своим таймером и ДО проверки _hpTimer —
            // иначе участник, у которого нет своих HP-тиков (не лидер, нет
            // запросов к игре), не увидел бы новых сообщений до отправки
            // своего или до открытия модалки пати.
            this._startChatPoll();

            if (this._hpTimer) return;

            this._ensurePanel();
            // v11.6.3c: сначала подписываемся на запросы игры, потом ставим
            // интервал-фолбэк — так первый ответ /api/me не будет пропущен.
            this._startHpObserver();
            this._hpTimer = setInterval(() => { this._hpTick(); }, this.HP_SYNC_MS);
            // Первый тик — сразу, иначе панель пустует до первого запроса игры.
            this._hpTick();
        },

        /**
         * v11.6.3c: штатный триггер HP-синхронизации.
         *
         * PerformanceObserver читает resource-записи страницы (включая уже
         * случившиеся — buffered) и дергает _hpTick() на запросы игры,
         * меняющие состояние героя:
         *   • /api/me   — снимок hp/maxHp/quest/ghost/role;
         *   • /api/qact — действия в походе (удар, шаг, каст хила).
         * Серии запросов при загрузке страницы гасит троттлинг в _hpTick().
         */
        _startHpObserver() {
            if (this._perfObserver) return; // уже слушаем
            // v11.6.6: канал игры подтверждён событием `me` — observer не нужен,
            // HP приходит по живому потоку без наших запросов к /api/me.
            if (this._liveLinkHooked && this._liveLinkSeen) {
                dbg('[PARTY] HP: источник — LGLiveLink, PerformanceObserver не запускаем');
                return;
            }
            if (typeof PerformanceObserver !== 'function') {
                console.warn('[LGU] PerformanceObserver не поддерживается — HP обновляется по таймеру');
                return;
            }

            this._perfObserver = new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                    // includes, а не ===: name — полный URL вида
                    // https://legiongame.gg/c/<канал>/api/me?...
                    // Лишние совпадения (/api/members и т.п.) отсекает
                    // троттлинг: лишний тик не чаще раза в HP_TICK_MIN_MS.
                    if (entry.name.includes('/api/me') || entry.name.includes('/api/qact')) {
                        this._hpTick();
                        break; // одной пачки записей достаточно для одного тика
                    }
                }
            });

            try {
                // buffered: true — догоняем записи, случившиеся до observe()
                // (первый экран игры уже успел запросить /api/me).
                this._perfObserver.observe({ type: 'resource', buffered: true });
            } catch (e) {
                console.warn('[LGU] PerformanceObserver не поддерживается', e);
                // observe() не поднялся — остаёмся на интервале-фолбэке.
                this._perfObserver = null;
            }
        },

        /* ---------------------------------------------------------- */
        /* Живой канал игры (v11.6.6)                                  */
        /* ---------------------------------------------------------- */

        /**
         * v11.6.6: подписка на событие `me` живого канала игры.
         *
         * Раньше HP-панель обновлялась по PerformanceObserver: мы замечали
         * запрос игры к /api/me и делали СВОЙ /api/me, чтобы узнать hp.
         * Теперь игра сама присылает полный стейт героя (hero.hpNow /
         * hero.stats.hp) в SSE-событии `me` — второй запрос не нужен.
         *
         * LGLiveLink хранит свой инстанс в замыкании site-live.js, поэтому
         * единственная точка доступа — обёртка его `open()`: при каждом
         * (пере)открытии канала подписываемся на `me` у нового инстанса.
         *
         * Хук идемпотентен: повторные startHpSync()/init() второй обёртки
         * не создают. Если LGLiveLink нет (старая версия сайта) — возвращаем
         * false, и модуль остаётся на PerformanceObserver (см. _startHpObserver).
         *
         * @returns {boolean} хук стоит (или уже стоял) и события доступны
         */
        _hookLiveLink() {
            const link = G.LGLiveLink;
            if (!link || typeof link.open !== 'function') return false;
            if (this._liveLinkWrapper && link.open === this._liveLinkWrapper) {
                this._liveLinkHooked = true;
                this._liveLinkDead = false;
                return true;
            }

            const self = this;
            const origOpen = link.open;

            // Обёртка обязана быть обычной function: игру интересует только
            // возвращённый инстанс, но apply(this) сохраняет поведение, если
            // LGLiveLink позовут как метод.
            const wrapper = function (opts) {
                const instance = origOpen.apply(this, arguments);
                try {
                    if (instance && typeof instance.addEventListener === 'function') {
                        self._liveLinkInstance = instance;
                        instance.addEventListener('me', (e) => {
                            try {
                                const data = JSON.parse(e.data);
                                if (data && data.hero) self._onHeroUpdate(data.hero);
                            } catch (err) {
                                // Битую строку канала игнорируем: игра делает то же.
                            }
                        });
                    }
                } catch (err) {
                    console.warn('[PARTY] LGLiveLink: подписка на `me` не удалась:', err);
                }
                return instance;
            };

            this._liveLinkOrigOpen = origOpen;
            this._liveLinkWrapper = wrapper;
            this._liveLinkDead = false;
            this._liveLinkHooked = true;
            link.open = wrapper;
            dbg('[PARTY] HP: подписались на LGLiveLink `me`');
            return true;
        },

        /**
         * v11.6.6: снять обёртку (destroy при перезапуске скрипта).
         *
         * Проверяем, что в link.open всё ещё наша обёртка: если поверх уже
         * навернулся новый инстанс скрипта, чужой хук не трогаем — иначе
         * сломали бы ему поток. Свой инстанс при этом помечен мёртвым и
         * событий не обрабатывает.
         */
        _unhookLiveLink() {
            const link = G.LGLiveLink;
            if (link && this._liveLinkWrapper && link.open === this._liveLinkWrapper) {
                link.open = this._liveLinkOrigOpen;
            }
            this._liveLinkWrapper = null;
            this._liveLinkOrigOpen = null;
            this._liveLinkInstance = null;
            this._liveLinkHooked = false;
        },

        /**
         * v11.6.6: новое состояние героя из события `me` LGLiveLink.
         *
         * data героя — полный объект (как в GET /api/me): hpNow, stats.hp,
         * ghost, role. Состояния похода (ql) в `me` НЕТ — оно идёт отдельным
         * событием `q`, поэтому quest берём из прошлого снимка: иначе каждый
         * тик выглядел бы как «вышел из похода» (ложный quest_end).
         *
         * Снимок сразу становится _prevMe (до await'ов): параллельные
         * события не должны дважды отправлять одно и то же событие журнала.
         * @param {object} hero hero из JSON события `me`
         */
        async _onHeroUpdate(hero) {
            if (this._liveLinkDead) return;
            if (!hero || typeof hero !== 'object') return;
            if (!this._readState()) return;

            // Первое событие подтверждает, что канал живой: резервный
            // PerformanceObserver (если он успел подняться) больше не нужен.
            if (!this._liveLinkSeen) {
                this._liveLinkSeen = Date.now();
                this._stopHpObserver();
            }

            const prev = this._prevMe;
            const hpRaw = Number(hero.hpNow);
            // stats.hp — максимум (docs/API.md); hpMax — фолбэк для старых
            // ответов, где максимум лежит в hero.hpMax.
            const maxRaw = Number(hero.stats && hero.stats.hp !== undefined ? hero.stats.hp : hero.hpMax);
            const hp = Number.isFinite(hpRaw) ? hpRaw : (prev ? prev.hp : null);
            const maxHp = (Number.isFinite(maxRaw) && maxRaw > 0) ? maxRaw : (prev ? prev.maxHp ?? null : null);

            const next = {
                hp,
                maxHp,
                quest: prev ? prev.quest ?? null : null,
                ghost: hero.ghost === true,
                role: hero.role || (prev ? prev.role : 'unknown')
            };

            // Журнал боя: те же правила, что в _hpTick(). Снимок пришёл из
            // живого канала, поэтому death/heal/damage по нему валидны.
            const events = prev ? this._detectLogEvents(prev, next) : [];
            this._prevMe = next; // до await: защита от двойной отправки

            // 1. Панель — сразу, по кэшу состояний, без запросов.
            this._patchSelfHp(next.hp, next.maxHp);
            // 2. Стейт на наш сервер (POST + GET) — «как обычно», но с
            //    готовым снимком: /api/me не запрашиваем. Внутри _hpTick()
            //    живёт троттлинг HP_TICK_MIN_MS, поэтому серия `me`-событий
            //    боя не превратится в серию запросов.
            this._hpTick(next).catch((e) => {
                console.warn('[PARTY] синхронизация HP (live):', e?.message || e);
            });

            // 3. События журнала — последовательно: id в БД должны идти по порядку.
            for (const ev of events) {
                if (this._liveLinkDead) return;
                if (!(await this._postLogEvent(ev.type, ev.text))) break;
                if (!this._readState()) return;
            }
        },

        /**
         * v11.6.6: мгновенная перерисовка своей строки по кэшу состояний.
         *
         * GET /party/:id/state не нужен: берём последний ответ сервера
         * (_lastStates) и подменяем в нём свой hp/maxHp. Если кэша ещё нет
         * (первый тик не ответил), рисуем одну свою строку — панель не
         * должна пустовать до ответа нашего сервера.
         *
         * Одинаковые значения пропускаем: событие `me` приходит и на монеты
         * или очередь действий, герой при этом не меняется.
         * @param {number|null} hp
         * @param {number|null} maxHp
         */
        _patchSelfHp(hp, maxHp) {
            if (!Number.isFinite(hp) || !Number.isFinite(maxHp) || maxHp <= 0) return;
            if (this._lastSelfHp && this._lastSelfHp.hp === hp && this._lastSelfHp.maxHp === maxHp) return;
            this._lastSelfHp = { hp, maxHp };

            const state = this._readState();
            if (!state) return;
            const selfLogin = String(state.login || this._cachedLogin || '').toLowerCase();
            if (!selfLogin) return;

            const list = Array.isArray(this._lastStates) ? this._lastStates.slice() : [];
            const idx = list.findIndex((s) => String(s?.login || '').toLowerCase() === selfLogin);
            if (idx >= 0) {
                list[idx] = { ...list[idx], login: list[idx].login || selfLogin, hp, maxHp };
            } else {
                list.push({ login: selfLogin, hp, maxHp });
            }
            this._lastStates = list;
            // skipLog: журнал опрашивает тик синхронизации; иначе каждое
            // событие `me` (а их в бою много) давало бы GET /party/:id/log.
            this._renderPanel(list, { skipLog: true });
        },

        /** v11.6.3c: отключить observer (выход, 401, перезапуск скрипта). */
        _stopHpObserver() {
            if (this._perfObserver) {
                try { this._perfObserver.disconnect(); } catch (e) {}
                this._perfObserver = null;
            }
        },

        /**
         * Остановить интервал, observer и скрыть панели (выход, 401, перезапуск).
         */
        stopHpSync() {
            // v11.7.0: вышли из пати (или 401) — опрос чата тоже не нужен.
            this._stopChatPoll();
            if (this._hpTimer) {
                clearInterval(this._hpTimer);
                this._hpTimer = null;
            }
            this._stopHpObserver();
            // v11.6.6: кэш панели и признак живого канала сбрасываем — при
            // следующем входе в пати observer снова подстрахует до первого `me`.
            this._lastStates = null;
            this._lastSelfHp = null;
            this._liveLinkSeen = false;
            this._hidePanel();
            // leave/401: журнал прошлой пати очищается и прячется.
            this._hideLogPanel();
            // leave/401: чат прошлой пати очищается и прячется.
            this._resetChat();
            // Скрыть и удалить весь HUD-контейнер
            this._hideHud();
        },

        /**
         * v11.6.3c: полное выключение модуля (shutdown() в main.js).
         *
         * Без этого после перезапуска скрипта старый инстанс продолжал бы
         * слушать resource-записи страницы и слать HP на сервер.
         * ТЗ 11.6.3c, п.2: observer освобождаем явно; stopHpSync() ниже —
         * страховка на случай, если observer уже отключён.
         */
        destroy() {
            // v11.6.6: старый инстанс не должен ни принимать `me` из
            // LGLiveLink, ни слать state на наш сервер после перезапуска.
            this._liveLinkDead = true;
            if (this._perfObserver) {
                this._perfObserver.disconnect();
                this._perfObserver = null;
            }
            this.stopHpSync();
            // v11.7.0: снимаем и слушатели focus/visibilitychange — старый
            // инстанс не должен опрашивать чат прошлой пати.
            this._unbindChatFocusSync();
            this._unhookLiveLink();
            // 11.7.2.1: снимаем resize-слушатель HUD — иначе старый инстанс
            // продолжал бы clamp'ить уже удалённый контейнер.
            if (this._onHudResize) {
                window.removeEventListener('resize', this._onHudResize);
                this._onHudResize = null;
            }
            this._hudResizeBound = false;
            // Модалка пати не должна пережить выключение модуля; остальной
            // DOM аддона main.js убирает после shutdown().
            document.querySelectorAll('.party-modal').forEach(el => el.remove());
        },

        /**
         * Сравнивает два «живых» снимка /api/me и возвращает события журнала.
         *
         * Правила (ТЗ 11.6.0c):
         *   • quest null -> объект => quest_start;
         *   • quest объект -> null => quest_end;
         *   • ghost false -> true ИЛИ hp стал 0 => death (ровно одно событие);
         *   • hp вырос => heal с дельтой;
         *   • hp уменьшился => damage с дельтой (v11.6.0c.1).
         *
         * prev === null (первый тик после входа в пати) событий не даёт:
         * состояние «до» неизвестно, а quest_start на входе в пати был бы ложным.
         *
         * @param {{hp: number|null, quest: object|null, ghost: boolean, role: string}|null} prev
         * @param {{hp: number|null, quest: object|null, ghost: boolean, role: string}} cur
         * @returns {Array<{type: string, text: string}>}
         */
        _detectLogEvents(prev, cur) {
            const events = [];
            if (!prev || !cur) return events;

            const prevQuest = prev.quest || null;
            const curQuest = cur.quest || null;
            if (!prevQuest && curQuest) {
                events.push({ type: 'quest_start', text: 'Вошёл в поход' });
            } else if (prevQuest && !curQuest) {
                events.push({ type: 'quest_end', text: 'Вышел из похода' });
            }

            const prevHp = (typeof prev.hp === 'number' && Number.isFinite(prev.hp)) ? prev.hp : null;
            const hp = (typeof cur.hp === 'number' && Number.isFinite(cur.hp)) ? cur.hp : null;

            // Гибель: игра ставит ghost, но hp может прийти нулём раньше флага.
            // Оба признака в одном тике дают ОДНО событие, а не два.
            if ((!prev.ghost && cur.ghost) || (prevHp !== null && prevHp > 0 && hp === 0)) {
                events.push({ type: 'death', text: 'Погиб' });
            }

            if (prevHp !== null && hp !== null && hp > prevHp) {
                events.push({ type: 'heal', text: `HP +${hp - prevHp}` });
            }

            // Урон (ТЗ 11.6.0c.1). Игра пошаговая: урон — дискретное событие,
            // поэтому «HP -N» соответствует одному удару, спама быть не должно.
            // Не логируем:
            //   • prevHp === 0 — смерть/призрак уже описаны событием death;
            //   • prev.ghost — первый тик после воскрешения: игра сбрасывает hp
            //     с 0 на боевое значение, это не боевой урон.
            // Летальный удар (hp > 0 -> 0) даёт damage + death: так в журнале
            // видно и величину последнего удара, и сам факт гибели.
            if (!prev.ghost && prevHp !== null && hp !== null && prevHp > hp && prevHp > 0) {
                events.push({ type: 'damage', text: `HP -${prevHp - hp}` });
            }

            return events;
        },

        /**
         * POST /party/:id/log. Возвращает false, если сессия мертва (401):
         * дальше в этом тике отправлять события бессмысленно.
         */
        async _postLogEvent(type, text) {
            // 401 предыдущего события мог уже сбросить состояние пати.
            if (!this._readState()) return false;
            try {
                await this._request('POST', this._partyPath('log'), { body: { type, text } });
                return true;
            } catch (e) {
                console.warn('[PARTY] журнал: POST не удался:', e?.message || e);
                return Number(e?.status) !== 401;
            }
        },

        /**
         * Один такт синхронизации: /api/me -> POST state -> GET state -> рендер.
         *
         * Запускается событием `me` LGLiveLink (v11.6.6), событием
         * PerformanceObserver (ответ игры на /api/me или /api/qact) и
         * фолбэк-интервалом HP_SYNC_MS; не чаще HP_TICK_MIN_MS.
         *
         * v11.6.6: meOverride — готовый снимок героя из события `me`
         * (см. _onHeroUpdate). С ним шаг 1 (/api/me) пропускается, а шаг 1a
         * (детектор журнала) не нужен: снимок уже сравнён и записан в
         * _prevMe вызывающей стороной.
         *
         * Ошибки сети и валидации намеренно «тихие» (console.warn): панель
         * обновляется часто, тосты на каждую ошибку были бы невыносимы.
         * Исключение — 401: он означает кик/удалённую пати, здесь нужен и
         * тост, и полный локальный сброс (его делает _request()).
         */
        async _hpTick(meOverride = null) {
            // v11.6.3c: троттлинг. Observer срабатывает на каждый /api/me, а
            // игра при загрузке страницы может отдать несколько подряд —
            // без ограничения это серия POST state + GET state на наш сервер.
            const now = Date.now();
            if (this._lastHpTick && now - this._lastHpTick < this.HP_TICK_MIN_MS) return; // Не чаще раза в 3 секунды
            this._lastHpTick = now;

            // Предыдущий тик ещё ждёт сеть (медленный сервер) — второй не нужен.
            if (this._hpBusy) return;
            const party = this._readState();
            if (!party || !party.groupId || !party.sessionId) {
                this.stopHpSync();
                return;
            }
            const reqPartyId = party.groupId;
            const reqSessionId = party.sessionId;

            const path = `/party/${encodeURIComponent(reqPartyId)}/state`;
            this._hpBusy = true;
            try {
                // 1. Свой HP из игры. v11.6.6: если снимок пришёл событием
                //    `me` LGLiveLink (_onHeroUpdate), /api/me не запрашиваем.
                //    Без снимка — обычный GET /api/me; если он недоступен,
                //    стейт не отправляем, панель строится по данным сервера.
                const me = meOverride || await this._fetchMe();

                // 1a. Детектор журнала — только по «живому» снимку /api/me.
                //     Фолбэк (live:false) не должен выглядеть как quest_end/death.
                //     v11.6.6: у снимка из LGLiveLink флага live нет — события
                //     уже разобраны в _onHeroUpdate, повторять их нельзя.
                if (me.live) {
                    const events = this._detectLogEvents(this._prevMe, me);
                    for (const ev of events) {
                        // Последовательно: id в БД должны идти в порядке событий.
                        if (!(await this._postLogEvent(ev.type, ev.text))) break;
                    }
                    // _prevMe обновляем даже при ошибке сети: иначе одно и то же
                    // событие отправлялось бы каждый тик.
                    this._prevMe = { hp: me.hp, maxHp: me.maxHp, quest: me.quest, ghost: me.ghost, role: me.role };
                    // 401 внутри POST уже сбросил локальное состояние.
                    if (!this._readState()) return;
                }

                if (me.hp !== null && me.maxHp !== null && me.maxHp > 0) {
                    try {
                        // 2. POST — тихо: ошибка не должна спамить пользователя.
                        await this._request('POST', path, {
                            body: { hp: me.hp, maxHp: me.maxHp }
                        });
                    } catch (e) {
                        console.warn('[PARTY] не удалось отправить HP:', e?.message || e);
                        // 401/403/404 уже обработан в _request(): стейт сброшен, панель
                        // скрыта, тост показан — дальше GET бессмыслен.
                        const status = Number(e?.status) || 0;
                        if (status === 401 || status === 403 || status === 404) return;
                    }
                }

                // 3. GET всех стейтов -> перерисовка панели.
                const res = await this._request('GET', path);
                // Пока ждали ответ, могли выйти из пати — тогда рендер не нужен.
                const cur = this._readState();
                if (!cur || cur.groupId !== reqPartyId || cur.sessionId !== reqSessionId) {
                    this.stopHpSync();
                    return;
                }
                // v11.6.6: кэш состояний — по нему _patchSelfHp() мгновенно
                // перерисовывает свою строку на событиях `me`.
                this._lastStates = Array.isArray(res?.states) ? res.states : null;
                this._renderPanel(res?.states);
            } catch (e) {
                const status = Number(e?.status) || 0;
                if (status === 401 || status === 403 || status === 404) {
                    this.stopHpSync();
                    return;
                }
                console.warn('[PARTY] синхронизация HP:', e?.message || e);
            } finally {
                this._hpBusy = false;
            }
        },

        /* ---------------------------------------------------------- */
        /* Взаимный хил (шаг 4, v11.6.0d)                              */
        /* ---------------------------------------------------------- */

        /**
         * «Лечение» союзника: копируем команду похода «лечить @ник» в буфер обмена.
         *
         * v11.7.0: заменено с автовставки на надёжное копирование в буфер (как в боевом ассистенте).
         *
         * @param {string} targetLogin ник цели из data-party-heal
         * @param {HTMLButtonElement|null} button кнопка (кратковременно меняется на «✓»)
         */
        _healMember(targetLogin, button) {
            const target = String(targetLogin || '').trim();
            if (!target) return;

            const healCommand = `лечить @${target}`;
            const ok = typeof Utils !== 'undefined' && typeof Utils.copyText === 'function'
                ? Utils.copyText(healCommand)
                : false;

            if (ok) {
                if (typeof UI !== 'undefined' && typeof UI.showToast === 'function') {
                    UI.showToast(`Команда «${healCommand}» скопирована!`, false);
                }
                if (button && button.isConnected) {
                    button.classList.add('copied');
                    button.textContent = '✓';
                    setTimeout(() => {
                        if (button && button.isConnected) {
                            button.classList.remove('copied');
                            button.textContent = '❤';
                        }
                    }, 1200);
                }
            } else {
                if (typeof UI !== 'undefined' && typeof UI.showToast === 'function') {
                    UI.showToast(`Не удалось скопировать: ${healCommand}`, true);
                }
            }
        },

        /* ---------------------------------------------------------- */
        /* UI                                                          */
        /* ---------------------------------------------------------- */

        /** Кнопка «Пати» в FAB-меню (modules/auction.js — тот же паттерн). */
        init() {
            // Перезапуск скрипта (single-instance guard в main.js) не убивает
            // таймеры старого инстанса: два интервала HP и два observer'а =
            // двойной POST state на наш сервер. v11.6.3c: destroy() гасит и
            // интервал, и PerformanceObserver; stopHpSync() — фолбэк для
            // инстанса, поднятого старой версией скрипта.
            const prev = G.__LEGION__?.Party;
            if (prev && prev !== this) {
                try {
                    if (typeof prev.destroy === 'function') prev.destroy();
                    else prev.stopHpSync?.();
                } catch (e) {}
            }

            // v11.6.6: пытаемся навеситься на живой канал игры как можно
            // раньше — до того, как LGLiveLink переоткроется (смена вкладки,
            // реконнект). Если он откроется после нашего boot, событие `me`
            // пойдёт уже в _onHeroUpdate без запросов к /api/me.
            this._hookLiveLink();

            const btn = document.getElementById(DOM_IDS.btnParty) || document.getElementById('btn-party');
            btn?.addEventListener('click', () => this.open());

            // Скрипт мог загрузиться при уже активной пати (перезагрузка
            // страницы, повторная инъекция): панель поднимаем сразу.
            if (this._readState()) this.startHpSync();
        },

        /**
         * Копирование кода приглашения. navigator.clipboard требует secure
         * context и разрешения — при отказе выделяем текст в поле, чтобы
         * пользователь скопировал его вручную (Ctrl+C).
         */
        async _copy(text, fallbackEl = null) {
            const value = String(text ?? '');
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(value);
                    return true;
                }
            } catch (e) {
                dbg('[PARTY] clipboard.writeText недоступен:', e);
            }

            if (fallbackEl) {
                try {
                    fallbackEl.focus();
                    fallbackEl.select();
                    if (typeof fallbackEl.setSelectionRange === 'function') {
                        fallbackEl.setSelectionRange(0, value.length);
                    }
                } catch (e) {
                    dbg('[PARTY] выделить текст не удалось:', e);
                }
                return false;
            }

            // Совсем старый браузер без Clipboard API: execCommand-фолбэк.
            try {
                const ta = document.createElement('textarea');
                ta.value = value;
                ta.style.cssText = 'position:fixed; top:-1000px; left:-1000px; opacity:0;';
                document.body.appendChild(ta);
                ta.select();
                const ok = document.execCommand('copy');
                ta.remove();
                return ok;
            } catch (e) {
                return false;
            }
        },

        async open() {
            const state = this.partyState();

            if (!state.party) {
                const modal = UI.showModal(this._modalHtmlEmpty(), { compact: true, customClass: 'party-modal' });
                if (!modal) return;
                this._bindEmpty(modal);
                // Ник отрисован синхронно (мог уйти в фолбэк LG_CH.login):
                // дозапрашиваем /api/me в фоне и правим только текстовый узел.
                this._refreshSelfNick(modal);
                return;
            }

            const modal = UI.showModal(this._modalHtmlParty(state.party, state.isOwner), { compact: true, customClass: 'party-modal' });
            if (!modal) return;
            this._bindParty(modal, state.party);
            // Список участников — отдельным запросом: модалка открывается
            // сразу, а members может ответить 401 (сессию убили) или упасть
            // по сети. Ошибка не должна ломать само окно.
            this._refreshMembers(modal).catch((e) => dbg('[PARTY] members:', e));
        },

        /**
         * Догоняющий запрос ника для пустого состояния (ТЗ 11.6.0a.3).
         *
         * _modalHtmlEmpty() рендерится синхронно, а _fetchMe() асинхронный:
         * при первом открытии _cachedLogin пуст, поэтому «Вы: …» показывал
         * _channelLogin() — логин Twitch-канала вместо игрового ника. Здесь
         * запускаем фоновый GET /api/me и, когда он ответит, меняем ТОЛЬКО
         * textContent узла .party-self-nick.
         *
         * Полная перерисовка модалки запрещена: пользователь может уже
         * печатать код приглашения, innerHTML-рендер собьёт фокус и каретку.
         *
         * Пока запрос в полёте, повторный open() его переиспользует
         * (_selfNickFetch), а если ник уже кэширован — сеть не трогаем.
         *
         * @param {HTMLElement|null} modal окно, отрисованное в open()
         */
        _refreshSelfNick(modal = null) {
            if (this._cachedLogin) return;     // ник уже известен — фетч не нужен
            if (this._selfNickFetch) return;   // запрос уже в полёте

            this._selfNickFetch = this._fetchMe()
                .then((me) => {
                    const nick = String(me?.login || '').trim();
                    // И /api/me, и LG_CH.login молчат: оставляем то, что
                    // отрисовано («—» или прежний фолбэк), не стираем ник.
                    if (!nick) return;

                    // Окно могли закрыть — тогда обновлять нечего (узла нет).
                    // Если его успели открыть заново, новый рендер тоже
                    // показал фолбэк, поэтому берём актуальный узел из DOM.
                    const el = (modal && modal.isConnected)
                        ? modal.querySelector('.party-self-nick')
                        : document.querySelector('.party-self-nick');
                    if (el) el.textContent = nick;
                })
                .catch((e) => {
                    // _fetchMe() ловит свои ошибки сам (фолбэк LG_CH.login);
                    // сюда попадаем только при неожиданном сбое внутри.
                    console.warn('[PARTY] фоновый /api/me не ответил:', e);
                })
                .finally(() => {
                    this._selfNickFetch = null;
                });
        },

        /** Обрезка groupId для заголовка: первые 8 символов + «…». */
        _shortId(groupId) {
            const id = String(groupId || '');
            return id.length > 8 ? `${id.slice(0, 8)}…` : (id || '—');
        },

        /** Компактный крестик: правый верхний угол заголовка (h2 = flex). */
        _closeBtn() {
            return `<button class="custom-close party-close" id="custom-close-btn"
                style="font-size:16px; padding:4px 8px; line-height:1; margin-left:auto;"
                title="Закрыть">×</button>`;
        },

        /** Секция «УЧАСТНИКИ»: список заполняет _refreshMembers(). */
        _membersSection() {
            return `<div>
                <div class="${this.MUTED_CLASS}">Участники</div>
                <div id="party-members" style="display:flex; flex-direction:column; max-height:180px; overflow-y:auto;">
                    <div style="font-size:12px; color:#888;">Загрузка…</div>
                </div>
            </div>`;
        },

        /** Строка участника: «• <login> (вы|owner|member)» + «Кикнуть». */
        _memberRow(member, canKick) {
            const login = Utils.escapeHtml(member.login || '?');
            const labels = [];
            if (member.self) labels.push('вы');
            labels.push(member.role === 'owner' ? 'owner' : 'member');

            // Кик — только у владельца и только для чужих строк. memberId
            // храним в data-атрибуте: sessionId клиенту больше не приходит.
            const kick = (canKick && !member.self && member.memberId)
                ? `<button data-party-kick="${Utils.escapeHtml(member.memberId)}" class="${this.DANGER_BTN_CLASS} party-btn-sm">Кикнуть</button>`
                : '';

            return `<div style="display:flex; align-items:center; gap:8px; padding:4px 0; font-size:13px;">
                        <span style="flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">• ${login} <span style="color:#888;">(${labels.join(', ')})</span></span>
                        ${kick}
                    </div>`;
        },

        /** Состояние «нет пати»: создать либо присоединиться по коду приглашения. */
        _modalHtmlEmpty() {
            const nick = this._defaultNick();
            const safeNick = Utils.escapeHtml(nick || '—');

            return `
                <h2>👥 Пати ${this._closeBtn()}</h2>
                <div style="display:flex; flex-direction:column; gap:14px; padding:6px 2px;">
                    <div>
                        <div class="${this.MUTED_CLASS}">Создать пати</div>
                        <div style="display:flex; align-items:center; gap:8px;">
                            <div style="flex:1; min-width:0; font-size:13px; color:#ccc; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                                Вы: <b class="party-self-nick">${safeNick}</b>
                            </div>
                            <button id="party-create-btn" class="${this.BTN_CLASS}">Создать</button>
                        </div>
                    </div>
                    <div class="party-sep">
                        <div class="${this.MUTED_CLASS}">Код приглашения</div>
                        <div class="party-field">
                            <input id="party-join-token" type="text" autocomplete="off" spellcheck="false"
                                placeholder="Вставьте код приглашения" class="${this.INPUT_CLASS}">
                            <button id="party-join-btn" class="${this.BTN_CLASS}">Присоединиться</button>
                        </div>
                    </div>
                    <div id="party-error" class="party-error"></div>
                </div>
            `;
        },

        /**
         * Состояние «в пати». owner видит полный код приглашения, ротацию и
         * кик; member — только состав и выход.
         */
        _modalHtmlParty(party, isOwner) {
            const safeLogin = Utils.escapeHtml(party.login || '—');
            const shortId = Utils.escapeHtml(this._shortId(party.groupId));

            const tokenBlock = isOwner ? `
                    <div>
                        <div class="${this.MUTED_CLASS}">Код приглашения</div>
                        <div class="party-field">
                            <input id="party-token-input" type="text" readonly value="${Utils.escapeHtml(party.inviteToken || '')}"
                                class="${this.TOKEN_INPUT_CLASS}">
                            <button id="party-copy-token" class="${this.BTN_CLASS}">Копировать</button>
                        </div>
                    </div>` : '';

            const rotateBtn = isOwner
                ? `<button id="party-rotate-btn" class="${this.BTN_CLASS}">Перевыпустить код</button>`
                : '';

            return `
                <h2>👥 Пати ${this._closeBtn()}</h2>
                <div style="display:flex; flex-direction:column; gap:12px; padding:6px 2px; overflow-y:auto;">
                    <div style="font-size:12px; color:#ccc; line-height:1.5;">
                        <div>Группа: <b style="color:#ffcf6a;">${shortId}</b></div>
                        <div>Вы: <b style="color:#ffcf6a;">${safeLogin}</b>${isOwner ? ' (owner)' : ''}</div>
                    </div>
                    ${tokenBlock}
                    ${this._membersSection()}
                    <div class="party-sep" style="display:flex; gap:8px; flex-wrap:wrap;">
                        <button id="party-refresh-btn" class="${this.BTN_CLASS}">Обновить</button>
                        ${rotateBtn}
                        <button id="party-leave-btn" class="${this.DANGER_BTN_CLASS} party-btn-lg">Покинуть пати</button>
                    </div>
                    <div id="party-error" class="party-error"></div>
                </div>
            `;
        },

        /** Перезагружает список участников в уже открытую модалку. */
        async _refreshMembers(modal) {
            const box = modal?.querySelector('#party-members');
            if (!box) return;

            try {
                const members = await this.partyMembers();
                if (!box.isConnected) return;
                const isOwner = this.partyState().isOwner;
                box.innerHTML = members.length
                    ? members.map((m) => this._memberRow(m, isOwner)).join('')
                    : '<div style="color:#888; font-size:12px; padding:6px;">В пати пока никого нет</div>';
            } catch (e) {
                // 401 = сессию убили (кик/выход владельца): показываем текст
                // прямо в списке, иначе он навсегда останется «Загрузка…».
                if (box.isConnected) {
                    box.innerHTML = `<div style="color:#ff8fa3; font-size:12px; padding:6px;">${Utils.escapeHtml(e?.message || 'Не удалось загрузить участников')}</div>`;
                }
                dbg('[PARTY] members:', e);
            }
        },

        /**
         * Обёртка для кнопок: блокирует её на время запроса и показывает
         * ошибку в блоке #party-error (он живёт до перерисовки модалки).
         *
         * @param {HTMLButtonElement|null} btn
         * @param {HTMLElement|null} errorBox
         * @param {() => Promise<void>} fn
         * @param {string} [busyText] текст на время запроса (защита от двойного
         *   клика: «Создать»/«Присоединиться» ждут /api/me, это до секунды)
         */
        async _runAction(btn, errorBox, fn, busyText = '') {
            const prevText = btn ? btn.textContent : '';
            if (btn) {
                btn.disabled = true;
                if (busyText) btn.textContent = busyText;
            }
            if (errorBox) errorBox.textContent = '';
            try {
                await fn();
            } catch (e) {
                dbg('[PARTY] Ошибка действия:', e);
                const msg = e.message || 'Неизвестная ошибка';
                if (errorBox) errorBox.textContent = msg;
                else UI.showToast(msg, true);
            } finally {
                if (btn) {
                    btn.disabled = false;
                    if (busyText) btn.textContent = prevText;
                }
            }
        },

        /** Обработчики состояния «нет пати». */
        _bindEmpty(modal) {
            const errorBox = modal.querySelector('#party-error');
            const createBtn = modal.querySelector('#party-create-btn');
            const joinBtn = modal.querySelector('#party-join-btn');

            // Ник НЕ читается здесь: partyCreate()/partyJoin() сами берут его
            // из /api/me в момент клика (модалка может висеть часами), а до
            // ответа кнопка заблокирована и показывает «...».
            createBtn?.addEventListener('click', () => this._runAction(createBtn, errorBox, async () => {
                const party = await this.partyCreate();
                UI.showToast(`Пати создана: ${this._shortId(party.groupId)}`);
                await this.open();
            }, '...'));

            joinBtn?.addEventListener('click', () => {
                const token = (modal.querySelector('#party-join-token')?.value || '').trim();
                return this._runAction(joinBtn, errorBox, async () => {
                    const party = await this.partyJoin(token);
                    UI.showToast(`Вы вошли в пати как ${party.login}`);
                    await this.open();
                }, '...');
            });
        },

        /** Обработчики состояния «в пати». */
        _bindParty(modal, party) {
            const errorBox = modal.querySelector('#party-error');

            modal.querySelector('#party-copy-token')?.addEventListener('click', async () => {
                const input = modal.querySelector('#party-token-input');
                const ok = await this._copy(party.inviteToken || '', input);
                UI.showToast(
                    ok ? 'Код приглашения скопирован' : 'Скопируйте код вручную (Ctrl+C)',
                    !ok
                );
            });

            const refreshBtn = modal.querySelector('#party-refresh-btn');
            refreshBtn?.addEventListener('click', () => this._runAction(refreshBtn, errorBox, async () => {
                await this._refreshMembers(modal);
            }));

            const rotateBtn = modal.querySelector('#party-rotate-btn');
            rotateBtn?.addEventListener('click', () => this._runAction(rotateBtn, errorBox, async () => {
                await this.partyRotateToken();
                UI.showToast('Код приглашения перевыпущен');
                // В модалке показан сам код — перерисовываем её целиком.
                await this.open();
            }));

            // Кик — делегирование: строки участников перерисовываются
            // после каждого обновления списка, отдельные слушатели текли бы.
            modal.querySelector('#party-members')?.addEventListener('click', (e) => {
                const btn = e.target.closest('[data-party-kick]');
                if (!btn) return;
                const memberId = btn.getAttribute('data-party-kick');
                return this._runAction(btn, errorBox, async () => {
                    await this.partyKick(memberId);
                    UI.showToast('Участник исключён');
                    await this._refreshMembers(modal);
                });
            });

            const leaveBtn = modal.querySelector('#party-leave-btn');
            leaveBtn?.addEventListener('click', () => this._runAction(leaveBtn, errorBox, async () => {
                const serverOk = await this.partyLeave();
                // Модалку в «нет пати» уже перерисовал _resetLocalState().
                // При недоступном сервере partyLeave показал предупреждение.
                if (serverOk) UI.showToast('Вы вышли из пати');
            }));
        }
    };
