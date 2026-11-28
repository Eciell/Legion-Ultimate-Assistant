/**
 * Маршруты пати (v11.7.2.1).
 *
 * Создание/вход/выход, ротация токена, кик, список участников, HP-состояние,
 * журнал боя и чат пати. Контракты ответов, коды и тексты ошибок сохранены
 * из server/index.js без изменений.
 */
import { HttpError, json, parseLimit, parseSince, readJson } from '../http.js';
import {
    authenticate,
    checkJoinRate,
    checkRate,
    limiters,
    normalizeLogin,
    requireMember,
    requireOwner,
    requireParty
} from '../auth.js';
import {
    addLog,
    bindSession,
    createParty,
    deleteParty,
    getLog,
    getParty,
    getPartyByInvite,
    getSessionByLogin,
    getSessionByMemberId,
    getStates,
    getUserActiveParty,
    isConstraintError,
    kickSession,
    listSessions,
    newInviteToken,
    newSessionId,
    removeSession,
    rotateToken,
    trimLog,
    upsertState
} from '../db.js';

const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

// Верхняя граница HP: защита от мусора/переполнения INTEGER в SQLite.
const MAX_HP = 1_000_000;

// Журнал боя (v11.6.0c): только эти типы событий попадают в БД.
const LOG_TYPES = ['quest_start', 'quest_end', 'death', 'heal', 'heal_cast', 'damage', 'drop', 'system', 'chat'];
const LOG_TYPES_SET = new Set(LOG_TYPES);
const LOG_TEXT_MAX = 500;
const LOG_DEFAULT_LIMIT = 100;
const LOG_MAX_LIMIT = 200;
const LOG_MAX_ROWS = 500;

// Чат пати в RAM (v11.7.0): не пишется в SQLite.
// partyId -> { messages: Array<{ id, login, text, at }>, nextId, lastActive }
const partyChatRooms = new Map();
const CHAT_RING_BUFFER_SIZE = 40;
const CHAT_MSG_MAX_LENGTH = 300;

/** HP из тела state-запроса: целое 0..MAX_HP либо null. */
function toHpInt(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    const int = Math.trunc(n);
    return (int < 0 || int > MAX_HP) ? null : int;
}

/** Текст журнала: strip HTML-тегов и управляющих символов, длина 1..500. */
function normalizeLogText(value) {
    if (typeof value !== 'string') return null;

    const cleaned = value
        .replace(/<[^>]*>/g, '')                                   // HTML-теги
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '') // управляющие
        .trim();

    const chars = Array.from(cleaned);
    if (chars.length < 1 || chars.length > LOG_TEXT_MAX) return null;
    return chars.join('');
}

/** Ленивая чистка неактивных комнат чата (вызывает общий таймер). */
export function cleanupPartyChatRooms() {
    const now = Date.now();
    for (const [pId, r] of partyChatRooms) {
        if (now - r.lastActive > 2 * 60 * 60 * 1000 || !getParty(pId)) {
            partyChatRooms.delete(pId);
        }
    }
}

// POST /party {login}
export async function handleCreateParty(req, server) {
    // Лимит считается до чтения тела, чтобы спам не доходил до JSON-парсера и БД.
    checkRate(limiters.partyCreate, req, server);

    const body = await readJson(req);
    const login = normalizeLogin(body.login);

    // Блокируем только ВЛАДЕЛЬЦА активной пати. Участник чужой пати может
    // создать свою. 409, а не 429: игроку нужно понять, что делать.
    if (getUserActiveParty(login)) {
        throw new HttpError(
            409,
            'party_exists',
            'У вас уже есть активная пати. Покиньте её или перевыпустите инвайт'
        );
    }

    const sessionId = newSessionId();
    const inviteToken = newInviteToken();
    const party = createParty({ inviteToken, sessionId, login });

    // login обратно не отдаём: клиент и так знает, под кем создал пати.
    return json({
        groupId: party.id,
        inviteToken: party.inviteToken,
        sessionId: party.sessionId
    }, 201);
}

