/**
 * HTTP-сервер «Пати» для Legion Ultimate Assistant (v11.7.2.1).
 *
 * Запуск: bun run dev / bun run start (см. server/README.md).
 *
 * В этом файле остались только:
 *   • конфигурация (порт, ключ API, версия, адрес обновления);
 *   • инициализация/фоновое обслуживание SQLite;
 *   • диспетчер маршрутов;
 *   • запуск Bun.serve и корректное завершение.
 *
 * Обработчики и HTTP-инфраструктура вынесены:
 *   http.js             — JSON/readJson/методы/since/limit;
 *   auth.js             — Bearer, гарды пати, rate limit;
 *   routes/party.js     — пати, HP, журнал, чат;
 *   routes/users.js     — heartbeat/users/stats/latest-version;
 *   routes/market.js    — market/scan и market/medians.
 *
 * CORS не включён намеренно: клиент ходит через GM_xmlhttpRequest, который
 * CORS игнорирует. OPTIONS, как и раньше, получает 405 на неизвестном пути.
 */
import {
    checkpointDb,
    cleanupMarketPrices,
    cleanupStaleParties,
    cleanupUsers,
    closeDb,
    compactDb
} from './db.js';
import { HttpError, json, requireMethod } from './http.js';
import { cleanupLimiters } from './auth.js';
import {
    cleanupPartyChatRooms,
    handleChatGet,
    handleChatPost,
    handleCreateParty,
    handleJoin,
    handleKick,
    handleLeave,
    handleLogGet,
    handleLogPost,
    handleMembers,
    handleRotate,
    handleStateGet,
    handleStatePost
} from './routes/party.js';
import {
    cleanupUserClaims,
    handleActiveUsers,
    handleHeartbeat,
    handleLatestVersion,
    handleStats
} from './routes/users.js';
import { handleMarketMedians, handleMarketScan } from './routes/market.js';

// v11.6.0e: платформа (legion.ctrlfree.host) пробрасывает СВОЙ порт в
// CTRLFREE_PORT, поэтому он приоритетнее локального PORT. hostname обязателен:
// без 0.0.0.0 сервер слушает только loopback и снаружи недоступен.
const port = Number(process.env.CTRLFREE_PORT || process.env.PORT || 8787);
const hostname = '0.0.0.0';

// Ключ доступа к API (v11.6.0g-6): общий секрет аддона, не аутентификация
// игрока. Переопределяется LGU_API_KEY; клиент шлёт то же значение из party.js.
const API_KEY = process.env.LGU_API_KEY || 'LGU-default-secret-key-change-me';

// Версия аддона для автообновления (v11.6.1c): GET /latest-version.
// При релизе поднимать синхронно здесь, в src/header-ultimate.js и package.json.
const LATEST_VERSION = '11.7.2.1';
const UPDATE_URL = 'https://raw.githubusercontent.com/Eciell/Legion-Ultimate-Assistant/main/dist/LegionUltimate.user.js';

/* ------------------------------------------------------------------ */
/* Фоновое обслуживание общих Map                                     */
/* ------------------------------------------------------------------ */

// Чистка лимитеров, резервирований ников и комнат чата — раз в минуту.
// TTL заброшенных пати — раз в 30 минут по тому же таймеру.
let cleanupTick = 0;
setInterval(() => {
    cleanupLimiters();
    cleanupUserClaims();
    cleanupPartyChatRooms();
    cleanupTick += 1;
    if (cleanupTick % 30 === 0) {
        const removed = cleanupStaleParties();
        if (removed > 0) console.log(`[legion-party] TTL-чистка пати: удалено ${removed}`);
    }
}, 60_000);

/* ------------------------------------------------------------------ */
/* Диспетчер маршрутов                                                */
/* ------------------------------------------------------------------ */

