    // ============================================================
    // UI — часть live.js (v11.7.2.1)
    // ============================================================
Object.assign(UI, {

        // v11.7.2: момент последнего события `me` LGLiveLink. Пока снимок
        // свежий, HUD предпочитает его G.ME (тот может отставать или быть
        // недоступен в песочнице).
        _heroLiveSeenAt: 0,

        _heroLiveUnsubscribe: null,

        _heroLiveDead: false,


        /** Мгновенное событие `me` живого канала: обновляем __lgHero и HUD. */
        _onHeroLiveUpdate(hero) {
            if (this._heroLiveDead) return;
            if (!hero || typeof hero !== 'object') return;
            // Даже если G.ME недоступен, свежий снимок героя теперь есть здесь.
            // В событии `me` нет ql (поход приходит отдельным событием `q`),
            // поэтому недостающие поля берём из прошлого снимка, а не теряем их.
            const prev = window.__lgHero;
            const merged = (prev && typeof prev === 'object')
                ? Object.assign({}, prev, hero)
                : hero;
            window.__lgHero = merged;
            this._heroLiveSeenAt = Date.now();
            const hud = document.getElementById(DOM_IDS.playerHud) || document.getElementById('legion-player-hud');
            if (!hud || hud.style.display === 'none') return;
            this._refreshPlayerHud(hud, merged);
        },


        /**
         * Подписаться на `me` через единый LiveLinkBridge.
         * Возвращает true, если мост уже стоит (или поставлен сразу).
         */
        ensureHeroLiveUpdates() {
            if (this._heroLiveUnsubscribe) return true;
            this._heroLiveDead = false;
            this._heroLiveUnsubscribe = LiveLinkBridge.subscribe((hero) => {
                this._onHeroLiveUpdate(hero);
            });
            return LiveLinkBridge.init();
        },


        /** Снять подписку на LGLiveLink (shutdown при перезапуске скрипта). */
        _unhookHeroLiveLink() {
            if (this._heroLiveUnsubscribe) {
                try { this._heroLiveUnsubscribe(); } catch (e) {}
                this._heroLiveUnsubscribe = null;
            }
            this._heroLiveDead = true;
        }
    });