// POST /party/join {inviteToken, login}
// inviteToken — первичный ключ входа.
export async function handleJoin(req, server) {
    // Лимит считается до обращения к БД: даже неверные токены упираются в 429.
    const ip = server.requestIP(req)?.address || 'unknown';
    checkJoinRate(ip);

    const body = await readJson(req);
    const rawToken = body.inviteToken;
    if (typeof rawToken !== 'string' || !rawToken.trim()) {
        throw new HttpError(400, 'bad_invite_token', 'inviteToken обязателен');
    }

    // Формат токена намеренно не проверяем: любой мусор просто не найдётся
    // в UNIQUE-индексе и получит 404.
    const party = getPartyByInvite(rawToken.trim());
    if (!party) {
        throw new HttpError(404, 'party_not_found', 'Пати с таким инвайт-токеном не найдена');
    }

    const login = normalizeLogin(body.login);

    if (getSessionByLogin(party.id, login)) {
        throw new HttpError(409, 'login_taken', 'Этот ник уже занят в пати');
    }

    const sessionId = newSessionId();
    try {
        bindSession({ sessionId, partyId: party.id, login });
    } catch (err) {
        // Гонка двух одновременных join с одним ником: UNIQUE(party_id, login).
        if (isConstraintError(err)) {
            throw new HttpError(409, 'login_taken', 'Этот ник уже занят в пати');
        }
        throw err;
    }

    return json({ groupId: party.id, sessionId });
}

// POST /party/:id/rotate {newInviteToken?}
export async function handleRotate(req, partyId) {
    const session = authenticate(req);
    const party = requireParty(partyId);
    requireMember(session, party);
    requireOwner(session, party);

    const body = await readJson(req);
    let token = body.newInviteToken;

    if (token === undefined || token === null || token === '') {
        token = newInviteToken();
    } else if (typeof token !== 'string' || !TOKEN_RE.test(token)) {
        throw new HttpError(400, 'bad_invite_token', 'newInviteToken: 16–64 символа [A-Za-z0-9_-]');
    }

    // TODO(v11.6.0b): invite_token UNIQUE — при совпадении UPDATE бросит
    // SQLITE_CONSTRAINT, и клиент получит 500. Событие исчезающе редкое.
    rotateToken(party.id, token);
    return json({ inviteToken: token });
}

// POST /party/:id/kick {memberId}
export async function handleKick(req, partyId) {
    const session = authenticate(req);
    const party = requireParty(partyId);
    requireMember(session, party);
    requireOwner(session, party);

    const body = await readJson(req);
    const memberId = typeof body.memberId === 'string' ? body.memberId.trim() : '';
    if (!memberId) {
        throw new HttpError(400, 'bad_member', 'memberId обязателен');
    }

    // Клиент знает только memberId; session_id резолвится внутри сервера.
    const target = getSessionByMemberId(party.id, memberId);
    if (!target) {
        throw new HttpError(404, 'member_not_found', 'Такого участника нет в этой пати');
    }
    if (target.sessionId === session.sessionId) {
        throw new HttpError(400, 'cannot_kick_self', 'Нельзя кикнуть себя');
    }

    kickSession(party.id, target.sessionId);
    return json({ ok: true });
}

// GET /party/:id/members
export async function handleMembers(req, partyId) {
    const session = authenticate(req);
    const party = requireParty(partyId);
    requireMember(session, party);

    // sessionId не отдаём никому: это bearer-креденшл клиента.
    const members = listSessions(party.id).map((row) => ({
        login: row.login,
        joinedAt: row.joinedAt,
        memberId: row.memberId,
        role: row.sessionId === party.ownerSession ? 'owner' : 'member',
        self: row.sessionId === session.sessionId
    }));

    return json({ members });
}

/*
 * POST /party/:id/state {hp, maxHp}
 * member_id и login берутся из сессии, а не из тела.
 */
export async function handleStatePost(req, partyId, server) {
    // 30 обновлений state в минуту на IP — до Bearer и до БД.
    checkRate(limiters.partyState, req, server);

    const session = authenticate(req);
    const party = requireParty(partyId);
    requireMember(session, party);

    const body = await readJson(req);
    const hp = toHpInt(body.hp);
    const maxHp = toHpInt(body.maxHp);
    if (hp === null || maxHp === null || maxHp <= 0) {
        throw new HttpError(400, 'bad_hp', 'hp и maxHp: целые числа, maxHp > 0');
    }

    // Храним в пределах maxHp, иначе полоска в панели уехала бы за 100%.
    upsertState({
        partyId: party.id,
        memberId: session.memberId,
        login: session.login,
        hp: Math.min(hp, maxHp),
        maxHp
    });

    return json({ ok: true });
}

// GET /party/:id/state -> {states: [{login, hp, maxHp, updatedAt}]}
export async function handleStateGet(req, partyId) {
    const session = authenticate(req);
    const party = requireParty(partyId);
    requireMember(session, party);

    return json({ states: getStates(party.id) });
}

/*
 * POST /party/:id/log {type, text}
 * login берётся из сессии; type — из белого списка; text стрипается.
 */
