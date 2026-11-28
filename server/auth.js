/**
 * Авторизация, гарды пати и rate limiting (v11.7.2.1).
 *
 * Модуль держит только общие для эндпоинтов вещи:
 *   • Bearer-сессию и проверки party/member/owner;
 *   • счётчики запросов в памяти процесса;
 *   • нормализацию логина.
 *
 * SQL-доступ идёт через db.js; HTTP-ошибки — через http.js.
 */
import { HttpError } from './http.js';
import { getParty, getSession } from './db.js';

/** Логин хранится и сравнивается только в нижнем регистре. */
const LOGIN_RE = /^[a-z0-9_]{1,32}$/;

/**
 * Валидация и нормализация ника: trim + toLowerCase, затем /^[a-z0-9_]{1,32}$/.
 */
export function normalizeLogin(value) {
    if (typeof value !== 'string') {
        throw new HttpError(400, 'bad_login', 'Ник: 1–32 символа, только a-z, 0-9 и _');
    }
    const login = value.trim().toLowerCase();
    if (!LOGIN_RE.test(login)) {
        throw new HttpError(400, 'bad_login', 'Ник: 1–32 символа, только a-z, 0-9 и _');
    }
    return login;
}

/* ------------------------------------------------------------------ */
/* Универсальный rate limit (v11.6.5.1)                                */
/* ------------------------------------------------------------------ */

/**
 * Счётчик запросов в фиксированном окне (fixed window) по ключу (обычно IP).
 * Map живёт в памяти процесса: для одного Bun-инстанса этого достаточно.
 */
export class RateLimiter {
    constructor(limit, windowMs) {
        this.limit = limit;
        this.windowMs = windowMs;
        this.store = new Map();
    }

    /** Регистрирует запрос или бросает 429 rate_limited с retryAfter. */
    check(key) {
        const now = Date.now();
        const record = this.store.get(key);
        if (!record || record.resetAt <= now) {
            this.store.set(key, { count: 1, resetAt: now + this.windowMs });
            return;
        }
        if (record.count >= this.limit) {
            const retryAfter = Math.max(1, Math.ceil((record.resetAt - now) / 1000));
            throw new HttpError(429, 'rate_limited', `Слишком много запросов. Повторите через ${retryAfter} с.`);
        }
        record.count += 1;
    }

    cleanup() {
        const now = Date.now();
        for (const [key, record] of this.store) {
            if (record.resetAt <= now) this.store.delete(key);
        }
    }
}

/*
 * Лимиты уязвимых эндпоинтов (v11.6.5.1, значения уточнены в v11.6.5.1a).
 * Значения и ключи сохранены без изменений — клиент рассчитывает на прежние
 * пороги 429.
 */
export const limiters = {
    marketScan: new RateLimiter(12, 120_000),     // 12 пачек по 500 лотов за 2 мин на IP
    marketMedians: new RateLimiter(60, 60_000),   // 60 запросов за 60 сек на IP
    partyCreate: new RateLimiter(5, 600_000),     // 5 пати за 10 мин на IP
    usersGet: new RateLimiter(10, 60_000),        // 10 /users за минуту на IP
    heartbeat: new RateLimiter(6, 60_000),        // 6 heartbeat за минуту на IP
    partyState: new RateLimiter(60, 60_000),      // 60 обновлений state/мин на IP
    partyLog: new RateLimiter(20, 60_000),        // 20 записей в лог/мин на IP
    partyChat: new RateLimiter(30, 60_000)        // 30 сообщений в чат пати/мин на IP
};

/** Почистить протухшие окна всех лимитеров (раз в минуту из index.js). */
export function cleanupLimiters() {
    for (const limiter of Object.values(limiters)) {
        limiter.cleanup();
    }
}

/**
 * Обёртка проверки лимитера по IP клиента.
 * @returns {string} IP (или 'unknown') — чтобы обработчик мог переиспользовать
 */
export function checkRate(limiter, req, server) {
    const ip = server.requestIP(req)?.address || 'unknown';
    limiter.check(ip);
    return ip;
}

/* ------------------------------------------------------------------ */
/* Rate limit на join                                                  */
/* ------------------------------------------------------------------ */

// Антибрутфорс на join: 10 попыток в минуту на IP.
const JOIN_LIMIT = 10;
const JOIN_WINDOW_MS = 60_000;
const joinAttempts = new Map();

export function checkJoinRate(ip) {
    const now = Date.now();

    // Ленивая чистка: иначе Map растёт от каждого нового IP бесконечно.
    if (joinAttempts.size > 5000) {
        for (const [key, rec] of joinAttempts) {
            if (rec.resetAt <= now) joinAttempts.delete(key);
        }
    }

    const rec = joinAttempts.get(ip);
    if (!rec || rec.resetAt <= now) {
        joinAttempts.set(ip, { count: 1, resetAt: now + JOIN_WINDOW_MS });
        return;
    }
    if (rec.count >= JOIN_LIMIT) {
        const retryAfter = Math.max(1, Math.ceil((rec.resetAt - now) / 1000));
        throw new HttpError(429, 'rate_limited', `Слишком много попыток входа, повторите через ${retryAfter} c.`);
    }
    rec.count += 1;
}

/* ------------------------------------------------------------------ */
/* Auth и проверки прав                                                */
/* ------------------------------------------------------------------ */

/** Читает Authorization: Bearer <sessionId> и возвращает сессию. */
export function authenticate(req) {
    // code:'session_expired' — сигнал клиенту, что bearer больше не валиден
    // (кик, выход владельца, удалённая пати): локальное состояние надо сбросить.
    const expired = { code: 'session_expired' };

    const header = req.headers.get('authorization') || '';
    const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
    if (!match) {
        throw new HttpError(401, 'unauthorized', 'Нужен заголовок Authorization: Bearer <sessionId>', expired);
    }
    const session = getSession(match[1]);
    if (!session) {
        throw new HttpError(401, 'unauthorized', 'Сессия не найдена — войдите в пати заново', expired);
    }
    return session;
}

export function requireParty(partyId) {
    const party = getParty(partyId);
    if (!party) throw new HttpError(404, 'party_not_found', 'Пати не найдена');
    return party;
}

export function requireMember(session, party) {
    if (session.partyId !== party.id) {
        throw new HttpError(403, 'not_member', 'Сессия не принадлежит этой пати');
    }
}

export function requireOwner(session, party) {
    if (session.sessionId !== party.ownerSession) {
        throw new HttpError(403, 'not_owner', 'Действие доступно только владельцу пати');
    }
}
