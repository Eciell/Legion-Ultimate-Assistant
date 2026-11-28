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
    // v11.7.2.1: декомпозиция — базовый объект. Части дополняют его
    // через Object.assign в файлах того же каталога.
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
        LOG_LIMIT: 100,
      // размер страницы догрузки (сервер: default 100, max 200)
        LOG_DOM_MAX: 500,
    // столько же строк хранит сервер (trimLog, maxRows=500)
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
        _hpTimer: null,
      // setInterval HP-синхронизации (фолбэк, 30 с)
        _hpBusy: false,
      // тик уже в работе (медленная сеть)
        _lastHpTick: 0,
      // Date.now() прошлого тика — троттлинг HP_TICK_MIN_MS
        _perfObserver: null,
 // PerformanceObserver: resource-записи /api/me, /api/qact
        // v11.6.6: живой канал игры (LGLiveLink) — штатный источник HP.
        _liveLinkHooked: false,
       // подписка через LiveLinkBridge стоит
        _liveLinkSeen: false,
         // пришло хотя бы одно событие `me`
        _liveLinkDead: false,
         // инстанс выключен (destroy) — события игнорируем
        _liveLinkUnsubscribe: null,
   // функция отписки LiveLinkBridge.subscribe
        _lastStates: null,
       // последний GET /party/:id/state (кэш панели)
        _lastSelfHp: null,
       // {hp, maxHp} последней отрисовки — фильтр повторов
        _cachedLogin: '',
    // последний ник из /api/me — для синхронного рендера
        // Промис фонового /api/me для .party-self-nick: повторные open() не
        // должны плодить одинаковые запросы, пока первый ещё в полёте.
        _selfNickFetch: null,

        // Контейнер HUD (v11.6.0g-2): HP-панель и журнал — его дети, поэтому
        // перетаскивание за заголовок двигает оба блока сразу.
        HUD_ID: `${RAND_ID}-party-hud`,

        _hudResizeBound: false,
 // слушатель resize навешен (clamp при смене размера)
        _onHudResize: null,
     // ссылка на обработчик resize — снимаем в destroy()
        // id панели с префиксом RAND_ID: чужие page-стили не должны её зацепить.
        PANEL_ID: `${RAND_ID}-party-hp-panel`,


        // Журнал боя: панель и состояние догрузки.
        LOG_PANEL_ID: `${RAND_ID}-party-log-panel`,

        _prevMe: null,
       // предыдущий снимок /api/me для детектора событий
        _logOpen: true,
      // панель развёрнута (свёрнутая не опрашивает сервер)
        _logBusy: false,
     // GET/POST журнала уже в полёте
        _logSince: 0,
        // nextSince с сервера (id последней известной строки)
        _logReady: false,
    // первичная загрузка (limit=100) выполнена
        _logBodyEl: null,
    // .party-log-body — кэш, чтобы не искать каждый тик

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

        _chatRepoll: false,
      // _pollChat() звали, пока тик был в полёте
        _chatFocusBound: false,
  // слушатели focus/visibilitychange навешены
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


        /** Адаптер GM-хранилища для общих Utils.loadSavedPos/savePos. */
        _posStore() {
            return {
                get: (key) => this._gmGet(key, null),
                set: (key, value) => this._gmSet(key, value),
                remove: (key) => this._gmSet(key, null)
            };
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

            const headers = { 'Content-Type': 'application/json' };
            // v11.6.0g-6: без этого заголовка сервер отвечает 401 — ключ
            // проверяется до роутинга, включая POST /party и /party/join.
            headers['X-Legion-Key'] = this.API_KEY;
            const state = this._readState();
            if (auth && state?.sessionId) {
                headers.Authorization = 'Bearer ' + state.sessionId;
            }

            return Utils.gmJson(method, url, {
                body: options.body,
                headers,
                timeout: this.REQUEST_TIMEOUT
            }).catch((err) => {
                // 401, 403, 404 на bearer-эндпоинте = сессия мертва или группа
                // не существует (кик, выход владельца, удалённая пати).
                // POST /party и POST /party/join идут с auth:false.
                if ((err.status === 401 || err.status === 403 || err.status === 404) && auth) {
                    this._resetLocalState();
                    if (state && !path.endsWith('/leave')) {
                        UI.showToast('Вы вышли из пати или группа распущена', true);
                    }
                }

                if (err.status) {
                    err.message = this._errorText(err.status, err.body, `HTTP ${err.status}`);
                    err.code = err.code || err.body?.error || null;
                    err.sessionExpired = err.body?.code === 'session_expired';
                }
                throw err;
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
            if (this._liveLinkUnsubscribe) {
                this._liveLinkHooked = true;
                this._liveLinkDead = false;
                return true;
            }

            // v11.7.2.1: единственный хук LGLiveLink.open живёт в
            // core/live-link.js. Здесь только подписка на событие `me`.
            this._liveLinkDead = false;
            this._liveLinkUnsubscribe = LiveLinkBridge.subscribe((hero) => {
                this._onHeroUpdate(hero);
            });
            this._liveLinkHooked = true;
            dbg('[PARTY] HP: подписались на LGLiveLink `me` через LiveLinkBridge');
            return true;
        },


        /** Снять подписку (destroy при перезапуске скрипта). */
        _unhookLiveLink() {
            if (this._liveLinkUnsubscribe) {
                try { this._liveLinkUnsubscribe(); } catch (e) {}
                this._liveLinkUnsubscribe = null;
            }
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
        }
    };
