/**
 * Маршруты пользователей аддона и служебной информации (v11.7.2.1).
 *
 * POST /heartbeat, GET /users, GET /stats, GET /latest-version.
 * Контракты ответов и коды ошибок перенесены из server/index.js без изменений.
 */
import { HttpError, json, readJson } from '../http.js';
import { checkRate, limiters, normalizeLogin } from '../auth.js';
import {
    cleanupActiveUsers,
    getActiveUsers,
    getStats,
    updateHeartbeat,
    updateUserStats
} from '../db.js';

// Версия аддона (v11.6.0g-5): необязательное поле heartbeat.
// v11.7.1.1: ровно 3 или 4 числовых сегмента — версия 11.7.1.1 проходит.
const VERSION_RE = /^\d+\.\d+\.\d+(?:\.\d+)?$/;

// ПАТЧ 11.6.6d: clientToken — обязательная метка клиента в heartbeat.
const CLIENT_TOKEN_RE = /^[A-Za-z0-9_-]{16,128}$/;

// Сколько живёт резервирование ника за клиентом (совпадает с окном онлайна).
const HEARTBEAT_CLAIM_TTL_MS = 15 * 60 * 1000;

// Порог, после которого общий таймер чистит протухшие резервирования.
const ACTIVE_CLAIMS_CLEANUP_THRESHOLD = 2000;

/*
 * Резервирование ников (ПАТЧ 11.6.6d): login -> { clientToken, ip, expiresAt }.
 * Map только в памяти процесса: это анти-спуфинг «здесь и сейчас».
 */
const activeUserClaims = new Map();

/**
 * Версия аддона из тела heartbeat: 3 или 4 числовых сегмента.
 * Возвращает null, если поля нет или оно не проходит проверку.
 */
function normalizeVersion(value) {
    if (typeof value !== 'string') return null;
    const version = value.trim();
    return VERSION_RE.test(version) ? version : null;
}

/**
 * clientToken из тела heartbeat: строка 16..128 символов [A-Za-z0-9_-].
 * Пустое/битое значение — 400 bad_client_token.
 */
function normalizeClientToken(value) {
    if (typeof value !== 'string') {
        throw new HttpError(400, 'bad_client_token', 'clientToken: 16–128 символов a-z, A-Z, 0-9, _ и -');
    }
    const token = value.trim();
    if (!CLIENT_TOKEN_RE.test(token)) {
        throw new HttpError(400, 'bad_client_token', 'clientToken: 16–128 символов a-z, A-Z, 0-9, _ и -');
    }
    return token;
}

/**
 * Резервирование ника за клиентом (ПАТЧ 11.6.6d).
 * Первый heartbeat с токеном занимает login; повторный продлевает аренду,
 * любой другой токен получает 409 login_claimed.
 */
function verifyHeartbeatOwnership(login, clientToken, ip = 'unknown') {
    const now = Date.now();
    const claim = activeUserClaims.get(login);
    if (claim && claim.expiresAt > now) {
        if (claim.clientToken !== clientToken) {
            throw new HttpError(409, 'login_claimed', 'Этот ник уже активен с другого клиента');
        }
        claim.expiresAt = now + HEARTBEAT_CLAIM_TTL_MS;
        claim.ip = ip;
    } else {
        activeUserClaims.set(login, {
            clientToken,
            ip,
            expiresAt: now + HEARTBEAT_CLAIM_TTL_MS
        });
    }
}

/**
 * POST /heartbeat {login, version?, clientToken}
 *
 * Bearer не нужен: эндпоинт общий. Ник валидируется normalizeLogin.
 * v11.6.0g-5: version уходит в users_stats. v11.6.5.1: лимит по IP -> 429.
 * ПАТЧ 11.6.6d: обязательный clientToken + резервирование ника.
 */
export async function handleHeartbeat(req, server) {
    // Лимит проверяем до чтения тела — спам не должен доходить до JSON-парсера.
    checkRate(limiters.heartbeat, req, server);

    const body = await readJson(req);
    const login = normalizeLogin(body.login);
    // До записи в БД проверяем, что клиент владеет ником: 409 и 400 не должны
    // оставлять след в active_users.
    const clientToken = normalizeClientToken(body.clientToken);
    verifyHeartbeatOwnership(login, clientToken, server.requestIP(req)?.address || 'unknown');
    const lastSeen = updateHeartbeat(login);
    // Версия необязательна; невалидную молча отбрасываем.
    const version = normalizeVersion(body.version);
    if (version) updateUserStats(login, version);
    return json({ ok: true, lastSeen });
}

/**
 * GET /users -> {users: ["nick1", "nick2"]}
 *
 * Сначала чистим протухшие отметки (окно онлайна 15 минут), затем отдаём
 * живые. Лимит: 10 запросов в минуту на IP.
 */
export async function handleActiveUsers(req, server) {
    checkRate(limiters.usersGet, req, server);

    cleanupActiveUsers();
    return json({ users: getActiveUsers() });
}

/** GET /stats -> {online, dau, mau}. Bearer не нужен. */
export async function handleStats() {
    return json(getStats());
}

/**
 * GET /latest-version -> {version, url}.
 * Публичный эндпоинт: проверяется в роутере до X-Legion-Key.
 */
export async function handleLatestVersion(latestVersion, updateUrl) {
    return json({ version: latestVersion, url: updateUrl });
}

/** Ленивая чистка протухших резервирований ников (вызывает общий таймер). */
export function cleanupUserClaims() {
    if (activeUserClaims.size <= ACTIVE_CLAIMS_CLEANUP_THRESHOLD) return;
    const now = Date.now();
    for (const [k, v] of activeUserClaims) {
        if (v.expiresAt <= now) activeUserClaims.delete(k);
    }
}
