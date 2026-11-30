// ============================================================
// 6.5. МОДУЛЬ: КАРМАННЫЙ ГОРОД (modules/pocket-city.js)
// ============================================================
const PocketCity = (() => {
    const G = (typeof unsafeWindow !== 'undefined' && unsafeWindow) || window;

    const PocketCity = {
        // Ожидание готовности города (v11.6.4c). Два этапа:
        //   1) city.js грузится лениво по клику на вкладку «Город»;
        //   2) сам город строится уже асинхронно (townPrep/LGCityGL.load).
        CITY_POLL_MS: 100,
        CITY_LOAD_TIMEOUT_MS: 5000,
        CITY_READY_TIMEOUT_MS: 10000,
        // v11.6.4d: пауза перед возвратом — даём игре доиграть закрытие
        // панели здания (closePanel снимает .in, hidden ставит через 260 мс).
        RETURN_DELAY_MS: 320,
        // Отключение текущего наблюдателя закрытия здания (повторные клики
        // по «Карманному городу» не должны плодить watchers).
        _closeWatch: null,
        // v11.7.1: DOM компактного закреплённого виджета (см. pin()).
        _pinEl: null,
        // v11.7.2: активный keydown-обработчик хоткея закрепа (см. startKeyBind).
        _bindKeyHandler: null,

        // ---------------- 11.7.0: автоскип боёв с монстрами ----------------
        // Окно `.cm-dlg` — бой с обычным или элитным монстром. Работаем
        // только нативными кликами по кнопкам интерфейса: сетевых запросов
        // нет, window.fetch / LGMine не патчатся, поход и арена не трогаются.
        MONSTER_SKIP_CLICK_DELAY_MS: 100,
        _monsterObserver: null,
        _monsterRaf: 0,
        // Отложенные клики: гасятся в stopMonsterAutoSkip() / destroy().
        _monsterTimers: new Set(),

        // ---------------- 11.7.3: кнопка «Присоединиться» на плашке .gu-ga ----------------
        // Наблюдаем за овальной плашкой сбора в HUD и встраиваем компактную
        // кнопку прямо в неё. Фонового поллинга нет: сеть дёргаем
        // только при появлении/перерисовке плашки и кэшируем ответы.
        GATHER_ANN_CACHE_MS: 25000,
        // 429 у игры общий на все API: после отказа молчим, чтобы карточка
        // не загоняла себя в новый лимит повторными запросами.
        GATHER_ANN_RATE_LIMIT_MS: 30000,
        _gatherAnnObserver: null,
        _gatherAnnRaf: 0,
        // Поколение наблюдателя: ответы старых запросов не должны трогать
        // DOM/кэш после destroy() или повторного init().
        _gatherAnnEpoch: 0,
        // Кэш успешных ответов: { cm: { at, data }, run: { at, data } }.
        _gatherAnnCache: { cm: null, run: null },
        // In-flight promise, чтобы несколько карточек не слали дубли.
        _gatherAnnPending: { cm: null, run: null },
        // До какого времени молчим после 429 (отдельно для cm и run).
        _gatherAnn429Until: { cm: 0, run: 0 },
        // Карточки, для которых уже идёт fallback-запрос.
        _gatherAnnWaiting: new WeakSet(),
        // Ключ сбора -> 'busy' | 'joined'. Переживает перерисовку карточки.
        _gatherJoinState: new Map(),

        // Модалка со списком зданий: карточка -> нативное здание игры.
        open() {
            // Модалку берём из возврата showModal: её класс — с рандомным
            // префиксом (DOM_IDS.customModal), поэтому поиск
            // `.custom-modal:last-of-type` по документу ненадёжен.
            //
            // v11.6.6f: доступность гильдии считаем ДО рендера — карточка
            // «Гильдия» сразу рисуется в финальном состоянии, без мигания
            // «активна -> недоступна» после ответа /api/me.
            const guildLocked = PocketCity.isGuildLocked();
            const modal = UI.showModal(UITemplates.pocketCityModal(guildLocked));
            if (!modal) return;

            // v11.7.1: кнопка закрепа в шапке окна. Сворачивает Карманный
            // Город в компактный виджет (состояние сохраняется в localStorage).
            const pinBtn = modal.querySelector('#pocket-city-pin-btn');
            if (pinBtn) {
                pinBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    PocketCity.pin();
                });
            }

            PocketCity._bindRoomButtons(modal);
        },

        /**
         * Общие обработчики карточек-зданий для полного окна и мини-виджета.
         * Отдельный метод, чтобы закреплённый режим вёл себя ровно так же
         * (hover, тост для закрытой гильдии, нативное открытие здания).
         */
        _bindRoomButtons(container) {
            if (!container) return;
            container.querySelectorAll('.pocket-grid-btn').forEach(btn => {
                if (btn.dataset.lguBound === '1') return;
                btn.dataset.lguBound = '1';

                // Серая карточка «Гильдия» не должна «подпрыгивать» на hover.
                if (btn.getAttribute('aria-disabled') !== 'true') {
                    const compact = btn.classList.contains('pocket-grid-btn-compact');
                    btn.addEventListener('mouseenter', () => {
                        btn.style.transform = compact ? 'translateY(-1px)' : 'translateY(-3px)';
                        btn.style.boxShadow = compact
                            ? '0 3px 8px rgba(0,0,0,0.5)'
                            : '0 6px 15px rgba(0,0,0,0.5)';
                    });
                    btn.addEventListener('mouseleave', () => {
                        btn.style.transform = 'none';
                        btn.style.boxShadow = 'none';
                    });
                }

                btn.addEventListener('click', (e) => {
                    const el = e.currentTarget;
                    const room = el.getAttribute('data-room');
                    // Недоступную карточку гасим через aria-disabled, а не
                    // disabled: disabled-кнопка не присылает клик, и игрок не
                    // поймёт, почему карточка не реагирует. Здесь — тост.
                    if (el.getAttribute('aria-disabled') === 'true'
                        || (room === 'guild' && PocketCity.isGuildLocked())) {
                        UI.showToast('Гильдия пока недоступна вашему герою', true);
                        return;
                    }
                    UI.closeModals();
                    if (room) PocketCity.openBuilding(room);
                });
            });
        },

        // ============================================================
        // 6.5.p. РЕЖИМ ЗАКРЕПА «КАРМАННОГО ГОРОДА» (v11.7.1)
        //
        // Полное окно можно свернуть в компактный плавающий виджет:
        // кнопка «📌» в шапке модалки, состояние живёт в localStorage
        // ('LEGION_POCKET_CITY_PINNED'), позиция — в
        // ('LEGION_POCKET_CITY_POS'). Иконки и цвета зданий те же, что и
        // в большом окне (общий шаблон UITemplates), только 2 колонки без
        // подписей. Кнопка «⛶» разворачивает обратно в полное окно.
        // ============================================================

        /** Сохранён ли режим закрепа. Любая ошибка хранилища = «выключен». */
        isPinned() {
            return Settings.get('pocketCityPinned');
        },

        /** Запоминаем выбранный режим, чтобы он пережил перезагрузку страницы. */
        _setPinnedFlag(isPinned) {
            Settings.set('pocketCityPinned', !!isPinned);
        },

        // ------------------------------------------------------------
        // v11.7.3: ориентация и прозрачность мини-виджета
        //
        // Ориентация хранится в Settings.pocketCityWidgetOrientation
        // ('vertical' 2×4 по умолчанию / 'horizontal' 4×2), прозрачность — в
        // Settings.pocketCityWidgetOpacity (0.4–1). Обе настройки применяются
        // к живому виджету сразу: data-orient перестраивает сетку, а CSS-
        // переменная --lg-pc-opacity задаёт прозрачность. На :hover и
        // :focus-within CSS плавно поднимает её до 1, чтобы кнопки читались.
        // ------------------------------------------------------------
        WIDGET_OPACITY_MIN: 0.4,
        WIDGET_OPACITY_MAX: 1,

        /** Ориентация: всё, кроме явного 'horizontal', считаем вертикальной. */
        getWidgetOrientation() {
            return Settings.get('pocketCityWidgetOrientation') === 'horizontal'
                ? 'horizontal'
                : 'vertical';
        },

        /** Прозрачность 0.4–1; битое или пустое значение = 1. */
        getWidgetOpacity() {
            const raw = parseFloat(Settings.get('pocketCityWidgetOpacity'));
            if (!Number.isFinite(raw)) return PocketCity.WIDGET_OPACITY_MAX;
            return Math.min(PocketCity.WIDGET_OPACITY_MAX, Math.max(PocketCity.WIDGET_OPACITY_MIN, raw));
        },

        /**
         * Применить сохранённые настройки к виджету (или к переданному узлу):
         * data-orient для сетки и --lg-pc-opacity для прозрачности.
         * Иконка кнопки показывает, в какую сторону переключит клик.
         */
        applyWidgetSettings(el) {
            const node = el || PocketCity._pinEl;
            if (!node) return;
            const orient = PocketCity.getWidgetOrientation();
            node.dataset.orient = orient;
            node.style.setProperty('--lg-pc-opacity', String(PocketCity.getWidgetOpacity()));

            const orientBtn = node.querySelector('#lg-pc-widget-orient');
            if (orientBtn) {
                // Иконка показывает, куда переключит клик: ↔ — в горизонталь,
                // ↕ — обратно в вертикаль. Подсказка — по формулировке ТЗ.
                orientBtn.textContent = orient === 'horizontal' ? '↕' : '↔';
                orientBtn.title = 'Сменить ориентацию (горизонтальная / вертикальная)';
                orientBtn.setAttribute('aria-label', orientBtn.title);
            }
        },

        /**
         * Удержать виджет в видимой области: после смены ориентации ширина
         * меняется (188px -> min(380px, 100vw - 24px)), и правый край мог
         * уехать за экран. Позицию берём из фактического прямоугольника.
         */
        clampPinnedWidget() {
            const el = PocketCity._pinEl;
            if (!el || !el.isConnected) return;
            let current = null;
            try {
                const r = el.getBoundingClientRect();
                current = { left: Math.round(r.left), top: Math.round(r.top) };
            } catch (e) {
                current = null;
            }
            const pos = Utils.clampPosition(el, current, { margin: 8 });
            if (!pos) return;
            el.style.left = `${pos.left}px`;
            el.style.top = `${pos.top}px`;
            el.style.right = 'auto';
        },

        /**
         * Сменить ориентацию и сразу применить её к живому виджету.
         * @param {'vertical'|'horizontal'} orient
         */
        setWidgetOrientation(orient) {
            const value = orient === 'horizontal' ? 'horizontal' : 'vertical';
            Settings.set('pocketCityWidgetOrientation', value);
            if (PocketCity._pinEl) {
                PocketCity.applyWidgetSettings(PocketCity._pinEl);
                // Ширина изменилась — сразу удерживаем виджет на экране.
                PocketCity.clampPinnedWidget();
            }
            return value;
        },

        /** Переключить ориентацию (кнопка ↔/↕ в шапке виджета). */
        toggleWidgetOrientation() {
            return PocketCity.setWidgetOrientation(
                PocketCity.getWidgetOrientation() === 'horizontal' ? 'vertical' : 'horizontal'
            );
        },

        /**
         * Задать прозрачность (0.4–1) и применить к живому виджету.
         * @param {number|string} value доля от 1 либо проценты (40–100)
         */
        setWidgetOpacity(value) {
            let num = parseFloat(value);
            if (!Number.isFinite(num)) num = PocketCity.WIDGET_OPACITY_MAX;
            // UI настроек присылает проценты (40–100), код модуля — долю
            // (0.4–1). Всё, что меньше 40, считаем долей и ограничиваем ниже.
            if (num >= 40) num = num / 100;
            num = Math.min(PocketCity.WIDGET_OPACITY_MAX, Math.max(PocketCity.WIDGET_OPACITY_MIN, num));

            // Два знака после запятой: '0.4', '0.75', '1'.
            const stored = String(Math.round(num * 100) / 100);
            Settings.set('pocketCityWidgetOpacity', stored);
            if (PocketCity._pinEl) {
                PocketCity._pinEl.style.setProperty('--lg-pc-opacity', stored);
            }
            return stored;
        },

        /** Закрепить: закрыть полное окно и показать мини-виджет. */
        pin() {
            PocketCity._setPinnedFlag(true);
            UI.closeModals();
            PocketCity.showPinnedWidget();
        },

        /**
         * Открепить и спрятать виджет.
         * @param {boolean} reopenOpenModal true — сразу развернуть полное окно
         *   (кнопка «⛶»); false — просто убрать виджет (кнопка «✖»).
         */
        unpin(reopenOpenModal = false) {
            PocketCity._setPinnedFlag(false);
            PocketCity.hidePinnedWidget();
            if (reopenOpenModal) PocketCity.open();
        },

        /**
         * Рисует компактный виджет (если уже на экране — ничего не делает).
         * Позиция и перетаскивание — через UI.makeDraggable, ключ
         * LEGION_POCKET_CITY_POS (общий паттерн с HUD профиля).
         */
        showPinnedWidget() {
            let el = PocketCity._pinEl;
            if (el && el.isConnected) return el;
            if (!document.body) return null;

            el = document.createElement('div');
            el.id = 'lg-pocket-city-widget';
            el.className = 'lg-pocket-city-widget';
            el.innerHTML = UITemplates.pocketCityPinnedWidget(PocketCity.isGuildLocked());
            document.body.appendChild(el);
            PocketCity._pinEl = el;

            // v11.7.3: ориентация и прозрачность применяются до восстановления
            // позиции — clampPosition считает уже финальную ширину сетки.
            PocketCity.applyWidgetSettings(el);

            // Восстановление позиции: clampPosition не даёт виджету уехать
            // за пределы экрана после смены разрешения/зума.
            const pos = Utils.clampPosition(el, Utils.loadSavedPos('LEGION_POCKET_CITY_POS'));
            if (pos) {
                el.style.left = `${pos.left}px`;
                el.style.top = `${pos.top}px`;
                el.style.right = 'auto';
            }

            UI.makeDraggable(el, '.lg-pc-widget-head', 'LEGION_POCKET_CITY_POS');

            const expandBtn = el.querySelector('#lg-pc-widget-expand');
            if (expandBtn) {
                expandBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    PocketCity.unpin(true);
                });
            }
            const closeBtn = el.querySelector('#lg-pc-widget-close');
            if (closeBtn) {
                closeBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    PocketCity.unpin(false);
                });
            }
            // v11.7.3: кнопка ↔/↕ меняет ориентацию 2×4 <-> 4×2 на месте.
            const orientBtn = el.querySelector('#lg-pc-widget-orient');
            if (orientBtn) {
                orientBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    PocketCity.toggleWidgetOrientation();
                });
            }

            PocketCity._bindRoomButtons(el);
            return el;
        },

        /** Убрать виджет с экрана (состояние закрепа не трогаем). */
        hidePinnedWidget() {
            const el = PocketCity._pinEl;
            if (el) {
                try { el.remove(); } catch (e) {}
            }
            PocketCity._pinEl = null;
            const stale = document.getElementById('lg-pocket-city-widget');
            if (stale) {
                try { stale.remove(); } catch (e) {}
            }
        },
        /**
         * Ждём выполнения условия, опрашивая его каждые CITY_POLL_MS.
         * true — дождались, false — истёк таймаут.
         */
        async waitFor(check, timeoutMs) {
            const deadline = Date.now() + timeoutMs;
            for (;;) {
                try {
                    if (check()) return true;
                } catch (e) { /* проверка не должна ломать ожидание */ }
                if (Date.now() >= deadline) return false;
                await new Promise(resolve => setTimeout(resolve, PocketCity.CITY_POLL_MS));
            }
        },
        /**
         * Готов ли город «по-настоящему» (v11.6.4c).
         *
         * LGCity появляется сразу после загрузки site/city.js, но его состояние
         * S создаётся только внутри LGCity.open(el, CX). До этого LGCity.panel(id)
         * и LGCity.room(id) — это `S && openPanel(id)`, то есть молчаливый no-op.
         * Из-за этого первый клик по зданию «уходил в молоко», а второй срабатывал
         * (город уже успевал построиться).
         *
         * Основной признак: в #tab-city есть .cy-room — его создаёт build()
         * одновременно с состоянием S. Запасной: методы-пробники LGCity
         * (debug/kw) возвращают null, пока S не создан.
         */
        isCityReady(pageWin) {
            const host = document.getElementById('tab-city');
            if (host && host.querySelector('.cy-room')) return true;
            const city = pageWin && pageWin.LGCity;
            if (!city) return false;
            for (const probe of ['debug', 'kw']) {
                try {
                    if (typeof city[probe] === 'function' && city[probe]()) return true;
                } catch (e) { /* метод-пробник может быть недоступен */ }
            }
            return false;
        },
        /**
         * Открыта ли шахта (v11.6.4d).
         *
         * В игре нет вкладки data-tab="mine": mine.js монтирует полноэкранный
         * оверлей `.mn` и вешает на body класс `mn-on`. Этот оверлей остаётся
         * поверх вкладки «Город» и после открытия здания — панель здания
         * (.cy-room) лежит выше него (z-index 200).
         */
        isMineOpen() {
            return document.body.classList.contains('mn-on') && !!document.querySelector('.mn');
        },
        /**
         * id активной вкладки игры без префикса: city / quest / hero / ...
         * app.js: tab() держит класс `.on` на элементах `.tab`.
         */
        activeTabId() {
            const on = document.querySelector('.tab.on');
            return on && on.id ? String(on.id).replace(/^tab-/, '') : '';
        },
        /**
         * Ждём закрытия окна нативного здания и возвращаем игрока туда,
         * откуда он пришёл (v11.6.4d).
         *
         * Панель здания — это `.cy-room` внутри #tab-city: openPanel() снимает
         * hidden и добавляет `.in`, closePanel() снимает `.in` (hidden ставит
         * через 260 мс). Наблюдаем атрибуты самой панели, поэтому ловим и
         * кнопку «Выйти», и Esc, и любые другие пути закрытия.
         */
        watchBuildingClose(from) {
            if (PocketCity._closeWatch) {
                try { PocketCity._closeWatch(); } catch (e) {}
                PocketCity._closeWatch = null;
            }
            const room = document.querySelector('#tab-city .cy-room');
            if (!room) return;

            let timer = 0;
            let observer = null;
            let done = false;
            const isOpen = () => !!(room.isConnected && !room.hidden && room.classList.contains('in'));
            const cleanup = () => {
                if (observer) { observer.disconnect(); observer = null; }
                if (timer) { clearTimeout(timer); timer = 0; }
                if (PocketCity._closeWatch === cleanup) PocketCity._closeWatch = null;
            };
            const finish = () => {
                if (done) return;
                done = true;
                cleanup();
                PocketCity.restoreAfterBuilding(from);
            };
            const check = () => {
                if (done) return;
                if (!room.isConnected) { finish(); return; }
                if (isOpen()) {
                    // Панель открыта (или уже открыли другое здание) — ждём дальше.
                    if (timer) { clearTimeout(timer); timer = 0; }
                    return;
                }
                if (timer) return;
                timer = setTimeout(() => {
                    timer = 0;
                    if (done) return;
                    if (isOpen()) return; // успели открыть другое здание
                    finish();
                }, PocketCity.RETURN_DELAY_MS);
            };

            try {
                observer = new MutationObserver(check);
                observer.observe(room, { attributes: true, attributeFilter: ['hidden', 'class', 'data-b'] });
            } catch (e) {
                dbg('Не удалось отследить закрытие здания:', e);
                return;
            }
            PocketCity._closeWatch = cleanup;
            check();
        },
        /**
         * Возврат после закрытия здания (v11.6.4d).
         *
         * Шахта: оверлей `.mn` всё это время лежал под панелью, поэтому вкладку
         * не трогаем — иначе «В город» из шахты (LGCity.wake) перестанет будить
         * город. Возвращаем нативный чат LGChatOne в шахту и гасим городской
         * слой через LGCity.sleep() — ровно так это делает openMine().
         *
         * Обычная вкладка: кликаем её кнопку — это штатный tab() игры.
         * window.tab в игре НЕ глобальный, поэтому клик надёжнее вызова.
         */
        restoreAfterBuilding(from) {
            if (!from) return;
            const pageWin = (typeof G !== 'undefined' && G) ? G : window;

            if (from.inMine && PocketCity.isMineOpen()) {
                // Нативный чат шахты (LGChatOne) игра открывает сама.
                const city = pageWin.LGCity;
                // Гасим городской слой только пока игра всё ещё на вкладке
                // «Город» (шахта всегда лежит поверх неё). Иначе не мешаем.
                if (PocketCity.activeTabId() === 'city' && city && typeof city.sleep === 'function') {
                    try { city.sleep(); } catch (e) { dbg('LGCity.sleep после здания:', e); }
                }
                dbg('Здание закрыто — вернулись в шахту.');
                return;
            }

            // Шахту успели закрыть (или её не было) — возвращаем вкладку игры.
            const want = String(from.tab || '');
            if (!want || want === 'city') return;
            // Игрок уже сам переключился — не перебиваем его выбор.
            if (PocketCity.activeTabId() !== 'city') return;
            const btn = document.querySelector(`.tabs button[data-tab="${want}"]`);
            if (btn && !btn.hidden) {
                try { btn.click(); } catch (e) { dbg(`Возврат на вкладку «${want}» не сработал:`, e); }
            }
        },
        /**
         * Роутер карточек Карманного Города (v11.6.6f).
         *
         * «guild» — окно гильдий альянса (LGGuilds), всё остальное — нативные
         * здания города через openNativeBuilding().
         */
        openBuilding(roomId) {
            if (roomId === 'guild') return PocketCity.openGuild();
            return PocketCity.openNativeBuilding(roomId);
        },
        /**
         * Окно гильдий альянса из Карманного Города (v11.6.6f).
         *
         * Гильдии живут не в городе, а в отдельном модуле игры
         * (site/guilds.js -> window.LGGuilds), поэтому городской конвейер
         * (вкладка «Город», LGCity.panel, ожидание .cy-room) здесь не нужен:
         * окно открывается из любой локации. Кнопка «Гильдия» в игровом HUD
         * (#gu-hud [data-gu="guild"]) делает ровно то же самое:
         * LGGuilds.open({ big: true }).
         */
        openGuild() {
            const pageWin = (typeof G !== 'undefined' && G) ? G : window;

            // 1. Нативный API модуля гильдий — основной путь.
            const guilds = pageWin.LGGuilds;
            if (guilds && typeof guilds.open === 'function') {
                try {
                    guilds.open({ big: true });
                    dbg('Гильдии открыты через LGGuilds.open()');
                    return;
                } catch (e) {
                    // Не падаем: у игры бывают версии, где окно ещё не готово.
                    dbg('LGGuilds.open() не сработал:', e);
                }
            }

            // 2. Фолбэк — клик по нативной кнопке входа. Их две:
            //    #gu-hud [data-gu="guild"] — шапка игры (app.js);
            //    .cy-hud .gl-entry — вход, который guilds.js сам дорисовывает
            //    в шапку города (есть только на вкладке «Город»).
            const btn = document.querySelector('#gu-hud [data-gu="guild"], .cy-hud .gl-entry');
            if (btn) {
                try {
                    btn.click();
                    dbg('Гильдии открыты кликом по нативной кнопке');
                    return;
                } catch (e) {
                    dbg('Клик по нативной кнопке гильдий не сработал:', e);
                }
            }

            UI.showToast('Окно гильдии недоступно', true);
        },
        /**
         * Недоступна ли гильдия герою (v11.6.6f).
         *
         * Флаг доступа держит сама игра: app.js (guOn) пускает в игровое меню
         * только при ME.user && ME.hero.gu && ME.hero.cy. Берём именно gu —
         * это флаг гильдий. Флаг города cy намеренно НЕ дублируем: в тюрьме и
         * во время похода город закрыт, но окно гильдий у игрока всё равно
         * должно открываться.
         *
         * Пока /api/me не пришёл (нет ME/hero) или поля gu нет вовсе
         * (undefined/null — флаг переименовали или убрали), считаем гильдию
         * доступной: иначе карточка была бы серой у всех подряд. Гасим только
         * явный «ноль»: false или 0.
         */
        isGuildLocked() {
            const pageWin = (typeof G !== 'undefined' && G) ? G : window;
            const me = pageWin.ME;
            const hero = me && me.hero;
            if (!hero || hero.gu == null) return false;
            return !hero.gu;
        },
        async openNativeBuilding(roomId) {
            dbg(`Открытие нативного здания «${roomId}»...`);

            // Игровые объекты (LGCity / __lgQuestContext / cityFiles) живут
            // в page-context: после @grant window — песочница, поэтому берём
            // unsafeWindow (G), как это уже делается в main.js.
            const pageWin = (typeof G !== 'undefined' && G) ? G : window;

            // 0. Запоминаем, откуда пришли (v11.6.4d), чтобы вернуться туда же
            // после закрытия здания. Шахта — оверлей `.mn`, а не вкладка,
            // поэтому она фиксируется отдельным флагом.
            const returnTo = { inMine: PocketCity.isMineOpen(), tab: PocketCity.activeTabId() };

            // 1. Обходим cityLocked (блокировку похода).
            // Шахту намеренно НЕ закрываем: она остаётся открытой под окном
            // здания (как у конкурента), иначе игрока выбрасывало из промысла.
            if (pageWin.__lgQuestContext && typeof pageWin.__lgQuestContext.openTown === 'function') {
                try { pageWin.__lgQuestContext.openTown('fair'); } catch (e) {}
            }

            // 2. Если игра когда-нибудь вынесет cityFiles в page-context —
            // догрузим скрипты сами. Сейчас это локальная функция app.js,
            // поэтому обычно ветка не срабатывает: загрузку запускает клик
            // по вкладке «Город» ниже.
            if (!pageWin.LGCity && typeof pageWin.cityFiles === 'function') {
                try { await pageWin.cityFiles(); } catch (e) {}
            }

            // 3. Принудительно переключаем вкладку на Город.
            // v11.7.2: если игрок УЖЕ в городе (типовой путь «Карманный
            // Город» -> «Аукцион» и другие здания), повторный клик по
            // вкладке не нужен: игра заново строит HUD/город, а старые
            // кнопки остаются в DOM — отсюда второй вход в меню аддона.
            const alreadyInCity = PocketCity.activeTabId() === 'city';
            if (!alreadyInCity) {
                const cityTabBtn = document.querySelector('.tabs button[data-tab="city"]');
                if (cityTabBtn) {
                    cityTabBtn.hidden = false;
                    cityTabBtn.removeAttribute('aria-disabled');
                    cityTabBtn.classList.remove('tab-lock');
                    try { cityTabBtn.click(); } catch (e) {}
                }

                document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.id === 'tab-city'));
                document.querySelectorAll('.tabs button').forEach(b => {
                    const tab = b.dataset?.tab || b.getAttribute?.('data-tab');
                    if (tab === 'city') b.setAttribute('aria-current', 'page');
                    else b.removeAttribute('aria-current');
                });
            }

            // 4. Ждём появления LGCity: city.js грузится лениво первым кликом.
            if (!(await PocketCity.waitFor(() => !!pageWin.LGCity, PocketCity.CITY_LOAD_TIMEOUT_MS))) {
                dbg('LGCity не появился вовремя.');
                UI.showToast('Не удалось загрузить модуль города', true);
                return;
            }

            // 5. Ждём готовности города: LGCity.open(el, CX) строит S и .cy-room.
            // До этого panel()/room() — no-op, поэтому первый клик и терялся.
            if (!(await PocketCity.waitFor(() => PocketCity.isCityReady(pageWin), PocketCity.CITY_READY_TIMEOUT_MS))) {
                dbg('Город не загрузился вовремя.');
                UI.showToast('Город не загрузился вовремя', true);
                return;
            }

            // 5.1. v11.7.2: перед открытием панели здания (Аукцион и др.)
            // сверяем вход в меню аддона. Город к этому моменту готов, бар
            // уже существует, поэтому syncNavButton() удалит лишние FAB и
            // оставит активной единственную кнопку: встроенную «Аддон»,
            // если она видна, иначе плавающую. Второй экземпляр не создаётся.
            if (typeof UI !== 'undefined' && typeof UI.syncNavButton === 'function') {
                try { UI.syncNavButton(); } catch (e) { dbg('syncNavButton перед зданием:', e); }
            }

            // 6. Открываем здание нативным методом. openBuilding — на случай,
            // если игра добавит такой API; сейчас есть panel()/room()
            // (мгновенный openPanel) и goBuilding() (с подходом героя).
            const city = pageWin.LGCity;
            for (const method of ['openBuilding', 'panel', 'room', 'goBuilding']) {
                if (typeof city[method] !== 'function') continue;
                let opened = false;
                try {
                    city[method](roomId);
                    opened = true;
                } catch (err) {
                    dbg(`LGCity.${method}('${roomId}') не сработал:`, err);
                }
                if (!opened) continue;
                dbg(`Здание «${roomId}» открыто через LGCity.${method}()`);
                // Ждём закрытия панели (v11.6.4d) и возвращаем вкладку/шахту.
                PocketCity.watchBuildingClose(returnTo);
                return;
            }

            UI.showToast('Не удалось открыть здание', true);
        },

        // ============================================================
        // 6.5.x. АВТОСКИП БОЁВ С МОНСТРАМИ (v11.7.0)
        //
        // Тумблер «⏭️ Автоскип боёв с монстрами» в «⚙️ Настройках аддона»
        // (ключ localStorage 'LEGION_AUTO_SKIP_MONSTERS', реестр Settings
        // в core/constants.js). Работает только через нативный клик по
        // кнопкам окна `.cm-dlg`: никаких запросов, перехватов LGMine и
        // патчей window.fetch. Поход и арена не затрагиваются.
        // ============================================================

        /**
         * Включение автоскипа. Идемпотентно: повторный вызов не создаёт
         * второй MutationObserver (например, если открыть настройки дважды).
         */
        startMonsterAutoSkip() {
            if (PocketCity._monsterObserver) return true;
            if (typeof MutationObserver !== 'function' || !document.body) return false;

            const observer = new MutationObserver(() => PocketCity.scheduleMonsterSkip());
            // childList + subtree: окно .cm-dlg вставляется в body целиком, а
            // его кнопки дорисовываются позже. attributes/disabled нужен,
            // чтобы поймать момент, когда кнопка перестала быть disabled.
            observer.observe(document.body, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['disabled'],
            });
            PocketCity._monsterObserver = observer;

            // После «выкл → вкл» метки могли остаться на кнопках живого
            // диалога: без сброса проход уже не нажал бы «Пропустить».
            document.querySelectorAll('.cm-dlg [data-lgu-skipped]').forEach(el => {
                try { delete el.dataset.lguSkipped; } catch (e) {}
            });

            // Окно боя могло быть открыто ещё до включения тумблера —
            // мутации в этом случае не будет, проверяем сразу.
            PocketCity.scheduleMonsterSkip();
            dbg('Автоскип боёв с монстрами включён.');
            return true;
        },

        /**
         * Выключение автоскипа: снимаем наблюдатель, отменяем кадр и все
         * отложенные клики, чтобы после переключения тумблера ничего не нажалось.
         */
        stopMonsterAutoSkip() {
            if (PocketCity._monsterObserver) {
                try { PocketCity._monsterObserver.disconnect(); } catch (e) {}
                PocketCity._monsterObserver = null;
            }
            if (PocketCity._monsterRaf) {
                if (typeof cancelAnimationFrame === 'function') {
                    try { cancelAnimationFrame(PocketCity._monsterRaf); } catch (e) {}
                }
                clearTimeout(PocketCity._monsterRaf);
                PocketCity._monsterRaf = 0;
            }
            PocketCity._monsterTimers.forEach(timer => clearTimeout(timer));
            PocketCity._monsterTimers.clear();
            dbg('Автоскип боёв с монстрами выключен.');
        },

        /**
         * Троттлинг MutationObserver: в городе и бою мутации идут пачками,
         * поэтому один проход на кадр (requestAnimationFrame), лишние
         * вызовы склеиваются в один.
         */
        scheduleMonsterSkip() {
            if (!PocketCity._monsterObserver || PocketCity._monsterRaf) return;
            const run = () => {
                PocketCity._monsterRaf = 0;
                PocketCity.trySkipMonsterFight();
            };
            PocketCity._monsterRaf = (typeof requestAnimationFrame === 'function')
                ? requestAnimationFrame(run)
                : setTimeout(run, 16);
        },

        /**
         * Один проход по открытому окну боя с монстром.
         *
         * Порядок проверок:
         *   1) button[data-all] — «Пропустить всё»: полный скип цепочки
         *      элитного монстра (когда цепочка кончилась, кнопки нет);
         *   2) .cm-fight button[data-sp="skip"] — «Пропустить» одиночного боя.
         *
         * data-lguSkipped защищает от повторного клика, пока игра не закрыла
         * диалог: MutationObserver успевает вызвать проход несколько раз.
         */
        trySkipMonsterFight() {
            const dlg = document.querySelector('.cm-dlg');
            if (!dlg) return;

            let btn = dlg.querySelector('button[data-all]:not([disabled])');
            if (!btn) btn = dlg.querySelector('.cm-fight button[data-sp="skip"]:not([disabled])');
            if (!btn || btn.dataset.lguSkipped) return;

            btn.dataset.lguSkipped = '1';
            // 100 мс: клиент игры вешает обработчик click уже после рендера
            // диалога, поэтому мгновенный click() уходил бы в пустоту.
            const timer = setTimeout(() => {
                PocketCity._monsterTimers.delete(timer);
                // За эту задержку диалог мог закрыться — кликаем только
                // живую и всё ещё активную кнопку.
                if (btn.isConnected && !btn.disabled) {
                    try {
                        btn.click();
                        dbg('Автоскип: нажата кнопка пропуска боя.');
                    } catch (e) {
                        dbg('Автоскип: клик не прошёл:', e);
                    }
                }
            }, PocketCity.MONSTER_SKIP_CLICK_DELAY_MS);
            PocketCity._monsterTimers.add(timer);
        },

        // ============================================================
        // 6.5.y. КНОПКА «ПРИСОЕДИНИТЬСЯ» НА ПЛАШКЕ СБОРА (v11.7.3)
        //
        // Игра показывает активный сбор в овальной плашке
        // `#gu-hud .gu-ga` (текст — в `.gu-gat small`). Плашка сама —
        // <button>, поэтому встраиваем в неё третьим flex-элементом
        // span.lgu-ga-join с role="button" (вложенный <button> невалиден):
        //   • сеть не опрашиваем фоном — только пока плашка видима;
        //   • основной источник — G.LGGuildGather.list()[0] без запросов;
        //   • fallback — один запрос elist / guildrun с кэшем на 25 с;
        //   • состояние кнопки живёт в Map и переживает перерисовку плашки.
        // Чужие узлы игры (.gu-gai, .gu-gat, hidden, data-k) не трогаем.
        // ============================================================

        /** Поднять наблюдатель плашки сбора. Идемпотентно. */
        startGatherAnnWatch() {
            if (PocketCity._gatherAnnObserver) return true;
            if (typeof MutationObserver !== 'function' || !document.body) return false;

            const observer = new MutationObserver(() => PocketCity.scheduleGatherAnnScan());
            // #gu-hud игра может пересобрать целиком, поэтому слушаем body,
            // но разбор строго ограничен плашкой .gu-ga. Пачки мутаций
            // склеиваются в один проход через requestAnimationFrame.
            // hidden/style нужны потому, что при исчезновении сбора игра
            // только прячет плашку, не меняя её текст.
            observer.observe(document.body, {
                childList: true,
                subtree: true,
                characterData: true,
                attributes: true,
                attributeFilter: ['hidden', 'style'],
            });
            PocketCity._gatherAnnObserver = observer;

            // Плашка могла быть на экране ещё до запуска наблюдателя.
            PocketCity.scheduleGatherAnnScan();
            dbg('Кнопка «Присоединиться» на плашке сбора включена.');
            return true;
        },

        /** Снять наблюдатель, отменить кадр и очистить кэши/состояния. */
        stopGatherAnnWatch() {
            if (PocketCity._gatherAnnObserver) {
                try { PocketCity._gatherAnnObserver.disconnect(); } catch (e) {}
                PocketCity._gatherAnnObserver = null;
            }
            if (PocketCity._gatherAnnRaf) {
                if (typeof cancelAnimationFrame === 'function') {
                    try { cancelAnimationFrame(PocketCity._gatherAnnRaf); } catch (e) {}
                }
                clearTimeout(PocketCity._gatherAnnRaf);
                PocketCity._gatherAnnRaf = 0;
            }

            // Старые ответы сети больше не должны трогать DOM и кэш.
            PocketCity._gatherAnnEpoch += 1;
            PocketCity._gatherAnnPending.cm = null;
            PocketCity._gatherAnnPending.run = null;
            PocketCity._gatherAnnCache.cm = null;
            PocketCity._gatherAnnCache.run = null;
            PocketCity._gatherAnn429Until.cm = 0;
            PocketCity._gatherAnn429Until.run = 0;
            PocketCity._gatherAnnWaiting = new WeakSet();
            PocketCity._gatherJoinState.clear();

            document.querySelectorAll('#gu-hud .gu-ga').forEach(plate => {
                PocketCity._clearGatherJoinButton(plate);
            });
            dbg('Кнопка «Присоединиться» на плашке сбора выключена.');
        },

        /** Один проход на кадр: мутации HUD идут пачками. */
        scheduleGatherAnnScan() {
            if (!PocketCity._gatherAnnObserver || PocketCity._gatherAnnRaf) return;
            const run = () => {
                PocketCity._gatherAnnRaf = 0;
                PocketCity.scanGatherPlates();
            };
            PocketCity._gatherAnnRaf = (typeof requestAnimationFrame === 'function')
                ? requestAnimationFrame(run)
                : setTimeout(run, 16);
        },

        /** Пройти по живым плашкам сбора и дополнить их кнопкой. */
        scanGatherPlates() {
            if (!PocketCity._gatherAnnObserver) return;
            document.querySelectorAll('#gu-hud .gu-ga').forEach(plate => {
                PocketCity._scanGatherPlate(plate);
            });
        },

        /** Убрать нашу кнопку и вернуть плашке исходную ширину. */
        _clearGatherJoinButton(plate) {
            if (!plate) return;
            const btn = plate.querySelector('.lgu-ga-join[data-lgu-join="1"]');
            if (btn) {
                try { btn.remove(); } catch (e) {}
            }
            plate.classList.remove('lgu-has-join');
        },

        /** Разобрать одну плашку. Скрытую или пустую покидаем без кнопки. */
        _scanGatherPlate(plate) {
            if (!plate || !plate.isConnected) return;
            if (plate.hidden === true || plate.style.display === 'none') {
                PocketCity._clearGatherJoinButton(plate);
                return;
            }

            const textNode = plate.querySelector('.gu-gat small') || plate.querySelector('.gu-gat');
            const text = textNode ? String(textNode.textContent || '').replace(/\s+/g, ' ').trim() : '';
            if (!text) {
                PocketCity._clearGatherJoinButton(plate);
                return;
            }

            // Первый элемент списка — ровно то, что игра показала в плашке.
            const first = PocketCity._listGuildGathers()[0] || null;
            const kind = (first && (first.k || first.kind)) || PocketCity._bannerGatherKind(text);
            if (!kind) {
                PocketCity._clearGatherJoinButton(plate);
                return;
            }

            // Основной источник: игра уже знает активный сбор — 0 запросов.
            const fromGame = PocketCity._findGatherFromGame(kind);
            if (fromGame) {
                PocketCity._renderGatherJoinButton(plate, fromGame);
                return;
            }

            if (PocketCity._gatherAnnWaiting.has(plate)) return;
            PocketCity._gatherAnnWaiting.add(plate);

            const epoch = PocketCity._gatherAnnEpoch;
            PocketCity._resolveGatherFallback(kind, text)
                .then(gather => {
                    if (epoch !== PocketCity._gatherAnnEpoch) return;
                    if (!gather || !PocketCity._gatherAnnObserver) return;
                    if (!plate.isConnected) return;
                    if (plate.hidden === true || plate.style.display === 'none') return;

                    // Пока шёл запрос, игра могла переписать плашку.
                    const liveNode = plate.querySelector('.gu-gat small') || plate.querySelector('.gu-gat');
                    const liveText = liveNode
                        ? String(liveNode.textContent || '').replace(/\s+/g, ' ').trim()
                        : '';
                    const liveFirst = (PocketCity._listGuildGathers()[0] || null);
                    const liveKindName = (liveFirst && (liveFirst.k || liveFirst.kind))
                        || PocketCity._bannerGatherKind(liveText);
                    if (liveKindName !== kind) return;

                    PocketCity._renderGatherJoinButton(plate, gather);
                })
                .catch(e => dbg('Сбор HUD: fallback не сработал:', e))
                .finally(() => PocketCity._gatherAnnWaiting.delete(plate));
        },

        /** 'cm' — элитный монстр, 'run' — вылазка гильдии, '' — не сбор. */
        _bannerGatherKind(text) {
            const value = String(text || '');
            if (!value) return '';
            if (/элитн/i.test(value)) return 'cm';
            if (/вылазк/i.test(value)) return 'run';
            return '';
        },

        /** 'cm' — элитный монстр, 'run' — вылазка гильдии, '' — не сбор. */
        _gatherKindFromText(text) {
            const value = String(text || '');
            if (!value) return '';
            if (/элитн/i.test(value) && /сбор|групп/i.test(value)) return 'cm';
            if (/вылазк/i.test(value) && /сбор|собира/i.test(value)) return 'run';
            return '';
        },

        /** Вхождение названия сбора в текст уведомления (без регистра). */
        _textHasGather(text, what) {
            const needle = String(what || '').replace(/\s+/g, ' ').trim().toLowerCase();
            if (!needle) return false;
            return String(text || '').replace(/\s+/g, ' ').toLowerCase().includes(needle);
        },

        /** G.LGGuildGather.list() в нормализованный массив (любая ошибка = []). */
        _listGuildGathers() {
            try {
                const api = G && G.LGGuildGather;
                if (!api || typeof api.list !== 'function') return [];
                const raw = api.list();
                const out = [];
                const add = (item, kindHint) => {
                    if (!item || typeof item !== 'object') return;
                    out.push(kindHint && !item.k ? Object.assign({}, item, { k: kindHint }) : item);
                };

                if (Array.isArray(raw)) {
                    raw.forEach(item => add(item));
                } else if (raw && typeof raw === 'object') {
                    if (Array.isArray(raw.list)) {
                        raw.list.forEach(item => add(item));
                    } else {
                        if (Array.isArray(raw.cm)) raw.cm.forEach(item => add(item, 'cm'));
                        if (Array.isArray(raw.run)) raw.run.forEach(item => add(item, 'run'));
                    }
                }
                return out;
            } catch (e) {
                dbg('Сбор HUD: LGGuildGather.list() не сработал:', e);
                return [];
            }
        },

        /** Название сбора из разных вариантов полей игры. */
        _gatherWhat(gather) {
            return String((gather && (gather.what || gather.name || gather.title)) || '').trim();
        },

        /** id сбора из разных вариантов полей игры. */
        _gatherId(gather) {
            if (!gather || typeof gather !== 'object') return null;
            const raw = gather.id != null ? gather.id
                : (gather.eid != null ? gather.eid
                    : (gather.lid != null ? gather.lid
                        : (gather.gid != null ? gather.gid
                            : (gather.lobby && gather.lobby.id != null ? gather.lobby.id : null))));
            return raw == null || raw === '' ? null : raw;
        },

        /** Привести сбор игры к { kind, id, what, key }. */
        _normalizeGather(kind, gather) {
            const id = PocketCity._gatherId(gather);
            const what = PocketCity._gatherWhat(gather);
            return {
                kind,
                id,
                what,
                key: `${kind}:${id != null ? id : (what || 'current')}`,
            };
        },

        /**
         * Найти сбор в G.LGGuildGather.list()[0] — именно его игра показывает
         * в плашке. Без id (для ejoin он обязателен) возвращаем null, чтобы
         * вызывающий код пошёл в fallback.
         */
        _findGatherFromGame(kind) {
            const first = PocketCity._listGuildGathers()[0];
            if (!first) return null;
            const firstKind = first.k || first.kind;
            if (firstKind && firstKind !== kind) return null;

            const normalized = PocketCity._normalizeGather(kind, first);
            if (normalized.id == null) return null;
            return normalized;
        },

        /** Fallback-определение сбора: один запрос с кэшем и защитой от дублей. */
        async _resolveGatherFallback(kind, text) {
            if (kind === 'cm') {
                const list = await PocketCity._fetchCityMonLobbies();
                if (!Array.isArray(list)) return null;

                const open = list.filter(L => L && L.st === 'open' && !L.mine);
                if (!open.length) return null;

                const byName = open.find(L => PocketCity._textHasGather(text, L.name));
                const chosen = byName || (open.length === 1 ? open[0] : null);
                if (!chosen) return null;

                const normalized = PocketCity._normalizeGather('cm', chosen);
                return normalized.id != null ? normalized : null;
            }

            if (kind === 'run') {
                const plan = await PocketCity._fetchGuildRunPlan();
                if (!plan || plan.st !== 'gather') return null;
                const joined = Array.isArray(plan.joined) ? plan.joined.length > 0 : !!plan.joined;
                if (joined) return null;
                return PocketCity._normalizeGather('run', plan);
            }

            return null;
        },

        /** POST /api/citymon/act { op: 'elist' } с кэшем ~25 с и паузой на 429. */
        async _fetchCityMonLobbies() {
            const now = Date.now();
            const cache = PocketCity._gatherAnnCache.cm;
            if (cache && now - cache.at < PocketCity.GATHER_ANN_CACHE_MS) return cache.data;
            if (now < PocketCity._gatherAnn429Until.cm) return null;
            if (PocketCity._gatherAnnPending.cm) return PocketCity._gatherAnnPending.cm;

            const epoch = PocketCity._gatherAnnEpoch;
            const pending = (async () => {
                try {
                    const r = await Utils.fetchApi('/api/citymon/act', { op: 'elist' });
                    if (epoch !== PocketCity._gatherAnnEpoch) return null;
                    if (r && r.status === 429) {
                        PocketCity._gatherAnn429Until.cm = Date.now() + PocketCity.GATHER_ANN_RATE_LIMIT_MS;
                        return null;
                    }
                    if (!r || !r.ok || !Array.isArray(r.list)) {
                        // Отрицательный кэш: карточка перерисовывается раз в
                        // секунду, поэтому ошибку не повторяем до истечения TTL.
                        PocketCity._gatherAnnCache.cm = { at: Date.now(), data: [] };
                        return null;
                    }
                    PocketCity._gatherAnnCache.cm = { at: Date.now(), data: r.list };
                    return r.list;
                } catch (e) {
                    dbg('Сбор HUD: /api/citymon/act elist не сработал:', e);
                    PocketCity._gatherAnnCache.cm = { at: Date.now(), data: [] };
                    return null;
                }
            })();

            PocketCity._gatherAnnPending.cm = pending;
            try {
                return await pending;
            } finally {
                if (PocketCity._gatherAnnPending.cm === pending) PocketCity._gatherAnnPending.cm = null;
            }
        },

        /** GET /api/guildrun с кэшем ~25 с; возвращает plan или null. */
        async _fetchGuildRunPlan() {
            const now = Date.now();
            const cache = PocketCity._gatherAnnCache.run;
            if (cache && now - cache.at < PocketCity.GATHER_ANN_CACHE_MS) return cache.data;
            if (now < PocketCity._gatherAnn429Until.run) return null;
            if (PocketCity._gatherAnnPending.run) return PocketCity._gatherAnnPending.run;

            const epoch = PocketCity._gatherAnnEpoch;
            const pending = (async () => {
                try {
                    const r = await Utils.fetchApi('/api/guildrun', { method: 'GET' });
                    if (epoch !== PocketCity._gatherAnnEpoch) return null;
                    if (r && r.status === 429) {
                        PocketCity._gatherAnn429Until.run = Date.now() + PocketCity.GATHER_ANN_RATE_LIMIT_MS;
                        return null;
                    }
                    if (!r || !r.ok) {
                        PocketCity._gatherAnnCache.run = { at: Date.now(), data: null };
                        return null;
                    }

                    let plan = r.plan || (r.data && r.data.plan) || null;
                    if (plan && plan.joined == null && r.joined != null) {
                        // В разных сборках игры joined лежит рядом с plan.
                        plan = Object.assign({}, plan, { joined: r.joined });
                    }
                    if (plan && plan.st == null && r.st != null) {
                        plan = Object.assign({}, plan, { st: r.st });
                    }
                    PocketCity._gatherAnnCache.run = { at: Date.now(), data: plan };
                    return plan;
                } catch (e) {
                    dbg('Сбор HUD: /api/guildrun не сработал:', e);
                    PocketCity._gatherAnnCache.run = { at: Date.now(), data: null };
                    return null;
                }
            })();

            PocketCity._gatherAnnPending.run = pending;
            try {
                return await pending;
            } finally {
                if (PocketCity._gatherAnnPending.run === pending) PocketCity._gatherAnnPending.run = null;
            }
        },

        /** Вставить/обновить кнопку, сохранив состояние из Map. */
        _renderGatherJoinButton(plate, gather) {
            if (!plate || !gather) return;
            if (gather.kind === 'cm' && gather.id == null) return;

            let btn = plate.querySelector('.lgu-ga-join[data-lgu-join="1"]');
            if (!btn) {
                // Плашка игры — <button>, поэтому внутри неё только span
                // с role="button": вложенная кнопка была бы невалидным HTML.
                btn = document.createElement('span');
                btn.className = 'lgu-ga-join';
                btn.setAttribute('role', 'button');
                btn.setAttribute('tabindex', '0');
                btn.dataset.lguJoin = '1';
                btn.textContent = 'Присоединиться';

                const activate = (e) => {
                    // Клик не должен всплывать в игровой guClick и открывать
                    // окно гильдии — только наше присоединение.
                    e.preventDefault();
                    e.stopPropagation();
                    const current = btn._lguGather;
                    if (current) PocketCity._joinGather(btn, current);
                };
                btn.addEventListener('click', activate);
                btn.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
                        activate(e);
                    }
                });

                // Третий flex-элемент плашки: иконка, текст, наша кнопка.
                plate.appendChild(btn);
            }

            if (!plate.classList.contains('lgu-has-join')) {
                plate.classList.add('lgu-has-join');
            }

            btn._lguGather = gather;
            const state = PocketCity._gatherJoinState.get(gather.key);
            const joined = state === 'joined';
            const busy = state === 'busy';
            const wantDisabled = joined || busy;
            const wantText = joined ? 'Вы в сборе'
                : (busy ? 'Присоединяемся…' : 'Присоединиться');

            // Пишем только при реальном изменении: textContent = то же самое
            // создаёт мутацию и зациклил бы observer на каждом кадре.
            const hasDisabled = btn.getAttribute('aria-disabled') === 'true';
            if (wantDisabled !== hasDisabled) {
                if (wantDisabled) btn.setAttribute('aria-disabled', 'true');
                else btn.removeAttribute('aria-disabled');
            }
            if (btn.textContent !== wantText) btn.textContent = wantText;
        },

        /** Клик по кнопке: ejoin для cm, join для вылазки. */
        async _joinGather(btn, gather) {
            if (!btn || !gather || btn.getAttribute('aria-disabled') === 'true') return;

            const key = gather.key;
            const currentState = PocketCity._gatherJoinState.get(key);
            if (currentState === 'busy' || currentState === 'joined') return;

            PocketCity._gatherJoinState.set(key, 'busy');
            btn.setAttribute('aria-disabled', 'true');
            btn.textContent = 'Присоединяемся…';

            let r = null;
            try {
                r = gather.kind === 'cm'
                    ? await Utils.fetchApi('/api/citymon/act', { op: 'ejoin', id: gather.id })
                    : await Utils.fetchApi('/api/guildrun/act', { op: 'join' });
            } catch (e) {
                r = { ok: false, status: e && e.status, error: e && e.message };
            }

            if (r && r.ok) {
                PocketCity._gatherJoinState.set(key, 'joined');
                if (btn.isConnected) {
                    btn.setAttribute('aria-disabled', 'true');
                    btn.textContent = 'Вы в сборе';
                }
                try { UI.showToast(r.msg || 'Вы присоединились к сбору', false); } catch (e) {}
                try { G.LGGuilds?.refresh?.(); } catch (e) { dbg('Сбор HUD: LGGuilds.refresh() не сработал:', e); }
                try {
                    window.dispatchEvent(new CustomEvent('lg-gchat', { detail: { k: 'gath' } }));
                } catch (e) { dbg('Сбор HUD: событие lg-gchat не отправлено:', e); }

                // Следующая плашка должна увидеть уже обновлённый список.
                PocketCity._gatherAnnCache.cm = null;
                PocketCity._gatherAnnCache.run = null;
                return;
            }

            // Ошибка: возвращаем исходное состояние и показываем причину.
            PocketCity._gatherJoinState.delete(key);
            if (btn.isConnected) {
                btn.removeAttribute('aria-disabled');
                btn.textContent = 'Присоединиться';
            }
            try {
                if (r && r.status === 429) {
                    UI.showToast('Лимит запросов: попробуйте присоединиться чуть позже', true);
                } else {
                    UI.showToast((r && r.error) || 'Не удалось присоединиться', true);
                }
            } catch (e) {}
        },

        /**
         * v11.7.2: глобальный keydown «Карманного Города».
         *
         * Один обработчик обслуживает закреп виджета (LEGION_POCKET_CITY_BIND)
         * и горячие клавиши 8 зданий (LEGION_POCKET_CITY_ROOM_BINDS). Оба
         * ключа читаются при каждом нажатии, поэтому новые бинды из настроек
         * работают без перезагрузки. Сравнение — keybindMatches() по e.code
         * (русская и английская раскладки дают одну комбинацию).
         */
        startKeyBind() {
            if (PocketCity._bindKeyHandler) return;
            PocketCity._bindKeyHandler = (e) => {
                // Рекордер в настройках сам обрабатывает клавиши — не мешаем.
                if (typeof UI !== 'undefined' && UI._bindRecording) return;

                const bind = PocketCity.getKeyBind();
                const roomBinds = PocketCity.getRoomBinds();
                if (!bind && !Object.keys(roomBinds).length) return;
                if (e.repeat || e.isComposing) return;
                if (PocketCity._isTypingTarget(document.activeElement)) return;

                // 1. Закреп/открепление мини-виджета — приоритет у него.
                if (bind && keybindMatches(e, bind)) {
                    e.preventDefault();
                    e.stopPropagation();

                    const wasPinned = PocketCity.isPinned();
                    if (wasPinned) {
                        PocketCity.unpin();
                    } else {
                        PocketCity.pin();
                    }
                    try {
                        if (typeof UI !== 'undefined' && UI.showToast) {
                            UI.showToast(wasPinned
                                ? `🏰 Город откреплён (${bind})`
                                : `🏰 Город закреплён (${bind})`);
                        }
                    } catch (err) { /* тост не должен ломать переключение */ }
                    return;
                }

                // 2. Бинд здания: ищем первое совпадение (UI не даёт дублей).
                let roomId = '';
                for (const [id, combo] of Object.entries(roomBinds)) {
                    if (combo && keybindMatches(e, combo)) { roomId = id; break; }
                }
                if (!roomId) return;

                e.preventDefault();
                e.stopPropagation();

                if (roomId === 'guild' && PocketCity.isGuildLocked()) {
                    try {
                        if (typeof UI !== 'undefined' && UI.showToast) {
                            UI.showToast('Гильдия пока недоступна вашему герою', true);
                        }
                    } catch (err) { /* тост не должен ломать обработчик */ }
                    return;
                }

                try {
                    if (typeof UI !== 'undefined' && UI.closeModals) UI.closeModals();
                } catch (err) { /* модалки могли быть уже закрыты */ }
                PocketCity.openBuilding(roomId);
            };
            document.addEventListener('keydown', PocketCity._bindKeyHandler, true);
        },

        /** Снять глобальный keydown (destroy / повторный запуск скрипта). */
        stopKeyBind() {
            if (!PocketCity._bindKeyHandler) return;
            document.removeEventListener('keydown', PocketCity._bindKeyHandler, true);
            PocketCity._bindKeyHandler = null;
        },

        /** Сохранённая комбинация; ошибка хранилища = «не назначено». */
        getKeyBind() {
            try { return String(localStorage.getItem(POCKET_CITY_BIND_KEY) || '').trim(); }
            catch (e) { return ''; }
        },

        /**
         * Бинды зданий: JSON { [roomId]: combo }.
         * Битые данные, массив или не-строки игнорируются — как и в UI.
         */
        getRoomBinds() {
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

        /** Фокус в поле ввода — горячая клавиша не должна срабатывать. */
        _isTypingTarget(el) {
            if (!el) return false;
            const tag = String(el.tagName || '').toUpperCase();
            return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true;
        },

        /**
         * init() из boot() в main.js: поднимаем автоскип, если тумблер был
         * включён в прошлой сессии (настройка хранится в localStorage).
         */
        init() {
            if (Settings.get('autoSkipMonsters')) PocketCity.startMonsterAutoSkip();
            // v11.7.3: кнопка «Присоединиться» прямо в игровых уведомлениях
            // HUD. Наблюдатель идемпотентный, фонового опроса нет.
            PocketCity.startGatherAnnWatch();
            // v11.7.1: если Карманный Город был закреплён в прошлой сессии —
            // сразу поднимаем компактный виджет.
            if (PocketCity.isPinned()) PocketCity.showPinnedWidget();
            // v11.7.2: глобальный хоткей закрепа (если назначен в настройках).
            PocketCity.startKeyBind();
        },

        /**
         * destroy() из shutdown() в main.js: снимаем наблюдатель и таймеры,
         * иначе старый инстанс кликал бы по кнопкам после перезапуска скрипта.
         */
        destroy() {
            PocketCity.stopMonsterAutoSkip();
            // v11.7.3: снимаем наблюдатель уведомлений HUD, отменяем rAF и
            // чистим кэш/состояния, иначе старый инстанс продолжал бы
            // встраивать кнопку и слать ejoin после перезапуска скрипта.
            PocketCity.stopGatherAnnWatch();
            // v11.7.2: снимаем глобальный keydown закрепа, иначе старый
            // инстанс продолжал бы переключать виджет после перезапуска скрипта.
            PocketCity.stopKeyBind();
            // Виджет закрепа убираем из DOM, но сохранённый режим не трогаем:
            // после перезапуска скрипта init() вернёт его на место.
            PocketCity.hidePinnedWidget();
            if (PocketCity._closeWatch) {
                try { PocketCity._closeWatch(); } catch (e) {}
                PocketCity._closeWatch = null;
            }
        }
    };

    return PocketCity;
})();
