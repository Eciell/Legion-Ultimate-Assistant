    // ============================================================
    // Party — часть hud.js (v11.7.2.1)
    // ============================================================
Object.assign(Party, {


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

            const pos = Utils.loadSavedPos(this.DRAG_KEY, null, this._posStore());
            if (!pos) {
                el.style.left = '';
                el.style.top = '';
                el.style.right = '20px';
                el.style.bottom = '';
                return;
            }

            el.style.left = `${Math.round(pos.left)}px`;
            el.style.top = `${Math.round(pos.top)}px`;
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

            const pos = Utils.clampPosition(
                el,
                { left, top },
                { width: rect.width, height: rect.height }
            );
            if (!pos) return;
            el.style.left = `${Math.round(pos.left)}px`;
            el.style.top = `${Math.round(pos.top)}px`;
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
                const pos = Utils.clampPosition(hud, {
                    left: drag.left + (e.clientX - drag.startX),
                    top: drag.top + (e.clientY - drag.startY)
                });
                if (!pos) return;
                hud.style.left = `${Math.round(pos.left)}px`;
                hud.style.top = `${Math.round(pos.top)}px`;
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
                    Utils.savePos(
                        this.DRAG_KEY,
                        { left: Math.round(left), top: Math.round(top) },
                        this._posStore()
                    );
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
        }
    });
