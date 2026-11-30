    // ============================================================
    // UI — часть settings.js (v11.7.2.1)
    // ============================================================
Object.assign(UI, {

        // ⚙️ Служебные настройки аддона: уведомления о версиях, боевой
        // ассистент, подсветка ников аддона и место входа в меню.
        openSettings() {
            // Разметка модалки — в core/ui-templates.js (UITemplates.settingsModal).
            const modal = this.showModal(UITemplates.settingsModal(), { compact: true });

            if (!modal) return;

            // v11.7.2: единый рекордер хоткеев закрепа и 8 зданий Города.
            // Живёт в замыкании модалки; closeModals() гасит его через
            // _stopBindRecording(), чтобы keydown не перехватывался после закрытия.
            this._initPocketCityBindRecorders(modal);

            // 11.6.1g: тумблер уведомлений о новых версиях.
            // Дефолт — включено (ключа в localStorage ещё нет). Значение читает
            // checkAddonUpdate() из main.js перед GM_notification.
            const notifyOn = Settings.get('updateNotify');
            const notifyChk = modal.querySelector('#modal-chk-update-notify');
            if (notifyChk) notifyChk.checked = notifyOn;
            notifyChk?.addEventListener('change', (e) => {
                Settings.set('updateNotify', !!e.target.checked);
            });

            // 11.6.2b: боевой ассистент в походах. Дефолт — включено;
            // значение читает CombatAssistant._tick() при каждом тике.
            const combatChk = modal.querySelector('#modal-chk-combat-assist');
            if (combatChk) {
                combatChk.checked = Settings.get('combatAssist');
                combatChk.addEventListener('change', (e) => {
                    Settings.set('combatAssist', !!e.target.checked);
                });
            }

            // 11.7.2: подсветка ников пользователей аддона (modules/addon-presence.js).
            // Дефолт — включено. После клика сразу перестраиваем CSS: при
            // выключении _applyStyles() очистит простыню и кэш, при включении —
            // вернёт правила из уже загруженного набора /users.
            const addonHlChk = modal.querySelector('#modal-chk-addon-hl');
            if (addonHlChk) {
                addonHlChk.checked = Settings.get('addonHighlight');
                addonHlChk.addEventListener('change', (e) => {
                    Settings.set('addonHighlight', !!e.target.checked);
                    try {
                        if (typeof AddonPresence !== 'undefined') AddonPresence._applyStyles();
                    } catch (err) {
                        dbg('[UI] подсветка ников: сбой переключения', err);
                    }
                });
            }

            // 11.7.0: автоскип боёв с обычными и элитными монстрами (.cm-dlg).
            // По умолчанию выключен. Наблюдатель из modules/pocket-city.js
            // поднимается и снимается сразу — без перезагрузки страницы.
            const monsterSkipChk = modal.querySelector('#modal-chk-auto-skip-monsters');
            if (monsterSkipChk) {
                monsterSkipChk.checked = Settings.get('autoSkipMonsters');
                monsterSkipChk.addEventListener('change', (e) => {
                    const isEnabled = !!e.target.checked;
                    // Сначала применяем к наблюдателю (работает даже если
                    // localStorage заблокирован), затем сохраняем выбор.
                    try {
                        if (isEnabled) PocketCity.startMonsterAutoSkip();
                        else PocketCity.stopMonsterAutoSkip();
                    } catch (err) {
                        dbg('[UI] автоскип монстров: сбой переключения', err);
                    }
                    Settings.set('autoSkipMonsters', isEnabled);
                });
            }

            // v11.7.3: ориентация и прозрачность мини-виджета «Карманный Город».
            // Оба контрола применяют значение сразу к живому виджету
            // (PocketCity.setWidgetOrientation/setWidgetOpacity): перезагрузка
            // страницы не нужна, а при закрытом виджете настройка просто
            // сохраняется до следующего закрепа.
            const pcOrientSel = modal.querySelector('#modal-sel-pc-widget-orient');
            if (pcOrientSel) {
                pcOrientSel.value = (typeof PocketCity !== 'undefined' && PocketCity.getWidgetOrientation)
                    ? PocketCity.getWidgetOrientation()
                    : (Settings.get('pocketCityWidgetOrientation') === 'horizontal' ? 'horizontal' : 'vertical');
                pcOrientSel.addEventListener('change', (e) => {
                    const value = e.target.value === 'horizontal' ? 'horizontal' : 'vertical';
                    try {
                        if (typeof PocketCity !== 'undefined' && PocketCity.setWidgetOrientation) {
                            PocketCity.setWidgetOrientation(value);
                        } else {
                            Settings.set('pocketCityWidgetOrientation', value);
                        }
                    } catch (err) {
                        dbg('[UI] мини-виджет Города: сбой смены ориентации', err);
                    }
                });
            }

            const pcOpacityRange = modal.querySelector('#modal-range-pc-widget-opacity');
            const pcOpacityVal = modal.querySelector('#modal-pc-widget-opacity-val');
            if (pcOpacityRange) {
                const currentOpacity = (typeof PocketCity !== 'undefined' && PocketCity.getWidgetOpacity)
                    ? PocketCity.getWidgetOpacity()
                    : (parseFloat(Settings.get('pocketCityWidgetOpacity')) || 1);
                const pct = Math.round(Math.min(1, Math.max(0.4, currentOpacity)) * 100);
                pcOpacityRange.value = String(pct);
                if (pcOpacityVal) pcOpacityVal.textContent = `${pct}%`;

                pcOpacityRange.addEventListener('input', (e) => {
                    const value = Math.min(100, Math.max(40, Math.round(Number(e.target.value) || 100)));
                    if (pcOpacityVal) pcOpacityVal.textContent = `${value}%`;
                    try {
                        if (typeof PocketCity !== 'undefined' && PocketCity.setWidgetOpacity) {
                            PocketCity.setWidgetOpacity(value / 100);
                        } else {
                            Settings.set('pocketCityWidgetOpacity', String(value / 100));
                        }
                    } catch (err) {
                        dbg('[UI] мини-виджет Города: сбой смены прозрачности', err);
                    }
                });
            }

            // ПАТЧ 11.6.5h / h.1: тумблер «📌 Кнопка аддона в нижнем меню игры».
            // Порядок операций важен: сначала применяем выключение к DOM, потом
            // пишем в хранилище, и только затем пересчитываем режим. Так выбор
            // сработает, даже если localStorage недоступен (setItem бросит
            // исключение) или syncNavButton() упадёт на полпути.
            const nativeChk = modal.querySelector('#modal-chk-native-fab');
            if (nativeChk) {
                nativeChk.checked = UI._nativeFabEnabled();
                nativeChk.addEventListener('change', (e) => {
                    const isEnabled = e.target.checked;

                    // 1. Принудительно применяем выключение к DOM — сразу, не
                    //    дожидаясь syncNavButton().
                    UI._nativeFabDisabled = !isEnabled;
                    if (!isEnabled) {
                        document.querySelectorAll('.lgu-nav-btn').forEach(el => el.remove());
                        UI.pruneFabDuplicates();
                        UI._setFabVisible(true);
                        UI._navMode = 'fab';
                    }

                    // 2. Сохраняем выбор (страховка на случай закрытого
                    //    хранилища: дубль остаётся в UI._nativeFabDisabled).
                    Settings.set('nativeFab', isEnabled);

                    // 3. Пересчитываем режим: при включении сюда же приходит
                    //    возврат кнопки в бар игры.
                    UI.syncNavButton();
                });
            }
        },


        // ------------------------------------------------------------
        // v11.7.2: ЕДИНЫЙ РЕКОРДЕР ХОТКЕЕВ «КАРМАННОГО ГОРОДА»
        //
        // Один и тот же механизм обслуживает закреп виджета и 8 зданий.
        // Клик по кнопке включает запись, Esc отменяет её без закрытия
        // модалки (capture-обработчик глушит событие до общего Esc ->
        // closeModals()), одиночные модификаторы игнорируются. Комбинация
        // нормализуется keybindCombo() по e.code (любая раскладка).
        //
        // Бинды зданий — JSON { [roomId]: combo } в localStorage
        // 'LEGION_POCKET_CITY_ROOM_BINDS'. При сохранении одинаковой
        // комбинации она снимается с прежнего слота, чтобы хоткей не
        // срабатывал на два действия.
        // ------------------------------------------------------------
        _initPocketCityBindRecorders(modal) {
            if (!modal) return;

            this._bindRecorders = [];
            this._bindRecording = false;
            this._bindRecordingOwner = null;
            this._bindCleanup = null;

            const pocketBtn = modal.querySelector('#modal-bind-pocket-city');
            if (pocketBtn) {
                this._registerBindRecorder({
                    btn: pocketBtn,
                    clearBtn: modal.querySelector('#modal-bind-pocket-city-clear'),
                    target: 'pocket',
                    labelEmpty: 'Не назначено',
                    get: () => {
                        try { return String(localStorage.getItem(POCKET_CITY_BIND_KEY) || '').trim(); }
                        catch (e) { return ''; }
                    },
                    set: (combo) => {
                        try {
                            localStorage.setItem(POCKET_CITY_BIND_KEY, combo || '');
                            return true;
                        } catch (e) {
                            dbg('[UI] не удалось сохранить хоткей Карманного Города', e);
                            return false;
                        }
                    }
                });
            }

            modal.querySelectorAll('.lg-room-bind-btn').forEach(btn => {
                const roomId = String(btn.dataset.room || '');
                if (!roomId) return;
                this._registerBindRecorder({
                    btn,
                    clearBtn: modal.querySelector(`.lg-room-bind-clear[data-room="${roomId}"]`),
                    target: `room:${roomId}`,
                    roomId,
                    labelEmpty: '—',
                    get: () => this._readRoomBinds()[roomId] || '',
                    set: (combo) => {
                        const map = this._readRoomBinds();
                        if (combo) map[roomId] = combo;
                        else delete map[roomId];
                        return this._writeRoomBinds(map);
                    }
                });
            });

            this._refreshBindLabels();
        },


        /** Один слот бинда: кнопка, сброс, чтение/запись значения и запись клавиши. */
        _registerBindRecorder(opts) {
            const self = this;
            const btn = opts.btn;
            const clearBtn = opts.clearBtn;
            const get = opts.get;
            const set = opts.set;
            const clear = opts.clear || (() => set(''));
            const labelEmpty = opts.labelEmpty || '—';
            let recording = false;

            const applyLabel = () => {
                const current = get() || '';
                btn.textContent = recording ? 'Нажмите...' : (current || labelEmpty);
                btn.classList.toggle('recording', recording);
                btn.title = recording
                    ? 'Нажмите комбинацию, Esc — отмена'
                    : (current ? `Комбинация: ${current}` : 'Назначить клавишу');
            };

            const onKeyDown = (e) => {
                if (!recording) return;
                // Модалку могли убрать мимо closeModals() — тихо снимаем запись.
                if (!btn.isConnected) { stop(); return; }

                if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    stop();
                    return;
                }
                // Одиночные модификаторы не фиксируем: ждём основную клавишу.
                if (isKeybindModifier(e)) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }
                const combo = keybindCombo(e);
                if (!combo) return;

                e.preventDefault();
                e.stopPropagation();
                stop();
                // Сначала снимаем ту же комбинацию с других слотов, затем
                // записываем её в текущий: один хоткей — одно действие.
                self._clearBindConflicts(combo, opts.target);
                const ok = set(combo);
                self._refreshBindLabels();
                UI.showToast(ok
                    ? `⌨️ Хоткей сохранён: ${combo}`
                    : 'Не удалось сохранить хоткей', !ok);
            };

            // function-декларация: onKeyDown ссылается на stop, а stop — на
            // onKeyDown; хойстинг убирает TDZ-вопрос при чтении кода.
            function stop() {
                recording = false;
                self._bindRecording = false;
                if (self._bindRecordingOwner === btn) self._bindRecordingOwner = null;
                if (self._bindCleanup === stop) self._bindCleanup = null;
                document.removeEventListener('keydown', onKeyDown, true);
                applyLabel();
            }

            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (recording) { stop(); return; }
                // Начать новую запись можно только после остановки прежней.
                self._stopBindRecording();
                recording = true;
                self._bindRecording = true;
                self._bindRecordingOwner = btn;
                self._bindCleanup = stop;
                self._refreshBindLabels();
                // capture: перехватываем раньше общего Esc -> UI.closeModals().
                document.addEventListener('keydown', onKeyDown, true);
            });

            if (clearBtn) {
                clearBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (recording) stop();
                    clear();
                    self._refreshBindLabels();
                    UI.showToast('⌨️ Хоткей сброшен');
                });
            }

            this._bindRecorders.push({ btn, refresh: applyLabel });
            applyLabel();
        },


        /** Бинды зданий: JSON { [roomId]: combo }, битые данные = пусто. */
        _readRoomBinds() {
            try {
                const raw = localStorage.getItem('LEGION_POCKET_CITY_ROOM_BINDS');
                if (!raw) return {};
                const parsed = JSON.parse(raw);
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
                const out = {};
                for (const [roomId, combo] of Object.entries(parsed)) {
                    if (typeof combo === 'string' && combo.trim()) out[roomId] = combo.trim();
                }
                return out;
            } catch (e) {
                return {};
            }
        },


        _writeRoomBinds(map) {
            try {
                localStorage.setItem('LEGION_POCKET_CITY_ROOM_BINDS', JSON.stringify(map || {}));
                return true;
            } catch (e) {
                dbg('[UI] не удалось сохранить хоткеи зданий Города', e);
                return false;
            }
        },


        /**
         * Снять комбинацию с других слотов, если она уже занята.
         * @param {string} combo  нормализованная комбинация
         * @param {string} target 'pocket' либо 'room:<id>' — текущий слот
         */
        _clearBindConflicts(combo, target) {
            if (!combo) return;
            let changed = false;
            const rooms = this._readRoomBinds();

            // Закреп виджета не должен делить клавишу с зданием.
            if (target !== 'pocket') {
                try {
                    if (String(localStorage.getItem(POCKET_CITY_BIND_KEY) || '').trim() === combo) {
                        localStorage.setItem(POCKET_CITY_BIND_KEY, '');
                        changed = true;
                    }
                } catch (e) {}
            }

            for (const roomId of Object.keys(rooms)) {
                if (target === `room:${roomId}`) continue;
                if (rooms[roomId] === combo) {
                    delete rooms[roomId];
                    changed = true;
                }
            }
            if (changed) this._writeRoomBinds(rooms);
        },


        /** Обновить подписи всех кнопок-рекордеров открытой модалки. */
        _refreshBindLabels() {
            if (!Array.isArray(this._bindRecorders)) return;
            this._bindRecorders.forEach(item => {
                try { item.refresh(); } catch (e) {}
            });
        },


        /** Снять активную запись хоткея (closeModals / повторное открытие). */
        _stopBindRecording() {
            this._bindRecording = false;
            this._bindRecordingOwner = null;
            const cleanup = this._bindCleanup;
            this._bindCleanup = null;
            if (typeof cleanup === 'function') cleanup();
        }
    });
