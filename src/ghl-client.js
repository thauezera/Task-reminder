import { logger } from './logger.js';

function normalizePhone(value) {
  if (!value) return null;
  const digits = String(value).replace(/\D+/g, '');
  return digits || null;
}

function normalizeText(value) {
  return value ? String(value).trim().toLowerCase() : null;
}

function readUsersPayload(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.users)) return payload.users;
  if (Array.isArray(payload?.data?.users)) return payload.data.users;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}

export function createGhlClient(config) {
  const usersCache = new Map();

  const request = async (path, init = {}) => {
    const headers = {
      accept: 'application/json',
      'content-type': 'application/json',
      authorization: `Bearer ${config.ghlApiToken}`,
      version: config.ghlApiVersion,
      ...(init.headers ?? {}),
    };

    const response = await fetch(`${config.ghlApiBaseUrl}${path}`, {
      ...init,
      headers,
    });

    const text = await response.text();
    let json;
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { raw: text };
    }

    if (!response.ok) {
      throw new Error(`GHL API ${init.method ?? 'GET'} ${path} falhou: HTTP ${response.status} - ${text.slice(0, 300)}`);
    }

    return json;
  };

  const getUsersByLocation = async (locationId) => {
    if (!locationId) return [];

    const cached = usersCache.get(locationId);
    const now = Date.now();
    if (cached && now - cached.createdAt < 5 * 60 * 1000) {
      return cached.users;
    }

    const payload = await request(`/users/?locationId=${encodeURIComponent(locationId)}`);
    const users = readUsersPayload(payload).map((user) => ({
      id: user.id ?? user._id ?? null,
      email: user.email ?? null,
      phone: user.phone ?? null,
      name:
        user.name || [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || null,
    }));

    usersCache.set(locationId, { users, createdAt: now });
    return users;
  };

  const findUserByOwner = async ({ locationId, ownerEmail, ownerPhone, ownerName }) => {
    const users = await getUsersByLocation(locationId);
    if (!users.length) return null;

    const targetEmail = normalizeText(ownerEmail);
    const targetPhone = normalizePhone(ownerPhone);
    const targetName = normalizeText(ownerName);

    const byEmail = targetEmail
      ? users.find((u) => normalizeText(u.email) === targetEmail)
      : null;
    if (byEmail?.id) return byEmail;

    const byPhone = targetPhone
      ? users.find((u) => normalizePhone(u.phone) === targetPhone)
      : null;
    if (byPhone?.id) return byPhone;

    const byName = targetName
      ? users.find((u) => normalizeText(u.name) === targetName)
      : null;
    if (byName?.id) return byName;

    return null;
  };

  const sendInternalComment = async ({ contactId, message, mentionUserId }) => {
    const body = {
      type: 'InternalComment',
      contactId,
      message,
    };

    if (mentionUserId) {
      body.mentions = [mentionUserId];
    }

    const result = await request('/conversations/messages', {
      method: 'POST',
      body: JSON.stringify(body),
    });

    logger.info({ contactId, mentionUserId }, 'InternalComment enviado via GHL API');
    return result;
  };

  return {
    findUserByOwner,
    sendInternalComment,
  };
}
