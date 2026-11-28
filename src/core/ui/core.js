    // ============================================================
    // 2. UI-ФАБРИКА
    // ============================================================
    // v11.7.2.1: декомпозиция — базовый объект. Части дополняют его
    // через Object.assign в файлах того же каталога.
const UI = {

        _hudTimer: null,

        _toastTimer: null,

        _toastClickHandler: null,

        // ПАТЧ 11.6.5g: узлы меню аддона + режим входа в него.
        //   _navMode: 'fab' — плавающая кнопка (шахта/поход),
        //             'native' — кнопка в баре игры (город).
        _fabWrap: null,

        _fabBtn: null,

        _fabMenu: null,

        _navMode: '',

        _navObserver: null,

        _navRetryTimer: null,

        _navRetries: 0,

        // v11.7.2.1: обработчик document pointerdown из setupFab(). Храним
        // ссылку, чтобы shutdown()/повторный setupFab() могли его снять:
        // анонимный колбэк иначе оставался на документе навсегда.
        _fabPointerDownHandler: null,

        // ПАТЧ 11.6.5h.1: дубль состояния тумблера «Кнопка аддона в нижнем
        // меню игры». Нужен, если localStorage недоступен/заблокирован —
        // тогда выбор живёт в памяти до перезагрузки страницы.
        _nativeFabDisabled: false,

        showToast(msg, isError = false, onClick = null) {
            let toast = document.getElementById('lg-global-toast');
            if (!toast) {
                toast = document.createElement('div');
                toast.id = 'lg-global-toast';
                toast.style.cssText = 'position:fixed;bottom:85px;right:25px;background:#2a2030;border:1px solid #caa55c;color:#ffcf6a;padding:8px 14px;border-radius:8px;font-size:12px;font-weight:bold;z-index:10002;box-shadow:0 4px 15px rgba(0,0,0,0.7);transition:opacity 0.3s, transform 0.3s;pointer-events:none;';
                document.body.appendChild(toast);
            }
            // Сбрасываем клик-обработчик предыдущего тоста
            if (this._toastClickHandler) {
                toast.removeEventListener('click', this._toastClickHandler);
                this._toastClickHandler = null;
            }
            if (typeof onClick === 'function') {
                toast.style.pointerEvents = 'auto';
                toast.style.cursor = 'pointer';
                this._toastClickHandler = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    try { onClick(); } catch (err) { dbg('toast click error:', err); }
                    toast.style.opacity = '0';
                    toast.style.transform = 'translateY(10px)';
                };
                toast.addEventListener('click', this._toastClickHandler);
            } else {
                toast.style.pointerEvents = 'none';
                toast.style.cursor = 'default';
            }
            toast.textContent = msg;
            toast.style.borderColor = isError ? '#ff5a7a' : '#caa55c';
            toast.style.color = isError ? '#ff5a7a' : '#ffcf6a';
            toast.style.opacity = '1';
            toast.style.transform = 'translateY(0)';
            clearTimeout(this._toastTimer);
            this._toastTimer = setTimeout(() => {
                if (toast) {
                    toast.style.opacity = '0';
                    toast.style.transform = 'translateY(10px)';
                }
            }, 2500);
        },

        closeModals() {
            // Запись хоткея не должна пережить закрытие модалки: иначе
            // следующий keydown молча перехватывался бы «висящим» рекордером.
            if (typeof this._stopBindRecording === 'function') this._stopBindRecording();
            // Снимаем удержание вкладки «Город»: MutationObserver в
            // PocketCity.openNativeBuilding больше не должен возвращать её на экран.
            window.__POCKET_CITY_OPEN__ = false;
            if (typeof Players !== 'undefined') Players.currentDMPeer = null;
            // Удаляем только наши модалки (по префиксному классу), не трогая чужие.
            document.querySelectorAll('.' + DOM_IDS.customModal).forEach(el => el.remove());
            document.querySelectorAll('.sim-card').forEach(el => el.remove());
        },

        makeDraggable(element, handleSelector = 'h2', storageKey = 'LEGION_MODAL_POS') {
            if (!element) return;
            const handle = typeof handleSelector === 'string' ? element.querySelector(handleSelector) : handleSelector;
            if (!handle) return;

            // Компактные окна (modal-compact) всегда открываются по центру:
            // унаследованная из localStorage позиция от развёрнутых модалок
            // могла оказаться за границами экрана. Сбрасываем её и не
            // запоминаем координаты компактных окон.
            const isCompact = !!(element.classList && element.classList.contains('modal-compact'));
            if (isCompact) {
                if (storageKey) Utils.savePos(storageKey, null);
                element.style.left = '50%';
                element.style.top = '50%';
                element.style.transform = 'translate(-50%, -50%)';
                element.style.right = 'auto';
                element.style.bottom = 'auto';
            }

            handle.style.cursor = 'grab';
            handle.style.userSelect = 'none';

            let dragging = false;
            let offX = 0;
            let offY = 0;

            const onPointerMove = (e) => {
                if (!dragging) return;
                let newLeft = e.clientX - offX;
                let newTop = e.clientY - offY;

                const clamped = Utils.clampPosition(element, { left: newLeft, top: newTop });
                if (!clamped) return;
                element.style.left = `${clamped.left}px`;
                element.style.top = `${clamped.top}px`;
            };

            const onPointerUp = (e) => {
                if (!dragging) return;
                dragging = false;
                handle.style.cursor = 'grab';
                try {
                    if (handle.releasePointerCapture && e.pointerId !== undefined) {
                        handle.releasePointerCapture(e.pointerId);
                    }
                } catch (err) {}
                window.removeEventListener('pointermove', onPointerMove);
                window.removeEventListener('pointerup', onPointerUp);
                window.removeEventListener('pointercancel', onPointerUp);

                // Позицию компактных окон не сохраняем (см. isCompact выше).
                if (storageKey && !isCompact) {
                    Utils.savePos(storageKey, {
                        left: element.style.left,
                        top: element.style.top
                    });
                }
            };

            handle.addEventListener('pointerdown', (e) => {
                const target = e.target;
                if (!target || !target.closest) return;
                if (target.closest('button, .custom-close, input, textarea, select, a, [data-no-drag]')) {
                    return;
                }
                if (e.button !== undefined && e.button !== 0) return;

                dragging = true;
                handle.style.cursor = 'grabbing';
                try {
                    if (handle.setPointerCapture && e.pointerId !== undefined) {
                        handle.setPointerCapture(e.pointerId);
                    }
                } catch (err) {}

                const r = element.getBoundingClientRect();
                element.style.transform = 'none';
                element.style.left = `${r.left}px`;
                element.style.top = `${r.top}px`;
                element.style.right = 'auto';
                element.style.bottom = 'auto';

                offX = e.clientX - r.left;
                offY = e.clientY - r.top;

                window.addEventListener('pointermove', onPointerMove);
                window.addEventListener('pointerup', onPointerUp);
                window.addEventListener('pointercancel', onPointerUp);
                e.preventDefault();
            });
        },

        showModal(html, options = {}) {
            this.closeModals();
            if (typeof options === 'boolean') options = { compact: options };
            if (typeof options === 'string') options = { customClass: options };

            const modal = document.createElement('div');
            let classNames = `${DOM_IDS.customModal} custom-modal`;
            if (options.compact) classNames += ' modal-compact';
            if (options.customClass) classNames += ` ${options.customClass}`;
            modal.className = classNames;
            modal.innerHTML = html;

            document.body.appendChild(modal);

            // Восстановление позиции под ключом LEGION_MODAL_POS. Читаем после
            // вставки в DOM: clampPosition берёт реальные размеры окна.
            // Для компактных окон позицию не читаем: их центрирует makeDraggable().
            if (!options.compact) {
                const pos = Utils.clampPosition(modal, Utils.loadSavedPos('LEGION_MODAL_POS'));
                if (pos) {
                    modal.style.left = `${pos.left}px`;
                    modal.style.top = `${pos.top}px`;
                    modal.style.transform = 'none';
                    modal.style.right = 'auto';
                    modal.style.bottom = 'auto';
                }
            }
            const closeBtn = modal.querySelector('#custom-close-btn') || document.getElementById('custom-close-btn');
            if (closeBtn) closeBtn.addEventListener('click', () => this.closeModals());

            // Автоматическое перетаскивание окна за h2
            this.makeDraggable(modal, 'h2');

            return modal;
        },

        /**
         * «💛 Благодарность» из футера FAB-меню: титры с никами тех, кто
         * помог аддону. Разметка — UITemplates.thanksModal(), закрытие
         * (крестик / Esc / клик по затемнению при наличии) — общий showModal.
         */
        openThanks() {
            return this.showModal(UITemplates.thanksModal(), { compact: true, customClass: 'lg-thanks-modal' });
        },

        // 🏰 Карманный город вынесен в modules/pocket-city.js (v11.6.0, этап 3):
        //    UI.openPocketCity()     -> PocketCity.open()
        //    UI.openNativeBuilding() -> PocketCity.openNativeBuilding()
        // ------------------------------------------------------------
        // ПАТЧ 11.6.5g: единая точка входа в меню аддона.
        //
        // Меню открывают двое: круглая FAB (шахта/поход) и нативная
        // кнопка «Аддон» в баре города (#gu-hud .gu-main). Логика «в какую
        // сторону раскрывать» живёт здесь, чтобы оба входа вели себя одинаково.
        // ------------------------------------------------------------
        toggleFabMenu() {
            const menu = this._fabMenu
                || document.getElementById(DOM_IDS.fabMenu)
                || document.getElementById('legion-fab-menu');
            if (!menu) return false;

            if (menu.classList.contains('open')) {
                this.closeFabMenu();
                return false;
            }

            const viewportH = window.innerHeight || 800;
            // У скрытого (display:none) меню scrollHeight равен 0, поэтому
            // «|| 400» и зажим по высоте окна — как в старом обработчике FAB.
            const menuHeight = Math.min(menu.scrollHeight || 400, viewportH - 120);

            // ПАТЧ 11.6.6e: снимаем inline-координаты, выставленные в прошлый
            // раз для нативной кнопки, иначе меню «прилипнет» к краю экрана
            // и в шахте, где снова работает плавающая FAB.
            this._resetMenuPosition(menu);

            // ПАТЧ 11.6.6e: в городе вход — кнопка «Аддон» в нижнем баре.
            // Раньше якорем всегда считалась плавающая FAB, но в городе она
            // скрыта (display:none), и меню (position:absolute от
            // .legion-fab-wrap) уезжало в правый нижний угол экрана.
            const nativeBtn = this._getNativeNavButton();
            if ((this._navMode === 'native' || nativeBtn) && this._positionMenuAboveButton(menu, nativeBtn)) {
                menu.classList.remove('open-down');
                menu.classList.add('open');
                return true;
            }

            // Якорь — сама FAB, а когда она скрыта (город) — её обёртка:
            // wrap сохраняет позицию, выбранную перетаскиванием.
            let anchorTop = null;
            const btnRect = this._fabBtn ? this._fabBtn.getBoundingClientRect() : null;
            if (btnRect && btnRect.height > 0) anchorTop = btnRect.top;
            if (anchorTop === null && this._fabWrap) anchorTop = this._fabWrap.getBoundingClientRect().top;
            if (anchorTop === null) anchorTop = viewportH;

            menu.classList.toggle('open-down', anchorTop < menuHeight + 20);
            menu.classList.add('open');
            return true;
        },


        // ПАТЧ 11.6.6e: нативная кнопка «Аддон» в баре города (создаётся в
        // syncNavButton). Берём только реально отрисованную: бар скрывается
        // при открытом окне героя/чате на мобиле — тогда единственный вход
        // в меню остаётся плавающая FAB, и якорем должна быть она.
        _getNativeNavButton() {
            // ПАТЧ 11.7.2: кнопок в документе может быть несколько — игра
            // пересобирает #gu-hud, а старый узел остаётся в DOM скрытым.
            // Берём только реально отрисованную кнопку в видимом баре.
            const buttons = document.querySelectorAll('.lgu-nav-btn');
            for (const btn of buttons) {
                if (btn.getClientRects().length === 0) continue;
                const bar = btn.closest('#gu-hud .gu-main') || btn.parentElement;
                if (bar && bar.getClientRects().length > 0) return btn;
            }
            return null;
        },


        // ============================================================
        // ПАТЧ 11.7.2: ЕДИНЫЙ КОНТРОЛЛЕР ВХОДА В МЕНЮ АДДОНА
        //
        // Входов в меню два:
        //   • плавающая FAB (.${DOM_IDS.fabWrap}) — шахта, поход, город
        //     с выключенным тумблером или скрытым баром;
        //   • кнопка «Аддон» в нижнем баре города (.lgu-nav-btn).
        //
        // Раньше каждый вход управлял только собой, поэтому при переходах
        // (Карманный Город -> Аукцион и другие здания) и при пересборке
        // игрового HUD в DOM могли остаться несколько FAB: от предыдущего
        // запуска скрипта (другой RAND_ID) или от гонки boot(). Теперь
        // монтирование идемпотентно: перед показом FAB всегда проверяется
        // видимость встроенной кнопки «Аддон», а лишние экземпляры
        // вычищаются из DOM.
        // ============================================================

        /**
         * Все обёртки FAB в документе, включая экземпляры прошлых запусков.
         * DOM_IDS.fabWrap содержит случайный RAND_ID, поэтому ищем ещё и по
         * стабильному суффиксу id/класса «-fab-wrap» (например, x-abcd-fab-wrap).
         * @returns {HTMLElement[]} только верхние обёртки, без вложенных
         */
        _fabWraps() {
            const nodes = new Set();
            const add = (sel) => {
                try { document.querySelectorAll(sel).forEach(el => nodes.add(el)); } catch (e) {}
            };
            add(`.${DOM_IDS.fabWrap}`);
            add(`#${DOM_IDS.fabWrap}`);
            add('[id$="-fab-wrap"]');
            add('[class*="-fab-wrap"]');

            const list = Array.from(nodes);
            // Если селектор зацепил вложенный узел, удалять нужно верхнюю
            // обёртку: иначе останется пустой контейнер с тем же суффиксом.
            return list.filter(el => !list.some(other => other !== el && other.contains(el)));
        },


        /**
         * Оставляет ровно один экземпляр FAB и перепривязывает ссылки
         * this._fabWrap / _fabBtn / _fabMenu к живым узлам DOM.
         * @param {HTMLElement|null} keep обёртка, которую нужно сохранить
         * @returns {HTMLElement|null} каноническая обёртка
         */
        pruneFabDuplicates(keep = null) {
            const wraps = this._fabWraps();
            if (!wraps.length) {
                this._fabWrap = this._fabBtn = this._fabMenu = null;
                return null;
            }

            let canonical = (keep && wraps.includes(keep)) ? keep : null;
            if (!canonical && this._fabWrap && wraps.includes(this._fabWrap)) canonical = this._fabWrap;
            if (!canonical) {
                // Предпочитаем экземпляр текущего запуска (с нашим RAND_ID).
                canonical = wraps.find(el => el.id === DOM_IDS.fabWrap || el.classList.contains(DOM_IDS.fabWrap)) || wraps[0];
            }

            wraps.forEach(el => {
                if (el === canonical) return;
                try { el.remove(); } catch (e) {}
            });

            this._fabWrap = canonical;
            this._fabBtn = canonical.querySelector(`#${DOM_IDS.fabBtn}`)
                || canonical.querySelector(`.${DOM_IDS.fabBtn}`)
                || canonical.querySelector('.legion-fab-btn');
            this._fabMenu = canonical.querySelector(`#${DOM_IDS.fabMenu}`)
                || canonical.querySelector(`.${DOM_IDS.fabMenu}`)
                || canonical.querySelector('.legion-fab-menu');
            return canonical;
        },


        /** Полностью убирает все обёртки FAB (перед повторным монтированием). */
        removeAllFabs() {
            this._fabWraps().forEach(el => {
                try { el.remove(); } catch (e) {}
            });
            this._fabWrap = this._fabBtn = this._fabMenu = null;
        },


        /** Виден ли сейчас вход «Аддон» в нижнем баре города. */
        hasVisibleNativeNav() {
            const btn = this._getNativeNavButton();
            if (!btn) return false;
            const bar = btn.closest('#gu-hud .gu-main') || btn.parentElement;
            return !!bar && bar.getClientRects().length > 0;
        },


        /**
         * Показ/скрытие FAB по живому узлу (ссылка могла устареть после
         * пересборки игрового DOM). Возвращает false, если кнопки нет.
         */
        _setFabVisible(visible) {
            let btn = (this._fabBtn && this._fabBtn.isConnected) ? this._fabBtn : null;
            if (!btn && this._fabWrap && this._fabWrap.isConnected) {
                btn = this._fabWrap.querySelector(`#${DOM_IDS.fabBtn}`)
                    || this._fabWrap.querySelector(`.${DOM_IDS.fabBtn}`)
                    || this._fabWrap.querySelector('.legion-fab-btn');
            }
            if (!btn) return false;
            this._fabBtn = btn;
            btn.style.display = visible ? 'flex' : 'none';
            return true;
        },


        /**
         * Идемпотентное монтирование FAB. main.js передаёт готовую обёртку
         * (единственное место, где создаётся разметка), а метод:
         *   1) вычищает дубли прошлых запусков, оставляя переданную обёртку;
         *   2) если видна встроенная кнопка «Аддон» — FAB скрывается,
         *      режим сразу переключается на 'native';
         *   3) иначе FAB показывается, режим 'fab'.
         * Повторный вызов не создаёт второй экземпляр и не плодит обработчики.
         *
         * @param {HTMLElement} wrap вновь созданная обёртка FAB
         * @returns {{wrap: HTMLElement, mode: 'fab'|'native'}|null}
         */
        mountFab(wrap) {
            if (!wrap || !wrap.isConnected) return null;

            const canonical = this.pruneFabDuplicates(wrap) || wrap;
            const btn = canonical.querySelector(`#${DOM_IDS.fabBtn}`)
                || canonical.querySelector(`.${DOM_IDS.fabBtn}`)
                || canonical.querySelector('.legion-fab-btn');
            if (!btn) return null;

            this._fabWrap = canonical;
            this._fabBtn = btn;
            this._fabMenu = canonical.querySelector(`#${DOM_IDS.fabMenu}`)
                || canonical.querySelector(`.${DOM_IDS.fabMenu}`)
                || canonical.querySelector('.legion-fab-menu');

            // Встроенная городская кнопка «Аддон» важнее: пока она на экране,
            // плавающий экземпляр не показываем — иначе два входа подряд.
            if (this.hasVisibleNativeNav()) {
                this._setFabVisible(false);
                this._navMode = 'native';
                return { wrap: canonical, mode: 'native' };
            }

            this._setFabVisible(true);
            this._navMode = 'fab';
            return { wrap: canonical, mode: 'fab' };
        },


        // ПАТЧ 11.6.6e: меню — ребёнок .legion-fab-wrap (position:fixed в
        // правом нижнем углу), поэтому position:absolute + right/bottom
        // привязывали его к углу экрана, а не к кнопке. Прибиваем меню к
        // нативной кнопке через position:fixed с координатами окна.
        _positionMenuAboveButton(menu, btn) {
            if (!menu || !btn) return false;
            const rect = btn.getBoundingClientRect();
            if (!rect || rect.width <= 0 || rect.height <= 0) return false;

            const viewportW = window.innerWidth || 1000;
            const viewportH = window.innerHeight || 800;
            // У скрытого (display:none) меню offsetWidth/scrollHeight равны 0 —
            // берём значения из CSS: min-width 220px, запас по высоте «|| 400».
            const menuWidth = menu.offsetWidth || 220;
            const menuHeight = Math.min(menu.scrollHeight || 400, viewportH - 120);

            // По горизонтали центрируем меню над кнопкой и зажимаем в окно,
            // чтобы у правого края оно не обрезалось.
            let left = rect.left + rect.width / 2 - menuWidth / 2;
            left = Math.max(8, Math.min(left, viewportW - menuWidth - 8));

            menu.style.position = 'fixed';
            menu.style.right = 'auto';
            menu.style.left = left + 'px';

            if (rect.top >= menuHeight + 20) {
                // Место есть — раскрываем над кнопкой:
                // bottom = высота окна − верх кнопки + отступ 10px.
                menu.style.top = 'auto';
                menu.style.bottom = (viewportH - rect.top + 10) + 'px';
            } else {
                // Места сверху мало (мобильный ландшафт) — раскрываем вниз,
                // но не выпускаем меню за нижнюю границу окна.
                menu.style.bottom = 'auto';
                menu.style.top = Math.max(8, Math.min(rect.bottom + 10, viewportH - menuHeight - 8)) + 'px';
            }
            return true;
        },


        // ПАТЧ 11.6.6e: сбрасываем inline-координаты нативной кнопки, чтобы
        // меню снова подчинялось стилям .legion-fab-menu (absolute от wrap).
        _resetMenuPosition(menu) {
            if (!menu) return;
            ['position', 'left', 'right', 'top', 'bottom'].forEach(prop => {
                menu.style.removeProperty(prop);
            });
        },


        closeFabMenu() {
            const menu = this._fabMenu
                || document.getElementById(DOM_IDS.fabMenu)
                || document.getElementById('legion-fab-menu');
            if (!menu) return;
            menu.classList.remove('open');
            menu.classList.remove('open-down');
            // ПАТЧ 11.6.6e: иначе следующее открытие из FAB унаследует
            // координаты нативной кнопки.
            this._resetMenuPosition(menu);
        },


        // Кнопка «Аддон» для нативного бара игры. Классы .gu-b/.gu-bi/.gu-bl
        // родные (site/style.css игры), поэтому размер кружка, шрифт подписи
        // и подсветку берём у нативного худа — свой CSS почти не нужен.
        createNativeNavButton() {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'gu-b lgu-nav-btn';
            btn.setAttribute('data-gu', 'lgu-menu');
            btn.title = 'Меню аддона Legion';
            btn.setAttribute('aria-label', 'Меню аддона Legion');
            btn.innerHTML = `
                <span class="gu-bi" style="box-shadow: 0 0 0 1.5px #caa55c;">
                    <span style="font-size: 26px; line-height: 1;">🐱</span>
                </span>
                <span class="gu-bl" style="color: #ffcf6a;">Аддон</span>
            `;
            // pointerdown гасим: setupFab закрывает меню «кликом снаружи»
            // именно на pointerdown, иначе повторный клик по кнопке закрывал
            // бы меню и тут же открывал его снова.
            btn.addEventListener('pointerdown', (e) => e.stopPropagation());
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.toggleFabMenu();
            });
            return btn;
        },


        // ПАТЧ 11.6.5h.1: включён ли вход в меню через нижний бар игры.
        // Источник правды — localStorage, но его чтение может быть недоступно
        // (приватный режим, ограничения песочницы), поэтому выбор дублируется
        // в памяти (_nativeFabDisabled): тумблер работает до перезагрузки даже
        // без хранилища, а «мусорное» значение в нём трактуется как «включено».
        _nativeFabEnabled() {
            // Settings.get() при недоступном хранилище вернёт дефолт, поэтому
            // запрет из памяти (_nativeFabDisabled) проверяем первым.
            return Settings.get('nativeFab') && this._nativeFabDisabled !== true;
        },


        // ПАТЧ 11.6.6g: открыта ли Шахта.
        //
        // Шахта в игре — не вкладка, а полноэкранный оверлей `.mn` (mine.js
        // вешает на body `mn-on`), который лежит ПОВЕРХ «Города». Класс
        // html.gu-city при этом не снимается, поэтому по классам <html> мы
        // по-прежнему «в городе» — и нативная кнопка «Аддон» вместе с баром
        // уезжает под оверлей. Ловим шахту по body.mn-on; запасная проверка —
        // реально отрисованный `.mn` (на случай, если класс не сняли после
        // выхода или оверлей остался висеть в DOM).
        isInMine() {
            if (document.body && document.body.classList.contains('mn-on')) return true;
            const mine = document.querySelector('.mn');
            return !!mine && mine.getClientRects().length > 0;
        },


        // Умное переключение входа в меню:
        //   Город       — есть нативный бар: наша кнопка встаёт первой, FAB прячем;
        //   Шахта/Поход — бара нет: возвращаем плавающую FAB.
        // #gu-hud игра создаёт один раз и после выхода из города оставляет в DOM
        // (скрывая через html.gu-city), поэтому наличия бара ещё не достаточно.
        // ПАТЧ 11.6.6g: шахту (оверлей .mn поверх города, html.gu-city остаётся)
        // проверяем ОТДЕЛЬНО и раньше тумблера — см. первую ветку метода.
        syncNavButton() {
            // ПАТЧ 11.7.2: перед любым решением о показе FAB приводим DOM
            // к инварианту «ровно один экземпляр». Это убирает дубли от
            // второго запуска скрипта/прошлого RAND_ID, в том числе если
            // FAB оказалась поверх встроенной кнопки «Аддон».
            this.pruneFabDuplicates();

            // ПАТЧ 11.6.6g: в шахте бара игры не видно (он под оверлеем `.mn`),
            // поэтому единственный вход в аддон — плавающая FAB. Ветка стоит
            // ДО проверки тумблера: при включённом «📌 Кнопка аддона в нижнем
            // меню игры» нативная кнопка создаётся в баре города, но в шахте
            // она недоступна и должна быть убрана из DOM.
            if (this.isInMine()) {
                document.querySelectorAll('.lgu-nav-btn').forEach(el => el.remove());
                this._setFabVisible(true);
                if (this._navMode !== 'fab') {
                    // Меню нужно гасить только при переходе из города: там оно
                    // привязано координатами к нативной кнопке (position:fixed),
                    // и в шахте эти координаты уже неактуальны. На первом
                    // вызове (_navMode === '') закрывать нечего.
                    const fromNative = this._navMode === 'native';
                    this._navMode = 'fab';
                    if (fromNative) this.closeFabMenu();
                }
                this._navRetries = 0;
                return false;
            }

            // ПАТЧ 11.6.5h: тумблер «📌 Кнопка аддона в нижнем меню игры».
            // Выключен — нативную кнопку не создаём (и убираем уже созданную),
            // а FAB остаётся плавающей в правом нижнем углу даже в городе.
            // Состояние читает _nativeFabEnabled() (localStorage + дубль в
            // памяти), см. ПАТЧ 11.6.5h.1.
            if (!this._nativeFabEnabled()) {
                // 1. Удаляем нативную кнопку из бара игры, если она есть.
                document.querySelectorAll('.lgu-nav-btn').forEach(el => el.remove());
                // 2. Возвращаем плавающую FAB (её мог спрятать нативный режим).
                this._setFabVisible(true);
                this._navMode = 'fab';
                this._navRetries = 0;
                return false;
            }

            const bar = document.querySelector('#gu-hud .gu-main');
            const inCity = !!bar && document.documentElement.classList.contains('gu-city');

            if (inCity) {
                this._navRetries = 0;

                // ПАТЧ 11.7.2: один «Аддон» на актуальный бар. После
                // пересборки #gu-hud (например, при открытии Аукциона из
                // Карманного Города) в DOM могут остаться кнопки старого
                // бара — удаляем их, оставляя единственную актуальную.
                const buttons = Array.from(document.querySelectorAll('.lgu-nav-btn'));
                const current = buttons.find(el => el.parentElement === bar) || null;
                buttons.forEach(el => {
                    if (el === current) return;
                    try { el.remove(); } catch (e) {}
                });
                if (!current) {
                    bar.prepend(this.createNativeNavButton());
                }

                if (this._navMode !== 'native') {
                    this._navMode = 'native';
                    // Меню, открытое в шахте, не должно висеть в городе без FAB.
                    this.closeFabMenu();
                }
                // Бар бывает скрыт (открыто окно героя, чат на мобиле) —
                // тогда FAB оставляем, иначе в меню аддона было бы не попасть.
                // ПАТЧ 11.7.2: смотрим именно на видимость встроенной кнопки
                // «Аддон»: пока она на экране, плавающий дубль не показываем.
                this._setFabVisible(!this.hasVisibleNativeNav());
                return true;
            }

            // Не город: активный вход — плавающая FAB. Оставшиеся в скрытом
            // баре кнопки «Аддон» больше не нужны (актуальная создастся при
            // возвращении в город) и не должны дублировать FAB.
            document.querySelectorAll('.lgu-nav-btn').forEach(el => el.remove());
            this._navMode = 'fab';
            this._setFabVisible(true);

            // HUD игра создаёт лениво (guRender -> guHud, до ~2 с после входа
            // в город). Пока бара нет, но город уже включён — добиваем парой
            // отложенных проверок, чтобы FAB не висела поверх нативного бара.
            if (!bar && document.documentElement.classList.contains('gu-city')) {
                this._scheduleNavRetry();
            }
            return false;
        },


        // До шести повторов по 400 мс: ждём появления #gu-hud после входа
        // в город (см. syncNavButton).
        _scheduleNavRetry() {
            if (this._navRetryTimer || this._navRetries >= 6) return;
            this._navRetries += 1;
            this._navRetryTimer = setTimeout(() => {
                this._navRetryTimer = null;
                this.syncNavButton();
            }, 400);
        },


        setupFab(wrap, btn, menu) {
            // ПАТЧ 11.6.5g: ссылки нужны toggleFabMenu()/syncNavButton() —
            // меню одно, а входов в него два (FAB и кнопка в баре города).
            this._fabWrap = wrap;
            this._fabBtn = btn;
            this._fabMenu = menu;
            let dragging = false, startX = 0, startY = 0, offX = 0, offY = 0, hasMoved = false;

            btn.addEventListener('pointerdown', (e) => {
                dragging = true;
                hasMoved = false;
                startX = e.clientX;
                startY = e.clientY;
                btn.setPointerCapture(e.pointerId);

                const r = wrap.getBoundingClientRect();
                offX = e.clientX - r.left;
                offY = e.clientY - r.top;
            });

            btn.addEventListener('pointermove', (e) => {
                if (!dragging) return;
                if (!hasMoved && Math.hypot(e.clientX - startX, e.clientY - startY) > 5) {
                    hasMoved = true;
                }
                if (hasMoved) {
                    // Ограничиваем координаты рамками окна: иначе FAB можно утащить
                    // за пределы экрана и потерять (позиция ещё и сохраняется).
                    const clamped = Utils.clampPosition(
                        wrap,
                        { left: e.clientX - offX, top: e.clientY - offY },
                        { width: 50, height: 50 }
                    );
                    if (!clamped) return;
                    wrap.style.left = `${clamped.left}px`;
                    wrap.style.top = `${clamped.top}px`;
                    wrap.style.right = 'auto';
                    wrap.style.bottom = 'auto';
                }
            });

            btn.addEventListener('pointerup', (e) => {
                if (!dragging) return;
                dragging = false;
                btn.releasePointerCapture(e.pointerId);

                if (hasMoved) {
                    Utils.savePos('LEGION_FAB_POS', {
                        left: wrap.style.left,
                        top: wrap.style.top
                    });
                } else {
                    // ПАТЧ 11.6.6e: единая точка входа — toggleFabMenu() сама
                    // выбирает якорь (FAB или кнопка в баре города) и
                    // раскрывает меню в свободную сторону.
                    UI.toggleFabMenu();
                }
            });

            // Закрытие меню при клике снаружи
            // v11.7.2.1: повторный setupFab() не должен плодить обработчики —
            // снимаем предыдущий перед установкой нового.
            if (this._fabPointerDownHandler) {
                document.removeEventListener('pointerdown', this._fabPointerDownHandler);
                this._fabPointerDownHandler = null;
            }
            this._fabPointerDownHandler = (e) => {
                if (!wrap.contains(e.target)) {
                    UI.closeFabMenu();
                }
            };
            document.addEventListener('pointerdown', this._fabPointerDownHandler);

            // Закрытие меню при клике по любому пункту (кроме чекбокса)
            menu.querySelectorAll('.fab-menu-item').forEach(item => {
                item.addEventListener('click', (e) => {
                    if (e.target.tagName === 'INPUT' || e.target.closest('input')) return;
                    UI.closeFabMenu();
                });
            });

            // Аккордеон: клик по заголовку секции сворачивает/разворачивает её.
            // stopPropagation не даёт событию дойти до обработчиков меню и страницы.
            menu.querySelectorAll('.fab-section-title').forEach(title => {
                const toggleSection = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const section = title.parentElement;
                    if (section) section.classList.toggle('collapsed');
                };
                title.addEventListener('click', toggleSection);
                title.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' || e.key === ' ') toggleSection(e);
                });
            });
        },


        /**
         * v11.7.2.1: полная очистка глобальных ресурсов UI при shutdown().
         *
         * Снимает всё, что UI вешает на document/window и держит в таймерах:
         *   • pointerdown «клик снаружи» из setupFab();
         *   • тост #lg-global-toast вместе с его таймером и click-обработчиком;
         *   • HUD-интервал профиля, отложенный повтор навигации и observer.
         * DOM-узлы аддона (модалки, FAB, HUD) удаляет main.js.
         */
        destroy() {
            if (this._fabPointerDownHandler) {
                try { document.removeEventListener('pointerdown', this._fabPointerDownHandler); } catch (e) {}
                this._fabPointerDownHandler = null;
            }

            if (this._toastTimer) {
                clearTimeout(this._toastTimer);
                this._toastTimer = null;
            }
            const toast = document.getElementById('lg-global-toast');
            if (toast) {
                if (this._toastClickHandler) {
                    try { toast.removeEventListener('click', this._toastClickHandler); } catch (e) {}
                }
                try { toast.remove(); } catch (e) {}
            }
            this._toastClickHandler = null;

            if (this._hudTimer) {
                clearInterval(this._hudTimer);
                this._hudTimer = null;
            }
            if (this._navRetryTimer) {
                clearTimeout(this._navRetryTimer);
                this._navRetryTimer = null;
            }
            if (this._navObserver) {
                try { this._navObserver.disconnect(); } catch (e) {}
                this._navObserver = null;
            }
        }
    };
