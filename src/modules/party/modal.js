    // ============================================================
    // Party — часть modal.js (v11.7.2.1)
    // ============================================================
Object.assign(Party, {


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
                const value = String(party.inviteToken || '');
                let ok = false;
                try { ok = await Utils.copyText(value); } catch (e) { ok = false; }

                // Буфер недоступен — выделяем токен в поле для ручного Ctrl+C.
                if (!ok && input) {
                    try {
                        input.focus();
                        input.select();
                        if (typeof input.setSelectionRange === 'function') {
                            input.setSelectionRange(0, value.length);
                        }
                    } catch (e) {
                        dbg('[PARTY] выделить текст не удалось:', e);
                    }
                }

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
    });