const server = Bun.serve({
    hostname,
    port,
    async fetch(req, srv) {
        try {
            const url = new URL(req.url);
            const parts = url.pathname.split('/').filter(Boolean);

            // Защита API (v11.6.0g-6): ключ обязателен для всех запросов, кроме
            // GET / (health-check платформы), GET /latest-version и OPTIONS.
            const isPublic = req.method === 'OPTIONS'
                || (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/latest-version'));
            if (!isPublic && req.headers.get('x-legion-key') !== API_KEY) {
                throw new HttpError(401, 'unauthorized', 'Нужен заголовок X-Legion-Key');
            }

            // Пользователи аддона (v11.6.0g-3): вне /party, без Bearer.
            if (url.pathname === '/heartbeat') {
                requireMethod(req, 'POST', 'Ожидается POST /heartbeat');
                return await handleHeartbeat(req, srv);
            }
            if (url.pathname === '/users') {
                requireMethod(req, 'GET', 'Ожидается GET /users');
                return await handleActiveUsers(req, srv);
            }
            // Статистика аддона (v11.6.0g-5): online/dau/mau, только чтение.
            if (url.pathname === '/stats') {
                requireMethod(req, 'GET', 'Ожидается GET /stats');
                return await handleStats();
            }
            // Уведомление об обновлении (v11.6.1c): версия + ссылка на сборку.
            if (url.pathname === '/latest-version') {
                requireMethod(req, 'GET', 'Ожидается GET /latest-version');
                return await handleLatestVersion(LATEST_VERSION, UPDATE_URL);
            }

            // Сканер цен аукциона (v11.6.2c.1): вне /party, Bearer не нужен.
            if (url.pathname === '/market/scan') {
                requireMethod(req, 'POST', 'Ожидается POST /market/scan');
                return await handleMarketScan(req, srv);
            }
            if (url.pathname === '/market/medians') {
                requireMethod(req, 'GET', 'Ожидается GET /market/medians');
                return await handleMarketMedians(req, url, srv);
            }

            if (parts[0] !== 'party') {
                throw new HttpError(404, 'not_found', 'Неизвестный маршрут');
            }

            // POST /party
            if (parts.length === 1) {
                requireMethod(req, 'POST', 'Ожидается POST /party');
                return await handleCreateParty(req, srv);
            }

            // POST /party/join — вход по inviteToken.
            if (parts.length === 2 && parts[1] === 'join') {
                requireMethod(req, 'POST', 'Ожидается POST /party/join');
                return await handleJoin(req, srv);
            }

            if (parts.length !== 3) {
                throw new HttpError(404, 'not_found', 'Неизвестный маршрут');
            }

            const partyId = decodeURIComponent(parts[1]);
            const action = parts[2];

            // POST /party/:id/join удалён в v11.6.0a: запрос проваливается в 404.
            if (action === 'rotate') {
                requireMethod(req, 'POST', 'Ожидается POST /party/:id/rotate');
                return await handleRotate(req, partyId);
            }
            if (action === 'kick') {
                requireMethod(req, 'POST', 'Ожидается POST /party/:id/kick');
                return await handleKick(req, partyId);
            }
            if (action === 'leave') {
                requireMethod(req, 'DELETE', 'Ожидается DELETE /party/:id/leave');
                return await handleLeave(req, partyId);
            }
            if (action === 'members') {
                requireMethod(req, 'GET', 'Ожидается GET /party/:id/members');
                return await handleMembers(req, partyId);
            }
            // Состояние участников: POST — свой hp/maxHp, GET — все.
            if (action === 'state') {
                if (req.method === 'POST') return await handleStatePost(req, partyId, srv);
                if (req.method === 'GET') return await handleStateGet(req, partyId);
                throw new HttpError(405, 'method_not_allowed', 'Ожидается GET или POST /party/:id/state');
            }
            // Журнал боя: POST — запись, GET — догрузка по since.
            if (action === 'log') {
                if (req.method === 'POST') return await handleLogPost(req, partyId, srv);
                if (req.method === 'GET') return await handleLogGet(req, partyId, url);
                throw new HttpError(405, 'method_not_allowed', 'Ожидается GET или POST /party/:id/log');
            }
            // Чат пати в RAM: POST — отправка, GET — получение новых сообщений.
            if (action === 'chat') {
                if (req.method === 'POST') return await handleChatPost(req, partyId, srv);
                if (req.method === 'GET') return await handleChatGet(req, partyId, url);
                throw new HttpError(405, 'method_not_allowed', 'Ожидается GET или POST /party/:id/chat');
            }

            throw new HttpError(404, 'not_found', 'Неизвестный маршрут');
        } catch (err) {
            if (err instanceof HttpError) {
                return json({ error: err.code, message: err.message, ...(err.extra || {}) }, err.status);
            }
            console.error('[legion-party] Необработанная ошибка:', err);
            return json({ error: 'internal', message: 'Внутренняя ошибка сервера' }, 500);
        }
    }
});

// v11.6.0e: печатаем фактический bind (hostname может быть 0.0.0.0).
console.log(`[legion-party] слушаю http://${hostname}:${server.port}`);

/* ------------------------------------------------------------------ */
/* Фоновое обслуживание БД (v11.7.1.1)                                 */
/* ------------------------------------------------------------------ */

// market_prices и users_stats чистятся отдельным таймером, а не в запросах.
const DB_CLEANUP_INTERVAL_MS = 15 * 60 * 1000;
// VACUUM переписывает файл БД целиком: раз в сутки (96 тиков по 15 минут).
const DB_VACUUM_EVERY_TICKS = 24 * 60 / 15;

/**
 * Один проход очистки: market_prices (TTL 72 ч + лимит строк на предмет)
 * и пользователи. Каждая функция сама гасит ошибки БД, внешний try/catch —
 * страховка, чтобы один сбой не убил таймер.
 */
function runDbCleanup() {
    try {
        const removed = cleanupMarketPrices();
        if (removed > 0) {
            console.log(`[legion-party] Очистка market_prices: удалено ${removed} строк`);
        }
    } catch (err) {
        console.error('[legion-party] cleanupMarketPrices:', err);
    }

    try {
        // LATEST_VERSION — эталон «актуальной» версии для cleanupUsers.
        const removed = cleanupUsers(LATEST_VERSION);
        if (removed.activeUsers > 0 || removed.usersStats > 0) {
            console.log(
                `[legion-party] Очистка пользователей: active_users ${removed.activeUsers},`
                + ` users_stats ${removed.usersStats}`
            );
        }
    } catch (err) {
        console.error('[legion-party] cleanupUsers:', err);
    }
}

// Старт: сначала вычищаем накопленное, затем сжимаем раздутый прод-файл.
runDbCleanup();
compactDb();

let dbMaintenanceTick = 0;
setInterval(() => {
    runDbCleanup();
    dbMaintenanceTick += 1;
    if (dbMaintenanceTick % DB_VACUUM_EVERY_TICKS === 0) compactDb();
}, DB_CLEANUP_INTERVAL_MS);

// v11.6.1-extra: периодический PASSIVE-чекпоинт WAL (раз в 5 минут).
setInterval(() => { checkpointDb(); }, 5 * 60 * 1000);

// Корректное завершение: сначала перестаём принимать запросы, затем
// TRUNCATE-чекпоинт и closeDb(), чтобы страницы уже лежали в основном файле.
const shutdown = () => {
    console.log('[legion-party] Остановка сервера...');
    server.stop();
    closeDb();
    process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
