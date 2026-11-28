/**
 * Маршруты статистики цен аукциона (v11.7.2.1).
 *
 * POST /market/scan и GET /market/medians. Bearer не нужен: статистика
 * общая, ключ X-Legion-Key проверяется диспетчером в index.js.
 */
import { HttpError, json, readJson } from '../http.js';
import { checkRate, limiters } from '../auth.js';
import { MARKET_LIMITS, addMarketPrices, getCachedMedians } from '../db.js';

// Снимок витрины целиком не влезает в общий лимит 4 КБ.
const MAX_MARKET_BODY_BYTES = 128 * 1024;

/**
 * POST /market/scan {lots: [{id: "wood_club", price: 150}, …]}
 *
 * Клиент присылает цену ЗА ШТУКУ. Мусор внутри пачки не роняет запрос
 * (addMarketPrices пропускает его молча), но пустой/не-массив lots — 400.
 */
export async function handleMarketScan(req, server) {
    checkRate(limiters.marketScan, req, server);

    const body = await readJson(req, MAX_MARKET_BODY_BYTES);
    const lots = body.lots;
    if (!Array.isArray(lots) || lots.length === 0) {
        throw new HttpError(400, 'bad_lots', 'lots: непустой массив {id, price}');
    }
    if (lots.length > MARKET_LIMITS.maxLotsPerScan) {
        throw new HttpError(
            413,
            'too_many_lots',
            `lots: не больше ${MARKET_LIMITS.maxLotsPerScan} записей за запрос`
        );
    }

    const count = addMarketPrices(lots);
    return json({ ok: true, count });
}

/**
 * GET /market/medians?ids=wood_club,iron_sword -> {medians: {id: 120|null}}
 *
 * Медиана — последние ≤100 наблюдений в окне 72 часа. null = данных нет.
 * Ответ кэшируется в памяти на 60 с (getCachedMedians).
 */
export async function handleMarketMedians(req, url, server) {
    checkRate(limiters.marketMedians, req, server);

    const raw = url.searchParams.get('ids') || '';
    const ids = [];
    for (const part of raw.split(',')) {
        const id = part.trim();
        if (!id || id.length > MARKET_LIMITS.maxIdLength) continue;
        if (ids.includes(id)) continue;
        ids.push(id);
        if (ids.length >= MARKET_LIMITS.maxIdsPerQuery) break;
    }
    if (!ids.length) {
        throw new HttpError(400, 'bad_ids', 'ids: список id предметов через запятую');
    }

    return json({ medians: getCachedMedians(ids) });
}