export async function handleLogPost(req, partyId, server) {
    checkRate(limiters.partyLog, req, server);

    const session = authenticate(req);
    const party = requireParty(partyId);
    requireMember(session, party);

    const body = await readJson(req);

    if (typeof body.type !== 'string' || !LOG_TYPES_SET.has(body.type)) {
        throw new HttpError(400, 'bad_type', `type: один из ${LOG_TYPES.join(', ')}`);
    }

    const text = normalizeLogText(body.text);
    if (text === null) {
        throw new HttpError(400, 'bad_text', `text: строка 1–${LOG_TEXT_MAX} символов`);
    }

    const id = addLog(party.id, session.login, body.type, text);
    // Ретеншн: журнал пати не растёт бесконечно.
    trimLog(party.id, LOG_MAX_ROWS);

    return json({ ok: true, id });
}

/*
 * GET /party/:id/log?since=<id>&limit=<n>
 * nextSince — id последней отданной строки.
 */
export async function handleLogGet(req, partyId, url) {
    const session = authenticate(req);
    const party = requireParty(partyId);
    requireMember(session, party);

    const since = parseSince(url);
    const limit = parseLimit(url, {
        defaultLimit: LOG_DEFAULT_LIMIT,
        maxLimit: LOG_MAX_LIMIT,
        message: `limit: целое число 1..${LOG_MAX_LIMIT}`
    });

    const events = getLog(party.id, since, limit);
    const nextSince = events.length ? Number(events[events.length - 1].id) : since;

    return json({ events, nextSince });
}

// DELETE /party/:id/leave
export async function handleLeave(req, partyId) {
    const session = authenticate(req);
    const party = requireParty(partyId);
    requireMember(session, party);

    // Владелец уносит пати с собой: каскадное удаление всех сессий и пати.
    if (session.sessionId === party.ownerSession) {
        partyChatRooms.delete(party.id);
        deleteParty(party.id);
        return json({ ok: true, deleted: 'party' });
    }

    // Обычный участник освобождает только свой ник.
    removeSession(party.id, session.sessionId);
    return json({ ok: true, deleted: 'self' });
}

/*
 * POST /party/:id/chat {text} (v11.7.0)
 * Чат пати в RAM, кольцевой буфер 40 сообщений.
 */
export async function handleChatPost(req, partyId, server) {
    checkRate(limiters.partyChat, req, server);

    const session = authenticate(req);
    const party = requireParty(partyId);
    requireMember(session, party);

    const body = await readJson(req);
    const rawText = typeof body.text === 'string' ? body.text.trim() : '';
    if (!rawText || rawText.length > CHAT_MSG_MAX_LENGTH) {
        throw new HttpError(400, 'bad_text', `text: от 1 до ${CHAT_MSG_MAX_LENGTH} символов`);
    }

    const text = rawText
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    let room = partyChatRooms.get(party.id);
    if (!room) {
        room = { messages: [], nextId: 1, lastActive: Date.now() };
        partyChatRooms.set(party.id, room);
    }

    const msg = {
        id: room.nextId++,
        login: session.login,
        text,
        at: Date.now()
    };
    room.messages.push(msg);
    if (room.messages.length > CHAT_RING_BUFFER_SIZE) {
        room.messages.shift();
    }
    room.lastActive = Date.now();

    return json({ ok: true, id: msg.id });
}

/*
 * GET /party/:id/chat?since=<id> (v11.7.0)
 * Возвращает {messages, nextSince}; reset=true при пересозданной комнате.
 */
export async function handleChatGet(req, partyId, url) {
    const session = authenticate(req);
    const party = requireParty(partyId);
    // Читать чат может ЛЮБОЙ участник (и лидер, и обычный игрок).
    requireMember(session, party);

    const since = Math.max(0, parseInt(url.searchParams.get('since') || '0', 10) || 0);

    const room = partyChatRooms.get(party.id);
    if (!room || !room.messages.length) {
        // Комнаты нет или её вычистила TTL-чистка: id начнутся заново с 1.
        if (since > 0) return json({ messages: [], nextSince: 0, reset: true });
        return json({ messages: [], nextSince: 0 });
    }

    const lastId = room.messages[room.messages.length - 1].id;

    // Курсор впереди последнего id — комната пересоздана.
    if (since > lastId) {
        return json({ messages: [...room.messages], nextSince: lastId, reset: true });
    }

    const messages = since > 0
        ? room.messages.filter((m) => m.id > since)
        : [...room.messages];
    const nextSince = messages.length
        ? messages[messages.length - 1].id
        : lastId;

    return json({ messages, nextSince });
}
