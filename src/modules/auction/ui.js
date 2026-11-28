    // ============================================================
    // Auction — часть ui.js (v11.7.2.1)
    // ============================================================
Object.assign(Auction, {


        /**
         * Модальное подтверждение в стиле аддона вместо нативного confirm().
         * UI.showModal здесь не подходит: он закрыл бы окно сканера, поэтому
         * рисуем отдельную компактную карточку поверх него.
         *
         * @param {string} message текст вопроса
         * @param {Function} onConfirm действие после подтверждения
         */
        _confirmAction(message, onConfirm) {
            document.querySelector('.lg-auction-confirm')?.remove();
            const box = document.createElement('div');
            box.className = `${DOM_IDS.customModal} custom-modal modal-compact lg-auction-confirm`;
            box.style.zIndex = '10050';
            box.innerHTML = `
                <h2>Подтверждение</h2>
                <div style="font-size:13px; line-height:1.5; color:#e8dfd0;">${Utils.escapeHtml(message)}</div>
                <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:14px;">
                    <button type="button" data-act="cancel" style="background:#2a2030; border:1px solid #44374a; color:#d8c9a8; padding:7px 14px; border-radius:6px; font-weight:bold; cursor:pointer;">Отмена</button>
                    <button type="button" data-act="ok" style="background:#caa55c; border:1px solid #caa55c; color:#1d1620; padding:7px 14px; border-radius:6px; font-weight:bold; cursor:pointer;">Подтвердить</button>
                </div>`;
            const close = () => box.remove();
            box.querySelector('[data-act="cancel"]').addEventListener('click', close);
            box.querySelector('[data-act="ok"]').addEventListener('click', () => {
                close();
                try { onConfirm(); } catch (e) { dbg('[AUCTION] confirm action:', e); }
            });
            document.body.appendChild(box);
        },


        // 11.5.5: справка «i» в шапке сканера. Числа берём из cfg канала
        // (/api/auction), а если сервер их не прислал — из игровых значений по
        // умолчанию (reference: game-data.js → auction): сбор 1% (мин. 10 меди),
        // комиссия 5%, лимит 10 лотов, сроки 24/48/72 ч. Стоимость заточки — из
        // живой таблицы игры LG_GAME_DATA.enchant.price (идеальная, без учёта
        // шансов), фолбэк — GAME_DATA.ENCHANT_PRICES.
        // v11.6.5b: лимит цены лота — cfg.maxPrice, иначе GAME_DATA.AUCTION_MAX_PRICE.
        showInfo() {
            const c = this.cfg || {};
            const feePct = c.feePct != null ? c.feePct : 1;
            const feeMin = c.feeMin != null ? c.feeMin : 10;
            const comPct = c.com != null ? c.com : 5;
            const maxLots = c.maxLots != null ? c.maxLots : 10;
            const hours = Array.isArray(c.hours) && c.hours.length ? c.hours : [24, 48, 72];
            // v11.6.5b: лимит цены лота — из cfg канала, иначе игровое значение.
            const maxPrice = this.maxLotPrice();
            const tmlNote = this.tradeMinLevel > 1
                ? `сейчас у тебя порог ${this.tradeMinLevel}-го уровня`
                : 'в этом канале ограничения нет';

            // Колонки: [заголовок, пояснение]. Массив вместо десяти <tr> —
            // справку проще править, когда колонок станет больше.
            const cols = [
                ['Вещь', 'Название, редкость, 📊 — история цен, ★/☆ — избранное'],
                ['Кол-во', 'Сколько штук в лоте (если стак)'],
                ['Цена (общая)', 'Стоимость всего лота'],
                ['Цена за 1 шт', 'Цена одной штуки (для стаков)'],
                ['Медиана', 'Медиана сети по наблюдениям за 72 часа / последние 100 цен (наш сервер). Если наблюдений нет — приглушённая локальная медиана активных лотов, иначе «—». Цена лота за штуку ниже медианы на 15% и больше — зелёная, выше на 15% и больше — красная'],
                ['Магазин', 'Цена NPC в официальной лавке (голубая). Строки дешевле магазина подсвечены зелёным'],
                ['Вложено', 'Идеальная (минимальная) стоимость заточки до текущего +N: сумма цен уровней без учёта шансов'],
                ['Выгода', 'На сколько % цена лота за штуку ниже ориентира: сначала медиана сети (72 часа / последние 100 цен), затем лавка NPC/справочная ценность/медиана активных лотов. Зелёный от 10%, красный — дороже ориентира'],
                ['Осталось', 'До конца лота. Если идёт розыгрыш — бейдж 🎲 Розыгрыш'],
                ['Продавец', 'Ник игрока, выставившего лот'],
                ['Действие', 'Купить / 🎲 Хочу (заявка) / Ваш лот / Ур. < N (низкий уровень торговли)']
            ];
            const colsHtml = cols.map(([title, desc], i) => {
                const border = i === cols.length - 1 ? '' : ' border-bottom:1px solid #3d2f44;';
                return `<tr style="${border.trim()}"><td style="padding:6px 8px; color:#ffcf6a; font-weight:bold; width:100px;">${title}</td><td style="padding:6px 8px;">${desc}</td></tr>`;
            }).join('');

            // Внутренний блок скроллится сам: у .modal-compact max-height 82vh,
            // поэтому нужен flex:1 + min-height:0, иначе контент вылезает за рамку.
            UI.showModal(`
                <h2 style="display:flex; align-items:center; gap:10px;">
                    ℹ️ Справка по Аукциону
                    <div style="margin-left:auto; display:flex; gap:8px; align-items:center;">
                        <button id="info-back-btn" style="background:#2a2030; border:1px solid #caa55c; color:#caa55c; padding:4px 10px; border-radius:4px; cursor:pointer; font-weight:bold; font-size:12px;">← К витрине</button>
                        <button class="custom-close" id="custom-close-btn">✖</button>
                    </div>
                </h2>
                <div style="flex:1; min-height:0; overflow-y:auto; padding:5px 10px; font-size:13px; line-height:1.6; color:#ccc;">

                    <h3 style="color:#ffcf6a; font-size:14px; margin-top:15px;">🏛 Как работает аукцион</h3>
                    <p>Аукцион — общий рынок между всеми игроками канала. Ты можешь выставлять свои предметы и покупать чужие.</p>
                    <ul style="margin:8px 0; padding-left:20px;">
                        <li><b>Сбор за выставление:</b> <code>max(${feeMin} меди, ${feePct}% от цены)</code>. Списывается сразу и не возвращается, даже если лот снять.</li>
                        <li><b>Комиссия при продаже:</b> <code>${comPct}% от финальной цены</code>. Списывается при получении денег за проданный лот.</li>
                        <li><b>Сроки:</b> ${hours.join(' / ')} ч — по истечении лот снимается с витрины.</li>
                        <li><b>Максимум лотов:</b> ${maxLots} одновременно.</li>
                        <li><b>Минимальный уровень торговли:</b> поле <code>hero.tml</code> — ${tmlNote}.</li>
                        <li><b>Максимальная цена лота:</b> ${maxPrice} меди (${Utils.formatMoney(maxPrice)}). Лот дороже лимита выставить нельзя.</li>
                    </ul>

                    <h3 style="color:#ffcf6a; font-size:14px; margin-top:15px;">📊 Что показывают колонки</h3>
                    <table style="width:100%; border-collapse:collapse; margin-top:8px; font-size:12px;">${colsHtml}</table>

                    <h3 style="color:#ffcf6a; font-size:14px; margin-top:15px;">🎲 Розыгрыш (Raffle)</h3>
                    <p>Свежие лоты не покупаются мгновенно, а разыгрываются. Если видишь кнопку <b style="color:#e0a800;">🎲 Хочу (N)</b> — нажми, чтобы подать заявку; N — сколько заявок уже подано. Монеты спишутся, только если ты выиграешь розыгрыш.</p>

                    <h3 style="color:#ffcf6a; font-size:14px; margin-top:15px;">⭐ Фильтры и функции</h3>
                    <ul style="margin:8px 0; padding-left:20px;">
                        <li><b>⭐ Избранное:</b> звёздочка рядом с предметом добавляет его в отслеживаемые (список ведётся по предмету и хранится в браузере). Галочка «⭐ Избранное» показывает только их.</li>
                        <li><b>Мои лоты:</b> только то, что выставил ты сам (золотой фон, кнопка «Ваш лот»).</li>
                        <li><b>Только выгодные:</b> лоты с выгодой ≥ 10%.</li>
                        <li><b>Звук:</b> при открытии сканера — тост и сигнал, если на витрине есть лоты со скидкой от ${this.alertThreshold}%.</li>
                        <li><b>📊 История:</b> последние цены продаж предмета с учётом заточки (наведи курсор на иконку).</li>
                        <li><b>Пагинация:</b> по ${this.pageSize} лотов на страницу (кнопки ◀ и ▶); счётчик внизу — всего лотов.</li>
                    </ul>

                    <h3 style="color:#ffcf6a; font-size:14px; margin-top:15px;">⚔️ Заточка и цена</h3>
                    <p>Заточка (поле <code>en</code>) БОЛЬШЕ не увеличивает «справедливую цену»: выгода считается от базовой цены NPC/рынка. Вместо этого в колонке <b>«Вложено»</b> показана идеальная (минимальная) стоимость заточки до +N — сумма цен уровней из живой таблицы игры <code>LG_GAME_DATA.enchant.price</code> с учётом <code>priceMin</code> (если игра ещё не загрузилась — фолбэк на <code>GAME_DATA.ENCHANT_PRICES</code> / <code>ENCHANT_PRICE_MIN</code>), без учёта шансов.</p>
                </div>
            `, { compact: true });

            // 11.5.5: «← К витрине» — возврат из справки к сканеру. showModal в
            // начале сам вызывает closeModals(), поэтому просто перерисовываем
            // витрину заново (Auction.open()).
            document.getElementById('info-back-btn')?.addEventListener('click', (e) => {
                e.stopPropagation();
                UI.closeModals();
                this.open();
            });
        },


        /**
         * v11.6.3: заглушка для персонажа без доступа к аукциону.
         *
         * В городе вход в аукцион проверяет hero.au; без флага комната
         * закрыта, и сканер не должен висеть на пустом ответе /api/auction.
         */
        _showHeroClosed() {
            UI.showModal(`
                <h2>🔒 Аукцион закрыт <button class="custom-close" id="custom-close-btn">✖</button></h2>
                <div style="margin:10px 0; padding:12px 14px; border:1px solid rgba(255,190,90,0.45); border-radius:8px; background:rgba(120,70,20,0.35); color:#ffd9a0; line-height:1.45;">
                    Аукцион пока закрыт для вашего персонажа (требуется разблокировка в игре).
                </div>
                <p style="color:#aaa; font-size:12px; margin:0;">
                    Игра отдаёт доступ флагом <code>hero.au</code> в <code>/api/me</code>.
                    Когда аукцион откроется, сканер заработает без перезапуска аддона.
                </p>
            `, { compact: true });
        },


        async open() {
            UI.showModal(`<h2>🔍 Сканер Аукциона <button class="custom-close" id="custom-close-btn">✖</button></h2><div class="loader">Считаем цены...</div>`);
            try {
                // v11.6.3: состояние героя нужно ДО запроса витрины — в игре
                // появился флаг доступа hero.au. Без него комната аукциона
                // закрыта заглушкой, а /api/auction отдаёт отказ/пустоту.
                const me = await this.fetchMeState().catch(() => null);
                this.myLevel = +me?.hero?.level || 1;
                this.tradeMinLevel = +me?.hero?.tml || 0;
                this.myNick = String(me?.login || '').toLowerCase();
                if (me && me.hero && !me.hero.au) {
                    this._showHeroClosed();
                    return;
                }
                if (!this.cityStockLoaded) {
                    await this.fetchCityStock();
                    // fetchCityStock ограничен таймаутом (8 с): если цены магазина
                    // не загрузились, продолжаем без них — оценка пойдёт по
                    // data.vals / медиане рынка, но модалка не зависнет.
                    if (!this.cityStockLoaded) {
                        dbg('[AUCTION] Цены магазинов недоступны — считаем без них');
                    }
                }
                const res = await Utils.fetchApi('/api/auction');
                const lots = res.lots || res.body?.lots;
                if (!lots || !Array.isArray(lots) || !lots.length) {
                    return UI.showModal('<h2>Аукцион пуст <button class="custom-close" id="custom-close-btn">✖</button></h2>');
                }
                const itemsMap = res.items || res.body?.items || (res.data && res.data.items) || {};
                // 11.6.2c.2: кэш справочника — по нему тултипы предметов
                // сопоставляют название с id при поиске медианы.
                this.lastItemsMap = itemsMap;
                // 11.5.5: история последних цен по предметам — { id: [[цена, заточка], …] }.
                const histMap = res.hist || res.body?.hist || {};
                // Конфиг канала: сбор за выставление, комиссия, сроки, лимит лотов.
                this.cfg = res.cfg || res.body?.cfg || null;

                // 11.6.2c.1: статистика цен. Вызываем после того, как известен
                // ник (по нему отбрасываются свои лоты), но до отрисовки —
                // медианы сети нужны для тултипа колонки «Медиана». Ждём их не
                // дольше MARKET_WAIT_MS, так что недоступный сервер витрину не
                // задерживает.
                await this.syncMarketData(lots);

                // Новый скан витрины — всегда с первой страницы.
                this.currentPage = 0;

                const groups = {};
                lots.forEach(l => {
                    if (!l.i || !l.p || l.p <= 0) return;

                    const qty = l.n || 1;
                    const unitPrice = l.p / qty;
                    const en = Number(l.e || l.en || l.enchant || 0);
                    const groupKey = `${l.i}_${en}`;

                    if (!groups[groupKey]) {
                        groups[groupKey] = { id: l.i, e: en, prices: [], lots: [] };
                    }
                    groups[groupKey].prices.push(unitPrice);
                    groups[groupKey].lots.push({ ...l, unitPrice, qty, en });
                });

                const activeMap = new Map();
                for (const key in groups) {
                    activeMap.set(groups[key].id, groups[key].prices);
                }

                const processed = [];
                for (const key in groups) {
                    const group = groups[key];
                    const median = Utils.calculateMedian(group.prices);
                    // Редкость по приоритету: лот сервера (l.rarity) → itemsMap (def.rarity) → эвристика по ID.
                    // itemsMap уже приходит в ответе аукциона и используется ниже для арта строк,
                    // поэтому берём редкость оттуда раньше, чем regex-эвристику getItemMeta.
                    const serverRarity = group.lots.map(l => l.rarity).find(r => r)
                        || (itemsMap && itemsMap[group.id] && itemsMap[group.id].rarity)
                        || '';
                    const meta = Utils.getItemMeta(group.id, serverRarity); // Получаем слот, редкость, класс
                    // v11.6.3: привязанная легендарка не продаётся. Если сервер
                    // всё же прислал такой лот — помечаем и блокируем покупку,
                    // чтобы не ловить отказ уже после клика.
                    const bound = !!this.sellBlockedReason({
                        rarity: meta.rarity,
                        slot: meta.slot,
                        // Явный флаг сервера (если когда-нибудь появится у лота).
                        bound: group.lots.some(l => l.bound === true)
                    });

                    group.lots.forEach(l => {
                        const ev = this.getLotEvaluation(l, res, activeMap);
                        // 11.6.2c.3: «Выгода» и «Медиана» считаются от ОДНОГО
                        // ориентира — медианы сети, если она есть. В поле median
                        // кладём тот же ориентир, чтобы сортировка по колонке
                        // «Медиана» и подсветка ±15% (11.6.2c.2) не расходились
                        // с числом в колонке «Выгода».
                        const discCalc = this.computeDiscount(l, ev, median);
                        const basePrice = discCalc.ref > 0 ? discCalc.ref : (ev.fairUnit > 0 ? ev.fairUnit : median);
                        const disc = discCalc.discount;
                        const en = Number(l.en || l.e || l.enchant || 0);

                        processed.push({
                            id: l.i,
                            e: en,
                            name: Utils.getItemName(l.i, itemsMap) + (en > 0 ? ' +' + en : ''),
                            icon: Utils.getItemIcon(l.i),
                            qty: l.qty,
                            totalPrice: l.p,
                            unitPrice: l.unitPrice,
                            median: basePrice,
                            discount: disc,
                            timeLeft: Utils.formatTimeLeft(l.u),
                            // 11.6.2c.5: числовая метка конца торгов — по ней
                            // сортирует колонка «Осталось» (th data-sort="u").
                            // Раньше поля не было, и клик по колонке ничего не менял.
                            u: l.u || 0,
                            seller: l.sn || l.s || '—',
                            // 11.5.5: логин продавца отдельно от отображаемого имени:
                            // «Мои лоты» сравнивают именно логин (me.user.login).
                            sellerLogin: l.s || '',
                            metaSlot: meta.slot,
                            metaRarity: meta.rarity,
                            metaRole: meta.role,
                            // v11.6.3: bound из game-data.js (legendary, не материал).
                            bound,
                            sourceType: ev.sourceType,
                            // 11.6.2c.3: от чего именно посчитана «Выгода» —
                            // net (медиана сети) / shop / val / market / none.
                            refSource: discCalc.refSource,
                            lotId: l.id,
                            // 11.5.5: ru — время окончания розыгрыша (0/undefined у
                            // обычного лота), wn — число заявок «Хочу» в розыгрыше.
                            ru: l.ru || null,
                            wn: +l.wn || 0,
                            // 11.5.5: цена этого предмета в магазинах NPC
                            // (/api/city/stock). 0 — в магазинах не продаётся.
                            npcPrice: this.cityStockMap.get(l.i) || 0,
                            // 11.5.5: идеальная (минимальная) стоимость заточки
                            // до текущего +N — для колонки «Вложено».
                            invested: ev.invested || 0
                        });
                    });
                }

                // 11.5.5: оповещение о лотах с большой скидкой. Считаем по всем
                // обработанным лотам (не по текущей странице и не по фильтрам):
                // смысл сигнала — «на витрине есть выгодное», а не «на экране».
                const goodDeals = processed.filter(l => l.discount >= this.alertThreshold);
                if (goodDeals.length > 0) {
                    UI.showToast(`🔥 Найдено выгодных лотов: ${goodDeals.length}!`, false);
                    if (this.alertSoundEnabled) this.playAlertSound();
                }

                UI.showModal(`
                    <h2 class="auc-head">
                        <span class="auc-head-title">🔍 Сканер Аукциона</span>
                        <button id="auction-info-btn" class="auc-info-btn" title="Справка по аукциону">i</button>
                        <button id="lg-auction-full-scan" class="btn auc-scan-btn" title="Снять цены со всех лотов витрины (доступно раз в 5 минут)">📡 Сканировать весь аукцион</button>
                        <button class="custom-close" id="custom-close-btn" style="margin-left:auto;">✖</button>
                    </h2>

                    <div class="auc-toolbar">
                        <div class="auc-toolbar-row">
                            <input type="text" id="auction-search" class="auc-search-input" placeholder="🔍 Поиск по названию...">

                            <select id="auction-filter-slot" class="auc-select">
                                <option value="">📦 Все слоты</option>
                                <option value="weapon">Оружие</option>
                                <option value="armor">Броня</option>
                                <option value="shield">Щит</option>
                                <option value="helmet">Шлем</option>
                                <option value="trinket">Амулет</option>
                                <option value="scroll">📜 Свитки / Печати</option>
                                <option value="food">Еда / Зелья</option>
                                <option value="material">Материал</option>
                            </select>

                            <select id="auction-filter-rarity" class="auc-select">
                                <option value="">✨ Все редкости</option>
                                <option value="common">Обычное</option>
                                <option value="uncommon">Необычное</option>
                                <option value="rare">Редкое</option>
                                <option value="epic">Эпическое</option>
                                <option value="legendary">Легендарное</option>
                            </select>

                            <select id="auction-filter-role" class="auc-select">
                                <option value="">🛡️ Все классы</option>
                                <option value="legionary">Легионер</option>
                                <option value="archer">Лучник</option>
                                <option value="mage">Маг</option>
                                <option value="priest">Жрец</option>
                                <option value="rogue">Разбойник</option>
                                <option value="necromancer">Некромант</option>
                                <option value="paladin">Паладин</option>
                            </select>

                        </div>

                        <div class="auc-toolbar-row">
                            <label class="auc-filter-chip"><input type="checkbox" id="auction-my-lots" ${this.showMyLotsOnly ? 'checked' : ''}><span>👤 Мои лоты</span></label>
                            <label class="auc-filter-chip"><input type="checkbox" id="auction-favs" ${this.showFavoritesOnly ? 'checked' : ''}><span>⭐ Избранное</span></label>
                            <label class="auc-filter-chip"><input type="checkbox" id="auction-only-deals"><span>🔥 Только выгодные</span></label>
                            <label class="auc-filter-chip"><input type="checkbox" id="auction-sound" ${this.alertSoundEnabled ? 'checked' : ''}><span>🔔 Звук</span></label>

                            <div class="auc-pager">
                                <button id="auction-prev" class="auc-page-btn" title="Предыдущая страница">◀</button>
                                <span id="auction-page-info" class="auc-page-info">Стр. 1 из 1</span>
                                <button id="auction-next" class="auc-page-btn" title="Следующая страница">▶</button>
                            </div>
                        </div>
                    </div>

                    <div class="table-container auc-table-wrap">
                        <table class="auc-table">
                            <colgroup>
                                <col>
                                <col style="width:130px;">
                                <col style="width:120px;">
                                <col style="width:92px;">
                                <col style="width:104px;">
                                <col style="width:96px;">
                            </colgroup>
                            <thead><tr>
                                <th data-sort="name">Предмет</th>
                                <th data-sort="totalPrice">Цена</th>
                                <th data-sort="median" title="Медиана сети по наблюдениям за 72 часа / последние 100 цен (legion.ctrlfree.host). Без наблюдений — локальная медиана активных лотов">Медиана</th>
                                <th data-sort="discount">Выгода</th>
                                <th data-sort="u">Осталось</th>
                                <th class="auc-col-action">Действие</th>
                            </tr></thead>
                            <tbody id="auction-body"></tbody>
                        </table>
                    </div>
                    <div class="auc-footer">
                        Всего лотов: <span id="auction-count">0</span> · на странице до ${this.pageSize}
                    </div>`, { customClass: 'auc-modal' });

                // Кнопка «i» в шапке: UI.showModal в начале зовёт closeModals(),
                // поэтому справка просто заменяет витрину (клик по витрине не нужен).
                document.getElementById('auction-info-btn')?.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.showInfo();
                });

                // Сколько страниц было в последней отрисовке (для кнопки ▶).
                let lastTotalPages = 1;
                const renderTable = (data) => {
                    const tbody = document.getElementById('auction-body');
                    const countEl = document.getElementById('auction-count');
                    if (!tbody) return;

                    countEl.textContent = data.length;

                    // Пагинация: totalPages считается по отфильтрованному списку,
                    // поэтому смена фильтра/поиска сразу пересчитывает и её.
                    lastTotalPages = Math.max(1, Math.ceil(data.length / this.pageSize));
                    const pageInfo = document.getElementById('auction-page-info');
                    if (pageInfo) pageInfo.textContent = `Стр. ${this.currentPage + 1} из ${lastTotalPages}`;
                    const prevBtn = document.getElementById('auction-prev');
                    const nextBtn = document.getElementById('auction-next');
                    if (prevBtn) {
                        const off = this.currentPage <= 0;
                        prevBtn.disabled = off;
                        prevBtn.style.opacity = off ? '0.4' : '1';
                        prevBtn.style.cursor = off ? 'not-allowed' : 'pointer';
                    }
                    if (nextBtn) {
                        const off = this.currentPage + 1 >= lastTotalPages;
                        nextBtn.disabled = off;
                        nextBtn.style.opacity = off ? '0.4' : '1';
                        nextBtn.style.cursor = off ? 'not-allowed' : 'pointer';
                    }

                    if (!data.length) {
                        // 11.6.2c.5: в таблице 6 колонок (было 11).
                        tbody.innerHTML = '<tr><td colspan="6" class="auc-empty" style="text-align:center; color:#888; padding:20px;">Ничего не найдено по заданным фильтрам.</td></tr>';
                        return;
                    }

                    const start = this.currentPage * this.pageSize;
                    const displayList = data.slice(start, start + this.pageSize);
                    let html = '';

                    displayList.forEach(l => {
                        // 11.6.2c.5: классы подсветки цены сохранены (cls) — они же
                        // используются на бейдже «Выгода» вместе с .auc-deal-badge.
                        const cls = l.discount >= 20 ? 'deal-great' : (l.discount >= 10 ? 'deal-good' : (l.discount < 0 ? 'deal-bad' : 'stat-eq'));
                        const dealCls = l.discount >= 20 ? 'great' : (l.discount >= 10 ? 'good' : (l.discount < 0 ? 'bad' : 'neutral'));

                        // 11.5.5: розыгрыш идёт, пока не истекло время ru;
                        // порог tml блокирует покупку у игроков на низком уровне.
                        const isRaffle = l.ru && l.ru > Date.now();
                        const isLowLevel = this.myLevel < this.tradeMinLevel;

                        // 11.5.5: «свой» лот (продавец = логин из /api/me) и цена
                        // того же предмета в магазинах NPC. NPC торгует за 1 шт.,
                        // поэтому сравниваем с ценой лота за штуку, а не с общей.
                        const isCur = !!this.myNick && (
                            String(l.sellerLogin || '').toLowerCase() === this.myNick
                            || String(l.seller || '').toLowerCase() === this.myNick
                        );
                        const npcPrice = +l.npcPrice || this.cityStockMap.get(l.id) || 0;
                        const isCheap = npcPrice > 0 && l.unitPrice < npcPrice;
                        // 11.6.2c.5: цена NPC больше не отдельная колонка — это чип
                        // в карточке предмета. Нет цены NPC — чипа нет вовсе.
                        const npcChip = npcPrice > 0
                            ? (isCheap
                                ? `<span class="auc-chip-tag npc-cheap" title="Лот дешевле, чем в магазине NPC (${Utils.formatMoney(npcPrice)})">🔥 Дешевле NPC</span>`
                                : `<span class="auc-chip-tag" title="Цена в магазине NPC">🛒 ${Utils.formatMoney(npcPrice)}</span>`)
                            : '';

                        // v11.6.3: привязанная легендарка (bound) — показываем
                        // бейдж и блокируем покупку: сервер такую вещь не отдаст.
                        const boundChip = l.bound
                            ? `<span class="auc-chip-tag bound" title="${BOUND_LINE}">🔒 Привязана</span>`
                            : '';

                        // 11.6.2c.3: подсветка цены синхронизирована с колонкой
                        // «Выгода» — обе опираются на ОДИН ориентир (медиана сети
                        // в приоритете), поэтому строки больше не противоречат
                        // друг другу. Порог ±15% из 11.6.2c.2 сохранён: discount
                        // > 0 — лот дешевле ориентира.
                        const netMedian = this.getMarketMedian(l.id);
                        let priceCls = '';
                        if (l.discount >= 15) priceCls = 'auction-deal';
                        else if (l.discount <= -15) priceCls = 'auction-overpriced';
                        // Ячейка «Медиана»: медиана сети; если её нет — приглушённая
                        // локальная; если нет и локальной — прочерк.
                        const medianHtml = netMedian > 0
                            ? `<span class="auction-median-col">${Utils.formatMoney(netMedian)}</span>`
                            : (l.median > 0
                                ? `<span class="auction-median-col" style="opacity:0.45;">${Utils.formatMoney(l.median)}</span>`
                                : '<span style="color:#555;">—</span>');
                        const medianTitle = this.marketMedianTitle(l.id)
                            || (l.median > 0
                                ? ' title="Медиана сети (72 часа / последние 100 цен): нет данных — показана локальная медиана активных лотов"'
                                : ' title="Медиана сети (72 часа / последние 100 цен): нет данных"');

                        // 11.5.5: «Вложено» — идеальная (минимальная) стоимость
                        // заточки до +N (см. getLotEvaluation). 11.6.2c.5: отдельной
                        // колонки нет — у заточенных лотов это чип ⚒️ в карточке,
                        // у незаточенных чип не рендерится.
                        const investedHtml = l.invested > 0
                            ? `<span class="auc-chip-tag invested" title="Идеальная стоимость заточки до +${l.e || 0}">⚒️ ${Utils.formatMoney(l.invested)}</span>`
                            : '';

                        // Приоритет подсветки: дешевле магазина > мой лот.
                        // 11.6.2c.5: раньше это был инлайн-фон <tr>, но у карточных
                        // строк фон рисуют <td> (.auc-row td), поэтому подсветка
                        // переехала в классы строки.
                        const rowCls = 'auc-row' + (isCheap ? ' is-cheap' : (isCur ? ' is-cur' : ''));

                        let btnText = 'Купить';
                        let btnColor = '#28a745';
                        let btnDisabled = false;

                        if (l.bound) {
                            // v11.6.3: привязанную вещь купить нельзя.
                            btnText = '🔒 Привязана';
                            btnColor = '#555';
                            btnDisabled = true;
                        } else if (isCur) {
                            // Свой лот сервер всё равно не даст купить — не шлём запрос.
                            btnText = 'Ваш лот';
                            btnColor = '#555';
                            btnDisabled = true;
                        } else if (isLowLevel) {
                            btnText = `Ур. < ${this.tradeMinLevel}`;
                            btnColor = '#555';
                            btnDisabled = true;
                        } else if (isRaffle) {
                            btnText = `🎲 Хочу (${l.wn})`;
                            btnColor = '#e0a800';
                        }

                        // В колонке «Осталось» у розыгрыша бейдж вместо таймера:
                        // обычный formatTimeLeft(l.u) показывал бы конец торгов,
                        // а не конец розыгрыша.
                        const timeStr = isRaffle
                            ? '<span style="color:#e0a800;">🎲 Розыгрыш</span>'
                            : Utils.escapeHtml(l.timeLeft);

                        // 11.6.2c.5: редкость задаёт цвет левой полоски и названия
                        // (переменная --rc в styles.js), отдельный бейдж не нужен.
                        const rarity = l.metaRarity || 'common';

                        // 11.5.5: история цен из /api/auction (hist) — по предмету,
                        // записи вида [цена, заточка]. Показываем 📊 с полной
                        // историей в title: строк много, в ячейку они не влезут.
                        const histArr = Array.isArray(histMap[l.id]) ? histMap[l.id] : null;
                        let histIcon = '';
                        if (histArr && histArr.length > 0) {
                            const tooltip = histArr
                                .map(h => `${Utils.formatMoney(h[0])} (заточка +${h[1] || 0})`)
                                .join('\n');
                            histIcon = `<span title="${Utils.escapeHtml(tooltip)}" style="cursor:help; margin-left:5px; font-size:12px;">📊</span>`;
                        }

                        // 11.5.5: ★/☆ — «Избранное». Хранится по id предмета,
                        // поэтому звезда одинакова у всех лотов этого предмета.
                        const isFav = this.favorites.has(l.id);
                        const starHtml = `<span class="auc-fav-btn" data-id="${Utils.escapeHtml(l.id || '')}" title="${isFav ? 'Убрать из избранного' : 'В избранное'}" style="cursor:pointer; font-size:16px; margin-left:5px; color:${isFav ? '#ffd700' : '#555'};">${isFav ? '★' : '☆'}</span>`;

                        // 11.6.2c.5: карточная строка (6 колонок). Арт предмета
                        // (.b-lot-art) вставляет enhanceAuctionRows() первым
                        // ребёнком .auc-item-flex — то есть слева от .auc-item-info.
                        html += `<tr class="${rowCls}" data-r="${rarity}" data-lot-id="${Utils.escapeHtml(l.id || '')}" data-lot-name="${Utils.escapeHtml(l.name || '')}">
                            <td>
                                <div class="auc-item-flex">
                                    <div class="auc-item-info">
                                        <div class="auc-item-title">
                                            <span class="auc-item-name" title="${Utils.escapeHtml(l.name)}">${Utils.escapeHtml(l.name)}</span>
                                            ${l.qty > 1 ? `<span class="auc-item-qty">×${l.qty}</span>` : ''}
                                            ${histIcon}${starHtml}
                                        </div>
                                        <div class="auc-item-sub">
                                            <span class="auc-rarity-dot"></span>
                                            <span>${Utils.escapeHtml(l.metaRarity || '—')}</span>
                                            <span class="auc-item-seller" title="Продавец">👤 ${Utils.escapeHtml(l.seller || '—')}</span>
                                            ${investedHtml}${npcChip}${boundChip}
                                        </div>
                                    </div>
                                </div>
                            </td>
                            <td>
                                <div class="auc-price-box">
                                    <span class="auc-price-total${priceCls ? ' ' + priceCls : ''}">${Utils.formatMoney(l.totalPrice)}</span>
                                    ${l.qty > 1 ? `<span class="auc-price-unit">${Utils.formatMoney(l.unitPrice)} / шт</span>` : ''}
                                </div>
                            </td>
                            <td${medianTitle}>
                                <div class="auc-price-box">${medianHtml}</div>
                            </td>
                            <td><span class="auc-deal-badge ${dealCls} ${cls}">${l.discount > 0 ? '−' : '+'}${Math.abs(l.discount)}%</span></td>
                            <td><span class="auc-time${isRaffle ? ' raffle' : ''}">${timeStr}</span></td>
                            <td style="text-align:center;">
                                <button class="auc-buy-btn" data-buy-lot="${l.lotId || l.id}" data-price="${l.totalPrice}" data-name="${Utils.escapeHtml(l.name)}" data-raffle="${!!isRaffle}" data-raffle-end="${l.ru || 0}" style="background:${btnColor}; color:#fff; border:none; padding:4px 8px; border-radius:4px; cursor:${btnDisabled ? 'not-allowed' : 'pointer'}; font-size:12px; width:100%;" ${btnDisabled ? 'disabled' : ''}>${btnText}</button>
                            </td>
                        </tr>`;
                    });
                    tbody.innerHTML = html;
                    // Обогащаем строки: арт + иконки монет
                    try {
                        if (Utils && Utils.enhanceAuctionRows) Utils.enhanceAuctionRows(tbody, itemsMap);
                    } catch (e) { dbg('enhanceAuctionRows error:', e); }
                };

                const tbody = document.getElementById('auction-body');
                if (tbody) {
                    tbody.addEventListener('click', async (e) => {
                        const btn = e.target.closest('.auc-buy-btn');
                        if (!btn || btn.disabled) return;
                        const lotId = btn.getAttribute('data-buy-lot');
                        const price = Number(btn.getAttribute('data-price'));
                        const name = btn.getAttribute('data-name') || 'предмет';
                        // 11.5.5: розыгрыш помечается на кнопке при отрисовке.
                        const isRaffle = btn.getAttribute('data-raffle') === 'true';
                        const raffleEnd = Number(btn.getAttribute('data-raffle-end')) || 0;
                        if (!lotId) {
                            UI.showToast('Не удалось определить ID лота', true);
                            return;
                        }
                        // Защита от ложных покупок: цена/уровень могли измениться
                        // после отрисовки таблицы — проверяем ещё раз перед запросом.
                        if (!Number.isFinite(price) || price <= 0) {
                            UI.showToast('Некорректная цена лота — обновите список', true);
                            return;
                        }
                        // 11.6.5b: цена лота выше лимита (GAME_DATA.AUCTION_MAX_PRICE
                        // или cfg.maxPrice канала) — такой лот сервер принимать не
                        // должен, значит данные устарели или подменены: блокируем.
                        const priceBlock = this.priceBlockedReason(price);
                        if (priceBlock) {
                            UI.showToast(priceBlock, true);
                            return;
                        }
                        if (this.myLevel < this.tradeMinLevel) {
                            UI.showToast(`Обмен и передача доступны с ${this.tradeMinLevel} уровня (сейчас у тебя ${this.myLevel}-й)`, true);
                            return;
                        }
                        // Розыгрыш закончился между отрисовкой и кликом: без этого
                        // «Хочу» улетал бы как покупка по старой цене.
                        if (isRaffle && raffleEnd && raffleEnd <= Date.now()) {
                            UI.showToast('Розыгрыш уже завершён — обновите список', true);
                            return;
                        }

                        const actionText = isRaffle ? 'подать заявку на розыгрыш' : 'купить';
                        this._confirmAction(
                            `Вы уверены, что хотите ${actionText} ${name} за ${Utils.formatMoney(price)}?`,
                            async () => {
                                btn.disabled = true;
                                const origText = btn.textContent;
                                btn.textContent = '...';

                                try {
                                    const res = await Utils.fetchApi('/api/aucBuy', { lot: String(lotId), price: Number(price) });
                                    const data = res?.body || res;
                                    if (data && (data.ok || data.success || !data.error)) {
                                        const successMsg = isRaffle ? 'Заявка на розыгрыш подана!' : `Успешно куплено: ${name}!`;
                                        UI.showToast(successMsg);
                                        Auction.open(); // перезагрузить список
                                    } else {
                                        const errMsg = data?.error || data?.msg || data?.err || 'Не удалось купить лот';
                                        UI.showToast(isRaffle ? `Ошибка заявки: ${errMsg}` : `Ошибка покупки: ${errMsg}`, true);
                                        btn.disabled = false;
                                        btn.textContent = origText;
                                    }
                                } catch (err) {
                                    UI.showToast(isRaffle ? `Ошибка заявки: ${err.message || err}` : `Ошибка покупки: ${err.message || err}`, true);
                                    btn.disabled = false;
                                    btn.textContent = origText;
                                }
                            }
                        );
                    });
                }

                let current = [...processed], sortCol = 'discount', sortAsc = false;

                const update = () => {
                    const q = document.getElementById('auction-search').value.toLowerCase();
                    const fSlot = document.getElementById('auction-filter-slot').value;
                    const fRarity = document.getElementById('auction-filter-rarity').value;
                    const fRole = document.getElementById('auction-filter-role').value;
                    const onlyDeals = document.getElementById('auction-only-deals').checked;

                    let filtered = current.filter(l => {
                        if (q && !l.name.toLowerCase().includes(q)) return false;
                        // Если фильтр выбран, предмет ОБЯЗАН иметь этот слот. Если слот неизвестен (пустой) — скрываем его.
                        if (fSlot && l.metaSlot !== fSlot) return false;
                        if (fRarity && l.metaRarity !== fRarity) return false;
                        // Универсальные предметы (без роли) должны проходить фильтр класса
                        if (fRole && l.metaRole && l.metaRole !== fRole) return false;

                        if (onlyDeals && l.discount < this.dealFilterMin) return false;
                        // 11.5.5: «Мои лоты» — продавец совпадает с логином из /api/me.
                        // Сравниваем и логин, и отображаемое имя: сервер отдаёт их
                        // раздельно (s / sn), а имя героя может не совпадать с логином.
                        // Без логина фильтр бесполезен — список остаётся пустым.
                        if (this.showMyLotsOnly) {
                            const byLogin = String(l.sellerLogin || '').toLowerCase() === this.myNick;
                            const byName = String(l.seller || '').toLowerCase() === this.myNick;
                            if (!this.myNick || (!byLogin && !byName)) return false;
                        }
                        // «Избранное» — по id предмета (см. комментарий у favorites).
                        if (this.showFavoritesOnly && !this.favorites.has(l.id)) return false;
                        return true;
                    });

                    // Пагинация: после смены фильтров страниц может стать меньше,
                    // поэтому currentPage прижимаем к последней существующей.
                    const totalPages = Math.ceil(filtered.length / this.pageSize);
                    if (this.currentPage >= totalPages) this.currentPage = Math.max(0, totalPages - 1);
                    renderTable(filtered);
                };

                current.sort((a, b) => b.discount - a.discount);
                update();

                // Кнопки страниц переключают this.currentPage и перерисовывают
                // таблицу через update() — фильтры и сортировка сохраняются.
                document.getElementById('auction-prev')?.addEventListener('click', () => {
                    if (this.currentPage <= 0) return;
                    this.currentPage--;
                    update();
                });
                document.getElementById('auction-next')?.addEventListener('click', () => {
                    if (this.currentPage + 1 >= lastTotalPages) return;
                    this.currentPage++;
                    update();
                });

                // 11.6.2c.4: полное сканирование витрины. Кнопка disabled на
                // время кулдауна (5 минут), тикер раз в секунду обновляет её
                // текст; update() перерисовывает таблицу, чтобы после скана
                // показать свежие медианы сети.
                document.getElementById('lg-auction-full-scan')?.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.runFullScan(update);
                });
                this.startFullScanTick();

                // Настройка звука оповещений: сохраняем в localStorage, чтобы
                // выбор жил между сканами (по умолчанию звук включён).
                document.getElementById('auction-sound')?.addEventListener('change', (e) => {
                    this.alertSoundEnabled = e.target.checked;
                    try {
                        Settings.set('auctionSound', this.alertSoundEnabled);
                    } catch (err) {
                        dbg('[AUCTION] не удалось сохранить настройку звука:', err);
                    }
                });

                // 11.5.5: чекбоксы «Мои лоты» / «Избранное». После смены фильтра
                // возвращаемся на первую страницу: иначе можно остаться на
                // «Стр. 3 из 1» с пустой таблицей.
                document.getElementById('auction-my-lots')?.addEventListener('change', (e) => {
                    this.showMyLotsOnly = e.target.checked;
                    this.currentPage = 0;
                    update();
                });
                document.getElementById('auction-favs')?.addEventListener('change', (e) => {
                    this.showFavoritesOnly = e.target.checked;
                    this.currentPage = 0;
                    update();
                });

                // 11.5.5: клик по ★/☆ (делегирование). Слушатель отдельный от
                // кнопки покупки: звезда лежит в ячейке имени, а не в кнопке,
                // поэтому обработчик .auc-buy-btn её игнорирует.
                if (tbody) {
                    tbody.addEventListener('click', (e) => {
                        const star = e.target.closest('.auc-fav-btn');
                        if (!star) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const id = star.getAttribute('data-id');
                        if (!id) return;
                        if (this.favorites.has(id)) this.favorites.delete(id);
                        else this.favorites.add(id);
                        try {
                            localStorage.setItem('LEGION_AUC_FAVS', JSON.stringify([...this.favorites]));
                        } catch (err) {
                            dbg('[AUCTION] не удалось сохранить избранное:', err);
                        }
                        // Перерисовка: при включённом фильтре снятая звезда
                        // сразу убирает строку из таблицы.
                        update();
                    });
                }

                let t;
                document.getElementById('auction-search').addEventListener('input', () => { clearTimeout(t); t = setTimeout(update, 300); });
                ['auction-filter-slot', 'auction-filter-rarity', 'auction-filter-role', 'auction-only-deals'].forEach(id => {
                    document.getElementById(id).addEventListener('change', update);
                });

                document.querySelectorAll('.custom-modal th[data-sort]').forEach(th => {
                    th.addEventListener('click', () => {
                        const col = th.dataset.sort;
                        if (sortCol === col) sortAsc = !sortAsc;
                        else { sortCol = col; sortAsc = false; }

                        document.querySelectorAll('.custom-modal th').forEach(e => e.classList.remove('sort-asc', 'sort-desc'));
                        th.classList.add(sortAsc ? 'sort-asc' : 'sort-desc');

                        current.sort((a, b) => {
                            let A = a[col], B = b[col];
                            if (typeof A === 'string') A = A.toLowerCase();
                            if (typeof B === 'string') B = B.toLowerCase();
                            return A < B ? (sortAsc ? -1 : 1) : (A > B ? (sortAsc ? 1 : -1) : 0);
                        });
                        update();
                    });
                });

            } catch (err) {
                dbg('[AUCTION]', err);
                UI.showModal(`<h2>❌ Ошибка <button class="custom-close" id="custom-close-btn">✖</button></h2><p>${err.message}</p>`);
            }
        }
    });
