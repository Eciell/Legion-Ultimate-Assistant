    // ============================================================
    // 1.5. ЖИВОЙ КАНАЛ ИГРЫ (core/live-link.js)
    //
    // v11.7.2.1: единая идемпотентная обёртка LGLiveLink.open.
    //
    // LGLiveLink хранит инстанс в замыкании site-live.js, поэтому узнать
    // о событии `me` можно только подписавшись на инстанс, который вернул
    // open(). Раньше UI и Пати оборачивали open() независимо друг от друга,
    // и после перезапуска скрипта в цепочке могли остаться два слоя.
    //
    // Здесь ровно один хук на всю сборку:
    //   subscribe(listener) — подписка, возвращает функцию отписки;
    //   init()              — поставить хук сейчас или ждать LGLiveLink;
    //   destroy()           — снять подписки и восстановить open().
    //
    // window.fetch, LGMine и прочие нативные объекты не патчатся: слушаем
    // только штатное SSE-событие `me`.
    // ============================================================
    const LiveLinkBridge = (() => {
        const listeners = new Set();
        let hooked = false;
        let dead = false;
        let origOpen = null;
        let wrapper = null;
        let instance = null;
        let retryTimer = null;

        /** Разослать событие всем подписчикам, не роняя остальных. */
        const emit = (hero) => {
            listeners.forEach((listener) => {
                try {
                    listener(hero);
                } catch (err) {
                    dbg('[LIVE] подписчик `me`:', err);
                }
            });
        };

        const stopRetry = () => {
            if (retryTimer) {
                clearInterval(retryTimer);
                retryTimer = null;
            }
        };

        /** Поставить единственный хук; true — готово. */
        const hook = () => {
            if (hooked) return true;
            const link = G.LGLiveLink;
            if (!link || typeof link.open !== 'function') return false;

            const previousOpen = link.open;
            const ownWrapper = function () {
                const inst = previousOpen.apply(this, arguments);
                try {
                    if (inst && typeof inst.addEventListener === 'function') {
                        instance = inst;
                        inst.addEventListener('me', (e) => {
                            if (dead) return;
                            let data = null;
                            try {
                                data = JSON.parse(e.data);
                            } catch (err) {
                                // Битую строку канала игнорируем: игра делает то же.
                                return;
                            }
                            if (data && data.hero) emit(data.hero);
                        });
                    }
                } catch (err) {
                    dbg('[LIVE] подписка на `me` не удалась:', err);
                }
                return inst;
            };

            origOpen = previousOpen;
            wrapper = ownWrapper;
            link.open = wrapper;
            hooked = true;
            dead = false;
            return true;
        };

        const init = () => {
            if (hooked) return true;
            if (hook()) {
                stopRetry();
                return true;
            }
            // LGLiveLink подключается отдельным файлом и может появиться позже
            // boot(). Ждём до 60 секунд, как делали прежние реализации.
            if (!retryTimer && typeof setInterval === 'function') {
                let tries = 0;
                retryTimer = setInterval(() => {
                    tries += 1;
                    if (hook() || tries >= 60) stopRetry();
                }, 500);
            }
            return false;
        };

        const destroy = () => {
            stopRetry();
            dead = true;

            const link = G.LGLiveLink;
            // identity-check: снимаем только свою обёртку, чужой/новый хук
            // (например, от следующего инстанса скрипта) не трогаем.
            if (link && wrapper && link.open === wrapper) {
                link.open = origOpen;
            }

            hooked = false;
            origOpen = null;
            wrapper = null;
            instance = null;
            listeners.clear();
        };

        return {
            /**
             * Подписаться на событие `me`.
             * @param {(hero: object) => void} listener
             * @returns {() => void} функция отписки
             */
            subscribe(listener) {
                if (typeof listener !== 'function') return () => {};
                listeners.add(listener);
                dead = false;
                init();
                return () => { listeners.delete(listener); };
            },
            init,
            destroy,
            /** Последний открытый инстанс канала (диагностика/тесты). */
            getInstance() {
                return instance;
            }
        };
    })();
