    // ============================================================
    // ТОЧКА ВХОДА (src/main.js)
    //
    // Все зависимости лежат в общем IIFE-скоупе сборки, импортов нет
    // (build.js просто конкатенирует файлы в описанном ниже порядке):
    //   core/constants.js    -> G, DEBUG, dbg, RAND_ID, DOM_IDS, API_BASE, Utils={}
    //   core/utils-format.js -> Utils.calculateMedian / formatMoney / parseCoinsText / formatCoinsHtml / formatTimeLeft
    //                           + formatClock / formatDuration
    //   core/utils-api.js    -> Utils.apiPath / fetchApi / gmJson
    //   core/utils-art.js    -> Utils.getItemArtSvg / getItemArtHtml / getItemName / getItemIcon + декор UI
    //   core/utils.js        -> Utils.copyText / insertToQuestChat / updateOnlinePlayers
    //                           + normalizePos / loadSavedPos / savePos / clampPosition
    //   core/styles/*  -> STYLES (base.js объявляет массив, index.js склеивает)
    //   core/hooks.js  -> перехватчики LGCity / LGAuction / LGQuest
    //   core/live-link.js -> LiveLinkBridge (единый хук LGLiveLink.open)
    //   core/ui-templates.js -> UITemplates (HTML: FAB-меню, модалки, HUD)
    //   core/ui/*      -> UI: core.js + settings.js + hud.js + live.js
    //   modules/*      -> BuildSim, HeroPlanner, Auction, Players,
    //                     PocketCity, CombatAssistant, Party, AddonPresence,
    //                     Arena, GuildSummary
    // ============================================================

    // 5.3. Защита от повторного запуска (single-instance guard)
    // Page-context ссылка: при @grant window — песочница, а консоль и другие
    // скрипты видят только unsafeWindow.
    const LG_ROOT = (typeof unsafeWindow !== 'undefined' && unsafeWindow) ? unsafeWindow : window;
    if (LG_ROOT.__LEGION__?._booted) {
        try { LG_ROOT.__LEGION__.shutdown?.(); } catch (e) {}
    }

    // v11.7.2.1: ресурсы boot(), которые shutdown() обязан освободить.
    // Живут в замыкании IIFE, поэтому каждый новый запуск скрипта получает
    // свои ссылки, а старый инстанс снимает ровно то, что поставил сам.
    let injectedStyleEl = null;   // глобальный <style> со STYLES
    let onEscapeKeydown = null;   // document keydown -> UI.closeModals()
    let updateCheckTimer = null;  // отложенный checkAddonUpdate()

    // ============================================================
    // 5.4. Проверка обновлений аддона
    //
    // GET /latest-version нашего сервера открытый (без X-Legion-Key), поэтому
    // хватает GM_xmlhttpRequest. Тумблер «🔔 Уведомлять о новых версиях»
    // (localStorage LEGION_UPDATE_NOTIFY) уважается: при 'false' не шлём даже
    // запрос. Сравнение версий — по числовым сегментам (11.7.0 > 11.6.10).
    // ============================================================
    function checkAddonUpdate() {
        if (!Settings.get('updateNotify')) return;
        if (typeof GM_xmlhttpRequest !== 'function') return;

        const current = (typeof GM_info !== 'undefined' && GM_info.script) ? String(GM_info.script.version || '') : '';
        if (!current) return;

        let base = 'https://legion.ctrlfree.host';
        try {
            if (Party && typeof Party.getBaseUrl === 'function') base = Party.getBaseUrl();
        } catch (e) {}

        const cmp = (a, b) => {
            const A = String(a).split('.').map(Number);
            const B = String(b).split('.').map(Number);
            for (let i = 0; i < Math.max(A.length, B.length); i++) {
                const x = A[i] || 0, y = B[i] || 0;
                if (x !== y) return x - y;
            }
            return 0;
        };

        Utils.gmJson('GET', String(base).replace(/\/+$/, '') + '/latest-version', { timeout: 10000 })
            .then((data) => {
                const latest = String((data && data.version) || '');
                if (!latest || cmp(latest, current) <= 0) return;

                const go = () => {
                    try {
                        if (typeof GM_openInTab === 'function') GM_openInTab(data.url || '', { active: true });
                    } catch (e) {}
                };
                if (typeof GM_notification === 'function') {
                    GM_notification({
                        title: 'Legion Ultimate Assistant',
                        text: `Доступна версия ${latest} (у вас ${current})`,
                        timeout: 15000,
                        onclick: go
                    });
                } else if (typeof UI !== 'undefined' && UI.showToast) {
                    UI.showToast(`🔔 Доступна версия ${latest}`, false, go);
                }
            })
            .catch(() => {
                // Нет сети/сервер недоступен — проверка версии не критична.
            });
    }

    // ============================================================
    // 8. ИНИЦИАЛИЗАЦИЯ
    // ============================================================
    function boot() {
        // 1. Защита от iframe и Document PiP.
        // window.top в кросс-доменном iframe кидает SecurityError, поэтому try/catch:
        // ошибка доступа сама по себе означает, что мы в чужом iframe.
        let isIframe = false;
        try { isIframe = window.self !== window.top; } catch (e) { isIframe = true; }

        let isPiP = false;
        try { isPiP = !!(window.documentPictureInPicture && window.documentPictureInPicture.window === window); } catch (e) { isPiP = false; }

        // 2. Защита от legion-chat-window и других вторичных контекстов.
        //   /site/ver      — служебные страницы сайта (без /c/<канал>/);
        //   ?minechat      — окно чата шахты стороннего аддона;
        //   window.name    — именованные popup-окна (lgChat у того же аддона);
        //   не /c/...      — любой путь вне страницы канала игрой не является.
        // В таких контекстах мы бы создали второй style/fabWrap — дубликат FAB-меню.
        const isLegionChat =
            location.pathname.startsWith('/site/ver') ||
            location.search.includes('minechat') ||
            window.name === 'lgChat' ||
            !location.pathname.startsWith('/c/');

        if (isIframe || isPiP || isLegionChat) {
            dbg('Скрипт запущен во вторичном контексте (iframe / PiP / legion-chat-window), инициализация отменена.');
            return;
        }

        const style = document.createElement('style');
        // v11.7.2.1: id нужен, чтобы shutdown() мог убрать именно свою
        // простыню. Без него повторная инъекция скрипта оставляла в <head>
        // вторую копию STYLES (и так далее с каждым перезапуском).
        style.id = `${RAND_ID}-styles`;
        style.textContent = STYLES;
        document.head.appendChild(style);
        injectedStyleEl = style;

        // ПАТЧ 11.7.2: монтирование FAB строго идемпотентно. Перед
        // созданием убираем обёртки прошлых запусков (второй экземпляр
        // скрипта, повторный boot, старый RAND_ID): иначе в правом нижнем
        // углу оказывались две FAB, в том числе поверх встроенной кнопки
        // «Аддон» при открытии Аукциона из Карманного Города.
        UI.removeAllFabs();

        const fabWrap = document.createElement('div');
        fabWrap.className = DOM_IDS.fabWrap;
        fabWrap.id = DOM_IDS.fabWrap;
        // Вся разметка FAB-меню и круглой кнопки — в core/ui-templates.js
        // (v11.6.0, этап 3): main.js только подставляет id и версию скрипта.
        fabWrap.innerHTML = UITemplates.fabMenu(typeof GM_info !== 'undefined' && GM_info.script ? GM_info.script.version : '11.7.0', DOM_IDS);
        document.body.appendChild(fabWrap);

        // Восстановление позиции FAB: единые loadSavedPos/clampPosition.
        const fabPos = Utils.clampPosition(
            fabWrap,
            Utils.loadSavedPos('LEGION_FAB_POS'),
            { width: 50, height: 50 }
        );
        if (fabPos) {
            fabWrap.style.left = `${fabPos.left}px`;
            fabWrap.style.top = `${fabPos.top}px`;
            fabWrap.style.right = 'auto';
            fabWrap.style.bottom = 'auto';
        } else {
            Utils.savePos('LEGION_FAB_POS', null);
        }

        const fabBtn = document.getElementById(DOM_IDS.fabBtn) || document.getElementById('legion-fab-btn');
        const fabMenu = document.getElementById(DOM_IDS.fabMenu) || document.getElementById('legion-fab-menu');
        // Единый контроллер: регистрирует единственный экземпляр и сразу
        // выбирает режим — FAB или встроенная кнопка «Аддон» в городе.
        UI.mountFab(fabWrap);
        UI.setupFab(fabWrap, fabBtn, fabMenu);

        // ============================================================
        // ПАТЧ 11.6.5g: умный вход в меню аддона.
        //
        // В городе правый нижний угол уже занят нативным баром игры
        // (#gu-hud .gu-main): вставляем туда свою кнопку «Аддон», а
        // плавающую FAB прячем, чтобы не было двух входов подряд.
        // В шахте и походе бара нет — FAB возвращается на экран.
        // ============================================================
        UI.syncNavButton();

        if (typeof MutationObserver !== 'undefined') {
            // HUD игра строит лениво (guRender -> guHud) и после выхода из
            // города оставляет узел в DOM, переключая только html.gu-city.
            // Слушаем две дешёвые цели (появление #gu-hud в body и смену
            // классов на <html> и <body>), а не subtree всего документа: в
            // городе мутаций слишком много. Повторные вызовы склеиваем в один кадр.
            // Тумблер «📌 Кнопка аддона в нижнем меню игры» проверяется внутри
            // UI.syncNavButton(): при выключенном тумблере метод снимает нативную
            // кнопку и сразу выходит, поэтому наблюдатель её обратно не вернёт.
            //
            // ПАТЧ 11.6.6g: класс body отслеживаем из-за шахты — mine.js вешает
            // `mn-on` именно на body, а html.gu-city при этом остаётся (шахта
            // лежит оверлеем поверх города) и наш syncNavButton считал бы, что
            // мы в городе. ВАЖНО: повторный observe() на том же узле не
            // дополняет, а ЗАМЕНЯЕТ опции, поэтому childList и attributes для
            // body слиты в один вызов.
            let navSyncScheduled = false;
            const scheduleNavSync = () => {
                if (navSyncScheduled) return;
                navSyncScheduled = true;
                const run = () => { navSyncScheduled = false; UI.syncNavButton(); };
                if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
                else setTimeout(run, 150);
            };
            const navObserver = new MutationObserver(scheduleNavSync);
            navObserver.observe(document.body, { childList: true, attributes: true, attributeFilter: ['class'] });
            navObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
            UI._navObserver = navObserver;
        }

        // 🏰 Карманный город — модуль (modules/pocket-city.js), не UI.
        (document.getElementById(DOM_IDS.btnPocketCity) || document.getElementById('btn-pocket-city'))?.addEventListener('click', () => PocketCity.open());
        (document.getElementById(DOM_IDS.btnProfile) || document.getElementById('btn-profile'))?.addEventListener('click', () => UI.togglePlayerHud());

        // ⚙️ Настройки (уведомления, боевой ассистент, вход в меню) вынесены
        // в отдельную модалку: FAB-меню стало короче, а служебные
        // переключатели больше не мешают кнопкам.
        document.getElementById('btn-fab-settings')?.addEventListener('click', () => UI.openSettings());
        // 💛 Благодарность: титры с никами из футера FAB-меню.
        document.getElementById('btn-fab-thanks')?.addEventListener('click', () => {
            UI.closeFabMenu();
            UI.openThanks();
        });

        BuildSim.init();        // без кнопки — регистрирует только глобальный клик для .sim-card
        HeroPlanner.init();     // кнопка FAB ведёт сюда
        Auction.init();
        Players.init();
        // 🎉 Пати: кнопка в FAB-меню, клиент сервера из server/ (шаг 1).
        Party.init();
        // ⚡ Подсветка ников пользователей аддона (11.7.2): собственный
        // лёгкий presence-модуль вместо удалённого чата. Сразу шлёт
        // /heartbeat + /users и держит <style id="lg-addon-hl-styles">.
        AddonPresence.start();
        // ⚔️ Боевой ассистент (11.6.2b): подсказки по механикам боссов в походе.
        //    Отдельного пункта меню нет — тумблер в «⚙️ Настройках аддона».
        CombatAssistant.init();
        // ⚔️ Арена 5×5: шанс победы, согильдейцы в отряде противника и
        //    вкладка «Согильдейцы» в модалке приглашения. Контекст арены
        //    приходит из хука LGArena.open (core/hooks.js), своих патчей
        //    window.fetch/LGMine модуль не делает.
        Arena.init();
        // 📊 Статистика гильдии: четвёртая вкладка в нативном окне гильдии
        //    (.gl-modal). Появляется только своему руководству/доверенным
        //    (leader/lead/officer/trusted); данные — /api/guilds/guild
        //    с кэшем в памяти, window.fetch не патчится.
        GuildSummary.init();
        // 🏰 Карманный город: init() поднимает автоскип боёв с монстрами
        //    (тумблер «⏭️ Автоскип боёв с монстрами» в настройках), если он
        //    был включён в прошлой сессии, и наблюдатель игровых уведомлений
        //    HUD: в карточку сбора встраивается кнопка «Присоединиться».
        //    Фонового поллинга нет, клики по .cm-dlg — только нативные.
        PocketCity.init();
        // 👤 Профиль (v11.7.2): подписка на живой канал игры (`me`) — HP,
        // монеты и опыт обновляются мгновенно. Если LGLiveLink грузится
        // позже, ensureHeroLiveUpdates() сам добьётся хука повторами.
        UI.ensureHeroLiveUpdates();

        // 🔔 Проверка обновлений: через 8 с после старта, чтобы не мешать
        // загрузке страницы и первому рендеру аддона.
        // v11.7.2.1: id таймера храним — shutdown() не должен оставлять
        // отложенный запрос к серверу от уже выключенного инстанса.
        if (updateCheckTimer) clearTimeout(updateCheckTimer);
        updateCheckTimer = setTimeout(checkAddonUpdate, 8000);

        // v11.7.2.1: ссылку на обработчик держим в замыкании, иначе снять
        // его в shutdown() невозможно (анонимная функция теряется).
        if (onEscapeKeydown) document.removeEventListener('keydown', onEscapeKeydown);
        onEscapeKeydown = (e) => { if (e.key === 'Escape') UI.closeModals(); };
        document.addEventListener('keydown', onEscapeKeydown);

        // 5.2. Экспорт API для отладки и single-instance guard
        const legionApi = {
            Utils,
            UI,
            UITemplates,
            BuildSim,
            HeroPlanner,
            Auction,
            Players,
            PocketCity,
            CombatAssistant,
            Arena,
            GuildSummary,
            Party,
            AddonPresence,
            DOM_IDS,
            RAND_ID,
            _booted: true,
            shutdown: () => {
                // v11.7.2.1: снимаем отложенную проверку обновлений и
                // Escape-обработчик, иначе после выключения инстанса они
                // продолжали бы работать (запрос к серверу / закрытие модалок).
                if (updateCheckTimer) {
                    clearTimeout(updateCheckTimer);
                    updateCheckTimer = null;
                }
                if (onEscapeKeydown) {
                    document.removeEventListener('keydown', onEscapeKeydown);
                    onEscapeKeydown = null;
                }
                // v11.7.2.1: единая очистка UI — pointerdown-слушатель FAB,
                // тост с его таймером, HUD-интервал, nav-наблюдатель и повтор.
                try { UI.destroy(); } catch (e) {}
                if (UI._hudTimer) {
                    clearInterval(UI._hudTimer);
                    UI._hudTimer = null;
                }
                // v11.7.2: снимаем подписку профиля на LGLiveLink `me`, чтобы
                // старый инстанс не обновлял несуществующую карточку.
                try { UI._unhookHeroLiveLink?.(); } catch (e) {}
                // ПАТЧ 11.6.5g: снимаем наблюдатель за нативным HUD, отложенный
                // повтор и ссылки на узлы меню, а из бара игры убираем свою кнопку
                // (fabWrap удаляется ниже вместе с остальной разметкой).
                if (UI._navObserver) {
                    try { UI._navObserver.disconnect(); } catch (e) {}
                    UI._navObserver = null;
                }
                if (UI._navRetryTimer) {
                    clearTimeout(UI._navRetryTimer);
                    UI._navRetryTimer = null;
                }
                UI._fabWrap = UI._fabBtn = UI._fabMenu = null;
                UI._navMode = '';
                UI._navRetries = 0;
                document.querySelectorAll('.lgu-nav-btn').forEach(el => el.remove());
                // 11.6.2b: гасим интервал боевого ассистента и убираем его контейнер,
                // иначе после перезапуска скрипта тикали бы два таймера.
                CombatAssistant.destroy();
                // 11.7.2.1: снимаем хуки генераторов карточек предметов и
                // наблюдатель тултипов Аукциона, гасим его таймеры — иначе
                // после перезапуска старый инстанс продолжал бы дописывать
                // медианы и восстанавливал бы себя поверх новых хуков.
                try { Auction.destroy?.(); } catch (e) {}
                // Арена: снимаем MutationObserver, чистим кэши героев/состава
                // и убираем свои бейджи и вкладку из живого DOM.
                try { Arena.destroy?.(); } catch (e) {}
                // Статистика гильдии: снимаем наблюдатель и capture-клик,
                // чистим кэш состава и убираем вкладку/панель из .gl-modal.
                try { GuildSummary.destroy?.(); } catch (e) {}
                // 11.6.3c: гасим PerformanceObserver и HP-интервал Пати — иначе
                // старый инстанс продолжал бы слушать запросы игры (/api/me,
                // /api/qact) и слать state на наш сервер после перезапуска.
                Party.destroy();
                // v11.7.2.1: единый мост LGLiveLink снимает оставшиеся
                // подписки и возвращает оригинальный LGLiveLink.open.
                try { LiveLinkBridge.destroy(); } catch (e) {}
                // 11.7.2: снимаем интервал /heartbeat + /users и удаляем
                // простыню подсветки, иначе после перезапуска остались бы два
                // поллинга и дублирующий <style>.
                try { AddonPresence.stop(); } catch (e) {}
                // 11.7.3: снимаем наблюдатель автоскипа боёв с монстрами и его
                // отложенные клики, а также наблюдатель уведомлений HUD с
                // кнопкой «Присоединиться» (rAF, кэш и Map состояний
                // очищаются) — иначе старый инстанс продолжал бы нажимать
                // «Пропустить» в .cm-dlg и встраивать кнопку после
                // перезапуска скрипта.
                try { PocketCity.destroy?.(); } catch (e) {}
                document.querySelectorAll('.' + DOM_IDS.customModal + ', .sim-card, .float-btns, .' + DOM_IDS.fabWrap + ', #' + DOM_IDS.playerHud + ', .custom-modal, .legion-fab-wrap, [id$="-fab-wrap"], [class*="-fab-wrap"], #legion-player-hud, #lg-pocket-city-widget').forEach(el => el.remove());
                // v11.7.2.1: убираем глобальную простыню STYLES. Ссылку
                // держим в замыкании, поэтому чужие <style> не задеваем.
                if (injectedStyleEl) {
                    try { injectedStyleEl.remove(); } catch (e) {}
                    injectedStyleEl = null;
                }
                legionApi._booted = false;
            }
        };

        // Публикуем API в page-context: при @grant песочница скрывает window от
        // консоли и других скриптов, unsafeWindow — нет. Дублируем в window, чтобы
        // внутренние ссылки (hooks.js) работали в обоих режимах.
        // v11.7.0: также экспортируем legionApi в unsafeWindow/G для удобной отладки из консоли.
        try { LG_ROOT.__LEGION__ = legionApi; } catch (e) {}
        try { window.__LEGION__ = legionApi; } catch (e) {}
        try { LG_ROOT.legionApi = legionApi; } catch (e) {}
        try { window.legionApi = legionApi; } catch (e) {}
        try { if (typeof G !== 'undefined' && G) G.legionApi = legionApi; } catch (e) {}
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
