    // ============================================================
    // UI — часть hud.js (v11.7.2.1)
    // ============================================================
Object.assign(UI, {


        // Текущая локация героя для HUD «👤 Профиль»: { text, color }.
        //   Шахта — по разметке нативного модуля (.mn-world/.mn-screen) либо по URL;
        //   Поход — по состоянию LGQuest (q.on) через штатный геттер игры
        //   LGQuest._view() (данные с задержкой стрима q.dl).
        _detectHudLocation() {
            const inMine = !!document.querySelector('.mn-world') ||
                           !!document.querySelector('.mn-screen') ||
                           location.search.includes('sid=') ||
                           location.pathname.includes('/mine');
            if (inMine) return { text: '⛏️ Шахта', color: '#4cc95a' };

            let inQuest = false;
            try {
                if (G.LGQuest && typeof G.LGQuest._view === 'function') {
                    const q = G.LGQuest._view();
                    inQuest = !!(q && q.on);
                }
            } catch (e) {}
            if (inQuest) return { text: '🚩 Поход', color: '#ff9900' };

            return { text: '🏙️ Город', color: '#8fd3ff' };
        },


        // Опыт внутри уровня: { xp, xpNext }.
        // Игра отдаёт готовые поля xpInLevel / xpToNext (docs/API.md, GET /api/me).
        // В старых снимках их нет — считаем от абсолютных порогов, как это делает
        // сам клиент игры: набрано = xp - prevXp, нужно = next - prevXp.
        _heroXp(hero) {
            if (!hero) return { xp: 0, xpNext: 1 };
            const own = hero.xpInLevel !== undefined && hero.xpInLevel !== null;
            const prevXp = Math.max(0, Number(hero.prevXp) || 0);
            const xp = own
                ? Math.max(0, Number(hero.xpInLevel) || 0)
                : Math.max(0, (Number(hero.xp) || 0) - prevXp);
            const needRaw = own ? hero.xpToNext : hero.next;
            // Максимум уровня неизвестен (нет поля) — считаем полосу полной.
            const xpNext = (needRaw === undefined || needRaw === null)
                ? Math.max(1, xp)
                : Math.max(1, (Number(needRaw) || 0) - (own ? 0 : prevXp));
            return { xp, xpNext };
        },


        // ------------------------------------------------------------
        // HUD профиля: настройки блоков, баффы и статус героя.
        // ------------------------------------------------------------

        // Какие блоки показывать в HUD. Ключ LEGION_HUD_SETTINGS общий для
        // всех персонажей. Битый/отсутствующий JSON не должен ломать HUD —
        // в этом случае возвращаем дефолты (всё включено).
        getHudSettings() {
            const defaults = {
                showLoc: true,
                showXp: true,
                showStats: true,
                showBuffs: true,
                // v11.7.2: новые блоки карточки профиля.
                showSecondary: true,
                showQuickActions: true
            };
            try {
                const raw = localStorage.getItem('LEGION_HUD_SETTINGS');
                if (raw) return { ...defaults, ...JSON.parse(raw) };
            } catch (e) {}
            return defaults;
        },


        /**
         * v11.7.2: подпись длительности для таймера HP (hero.hpFullIn — мс).
         * Формат игры: часы/минуты, на последней минуте — секунды.
         */
        _hudDuration(ms) {
            const left = Math.max(0, Number(ms) || 0);
            if (left <= 0) return '';
            if (left >= 3600000) {
                const h = Math.floor(left / 3600000);
                const m = Math.round((left % 3600000) / 60000);
                return m > 0 ? `${h}ч ${m}м` : `${h}ч`;
            }
            if (left >= 60000) return `${Math.ceil(left / 60000)}м`;
            return `${Math.max(1, Math.ceil(left / 1000))}с`;
        },


        /**
         * Актуальный снимок героя для HUD. Если живой канал только что
         * присылал `me`, его снимок свежее G.ME (и доступен даже в песочнице,
         * где G.ME может быть undefined). Иначе — штатный G.ME, затем __lgHero.
         */
        _currentHeroSnapshot() {
            const live = window.__lgHero;
            const gmHero = G.ME?.hero || G.ME?.me || null;
            if (live && this._heroLiveSeenAt && (Date.now() - this._heroLiveSeenAt) < 5000) {
                return live;
            }
            return gmHero || live || null;
        },


        /**
         * HP героя для шаблона: now / max / процент / таймер восстановления.
         * hero.stats.hp — максимум (docs/API.md), hpMax/maxHp/mhp — фолбэки
         * старых снимков. hpFullIn — сколько мс осталось до полного HP
         * (site/app.js: h.hpFullIn), 0/undefined — таймера нет.
         */
        _hudHp(hero) {
            const h = hero || {};
            const nowRaw = h.hpNow !== undefined ? h.hpNow : (h.hp !== undefined ? h.hp : '—');
            const maxRaw = h.stats && h.stats.hp !== undefined
                ? h.stats.hp
                : (h.hpMax !== undefined ? h.hpMax : (h.maxHp !== undefined ? h.maxHp : h.mhp));
            const now = Number(nowRaw);
            const max = Number(maxRaw);
            const fullIn = Math.max(0, Number(h.hpFullIn) || 0);
            return {
                now: Number.isFinite(now) ? now : nowRaw,
                max: Number.isFinite(max) && max > 0 ? max : null,
                fullIn,
                timer: (Number.isFinite(now) && Number.isFinite(max) && max > 0 && now < max && fullIn > 0)
                    ? this._hudDuration(fullIn)
                    : ''
            };
        },


        /**
         * Активность героя.
         *
         * hero.mn (docs/API.md, app.js mineList) — это СПРАВОЧНИК шахт:
         * { home: { nm, dist, bi, dg, gem, i, q } }. Поля nm/dist/bi/dg/gem
         * постоянные, а добыча обозначается индексом забоя i: i >= 0 —
         * герой реально копает здесь (app.js: busy = m.i >= 0). Поэтому
         * наличие mn.home.nm само по себе НЕ значит, что игрок в шахте.
         *
         * Дополнительно учитываем физический экран шахты (.mn-world /
         * .mn-screen), а в конце — смерть/призрака, бой и активные баффы.
         * Если ничего нет — нейтральное «Свободен», без ложной шахты.
         */
        _hudActivity(hero) {
            const h = hero || {};

            const q = h.ql;
            if (q && typeof q === 'object' && q.on !== false) {
                const name = q.name || q.rn || q.kind || q.k || '';
                return { text: name ? `🚩 Поход: ${name}` : '🚩 В походе', color: '#ff9900' };
            }

            // Активный забой: m.i — индекс камня, который копает герой.
            const activeMine = Object.values(h.mn || {}).find(m => m && typeof m.i === 'number' && m.i >= 0);
            if (activeMine) {
                return { text: `⛏️ ${activeMine.nm || 'Шахта'}`, color: '#4cc95a' };
            }

            // Игрок физически в шахте, но между забоями/смотрит экран.
            const onMineScreen = !!document.querySelector('.mn-world') || !!document.querySelector('.mn-screen');
            if (onMineScreen) return { text: '⛏️ Шахта', color: '#4cc95a' };

            const status = this._hudStatus(h);
            if (status && /Мертв|Призрак/.test(status.text)) return status;

            if (h.busy) return { text: '⚔️ Занят боем', color: '#ffcf6a' };

            const buffs = this._hudBuffs(h);
            if (buffs.length) {
                const names = buffs.map(b => b.title).filter(Boolean).join(', ');
                return { text: names ? `✨ ${names}` : '✨ Под эффектом', color: '#ffcf6a' };
            }

            return { text: '🌿 Свободен', color: '#9aa4b2' };
        },


        /**
         * Вторичные характеристики hero.xs (docs/API.md). Нули не показываем:
         * игроку важен только реальный вклад. Иконки — визуальные маркеры.
         */
        _hudSecondaryStats(hero) {
            const xs = (hero && hero.xs) || null;
            if (!xs || typeof xs !== 'object') return [];
            const defs = [
                ['critDmg', '💢', 'Крит. урон', '%'],
                ['dodge', '🌀', 'Уклонение', '%'],
                ['pierce', '🗡️', 'Пробивание', ''],
                ['healPow', '💚', 'Сила лечения', '%'],
                ['luck', '🍀', 'Удача', ''],
                ['resist', '🛡️', 'Сопротивление', '%']
            ];
            const out = [];
            for (const [key, icon, label, suffix] of defs) {
                const val = Number(xs[key]);
                if (Number.isFinite(val) && val > 0) {
                    out.push({ icon, label, value: `${val}${suffix}` });
                }
            }
            return out;
        },


        // Остаток времени баффа строкой: минуты, а в последнюю минуту — секунды,
        // иначе подпись «1м» висела бы до самого исчезновения эффекта.
        _hudTimeLeft(ms) {
            if (ms <= 60000) return `${Math.max(1, Math.ceil(ms / 1000))}с`;
            return `${Math.ceil(ms / 60000)}м`;
        },


        // Активные эффекты героя: сытость (eatUntil) и свиток (scrollUntil).
        // Оба поля — метки времени окончания действия в мс (см. клиент игры:
        // reference/LegionFrontSRC/site/city.js — h.eatUntil > Date.now()).
        _hudBuffs(hero) {
            const out = [];
            if (!hero) return out;
            const now = Date.now();
            const add = (until, icon, title) => {
                const ts = Number(until) || 0;
                if (ts > now) out.push({ icon, title, time: this._hudTimeLeft(ts - now), until: ts });
            };
            add(hero.eatUntil, '🍗', 'Сытость');
            add(hero.scrollUntil, '📜', 'Свиток');
            return out;
        },


        // Статус героя для бейджа в шапке HUD (docs/API.md, раздел «Герой»):
        //   мёртв   — hpNow <= 0 либо активен таймер deadUntil;
        //   призрак — hero.ghost (в клиенте игры призрак не переодевается);
        //   занят   — hero.busy (идёт бой на стриме).
        _hudStatus(hero) {
            if (!hero) return null;
            const now = Date.now();
            const deadUntil = Number(hero.deadUntil) || 0;
            const hpNow = Number(hero.hpNow);
            const isDead = hero.dead === true || (Number.isFinite(hpNow) && hpNow <= 0) || deadUntil > now;
            if (isDead) {
                const left = deadUntil > now ? ` ${this._hudTimeLeft(deadUntil - now)}` : '';
                return { text: `💀 Мертв${left}`, color: '#ff5a7a' };
            }
            if (hero.ghost) return { text: '👻 Призрак', color: '#8fd3ff' };
            if (hero.busy) return { text: '⚔️ Занят', color: '#ffcf6a' };
            return null;
        },


        // Подпись состояния HUD: по ней интервал в togglePlayerHud() понимает,
        // что набор баффов/статус изменился и карточку нужно перерисовать.
        _hudSignature(hero) {
            if (!hero) return '';
            const dead = (Number(hero.hpNow) <= 0) ? 1 : 0;
            return [
                hero.busy ? 1 : 0,
                hero.ghost ? 1 : 0,
                Number(hero.deadUntil) || 0,
                Number(hero.eatUntil) || 0,
                Number(hero.scrollUntil) || 0,
                dead
            ].join('|');
        },


        renderPlayerHudContent(hud, hero) {
            if (!hud) return;
            // Глобальный G (core/constants.js) — это unsafeWindow: ME/LGQuest
            // живут в контексте страницы и в песочнице напрямую не видны.
            // v11.6.0g-5: LG_CH сюда не подмешиваем — это Twitch-канал, а не
            // игрок; в HUD попадал чужой ник (баг «ника в чате»).
            const name = hero?.name || G.ME?.user?.name || G.ME?.user?.login || 'Игрок';
            const rawClass = hero?.class || hero?.c || hero?.sk?.c || 'recruit';
            const className = (typeof BuildSim !== 'undefined' && BuildSim.classNames?.[rawClass]) || rawClass;
            const classColor = (typeof BuildSim !== 'undefined' && BuildSim.classColors?.[rawClass]) || '#caa55c';
            const lvl = hero?.lvl || hero?.level || hero?.l || 1;

            // Здоровье: now / max / процент / таймер восстановления (hpFullIn).
            // Значения нормализует _hudHp(), шаблон только рисует.
            const hp = this._hudHp(hero);

            // Монеты: hero.money
            const moneyVal = hero?.money !== undefined ? hero.money : (hero?.coins !== undefined ? hero.coins : (hero?.gold !== undefined ? hero.gold : 0));

            // Опыт и локация — общими хелперами (их же использует интервал ниже).
            const { xp, xpNext } = this._heroXp(hero);
            const loc = this._detectHudLocation();

            // Настройки HUD + расширенные данные.
            const settings = this.getHudSettings();
            const buffs = this._hudBuffs(hero);
            const status = this._hudStatus(hero);
            const activity = this._hudActivity(hero);
            const secondary = this._hudSecondaryStats(hero);

            // Статы: atk/mag/def клиент отдаёт в hero.stats, крит — в hero.xs
            // (реже в hero.stats.crit), поэтому набор нормализуем здесь.
            const hudStats = hero ? {
                atk: hero.stats ? hero.stats.atk : undefined,
                mag: hero.stats ? hero.stats.mag : undefined,
                def: hero.stats ? hero.stats.def : undefined,
                crit: (hero.stats && hero.stats.crit !== undefined) ? hero.stats.crit : (hero.xs ? hero.xs.crit : undefined)
            } : null;

            // Быстрые переходы: кнопка есть только у существующего модуля.
            // Почта — нативная функция игры, поэтому достаточно наличия HUD/API.
            const quick = {
                city: typeof PocketCity !== 'undefined' && typeof PocketCity.open === 'function',
                mail: true,
                players: typeof Players !== 'undefined' && typeof Players.open === 'function'
            };

            // Разметка HUD — в core/ui-templates.js (UITemplates.playerHud):
            // шаблон сам экранирует ник/класс и форматирует монеты.
            hud.innerHTML = UITemplates.playerHud(name, className, lvl, { now: hp.now, max: hp.max }, moneyVal, loc, xp, xpNext, {
                settings,
                stats: hudStats,
                secondary,
                buffs,
                status,
                activity,
                classColor,
                guild: hero?.gt || '',
                debt: Number(hero?.debt) || 0,
                hpTimer: hp.timer,
                quick
            });

            // Метки для интервала в togglePlayerHud(): hudReady отличает готовую
            // карточку от заглушки «Загрузка профиля...», hudSig — набор
            // баффов/статуса (при изменении карточка перерисовывается).
            hud.dataset.hudReady = '1';
            hud.dataset.hudSig = this._hudSignature(hero);

            hud.querySelector('#player-hud-close-btn')?.addEventListener('click', () => {
                hud.style.display = 'none';
                if (UI._hudTimer) {
                    clearInterval(UI._hudTimer);
                    UI._hudTimer = null;
                }
            });

            // v11.7.2: быстрые кнопки внизу карточки — Город / Почта / Разведка.
            hud.querySelector('#player-hud-qcity')?.addEventListener('click', () => {
                UI.closeFabMenu();
                try { PocketCity.open(); }
                catch (err) { dbg('[HUD] не удалось открыть Карманный Город', err); }
            });
            hud.querySelector('#player-hud-qmail')?.addEventListener('click', () => {
                UI.closeFabMenu();
                UI.openNativeMail();
            });
            hud.querySelector('#player-hud-qplayers')?.addEventListener('click', () => {
                UI.closeFabMenu();
                try {
                    if (typeof Players !== 'undefined' && typeof Players.open === 'function') Players.open();
                    else UI.showToast('Разведка недоступна', true);
                } catch (err) {
                    dbg('[HUD] не удалось открыть Разведку', err);
                    UI.showToast('Разведка недоступна', true);
                }
            });

            // ⚙️ Настройки отображаемых блоков профиля.
            hud.querySelector('#player-hud-settings-btn')?.addEventListener('click', () => {
                const currentSettings = this.getHudSettings();
                UI.showModal(UITemplates.hudSettingsModal(currentSettings), { compact: true });
                // showModal() синхронно вставляет модалку в body — кнопка уже доступна.
                document.getElementById('hud-set-save')?.addEventListener('click', () => {
                    const newSettings = {
                        showLoc: !!document.getElementById('hud-set-loc')?.checked,
                        showXp: !!document.getElementById('hud-set-xp')?.checked,
                        showStats: !!document.getElementById('hud-set-stats')?.checked,
                        showBuffs: !!document.getElementById('hud-set-buffs')?.checked,
                        showSecondary: !!document.getElementById('hud-set-secondary')?.checked,
                        showQuickActions: !!document.getElementById('hud-set-quick')?.checked
                    };
                    try {
                        localStorage.setItem('LEGION_HUD_SETTINGS', JSON.stringify(newSettings));
                    } catch (e) {}
                    UI.closeModals();
                    // Перерисовываем карточку с новым набором блоков.
                    this.renderPlayerHudContent(hud, hero);
                });
            });
        },


        /**
         * v11.7.2: нативная почта игры для кнопки «✉️ Почта» в профиле.
         *
         * Кнопка HUD: #gu-hud [data-gu="mail"] (app.js guHudHtml). Пока почта
         * закрыта, игра держит у неё aria-disabled="true" и <span class="gu-soon">;
         * после события lgmail guMail() снимает блокировку. API — window.LGMail
         * с методами open()/on() (app.js).
         *
         * Порядок: заблокированная кнопка без активного API — тост; иначе
         * LGMail.open(); если API ещё не загружен — штатный клик по кнопке.
         * window.fetch/LGMail не патчим.
         */
        openNativeMail() {
            const btn = document.querySelector('#gu-hud [data-gu="mail"]');
            const mail = G.LGMail || (typeof window !== 'undefined' ? window.LGMail : null);
            const apiReady = !!mail && typeof mail.open === 'function';
            const visualLocked = !!btn && (
                btn.getAttribute('aria-disabled') === 'true'
                || btn.classList.contains('gu-soon')
                || !!btn.querySelector('.gu-soon')
            );

            let mailOn = true;
            if (apiReady && typeof mail.on === 'function') {
                try { mailOn = mail.on() !== false; } catch (e) { mailOn = true; }
            }

            if (visualLocked && !mailOn) {
                this.showToast('Почта пока недоступна', true);
                return false;
            }

            if (apiReady) {
                try {
                    mail.open();
                    return true;
                } catch (err) {
                    dbg('[HUD] LGMail.open() не сработал:', err);
                }
            }

            if (btn) {
                try {
                    btn.click();
                    return true;
                } catch (err) {
                    dbg('[HUD] клик по кнопке почты не сработал:', err);
                }
            }

            this.showToast('Почта пока недоступна', true);
            return false;
        },


        setupPlayerHudDrag(hud) {
            let dragging = false, offX = 0, offY = 0;
            hud.addEventListener('pointerdown', (e) => {
                if (e.target.closest('#player-hud-close-btn') || e.target.closest('#player-hud-settings-btn') || !e.target.closest('#player-hud-drag-handle')) return;
                dragging = true;
                hud.setPointerCapture(e.pointerId);
                const r = hud.getBoundingClientRect();
                offX = e.clientX - r.left;
                offY = e.clientY - r.top;
                hud.style.left = r.left + 'px';
                hud.style.top = r.top + 'px';
                hud.style.right = 'auto';
                hud.style.bottom = 'auto';
            });
            hud.addEventListener('pointermove', (e) => {
                if (!dragging) return;
                const clamped = Utils.clampPosition(hud, {
                    left: e.clientX - offX,
                    top: e.clientY - offY
                });
                if (!clamped) return;
                hud.style.left = `${clamped.left}px`;
                hud.style.top = `${clamped.top}px`;
            });
            hud.addEventListener('pointerup', (e) => {
                if (!dragging) return;
                dragging = false;
                hud.releasePointerCapture(e.pointerId);
                Utils.savePos('LEGION_PROFILE_POS', {
                    left: hud.style.left,
                    top: hud.style.top
                });
            });
        },


        async togglePlayerHud() {
            let hud = document.getElementById(DOM_IDS.playerHud) || document.getElementById('legion-player-hud');
            if (hud && hud.style.display !== 'none') {
                hud.style.display = 'none';
                if (this._hudTimer) {
                    clearInterval(this._hudTimer);
                    this._hudTimer = null;
                }
                return;
            }
            const isNewHud = !hud;
            if (isNewHud) {
                hud = document.createElement('div');
                hud.id = DOM_IDS.playerHud;
                hud.className = DOM_IDS.playerHud;
                document.body.appendChild(hud);
                this.setupPlayerHudDrag(hud);
            }

            hud.style.display = 'flex';

            let hero = this._currentHeroSnapshot();
            if (hero) {
                this.renderPlayerHudContent(hud, hero);
            } else {
                // Заглушка до ответа /api/me — тоже из шаблонов.
                hud.innerHTML = UITemplates.playerHudLoading();
                // Метки готовой карточки снимаем: интервал дорисует HUD,
                // когда герой появится (проверка hudReady ниже).
                delete hud.dataset.hudReady;
                delete hud.dataset.hudSig;
                hud.querySelector('#player-hud-close-btn')?.addEventListener('click', () => {
                    hud.style.display = 'none';
                    if (UI._hudTimer) {
                        clearInterval(UI._hudTimer);
                        UI._hudTimer = null;
                    }
                });
            }

            // Позиция восстанавливается после отрисовки контента: только тогда
            // getBoundingClientRect знает реальную высоту карточки.
            if (isNewHud) {
                const pos = Utils.clampPosition(hud, Utils.loadSavedPos('LEGION_PROFILE_POS'));
                if (pos) {
                    hud.style.left = `${pos.left}px`;
                    hud.style.top = `${pos.top}px`;
                    hud.style.right = 'auto';
                    hud.style.bottom = 'auto';
                }
            }

            // Очищаем старый интервал перед установкой нового
            if (this._hudTimer) {
                clearInterval(this._hudTimer);
                this._hudTimer = null;
            }

            // Живое обновление HUD: локация, HP, монеты и опыт каждые 1000 мс.
            // Само обновление вынесено в _refreshPlayerHud() — его же зовёт
            // событие `me` живого канала игры (мгновенно, без ожидания тика).
            this._hudTimer = setInterval(() => {
                if (!hud || hud.style.display === 'none') {
                    if (this._hudTimer) {
                        clearInterval(this._hudTimer);
                        this._hudTimer = null;
                    }
                    return;
                }
                const currentHero = this._currentHeroSnapshot();
                this._refreshPlayerHud(hud, currentHero || null);
            }, 1000);

            // v11.7.2: подписка на `me` LGLiveLink — HP/монеты/опыт меняются
            // мгновенно, даже если G.ME недоступен (снимок кладём в __lgHero).
            this.ensureHeroLiveUpdates();

            try {
                const res = await Utils.fetchApi('/api/me');
                const freshHero = res?.hero || res?.body?.hero || res?.me || (res?.hpNow !== undefined ? res : null);
                if (freshHero) {
                    window.__lgHero = freshHero;
                    this._heroLiveSeenAt = Date.now();
                    this.renderPlayerHudContent(hud, freshHero);
                }
            } catch (e) {
                dbg('[HUD] Ошибка запроса /api/me:', e);
            }
        },


        /* ------------------------------------------------------------
         * v11.7.2: ЖИВОЕ ОБНОВЛЕНИЕ ПРОФИЛЯ + ПОДПИСКА НА LGLiveLink
         *
         * LGLiveLink хранит инстанс в замыкании site-live.js, поэтому
         * единственная точка доступа — общий LiveLinkBridge (core/live-link.js).
         * window.fetch, LGMine и прочие нативные объекты НЕ патчатся:
         * подписываемся только на штатное SSE-событие `me`.
         * ---------------------------------------------------------- */

        /** Перерисовать карточку целиком или обновить значения на месте. */
        _refreshPlayerHud(hud, hero) {
            if (!hud || hud.style.display === 'none') return;
            if (!hero) {
                // Героя ещё нет — хотя бы локация (Город / Шахта / Поход).
                const locEl = hud.querySelector('#player-hud-loc');
                if (locEl) {
                    const loc = this._detectHudLocation();
                    locEl.textContent = loc.text;
                    locEl.style.color = loc.color;
                }
                return;
            }
            // Герой появился позже («Загрузка профиля...») либо изменился
            // состав баффов/статус — карточку нужно собрать заново.
            if (hud.dataset.hudReady !== '1'
                || hud.dataset.hudSig !== this._hudSignature(hero)) {
                this.renderPlayerHudContent(hud, hero);
                return;
            }
            this._updatePlayerHudValues(hud, hero);
        },


        /**
         * Точечное обновление значений без перерисовки innerHTML:
         * HP (текст/полоса/таймер), монеты/долг, опыт, локация, активность
         * и подписи баффов. Полная перерисовка сбивала бы drag и фокус.
         */
        _updatePlayerHudValues(hud, hero) {
            if (!hud || !hero) return;

            const loc = this._detectHudLocation();
            const locEl = hud.querySelector('#player-hud-loc');
            if (locEl) {
                locEl.textContent = loc.text;
                locEl.style.color = loc.color;
            }
            const activity = this._hudActivity(hero);
            const actEl = hud.querySelector('#player-hud-activity');
            if (actEl) {
                actEl.textContent = activity.text;
                actEl.style.color = activity.color;
            }

            // HP: текст, процент, градиент (красный/зелёный) и таймер.
            const hp = this._hudHp(hero);
            const hpEl = hud.querySelector('#player-hud-hp');
            if (hpEl) {
                hpEl.textContent = hp.max !== null ? `${hp.now} / ${hp.max}` : hp.now;
            }
            const hpBar = hud.querySelector('#player-hud-hp-bar');
            if (hpBar) {
                const pct = (hp.max && Number.isFinite(Number(hp.now)))
                    ? Math.max(0, Math.min(100, Math.round((Number(hp.now) / hp.max) * 100)))
                    : 0;
                hpBar.style.width = `${pct}%`;
                hpBar.style.background = pct <= 30
                    ? 'linear-gradient(90deg, #7a1f2c, #ff5a7a)'
                    : pct <= 60
                        ? 'linear-gradient(90deg, #7a5a1f, #ffcf6a)'
                        : 'linear-gradient(90deg, #1f7a3a, #4cc95a)';
            }
            const hpTimerEl = hud.querySelector('#player-hud-hp-timer');
            if (hpTimerEl) {
                if (hp.timer) {
                    hpTimerEl.textContent = `⏱ До полного: ${hp.timer}`;
                    hpTimerEl.style.display = '';
                } else {
                    hpTimerEl.textContent = '';
                    hpTimerEl.style.display = 'none';
                }
            }

            // Монеты и долг (строка долга скрыта, пока debt <= 0).
            const moneyEl = hud.querySelector('#player-hud-money');
            if (moneyEl) {
                const mon = hero.money !== undefined ? hero.money : (hero.coins !== undefined ? hero.coins : (hero.gold !== undefined ? hero.gold : 0));
                moneyEl.textContent = Utils.formatMoney(mon);
            }
            const debt = Number(hero.debt) || 0;
            const debtRow = hud.querySelector('#player-hud-debt-row');
            if (debtRow) debtRow.style.display = debt > 0 ? 'flex' : 'none';
            const debtEl = hud.querySelector('#player-hud-debt');
            if (debtEl) debtEl.textContent = debt > 0 ? Utils.formatMoney(debt) : '';

            // Опыт: цифры, процент и полоса прогресса уровня.
            const xpEl = hud.querySelector('#player-hud-xp-text');
            const xpBar = hud.querySelector('#player-hud-xp-bar');
            const xpPctEl = hud.querySelector('#player-hud-xp-pct');
            if (xpEl || xpBar) {
                const { xp, xpNext } = this._heroXp(hero);
                // Math.max(1, …) — защита от деления на 0; 100 — потолок полосы.
                const pct = Math.max(0, Math.min(100, Math.floor((xp / Math.max(1, xpNext)) * 100)));
                if (xpEl) xpEl.textContent = `${xp} / ${xpNext}`;
                if (xpPctEl) xpPctEl.textContent = `${pct}%`;
                if (xpBar) xpBar.style.width = `${pct}%`;
            }

            // Баффы: пересчитываем подписи по data-until (см. ui-templates.js),
            // чтобы таймер тикал без полной перерисовки HUD. Просроченные
            // чипы убираем — на следующем тике hudSig перерисует карточку.
            const buffsEl = hud.querySelector('#player-hud-buffs');
            if (buffsEl) {
                buffsEl.querySelectorAll('[data-until]').forEach(el => {
                    const until = Number(el.dataset.until) || 0;
                    const left = until - Date.now();
                    if (left > 0) {
                        el.textContent = `${el.dataset.icon || ''} ${this._hudTimeLeft(left)}`.trim();
                    } else {
                        el.remove();
                    }
                });
            }
        }
    });
