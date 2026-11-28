    // ============================================================
    // Party — часть feed.js (v11.7.2.1)
    // ============================================================
Object.assign(Party, {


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
            row.textContent = `[${Utils.formatClock(ev?.createdAt)}] ${ev?.login || '?'}: ${ev?.text || ''}`;
            return row;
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
                const timeStr = Utils.formatClock(m.at || Date.now());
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
        }
    });
