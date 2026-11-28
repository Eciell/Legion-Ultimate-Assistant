    // ============================================================
    // Auction — часть eval.js (v11.7.2.1)
    // ============================================================
Object.assign(Auction, {


        /**
         * Название к сравнимому виду: без регистра и «ё», без хвостов «+3»
         * (заточка) и «×5» (количество).
         */
        normalizeItemName(value) {
            return String(value == null ? '' : value)
                .toLowerCase()
                .replace(/ё/g, 'е')
                .replace(/\s*\+\s*\d+\s*$/, '')
                .replace(/\s*[×x]\s*\d+\s*$/, '')
                .replace(/\s+/g, ' ')
                .trim();
        },


        // 11.5.5: базовая стоимость предмета (v) для расчёта «Вложено».
        // Порядок источников: vals[id] -> def.v -> лавка NPC -> медиана аналогов
        // (тот же слот + редкость) -> ценность по редкости (RARITY_BASE_V).
        // def — описание предмета из items[id] (может быть null/без slot/rarity).
        resolveItemV(id, def, auctionData) {
            // 1. Сервер прислал v напрямую
            if (auctionData && auctionData.vals && auctionData.vals[id]) {
                return auctionData.vals[id];
            }
            if (def && def.v) {
                return def.v;
            }
            // 1.5. Цена в лавке NPC: для товаров магазина это точная база,
            // а в vals её обычно нет (иначе бы сработал шаг 1).
            if (this.cityStockMap && this.cityStockMap.has(id)) {
                const npcPrice = this.cityStockMap.get(id);
                if (npcPrice > 0) return npcPrice;
            }
            const slot = def && def.slot ? String(def.slot).toLowerCase() : '';
            const rarity = def && def.rarity ? String(def.rarity).toLowerCase() : '';
            // 2. Медиана по аналогам (тот же слот + редкость)
            if (auctionData && auctionData.items && auctionData.vals && (slot || rarity)) {
                const peers = Object.entries(auctionData.items)
                    .filter(([peerId, peerDef]) => {
                        if (!peerDef || !auctionData.vals[peerId]) return false;
                        const pSlot = peerDef.slot ? String(peerDef.slot).toLowerCase() : '';
                        const pRarity = peerDef.rarity ? String(peerDef.rarity).toLowerCase() : '';
                        return pSlot === slot && pRarity === rarity;
                    })
                    .map(([peerId]) => auctionData.vals[peerId])
                    .sort((a, b) => a - b);

                if (peers.length > 0) {
                    return peers[Math.floor(peers.length / 2)];
                }
            }
            // 3. Фолбэк по редкости: игра применяет RARITY_LIST напрямую,
            // без множителей по слоту (для epic это 40000).
            return this.RARITY_BASE_V[rarity] || this.RARITY_BASE_V.common;
        },


        getLotEvaluation(lot, data = null, activeMap = null) {
            const en = +lot.e || +lot.en || 0;
            const n = Math.max(1, +lot.n || +lot.qty || 1);
            const price = +lot.p || +lot.totalPrice || 0;
            const unitPrice = price / n;

            // 1. Поиск базовой цены в кэше магазинов
            const shopPrice = this.cityStockMap ? (this.cityStockMap.get(lot.i) || 0) : 0;
            let invested = 0;
            if (en > 0) {
                let itemV = 0;
                const def = (data && data.items) ? data.items[lot.i] : null;
                if (def) {
                    itemV = this.resolveItemV(lot.i, def, data);
                } else if (this.cityStockMap && this.cityStockMap.has(lot.i)) {
                    // Предмета нет в items, но он есть в лавке NPC — берём
                    // точную цену магазина, чтобы не потерять базу (было до refactor'а).
                    itemV = this.cityStockMap.get(lot.i) || 0;
                }

                if (itemV > 0) {
                    // 11.6.5e: цены попыток и минимум берутся из живой таблицы
                    // игры (LG_GAME_DATA.enchant.price / priceMin), фолбэк —
                    // GAME_DATA.ENCHANT_PRICES / ENCHANT_PRICE_MIN.
                    const priceMin = liveEnchantPriceMin();
                    for (let lv = 1; lv <= en; lv++) {
                        invested += Math.max(priceMin, Math.round(itemV * liveEnchantPricePct(lv) / 100));
                    }
                }
            }

            let fairUnit = 0;
            let sourceType = 'none';

            if (shopPrice > 0) {
                // 11.5.5: выгода считается от БАЗОВОЙ цены NPC — заточка больше
                // не добавляет «справедливую цену» (её стоимость видна в «Вложено»).
                sourceType = 'shop';
                fairUnit = shopPrice;
            } else if (data && data.vals && data.vals[lot.i]) {
                sourceType = 'val';
                fairUnit = data.vals[lot.i];
            } else if (activeMap && activeMap.has(lot.i)) {
                const arr = activeMap.get(lot.i);
                if (arr && arr.length >= 2) {
                    const sorted = arr.slice().sort((a, b) => a - b);
                    const med = sorted[Math.floor(sorted.length / 2)];
                    fairUnit = med;
                    sourceType = 'market';
                }
            }

            const fairTotal = fairUnit > 0 ? fairUnit * n : 0;
            let discount = 0;
            if (fairUnit > 0 && unitPrice > 0) {
                discount = Math.round(((fairUnit - unitPrice) / fairUnit) * 100);
            }

            return {
                en,
                n,
                price,
                unitPrice,
                fairUnit,
                fairTotal,
                discount,
                sourceType,
                shopPrice,
                invested
            };
        },


        /**
         * 11.6.2c.3: процент выгоды лота — единый расчёт для колонки
         * «Выгода», фильтра «Только выгодные», сортировки и оповещений.
         *
         * Приоритет ориентира (сверху вниз):
         *   1. медиана сети (marketMedians[id]) — общая статистика игроков с
         *      аддоном за 72 часа / последние 100 цен (GET /market/medians). Именно её показывает
         *      колонка «Медиана», поэтому «Выгода» обязана считаться от неё:
         *      иначе строки расходятся (баг «Стеклянного шарика» — 39с 64
         *      против медианы 44с 8 показывалось минусом, хотя лот дешевле
         *      на 10%, потому что discount шёл от vals/лавки NPC);
         *   2. справедливая цена из getLotEvaluation (лавка NPC -> vals ->
         *      локальная медиана активных лотов) — если сети нет;
         *   3. локальная медиана группы лотов — последний фолбэк.
         *
         * unitPrice — цена ЗА ШТУКУ (l.p / l.n), медианы тоже за штуку,
         * поэтому сравниваем напрямую, без умножения на количество.
         *
         * @param {object} lot лот из groups (с unitPrice)
         * @param {object} ev результат getLotEvaluation
         * @param {number} median локальная медиана группы (за штуку)
         * @returns {{discount:number, ref:number, refSource:string}}
         */
        computeDiscount(lot, ev, median) {
            const unitPrice = +lot?.unitPrice || 0;
            const netMedian = this.getMarketMedian(lot?.i);

            let ref = 0;
            let refSource = 'none';
            if (netMedian > 0) {
                ref = netMedian;
                refSource = 'net';
            } else if (ev && ev.fairUnit > 0) {
                ref = ev.fairUnit;
                refSource = ev.sourceType || 'fair';
            } else if (median > 0) {
                ref = median;
                refSource = 'market';
            }

            if (ref <= 0 || unitPrice <= 0) return { discount: 0, ref, refSource };

            // Процент считается от ориентира (а не от цены лота): «-10%» —
            // лот дешевле медианы на 10%, «+5%» — дороже на 5%.
            const discount = Math.round(((ref - unitPrice) / ref) * 100);
            return { discount, ref, refSource };
        },


        // Парсинг предметов переехал в core/utils-art.js (v11.6.0, этап 4),
        // чтобы не было цикла utils-art.getItemName -> Auction.getItemName:
        //    Auction.getItemName(id, itemsMap) -> Utils.getItemName(id, itemsMap)
        //    Auction.getItemMeta(id, rarityHint) -> Utils.getItemMeta(id, rarityHint)

        // 11.5.5: состояние героя для проверки уровня торговли и фильтра
        // «Мои лоты». /api/me — основной источник (hero.level, hero.tml,
        // user.login); снимок страницы G.ME — резерв, чтобы сканер работал
        // и при молчащем API. Возвращает { hero, login }.
        async fetchMeState() {
            try {
                const res = await Utils.fetchApi('/api/me');
                const hero = res?.hero || res?.body?.hero || null;
                const login = res?.user?.login || res?.body?.user?.login || hero?.login || '';
                if (hero || login) return { hero, login: String(login || '') };
            } catch (e) {
                dbg('[AUCTION] /api/me недоступен:', e);
            }
            // ME живёт в page-context: в песочнице Tampermonkey только через G.
            const me = G.ME || null;
            const hero = me?.hero || me?.me || null;
            const login = me?.user?.login || hero?.login || '';
            return { hero, login: String(login || '') };
        },


        /**
         * v11.6.3: причина, по которой предмет нельзя выставить.
         *
         * Легендарная экипировка привязана к персонажу (bound в
         * game-data.js): её нельзя передать, продать на аукционе или
         * сдать в утиль. Материалы под правило не попадают.
         *
         * @returns {string} '' — можно продавать, иначе текст для тултипа.
         */
        sellBlockedReason(item) {
            return isBoundItem(item) ? BOUND_LINE : '';
        },


        /**
         * v11.6.5b: максимальная цена лота в меди.
         *
         * Игра отдаёт лимит в cfg.maxPrice из /api/auction. Конфиг канала
         * важнее игрового значения по умолчанию (на тестовых каналах лимит
         * может быть ниже), а GAME_DATA.AUCTION_MAX_PRICE нужен как фолбэк,
         * пока витрина не открыта и cfg ещё не получен.
         *
         * @returns {number} лимит цены лота, меди.
         */
        maxLotPrice() {
            const cfgMax = Math.trunc(Number(this.cfg && this.cfg.maxPrice));
            return Number.isFinite(cfgMax) && cfgMax > 0 ? cfgMax : GAME_DATA.AUCTION_MAX_PRICE;
        },


        /**
         * v11.6.5b: валидация цены лота перед отправкой в /api/aucSell.
         *
         * Цена — целое число меди в диапазоне 1..maxLotPrice(). Сервер в
         * такой запрос всё равно отвечает отказом, поэтому блокируем раньше,
         * чтобы пользователь не терял сбор за выставление.
         *
         * @param {number} price цена лота, меди.
         * @returns {string} '' — цена допустима, иначе текст для тултипа/алерта.
         */
        priceBlockedReason(price) {
            const p = Number(price);
            if (!Number.isFinite(p) || p <= 0) return 'Цена лота должна быть больше нуля';
            if (Math.trunc(p) !== p) return 'Цена лота указывается целым числом меди';
            const max = this.maxLotPrice();
            if (p > max) return `Максимальная цена лота: ${max}`;
            return '';
        },


        // 11.5.5: короткий сигнал о выгодном лоте через Web Audio API —
        // без внешних файлов и без <audio>. Контекст живёт только на время
        // сигнала: браузер разрешает всего несколько AudioContext на страницу,
        // поэтому после osc.stop() дожидаемся onended и закрываем ctx.
        playAlertSound() {
            try {
                const AC = window.AudioContext || window.webkitAudioContext;
                if (!AC) return;
                // 1. Узлы сигнала: осциллятор -> усиление -> колонки
                const ctx = new AC();
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                // 2. Форма: синус 880 Гц, громкость 0.1 -> 0.01 за 0.5 с
                // (exponentialRampToValueAtTime не принимает 0, минимум 0.0001)
                osc.type = 'sine';
                osc.frequency.setValueAtTime(880, ctx.currentTime);
                gain.gain.setValueAtTime(0.1, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start();
                osc.stop(ctx.currentTime + 0.5);
                // 3. Освобождаем контекст, иначе за сессию накопится лимит
                osc.onended = () => { try { ctx.close(); } catch (e) {} };
            } catch (e) {
                // Нет AudioContext / запрещён автоплей — просто молчим:
                // оповещение в тосте уже показано.
                dbg('[AUCTION] звук недоступен:', e);
            }
        }
    });
