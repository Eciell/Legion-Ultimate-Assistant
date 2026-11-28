/**
 * HTTP-утилиты сервера «Пати» (v11.7.2.1).
 *
 * Здесь только транспортный слой: JSON-ответы, безопасное чтение тела,
 * проверка HTTP-метода и разбор since/limit. Бизнес-логика и SQL живут в
 * routes/* и db.js.
 *
 * CORS намеренно не включён: клиент аддона ходит через GM_xmlhttpRequest,
 * который CORS игнорирует, а браузерный fetch к серверу не используется.
 * Набор заголовков ответа сохранён прежним — Content-Type JSON.
 */

/** Ошибка, которую можно безопасно отдать клиенту как JSON. */
export class HttpError extends Error {
    /**
     * @param {number} status HTTP-статус
     * @param {string} code код в поле error
     * @param {string} message человекочитаемое сообщение
     * @param {object|null} extra дополнительные поля тела ответа
     */
    constructor(status, code, message, extra = null) {
        super(message);
        this.status = status;
        this.code = code;
        this.extra = extra;
    }
}

const JSON_HEADERS = Object.freeze({
    'Content-Type': 'application/json; charset=utf-8'
});

/** Единый JSON-ответ сервера. */
export function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: JSON_HEADERS
    });
}

/**
 * Строгий разбор JSON-тела: не объект / битый JSON -> 400.
 *
 * maxBytes — лимит на длину тела; по умолчанию 4 КБ, но у /market/scan
 * он свой (пачка лотов не влезает в 4 КБ).
 */
export async function readJson(req, maxBytes = 4096) {
    let text;
    try {
        text = await req.text();
    } catch (err) {
        throw new HttpError(400, 'bad_json', 'Не удалось прочитать тело запроса');
    }
    if (text.length > maxBytes) {
        throw new HttpError(413, 'body_too_large', 'Тело запроса слишком большое');
    }
    if (!text.trim()) return {};
    let parsed;
    try {
        parsed = JSON.parse(text);
    } catch (err) {
        throw new HttpError(400, 'bad_json', 'Тело запроса должно быть валидным JSON');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new HttpError(400, 'bad_json', 'Тело запроса должно быть JSON-объектом');
    }
    return parsed;
}

/** Проверить HTTP-метод или бросить 405 с прежним текстом. */
export function requireMethod(req, expected, message) {
    if (req.method !== expected) {
        throw new HttpError(405, 'method_not_allowed', message);
    }
}

/**
 * Разобрать ?since=<id>.
 * @returns {number} неотрицательное целое (0, если параметра нет)
 */
export function parseSince(url, {
    param = 'since',
    code = 'bad_since',
    message = 'since: неотрицательное целое число'
} = {}) {
    const raw = url.searchParams.get(param);
    if (raw === null) return 0;
    let since = Number(raw);
    if (!Number.isFinite(since) || since < 0) {
        throw new HttpError(400, code, message);
    }
    return Math.trunc(since);
}

/**
 * Разобрать ?limit=<n> с клампом в 1..maxLimit.
 * @returns {number}
 */
export function parseLimit(url, {
    param = 'limit',
    defaultLimit = 100,
    maxLimit = 200,
    code = 'bad_limit',
    message = `limit: целое число 1..${maxLimit}`
} = {}) {
    const raw = url.searchParams.get(param);
    let limit = raw === null ? defaultLimit : Number(raw);
    if (!Number.isFinite(limit)) {
        throw new HttpError(400, code, message);
    }
    return Math.min(maxLimit, Math.max(1, Math.trunc(limit)));
}
