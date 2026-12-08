// Runs the authentication API and persists account, profile, and community data.
import {
  createHmac,
  createHash,
  randomBytes,
  createCipheriv,
  createDecipheriv,
  scrypt as scryptCallback,
  timingSafeEqual,
  createPublicKey,
  verify as verifySignature,
} from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const BACKEND_DIR = dirname(fileURLToPath(import.meta.url));
const ENV_FILE = join(BACKEND_DIR, '.env');
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

const scrypt = promisify(scryptCallback);
const PORT = Number(process.env.PORT || 3001);
const APP_ORIGIN = process.env.APP_ORIGIN || 'http://localhost:5173';
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI
  || `http://localhost:${PORT}/api/auth/google/callback`;
const GOOGLE_CALENDAR_REDIRECT_URI = process.env.GOOGLE_CALENDAR_REDIRECT_URI
  || `http://localhost:${PORT}/api/calendar/google/callback`;
const HOST = process.env.HOST || '127.0.0.1';
const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const COOKIE_NAME = 'skillswap_session';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const OAUTH_TTL_SECONDS = 10 * 60;
const DATA_DIR = join(BACKEND_DIR, 'data');
const USERS_FILE = join(DATA_DIR, 'users.json');
const SESSIONS_FILE = join(DATA_DIR, 'sessions.json');
const NOTIFICATIONS_FILE = join(DATA_DIR, 'notifications.json');
const CHAT_MESSAGES_FILE = join(DATA_DIR, 'chat_messages.json');
const GOOGLE_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
const OAUTH_KEYS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_KEYS_CACHE_MS = 60 * 60 * 1000;
const GOOGLE_WEB_CLIENT_ID_PATTERN = /^\d+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/;
const origins = new Set(
  (process.env.FRONTEND_ORIGINS || APP_ORIGIN)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
);
origins.add(APP_ORIGIN);

let sessionSecret;
let cachedGoogleKeys;
let googleKeysExpireAt = 0;
let userWrites = Promise.resolve();
let sessionWrites = Promise.resolve();
let notificationWrites = Promise.resolve();

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function googleError(status, message, authError) {
  const error = httpError(status, message);
  error.authError = authError;
  return error;
}

function calendarError(status, message, calendarErrorCode) {
  const error = httpError(status, message);
  error.calendarErrorCode = calendarErrorCode;
  return error;
}

function parseOrigin(value, name) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid absolute URL.`);
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error(`${name} must use HTTP or HTTPS.`);
  }
  return url.origin;
}

function isSecureRequest(request) {
  return process.env.NODE_ENV === 'production'
    || request.socket.encrypted
    || request.headers['x-forwarded-proto'] === 'https';
}

function cookie(name, value, maxAge, secure) {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

function readCookie(request, name) {
  const header = request.headers.cookie || '';
  const match = header.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return match ? match.slice(name.length + 1) : '';
}

function clearCookie(name, secure) {
  return cookie(name, '', 0, secure);
}

function sendJson(response, status, body, headers = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  response.end(JSON.stringify(body));
}

function redirect(response, location, headers = {}) {
  response.writeHead(302, { Location: location, 'Cache-Control': 'no-store', ...headers });
  response.end();
}

function googleErrorLocation(code) {
  const destination = new URL('/login', APP_ORIGIN);
  destination.searchParams.set('authError', code);
  return destination.toString();
}

function calendarResultLocation(status) {
  const destination = new URL('/dashboard', APP_ORIGIN);
  destination.searchParams.set('calendar', '1');
  destination.searchParams.set('calendarStatus', status);
  return destination.toString();
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    creditPoints: Number.isFinite(user.creditPoints) ? user.creditPoints : 200,
    description: user.description || '',
    teachingSkills: Array.isArray(user.teachingSkills) ? user.teachingSkills : [],
    learningSkills: Array.isArray(user.learningSkills) ? user.learningSkills : [],
    languages: Array.isArray(user.languages) ? user.languages : [],
    avatar: user.avatar || '',
    linkedinUrl: user.linkedinUrl || '',
    resume: user.resume || null,
    savedProfileIds: Array.isArray(user.savedProfileIds) ? user.savedProfileIds : [],
  };
}

function signSession(userId) {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = `${userId}.${expiresAt}`;
  const signature = createHmac('sha256', sessionSecret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function sessionUserId(request) {
  const [userId, expiresAt, signature, extra] = readCookie(request, COOKIE_NAME).split('.');
  if (!/^[a-f0-9]{32}$/i.test(userId || '') || !/^\d+$/.test(expiresAt || '') || !signature || extra) return null;
  if (Number(expiresAt) <= Math.floor(Date.now() / 1000)) return null;

  const payload = `${userId}.${expiresAt}`;
  const expected = createHmac('sha256', sessionSecret).update(payload).digest();
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  return userId;
}

function setSession(response, user, secure) {
  response.setHeader('Set-Cookie', cookie(
    COOKIE_NAME,
    signSession(user.id),
    SESSION_TTL_SECONDS,
    secure,
  ));
}

async function readUsers() {
  let records;
  try {
    records = JSON.parse(await readFile(USERS_FILE, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  if (!Array.isArray(records)) throw new Error('User store must contain a JSON array.');
  return records;
}

async function saveUsers(users) {
  await mkdir(DATA_DIR, { recursive: true });
  const temporary = `${USERS_FILE}.${randomBytes(8).toString('hex')}.tmp`;
  await writeFile(temporary, JSON.stringify(users, null, 2), { mode: 0o600 });
  try {
    await rename(temporary, USERS_FILE);
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
}

async function readJsonArray(file, label) {
  let records;
  try {
    records = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  if (!Array.isArray(records)) throw new Error(`${label} store must contain a JSON array.`);
  return records;
}

async function saveJsonArray(file, records) {
  await mkdir(DATA_DIR, { recursive: true });
  const temporary = `${file}.${randomBytes(8).toString('hex')}.tmp`;
  await writeFile(temporary, JSON.stringify(records, null, 2), { mode: 0o600 });
  try {
    await rename(temporary, file);
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
}

async function serializeUserWrite(operation) {
  const previous = userWrites;
  let release;
  userWrites = new Promise((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await operation();
  } finally {
    release();
  }
}

async function readSessions() {
  let records;
  try {
    records = JSON.parse(await readFile(SESSIONS_FILE, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  if (!Array.isArray(records)) throw new Error('Session store must contain a JSON array.');
  return records;
}

async function saveSessions(sessions) {
  await mkdir(DATA_DIR, { recursive: true });
  const temporary = `${SESSIONS_FILE}.${randomBytes(8).toString('hex')}.tmp`;
  await writeFile(temporary, JSON.stringify(sessions, null, 2), { mode: 0o600 });
  try {
    await rename(temporary, SESSIONS_FILE);
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
}

async function serializeSessionWrite(operation) {
  const previous = sessionWrites;
  let release;
  sessionWrites = new Promise((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await operation();
  } finally {
    release();
  }
}

let meetingEndRunning = false;
const meetingEndTimers = new Map();

async function serializeNotificationWrite(operation) {
  const previous = notificationWrites;
  let release;
  notificationWrites = new Promise((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await operation();
  } finally {
    release();
  }
}

function scheduleMeetingEnd(session) {
  if (!session?.id || typeof session.startsAt !== 'string') return;
  const existingTimer = meetingEndTimers.get(session.id);
  if (existingTimer) clearTimeout(existingTimer);

  const endsAt = Date.parse(session.startsAt) + Number(session.durationMinutes) * 60_000;
  if (!Number.isFinite(endsAt)) return;
  const delay = Math.max(0, endsAt - Date.now());
  const timer = setTimeout(() => {
    meetingEndTimers.delete(session.id);
    if (Date.now() >= endsAt) {
      endExpiredMeetings();
    } else {
      scheduleMeetingEnd(session);
    }
  }, Math.min(delay, 2_147_483_647));
  timer.unref?.();
  meetingEndTimers.set(session.id, timer);
}

async function endExpiredMeetings() {
  if (meetingEndRunning) return;
  meetingEndRunning = true;
  try {
    await serializeSessionWrite(async () => {
      const sessions = await readSessions();
      const now = Date.now();
      let changed = false;
      const expiredProposals = [];

      for (const session of sessions) {
        if (!session || ['ended', 'cancelled'].includes(session.status)) continue;
        if (typeof session.startsAt !== 'string' || !Number.isFinite(Number(session.durationMinutes))) continue;

        const startsAt = Date.parse(session.startsAt);
        const durationMinutes = Number(session.durationMinutes);
        const endsAt = startsAt + durationMinutes * 60_000;
        if (Number.isFinite(startsAt) && endsAt <= now) {
          if (session.status === 'pending_acceptance') expiredProposals.push({ ...session });
          session.status = 'ended';
          session.endsAt = new Date(endsAt).toISOString();
          session.endedAt = new Date().toISOString();
          changed = true;
        }
      }

      if (changed) await saveSessions(sessions);
      if (expiredProposals.length) {
        await serializeNotificationWrite(async () => {
          const notifications = await readJsonArray(NOTIFICATIONS_FILE, 'Notification');
          const nowIso = new Date().toISOString();
          const responses = [];
          for (const expired of expiredProposals) {
            const proposal = notifications.find((item) => (
              item && item.type === 'meeting_proposal' && item.relatedSessionId === expired.id
            ));
            if (!proposal || proposal.status !== 'pending') continue;
            proposal.status = 'expired';
            proposal.respondedAt = nowIso;
            proposal.message = `The proposal for "${expired.title}" expired before you accepted the ${expired.priceCP} CP price.`;
            responses.push({
              id: randomBytes(16).toString('hex'),
              type: 'meeting_response',
              recipientId: expired.hostId,
              senderId: expired.peerId,
              senderName: expired.peerName,
              relatedSessionId: expired.id,
              message: `The meeting proposal for "${expired.title}" expired before the candidate accepted the ${expired.priceCP} CP price.`,
              createdAt: nowIso,
            });
          }
          if (responses.length) await saveJsonArray(NOTIFICATIONS_FILE, [...notifications, ...responses]);
        });
      }
    });
  } catch (error) {
    console.error('Could not end expired meetings:', error);
  } finally {
    meetingEndRunning = false;
  }
}

function calendarTokenKey() {
  return createHash('sha256')
    .update('skillswap-google-calendar-token')
    .update(sessionSecret)
    .digest();
}

function encryptCalendarRefreshToken(token) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', calendarTokenKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString('base64url')).join('.');
}

function decryptCalendarRefreshToken(encryptedToken) {
  const [encodedIv, encodedTag, encodedCiphertext, extra] = encryptedToken.split('.');
  if (!encodedIv || !encodedTag || !encodedCiphertext || extra) {
    throw new Error('Stored Google Calendar credentials are invalid.');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    calendarTokenKey(),
    Buffer.from(encodedIv, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(encodedTag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(encodedCiphertext, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

function usableCalendarRefreshToken(user) {
  if (typeof user.calendarRefreshTokenEncrypted !== 'string') return false;
  try {
    decryptCalendarRefreshToken(user.calendarRefreshTokenEncrypted);
    return true;
  } catch (error) {
    console.error(
      'Stored Google Calendar credentials could not be decrypted. Reconnect Google Calendar and keep SESSION_SECRET stable.',
      error.message,
    );
    return false;
  }
}

async function readBody(request, maxLength = 16_384) {
  let text = '';
  for await (const chunk of request) {
    text += chunk;
    if (text.length > maxLength) throw httpError(413, 'Request body is too large.');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw httpError(400, 'Request body must be valid JSON.');
  }
}

function profileStringList(value, label) {
  if (!Array.isArray(value) || value.length > 20) {
    throw httpError(400, `${label} must be a list with no more than 20 items.`);
  }
  const entries = value.map((entry) => {
    if (typeof entry !== 'string' || entry.trim().length > 80) {
      throw httpError(400, `${label} items must be text no longer than 80 characters.`);
    }
    return entry.trim();
  }).filter(Boolean);
  return [...new Map(entries.map((entry) => [entry.toLowerCase(), entry])).values()];
}

function profileAvatar(value) {
  if (value === '') return '';
  if (typeof value !== 'string') {
    throw httpError(400, 'Avatar must be an uploaded PNG, JPEG, or WebP image.');
  }
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) throw httpError(400, 'Avatar must be an uploaded PNG, JPEG, or WebP image.');

  const image = Buffer.from(match[2], 'base64');
  if (image.length > 1_000_000) throw httpError(413, 'Avatar image must be no larger than 1 MB.');
  const isPng = match[1] === 'png'
    && image.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpeg = match[1] === 'jpeg'
    && image.length >= 3
    && image[0] === 0xff && image[1] === 0xd8 && image[2] === 0xff;
  const isWebp = match[1] === 'webp'
    && image.length >= 12
    && image.toString('ascii', 0, 4) === 'RIFF'
    && image.toString('ascii', 8, 12) === 'WEBP';
  if (!isPng && !isJpeg && !isWebp) throw httpError(400, 'Avatar image data is invalid.');
  return value;
}

function profileLinkedInUrl(value) {
  if (value === '') return '';
  if (typeof value !== 'string' || value.length > 500) {
    throw httpError(400, 'LinkedIn profile URL must be no more than 500 characters.');
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    throw httpError(400, 'Enter a valid LinkedIn profile URL.');
  }
  if (!['http:', 'https:'].includes(url.protocol)
    || !['linkedin.com', 'www.linkedin.com'].includes(url.hostname.toLowerCase())
    || url.username || url.password) {
    throw httpError(400, 'Enter a valid LinkedIn profile URL.');
  }
  return url.toString();
}

function profileResume(value) {
  if (value === null) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || typeof value.name !== 'string' || typeof value.data !== 'string') {
    throw httpError(400, 'Resume must be an uploaded PDF.');
  }
  const name = value.name.replace(/[\\/]/g, '').trim();
  const match = /^data:application\/pdf;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value.data);
  if (!name || name.length > 255 || !name.toLowerCase().endsWith('.pdf') || !match) {
    throw httpError(400, 'Resume must be an uploaded PDF.');
  }
  const pdf = Buffer.from(match[1], 'base64');
  if (pdf.length > 3_000_000) throw httpError(413, 'Resume must be no larger than 3 MB.');
  if (pdf.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw httpError(400, 'Resume PDF data is invalid.');
  }
  return { name, data: value.data };
}

async function updateProfile(request, response, headers) {
  const userId = sessionUserId(request);
  if (!userId) throw httpError(401, 'You are not signed in.');

  const body = await readBody(request, 4_300_000);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw httpError(400, 'Profile must be a JSON object.');
  }
  const fields = new Set([
    'name', 'description', 'teachingSkills', 'learningSkills', 'languages', 'avatar',
    'linkedinUrl', 'resume', 'savedProfileIds',
  ]);
  if (Object.keys(body).some((key) => !fields.has(key))) {
    throw httpError(400, 'Profile contains an unsupported field.');
  }

  const updates = {};
  if (Object.hasOwn(body, 'name')) {
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 100) {
      throw httpError(400, 'Name is required and must be no more than 100 characters.');
    }
    updates.name = body.name.trim();
  }
  if (Object.hasOwn(body, 'description')) {
    if (typeof body.description !== 'string' || body.description.length > 500) {
      throw httpError(400, 'Profile description must be no more than 500 characters.');
    }
    updates.description = body.description.trim();
  }
  for (const field of ['teachingSkills', 'learningSkills', 'languages']) {
    if (Object.hasOwn(body, field)) updates[field] = profileStringList(body[field], field);
  }
  if (Object.hasOwn(body, 'avatar')) updates.avatar = profileAvatar(body.avatar);
  if (Object.hasOwn(body, 'linkedinUrl')) updates.linkedinUrl = profileLinkedInUrl(body.linkedinUrl);
  if (Object.hasOwn(body, 'resume')) updates.resume = profileResume(body.resume);
  if (Object.hasOwn(body, 'savedProfileIds')) {
    updates.savedProfileIds = profileStringList(body.savedProfileIds, 'Saved profiles');
  }

  const updatedUser = await serializeUserWrite(async () => {
    const users = await readUsers();
    const index = users.findIndex((candidate) => candidate.id === userId);
    if (index < 0) throw httpError(401, 'You are not signed in.');
    const user = { ...users[index], ...updates };
    if (!Array.isArray(user.teachingSkills) || !user.teachingSkills.some((skill) => typeof skill === 'string' && skill.trim())) {
      user.linkedinUrl = '';
      user.resume = null;
    }
    users[index] = user;
    await saveUsers(users);
    return user;
  });
  sendJson(response, 200, { user: publicUser(updatedUser) }, headers);
}

async function deleteProfile(request, response, headers, secure) {
  const userId = sessionUserId(request);
  if (!userId) throw httpError(401, 'You are not signed in.');

  const users = await readUsers();
  if (!users.some((user) => user.id === userId)) {
    throw httpError(401, 'You are not signed in.');
  }

  await serializeSessionWrite(async () => {
    const sessions = await readSessions();
    const remainingSessions = sessions.filter((session) => (
      !session
      || ![session.hostId, session.peerId, session.teacherId, session.studentId].includes(userId)
    ));
    if (remainingSessions.length !== sessions.length) await saveSessions(remainingSessions);
  });

  const notifications = await readJsonArray(NOTIFICATIONS_FILE, 'Notification');
  const remainingNotifications = notifications.filter((notification) => (
    !notification || (notification.senderId !== userId && notification.recipientId !== userId)
  ));
  if (remainingNotifications.length !== notifications.length) {
    await saveJsonArray(NOTIFICATIONS_FILE, remainingNotifications);
  }

  const messages = await readJsonArray(CHAT_MESSAGES_FILE, 'Chat message');
  const remainingMessages = messages.filter((message) => (
    !message || (message.senderId !== userId && message.recipientId !== userId)
  ));
  if (remainingMessages.length !== messages.length) {
    await saveJsonArray(CHAT_MESSAGES_FILE, remainingMessages);
  }

  await serializeUserWrite(async () => {
    const currentUsers = await readUsers();
    const remainingUsers = currentUsers
      .filter((user) => user.id !== userId)
      .map((user) => ({
        ...user,
        ...(Array.isArray(user.savedProfileIds)
          ? { savedProfileIds: user.savedProfileIds.filter((savedId) => savedId !== userId) }
          : {}),
      }));
    if (remainingUsers.length === currentUsers.length) {
      throw httpError(401, 'You are not signed in.');
    }
    await saveUsers(remainingUsers);
  });

  sendJson(response, 200, { deleted: true }, {
    ...headers,
    'Set-Cookie': clearCookie(COOKIE_NAME, secure),
  });
}

async function getCommunity(response, headers) {
  const users = await readUsers();
  const stories = users.flatMap((user) => {
    if (!user || typeof user !== 'object' || !Array.isArray(user.communityStories)) return [];
    return user.communityStories
      .filter((story) => story && typeof story.id === 'string'
        && typeof story.story === 'string' && story.story.trim()
        && typeof story.createdAt === 'string')
      .map((story) => ({
        id: story.id,
        name: user.name,
        story: story.story,
        createdAt: story.createdAt,
      }));
  }).sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  const contributors = users
    .filter((user) => user && typeof user === 'object'
      && typeof user.id === 'string'
      && typeof user.name === 'string'
      && Number.isFinite(user.experiencePoints)
      && user.experiencePoints > 0)
    .map((user) => ({
      id: user.id,
      name: user.name,
      experiencePoints: user.experiencePoints,
    }))
    .sort((left, right) => right.experiencePoints - left.experiencePoints)
    .slice(0, 9);
  sendJson(response, 200, { stories: stories.slice(0, 30), contributors }, headers);
}

async function shareCommunityStory(request, response, headers) {
  const userId = sessionUserId(request);
  if (!userId) throw httpError(401, 'Sign in to share a community story.');

  const body = await readBody(request);
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).some((key) => key !== 'story')) {
    throw httpError(400, 'Story must be provided as text.');
  }
  if (typeof body.story !== 'string' || !body.story.trim() || body.story.trim().length > 1000) {
    throw httpError(400, 'Story is required and must be no more than 1000 characters.');
  }

  const createdAt = new Date().toISOString();
  const newStory = {
    id: randomBytes(12).toString('hex'),
    story: body.story.trim(),
    createdAt,
  };
  const savedStory = await serializeUserWrite(async () => {
    const users = await readUsers();
    const index = users.findIndex((user) => user && user.id === userId);
    if (index < 0) throw httpError(401, 'You are not signed in.');
    const user = users[index];
    const existingStories = Array.isArray(user.communityStories)
      ? user.communityStories.filter((story) => story && typeof story.id === 'string'
        && typeof story.story === 'string' && typeof story.createdAt === 'string').slice(-29)
      : [];
    user.communityStories = [...existingStories, newStory];
    users[index] = user;
    await saveUsers(users);
    return { ...newStory, name: user.name };
  });
  sendJson(response, 201, { story: savedStory }, headers);
}

function credentials(body, includeName = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw httpError(400, 'Request body must be a JSON object.');
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (includeName && (!name || name.length > 100)) {
    throw httpError(400, 'Name is required and must be no more than 100 characters.');
  }
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw httpError(400, 'Enter a valid email address.');
  }
  if (password.length < 8 || password.length > 256) {
    throw httpError(400, 'Password must be between 8 and 256 characters.');
  }
  return { name, email, password };
}

function corsHeaders(request) {
  const origin = request.headers.origin;
  if (!origin || !origins.has(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

async function signup(request, response, secure, headers) {
  const { name, email, password } = credentials(await readBody(request), true);
  const salt = randomBytes(16).toString('hex');
  const passwordHash = await scrypt(password, salt, 64);
  const user = await serializeUserWrite(async () => {
    const users = await readUsers();
    if (users.some((candidate) => candidate.email === email)) {
      throw httpError(409, 'An account with this email already exists.');
    }
    const created = {
      id: randomBytes(16).toString('hex'),
      name,
      email,
      passwordSalt: salt,
      passwordHash: passwordHash.toString('hex'),
      createdAt: new Date().toISOString(),
    };
    await saveUsers([...users, created]);
    return created;
  });

  setSession(response, user, secure);
  sendJson(response, 201, { user: publicUser(user) }, headers);
}

async function signin(request, response, secure, headers) {
  const { email, password } = credentials(await readBody(request));
  const user = (await readUsers()).find((candidate) => candidate.email === email);
  const salt = user?.passwordSalt || 'skillswap-login-timing-salt';
  const expected = typeof user?.passwordHash === 'string'
    ? Buffer.from(user.passwordHash, 'hex')
    : Buffer.alloc(64);
  const supplied = await scrypt(password, salt, 64);
  const matches = expected.length === supplied.length && timingSafeEqual(expected, supplied);
  if (!user?.passwordHash || !matches) {
    throw httpError(401, 'Email or password is incorrect.');
  }

  setSession(response, user, secure);
  sendJson(response, 200, { user: publicUser(user) }, headers);
}

function newOAuthCookie(state, verifier, nonce, secure) {
  return [
    cookie('skillswap_oauth_state', state, OAUTH_TTL_SECONDS, secure),
    cookie('skillswap_oauth_verifier', verifier, OAUTH_TTL_SECONDS, secure),
    cookie('skillswap_oauth_nonce', nonce, OAUTH_TTL_SECONDS, secure),
  ];
}

function startGoogleAuth(response, secure) {
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    throw httpError(503, 'Google sign-in is not configured on the server.');
  }
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const nonce = randomBytes(32).toString('base64url');
  const pkceChallenge = createHash('sha256').update(verifier).digest('base64url');
  const authorization = new URL(GOOGLE_AUTH_URL);
  authorization.search = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: pkceChallenge,
    code_challenge_method: 'S256',
  }).toString();
  const headers = {
    'Set-Cookie': newOAuthCookie(state, verifier, nonce, secure),
  };
  redirect(response, authorization.toString(), headers);
}

async function googleKeys() {
  if (cachedGoogleKeys && googleKeysExpireAt > Date.now()) return cachedGoogleKeys;
  const response = await fetch(OAUTH_KEYS_URL);
  if (!response.ok) throw new Error('Could not fetch Google signing keys.');
  const body = await response.json();
  if (!Array.isArray(body.keys)) throw new Error('Google returned an invalid signing key set.');
  cachedGoogleKeys = body.keys;
  googleKeysExpireAt = Date.now() + GOOGLE_KEYS_CACHE_MS;
  return cachedGoogleKeys;
}

function decodeBase64Url(value) {
  return Buffer.from(value, 'base64url');
}

async function validateGoogleIdToken(idToken, expectedNonce) {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw httpError(401, 'Google returned an invalid ID token.');

  const header = JSON.parse(decodeBase64Url(parts[0]).toString('utf8'));
  const claims = JSON.parse(decodeBase64Url(parts[1]).toString('utf8'));
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') {
    throw httpError(401, 'Google returned an unsupported ID token.');
  }

  const key = (await googleKeys()).find((candidate) => candidate.kid === header.kid);
  if (!key) throw httpError(401, 'Google ID token signing key was not found.');
  const publicKey = createPublicKey({ key, format: 'jwk' });
  const validSignature = verifySignature(
    'RSA-SHA256',
    Buffer.from(`${parts[0]}.${parts[1]}`),
    publicKey,
    decodeBase64Url(parts[2]),
  );
  const audience = Array.isArray(claims.aud)
    ? claims.aud.includes(GOOGLE_CLIENT_ID) && (claims.azp === undefined || claims.azp === GOOGLE_CLIENT_ID)
    : claims.aud === GOOGLE_CLIENT_ID;

  if (
    !validSignature
    || !GOOGLE_ISSUERS.has(claims.iss)
    || !audience
    || typeof claims.exp !== 'number'
    || claims.exp <= Math.floor(Date.now() / 1000)
    || claims.nonce !== expectedNonce
    || typeof claims.sub !== 'string'
    || typeof claims.email !== 'string'
    || claims.email_verified !== true
  ) {
    throw httpError(401, 'Google identity verification failed.');
  }
  return claims;
}

async function finishGoogleAuth(request, response, secure, url) {
  const clearOAuthCookies = [
    clearCookie('skillswap_oauth_state', secure),
    clearCookie('skillswap_oauth_verifier', secure),
    clearCookie('skillswap_oauth_nonce', secure),
  ];
  const providerError = url.searchParams.get('error');
  if (providerError === 'access_denied') {
    throw googleError(401, 'Google sign-in was cancelled or denied.', 'google_access_denied');
  }
  if (providerError) {
    throw googleError(401, 'Google rejected the authorization request.', 'google_failed');
  }

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const savedState = readCookie(request, 'skillswap_oauth_state');
  const verifier = readCookie(request, 'skillswap_oauth_verifier');
  const nonce = readCookie(request, 'skillswap_oauth_nonce');
  if (!code || !state || !savedState || state !== savedState || !verifier || !nonce) {
    throw httpError(400, 'Google sign-in state is missing or invalid. Please try again.');
  }

  const tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      redirect_uri: GOOGLE_REDIRECT_URI,
      grant_type: 'authorization_code',
      code_verifier: verifier,
    }),
  });
  const tokens = await tokenResponse.json();
  if (!tokenResponse.ok || typeof tokens.id_token !== 'string') {
    if (tokens.error === 'invalid_client') {
      throw googleError(401, 'Google rejected the OAuth client credentials during token exchange.', 'google_invalid_client');
    }
    if (tokens.error === 'redirect_uri_mismatch') {
      throw googleError(401, 'Google rejected the OAuth callback URL.', 'google_redirect_uri_mismatch');
    }
    console.error('Google token exchange failed:', {
      status: tokenResponse.status,
      error: typeof tokens.error === 'string' ? tokens.error : 'unknown_error',
    });
    throw googleError(401, 'Google could not complete sign-in. Check the backend terminal for details.', 'google_failed');
  }
  const claims = await validateGoogleIdToken(tokens.id_token, nonce);
  const user = await serializeUserWrite(async () => {
    const users = await readUsers();
    const existing = users.find((candidate) => candidate.googleSubject === claims.sub);
    if (existing) return existing;

    if (users.some((candidate) => candidate.email === claims.email.toLowerCase())) {
      throw googleError(409, 'An account with this email already exists. Sign in with that account first.', 'google_account_conflict');
    }
    const created = {
      id: randomBytes(16).toString('hex'),
      name: typeof claims.name === 'string' && claims.name.trim()
        ? claims.name.trim().slice(0, 100)
        : claims.email,
      email: claims.email.toLowerCase(),
      googleSubject: claims.sub,
      createdAt: new Date().toISOString(),
    };
    await saveUsers([...users, created]);
    return created;
  });

  response.setHeader('Set-Cookie', [
    cookie(COOKIE_NAME, signSession(user.id), SESSION_TTL_SECONDS, secure),
    ...clearOAuthCookies,
  ]);
  redirect(response, new URL('/dashboard', APP_ORIGIN).toString());
}

function newCalendarOAuthCookies(state, verifier, nonce, secure) {
  return [
    cookie('skillswap_calendar_state', state, OAUTH_TTL_SECONDS, secure),
    cookie('skillswap_calendar_verifier', verifier, OAUTH_TTL_SECONDS, secure),
    cookie('skillswap_calendar_nonce', nonce, OAUTH_TTL_SECONDS, secure),
  ];
}

function clearCalendarOAuthCookies(secure) {
  return [
    clearCookie('skillswap_calendar_state', secure),
    clearCookie('skillswap_calendar_verifier', secure),
    clearCookie('skillswap_calendar_nonce', secure),
  ];
}

function startCalendarAuthorization(response, secure) {
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET
    || !GOOGLE_WEB_CLIENT_ID_PATTERN.test(GOOGLE_CLIENT_ID)) {
    redirect(response, calendarResultLocation('not-configured'));
    return;
  }

  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const nonce = randomBytes(32).toString('base64url');
  const authorization = new URL(GOOGLE_AUTH_URL);
  authorization.search = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: GOOGLE_CALENDAR_REDIRECT_URI,
    response_type: 'code',
    scope: `openid email ${GOOGLE_CALENDAR_SCOPE}`,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
    nonce,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }).toString();
  redirect(response, authorization.toString(), {
    'Set-Cookie': newCalendarOAuthCookies(state, verifier, nonce, secure),
  });
}

async function finishCalendarAuthorization(request, response, secure, url) {
  const providerError = url.searchParams.get('error');
  if (providerError === 'access_denied') {
    throw calendarError(401, 'Google Calendar access was cancelled.', 'access-denied');
  }
  if (providerError) {
    throw calendarError(401, 'Google rejected the calendar authorization request.', 'authorization-failed');
  }

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const savedState = readCookie(request, 'skillswap_calendar_state');
  const verifier = readCookie(request, 'skillswap_calendar_verifier');
  const nonce = readCookie(request, 'skillswap_calendar_nonce');
  const userId = sessionUserId(request);
  if (!code || !state || !savedState || state !== savedState || !verifier || !nonce || !userId) {
    throw calendarError(400, 'Calendar authorization expired. Please connect Google Calendar again.', 'authorization-failed');
  }

  let tokenResponse;
  try {
    tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: GOOGLE_CALENDAR_REDIRECT_URI,
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    console.error('Google Calendar token exchange request failed:', error.message);
    throw calendarError(502, 'Google could not connect your calendar. Please try again.', 'authorization-failed');
  }
  let tokens;
  try {
    tokens = await tokenResponse.json();
  } catch (error) {
    console.error('Google Calendar token exchange returned invalid JSON:', error.message);
    throw calendarError(502, 'Google returned an invalid calendar authorization response.', 'authorization-failed');
  }
  if (!tokenResponse.ok || typeof tokens.id_token !== 'string') {
    console.error('Google Calendar token exchange failed:', {
      status: tokenResponse.status,
      error: typeof tokens.error === 'string' ? tokens.error : 'unknown_error',
    });
    throw calendarError(502, 'Google could not connect your calendar. Please try again.', 'authorization-failed');
  }

  const scopes = typeof tokens.scope === 'string' ? tokens.scope.split(/\s+/) : [];
  if (!scopes.includes(GOOGLE_CALENDAR_SCOPE)) {
    throw calendarError(403, 'Google Calendar permission was not granted.', 'permission-denied');
  }
  const claims = await validateGoogleIdToken(tokens.id_token, nonce);
  await serializeUserWrite(async () => {
    const users = await readUsers();
    const index = users.findIndex((candidate) => candidate.id === userId);
    if (index < 0) {
      throw calendarError(401, 'Sign in again before connecting Google Calendar.', 'authorization-failed');
    }
    const refreshToken = typeof tokens.refresh_token === 'string'
      ? tokens.refresh_token
      : '';
    if (!refreshToken && !usableCalendarRefreshToken(users[index])) {
      throw calendarError(
        502,
        'Google did not provide a new calendar token. Remove SkillSwap access from your Google Account and connect again.',
        'reconnect-required',
      );
    }
    const user = {
      ...users[index],
      calendarEmail: claims.email.toLowerCase(),
      ...(refreshToken
        ? { calendarRefreshTokenEncrypted: encryptCalendarRefreshToken(refreshToken) }
        : {}),
    };
    users[index] = user;
    await saveUsers(users);
    return user;
  });

  response.setHeader('Set-Cookie', clearCalendarOAuthCookies(secure));
  redirect(response, calendarResultLocation('connected'));
}

async function calendarAccessToken(user) {
  if (typeof user.calendarRefreshTokenEncrypted !== 'string') {
    throw httpError(409, 'Connect Google Calendar before scheduling a meeting.');
  }
  let refreshToken;
  try {
    refreshToken = decryptCalendarRefreshToken(user.calendarRefreshTokenEncrypted);
  } catch (error) {
    console.error(
      'Stored Google Calendar credentials could not be decrypted. Reconnect Google Calendar and keep SESSION_SECRET stable.',
      error.message,
    );
    throw httpError(
      409,
      'Your saved Google Calendar connection is no longer usable. Reconnect Google Calendar before managing meetings.',
    );
  }
  let response;
  try {
    response = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    console.error('Google Calendar token refresh request failed:', error.message);
    throw httpError(502, 'Google Calendar is unavailable right now. Please try again.');
  }
  let tokens;
  try {
    tokens = await response.json();
  } catch (error) {
    console.error('Google Calendar token refresh returned invalid JSON:', error.message);
    throw httpError(502, 'Google returned an invalid calendar authorization response.');
  }
  if (!response.ok || typeof tokens.access_token !== 'string') {
    console.error('Google Calendar token refresh was rejected:', {
      status: response.status,
      error: typeof tokens.error === 'string' ? tokens.error : 'unknown_error',
    });
    if (tokens.error === 'invalid_grant' || tokens.error === 'invalid_client') {
      throw httpError(409, 'Google Calendar access has expired. Reconnect your calendar and try again.');
    }
    throw httpError(502, 'Google could not authorize this calendar request. Please try again.');
  }
  return tokens.access_token;
}

function acceptedConnection(userId, peerId, notifications) {
  return notifications.some((notification) => notification
    && notification.type === 'connection_request'
    && notification.status === 'accepted'
    && ((notification.senderId === userId && notification.recipientId === peerId)
      || (notification.senderId === peerId && notification.recipientId === userId)));
}

function publicCalendarSession(session, userId) {
  return {
    id: session.id,
    title: session.title,
    description: session.description || '',
    startsAt: session.startsAt,
    durationMinutes: Number.isSafeInteger(session.durationMinutes) ? session.durationMinutes : 60,
    priceCP: session.priceCP,
    peerName: session.hostId === userId ? session.peerName : session.hostName,
    meetUrl: session.meetUrl || '',
    eventUrl: session.eventUrl || '',
    status: session.status || 'scheduled',
    endsAt: session.endsAt || (
      Number.isFinite(Date.parse(session.startsAt)) && Number.isFinite(Number(session.durationMinutes))
        ? new Date(Date.parse(session.startsAt) + Number(session.durationMinutes) * 60_000).toISOString()
        : ''
    ),
    canManage: session.hostId === userId,
  };
}

async function getCalendarSessions(request, response, headers) {
  const userId = sessionUserId(request);
  if (!userId) throw httpError(401, 'You are not signed in.');

  const users = await readUsers();
  const user = users.find((candidate) => candidate.id === userId);
  if (!user) throw httpError(401, 'You are not signed in.');
  const sessions = (await readSessions())
    .filter((session) => session
      && (session.hostId === userId || session.peerId === userId)
      && !['ended', 'cancelled'].includes(session.status)
      && typeof session.startsAt === 'string'
      && Date.parse(session.startsAt)
        + (Number.isSafeInteger(session.durationMinutes) ? session.durationMinutes : 60) * 60_000 > Date.now())
    .sort((left, right) => left.startsAt.localeCompare(right.startsAt))
    .map((session) => publicCalendarSession(session, userId));

  sendJson(response, 200, {
    sessions,
    calendarConnected: usableCalendarRefreshToken(user),
    calendarEmail: user.calendarEmail || '',
    googleOAuthConfigured: Boolean(
      GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET
        && GOOGLE_WEB_CLIENT_ID_PATTERN.test(GOOGLE_CLIENT_ID),
    ),
  }, headers);
}

async function createCalendarSession(request, response, headers) {
  const userId = sessionUserId(request);
  if (!userId) throw httpError(401, 'You are not signed in.');

  const body = await readBody(request);
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).some((key) => !['peerId', 'title', 'description', 'startsAt', 'priceCP'].includes(key))) {
    throw httpError(400, 'Meeting details are invalid.');
  }
  const peerId = body.peerId;
  if (typeof peerId !== 'string' || !peerId || peerId.length > 128 || peerId === userId) {
    throw httpError(400, 'Choose another member for this meeting.');
  }
  if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 120) {
    throw httpError(400, 'Meeting title is required and must be no more than 120 characters.');
  }
  const description = body.description === undefined ? '' : body.description;
  if (typeof description !== 'string' || description.length > 1000) {
    throw httpError(400, 'Meeting notes must be no more than 1000 characters.');
  }
  if (typeof body.startsAt !== 'string' || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(body.startsAt)) {
    throw httpError(400, 'Choose a valid meeting date and time.');
  }
  const startsAt = new Date(body.startsAt);
  if (!Number.isFinite(startsAt.getTime())
    || startsAt.getTime() < Date.now() + 60_000
    || startsAt.getTime() > Date.now() + 365 * 24 * 60 * 60 * 1000) {
    throw httpError(400, 'Meeting time must be between one minute and one year from now.');
  }
  if (!Number.isSafeInteger(body.priceCP) || body.priceCP < 1) {
    throw httpError(400, 'Meeting price must be a positive whole number of CP.');
  }

  const [users, notifications] = await Promise.all([
    readUsers(),
    readFile(NOTIFICATIONS_FILE, 'utf8').then((value) => JSON.parse(value)).catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    }),
  ]);
  if (!Array.isArray(notifications)) throw new Error('Notification store must contain a JSON array.');
  const user = users.find((candidate) => candidate.id === userId);
  const peer = users.find((candidate) => candidate.id === peerId);
  if (!user || !peer) throw httpError(404, 'Meeting participant could not be found.');
  if (!acceptedConnection(userId, peerId, notifications)) {
    throw httpError(403, 'You can schedule meetings only with accepted connections.');
  }
  if (typeof peer.email !== 'string' || typeof user.calendarEmail !== 'string') {
    throw httpError(400, 'A valid email address is required for each meeting participant.');
  }

  const accessToken = await calendarAccessToken(user);
  const start = startsAt.toISOString();
  const end = new Date(startsAt.getTime() + 60 * 60_000).toISOString();
  const eventRequest = {
    summary: body.title.trim(),
    description: description.trim(),
    start: { dateTime: start },
    end: { dateTime: end },
    attendees: [
      { email: user.calendarEmail },
      { email: peer.email },
    ],
    conferenceData: {
      createRequest: {
        requestId: randomBytes(16).toString('hex'),
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    },
  };
  let eventResponse;
  try {
    eventResponse = await fetch(
      'https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(eventRequest),
        signal: AbortSignal.timeout(15_000),
      },
    );
  } catch (error) {
    console.error('Google Calendar event creation request failed:', error.message);
    throw httpError(502, 'Google Calendar is unavailable right now. Please try again.');
  }
  let event;
  try {
    event = await eventResponse.json();
  } catch (error) {
    console.error('Google Calendar event creation returned invalid JSON:', error.message);
    throw httpError(502, 'Google Calendar returned an invalid event response.');
  }
  if (!eventResponse.ok || typeof event.id !== 'string') {
    console.error('Google Calendar event creation was rejected:', {
      status: eventResponse.status,
      message: typeof event.error?.message === 'string' ? event.error.message : 'unknown_error',
    });
    if (eventResponse.status === 401 || eventResponse.status === 403) {
      throw httpError(503, 'Google Calendar denied access. Check that the Calendar API is enabled and permission was granted.');
    }
    throw httpError(502, 'Google Calendar could not create the meeting. Please try again.');
  }

  const meetUrl = typeof event.hangoutLink === 'string'
    ? event.hangoutLink
    : event.conferenceData?.entryPoints?.find((entry) => entry.entryPointType === 'video')?.uri || '';
  const session = {
    id: randomBytes(16).toString('hex'),
    calendarEventId: event.id,
    hostId: userId,
    peerId,
    teacherId: userId,
    studentId: peerId,
    hostName: user.name,
    peerName: peer.name,
    title: body.title.trim(),
    description: description.trim(),
    startsAt: start,
    durationMinutes: 60,
    priceCP: body.priceCP,
    meetUrl,
    eventUrl: typeof event.htmlLink === 'string' ? event.htmlLink : '',
    status: 'pending_acceptance',
    createdAt: new Date().toISOString(),
  };
  await serializeSessionWrite(async () => {
    const sessions = await readSessions();
    await saveSessions([...sessions, session]);
  });
  scheduleMeetingEnd(session);

  const proposal = {
    id: randomBytes(16).toString('hex'),
    type: 'meeting_proposal',
    recipientId: peerId,
    senderId: userId,
    senderName: user.name,
    relatedSessionId: session.id,
    meetingTitle: session.title,
    priceCP: session.priceCP,
    message: `${user.name} has proposed a meeting on "${session.title}" for ${startsAt.toLocaleString()}. It costs ${session.priceCP} CP. Would you like to accept and pay or reject?`,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  try {
    await serializeNotificationWrite(async () => {
      const notifications = await readJsonArray(NOTIFICATIONS_FILE, 'Notification');
      await saveJsonArray(NOTIFICATIONS_FILE, [...notifications, proposal]);
    });
  } catch (error) {
    const cleanupErrors = [];
    try {
      await serializeSessionWrite(async () => {
        const sessions = await readSessions();
        await saveSessions(sessions.filter((item) => item?.id !== session.id));
      });
    } catch (cleanupError) {
      cleanupErrors.push(cleanupError);
    }
    const timer = meetingEndTimers.get(session.id);
    if (timer) clearTimeout(timer);
    meetingEndTimers.delete(session.id);
    try {
      await deleteGoogleCalendarEvent(session, user);
    } catch (cleanupError) {
      cleanupErrors.push(cleanupError);
    }
    if (cleanupErrors.length) {
      throw new AggregateError(
        [error, ...cleanupErrors],
        'Could not create the meeting proposal or clean up its partial state.',
      );
    }
    throw httpError(503, 'Could not send the meeting proposal notification. Please try again.');
  }

  sendJson(response, 201, { session: publicCalendarSession(session, userId) }, headers);
}

async function deleteGoogleCalendarEvent(session, user) {
  if (typeof session.calendarEventId !== 'string') return;
  const accessToken = await calendarAccessToken(user);
  let eventResponse;
  try {
    eventResponse = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(session.calendarEventId)}?sendUpdates=all`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(15_000),
      },
    );
  } catch (error) {
    console.error('Google Calendar event cancellation request failed:', error.message);
    throw httpError(502, 'Google Calendar is unavailable right now. Please try again.');
  }
  if (!eventResponse.ok && eventResponse.status !== 404 && eventResponse.status !== 410) {
    console.error('Google Calendar event cancellation was rejected:', {
      status: eventResponse.status,
      statusText: eventResponse.statusText,
    });
    if (eventResponse.status === 401 || eventResponse.status === 403) {
      throw httpError(503, 'Google Calendar denied access. Reconnect your calendar and try again.');
    }
    throw httpError(502, 'Google Calendar could not cancel the meeting. Please try again.');
  }
}

async function respondToCalendarProposal(request, response, headers, sessionId) {
  const userId = sessionUserId(request);
  if (!userId) throw httpError(401, 'You are not signed in.');
  const body = await readBody(request);
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).length !== 1 || !['accept', 'reject'].includes(body.action)) {
    throw httpError(400, 'Choose accept or reject for this meeting proposal.');
  }

  const result = await serializeSessionWrite(() => serializeUserWrite(() => (
    serializeNotificationWrite(async () => {
      const sessions = await readSessions();
      const sessionIndex = sessions.findIndex((item) => item && item.id === sessionId);
      if (sessionIndex < 0) throw httpError(404, 'Meeting proposal not found.');
      const session = sessions[sessionIndex];
      if (session.peerId !== userId) throw httpError(404, 'Meeting proposal not found.');
      if (session.status !== 'pending_acceptance') {
        throw httpError(409, 'This meeting proposal has already been answered.');
      }

      const users = await readUsers();
      const candidate = users.find((item) => item.id === userId);
      const host = users.find((item) => item.id === session.hostId);
      if (!candidate || !host) throw httpError(404, 'Meeting participant could not be found.');

      const notifications = await readJsonArray(NOTIFICATIONS_FILE, 'Notification');
      const proposalIndex = notifications.findIndex((item) => (
        item && item.type === 'meeting_proposal' && item.relatedSessionId === session.id
      ));
      if (proposalIndex < 0) throw new Error('Meeting proposal notification was not found.');

      const previousUsers = structuredClone(users);
      const previousSessions = structuredClone(sessions);
      const previousNotifications = structuredClone(notifications);
      const balance = Number.isFinite(candidate.creditPoints) ? candidate.creditPoints : 200;
      const insufficientCredits = body.action === 'accept' && balance < session.priceCP;
      const accepted = body.action === 'accept' && !insufficientCredits;
      if (!accepted) await deleteGoogleCalendarEvent(session, host);

      const now = new Date().toISOString();
      const proposal = notifications[proposalIndex];
      proposal.status = accepted ? 'accepted' : 'rejected';
      proposal.respondedAt = now;
      if (accepted) {
        proposal.message = `You accepted "${session.title}" and paid ${session.priceCP} CP.`;
        candidate.creditPoints = balance - session.priceCP;
        host.creditPoints = (Number.isFinite(host.creditPoints) ? host.creditPoints : 200) + session.priceCP;
        session.status = 'scheduled';
        session.acceptedAt = now;
        session.settledAt = now;
        session.creditTransfer = { amount: session.priceCP, from: candidate.id, to: host.id };
      } else {
        const reason = insufficientCredits ? 'insufficient_credits' : 'rejected';
        const message = insufficientCredits
          ? `${candidate.name} could not accept "${session.title}" because they did not have enough CP to pay the ${session.priceCP} CP price. The meeting was cancelled.`
          : `${candidate.name} did not agree to the ${session.priceCP} CP price for "${session.title}". The meeting was cancelled.`;
        proposal.message = insufficientCredits
          ? `You do not have enough CP to pay ${session.priceCP} CP. The meeting was cancelled.`
          : `You rejected "${session.title}" at ${session.priceCP} CP. The meeting was cancelled.`;
        proposal.responseReason = reason;
        session.status = 'cancelled';
        session.cancelledAt = now;
        session.cancellationReason = reason;
      }
      const responseNotification = {
        id: randomBytes(16).toString('hex'),
        type: 'meeting_response',
        recipientId: host.id,
        senderId: candidate.id,
        senderName: candidate.name,
        relatedSessionId: session.id,
        message: accepted
          ? `${candidate.name} accepted "${session.title}" and paid ${session.priceCP} CP.`
          : insufficientCredits
            ? `${candidate.name} did not have enough CP to pay ${session.priceCP} CP for "${session.title}". The meeting was cancelled.`
            : `${candidate.name} did not agree to the ${session.priceCP} CP price for "${session.title}". The meeting was cancelled.`,
        createdAt: now,
      };
      const existingForHost = notifications.filter((item) => (
        item && item.recipientId === host.id
      ));
      const otherNotifications = notifications.filter((item) => (
        !item || item.recipientId !== host.id
      ));
      const updatedNotifications = [
        ...otherNotifications,
        ...existingForHost.slice(-49),
        responseNotification,
      ];

      try {
        if (accepted) await saveUsers(users);
        await saveSessions(sessions);
        await saveJsonArray(NOTIFICATIONS_FILE, updatedNotifications);
      } catch (error) {
        const rollbackErrors = [];
        if (accepted) {
          try {
            await saveUsers(previousUsers);
          } catch (rollbackError) {
            rollbackErrors.push(rollbackError);
          }
        }
        try {
          await saveSessions(previousSessions);
          await saveJsonArray(NOTIFICATIONS_FILE, previousNotifications);
        } catch (rollbackError) {
          rollbackErrors.push(rollbackError);
        }
        if (rollbackErrors.length) {
          throw new AggregateError(
            [error, ...rollbackErrors],
            'Meeting response failed and its changes could not be fully rolled back.',
          );
        }
        throw error;
      }

      if (!accepted) {
        const timer = meetingEndTimers.get(session.id);
        if (timer) clearTimeout(timer);
        meetingEndTimers.delete(session.id);
      }
      return {
        session: publicCalendarSession(session, userId),
        notification: proposal,
        user: publicUser(candidate),
        accepted,
        reason: insufficientCredits ? 'insufficient_credits' : body.action,
      };
    })
  )));

  sendJson(response, 200, result, headers);
}

async function updateCalendarSession(request, response, headers, sessionId) {
  const userId = sessionUserId(request);
  if (!userId) throw httpError(401, 'You are not signed in.');

  const body = await readBody(request);
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).some((key) => !['title', 'description', 'startsAt'].includes(key))
    || typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 120
    || typeof body.description !== 'string' || body.description.length > 1000
    || typeof body.startsAt !== 'string' || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(body.startsAt)) {
    throw httpError(400, 'Meeting details are invalid.');
  }

  const startsAt = new Date(body.startsAt);
  if (!Number.isFinite(startsAt.getTime())
    || startsAt.getTime() < Date.now() + 60_000
    || startsAt.getTime() > Date.now() + 365 * 24 * 60 * 60 * 1000) {
    throw httpError(400, 'Meeting time must be between one minute and one year from now.');
  }

  const user = (await readUsers()).find((candidate) => candidate.id === userId);
  if (!user) throw httpError(401, 'You are not signed in.');
  const start = startsAt.toISOString();
  const end = new Date(startsAt.getTime() + 60 * 60_000).toISOString();

  const updatedSession = await serializeSessionWrite(async () => {
    const sessions = await readSessions();
    const index = sessions.findIndex((session) => session && session.id === sessionId);
    if (index < 0) throw httpError(404, 'Meeting not found.');
    const session = sessions[index];
    if (session.hostId !== userId) throw httpError(403, 'Only the meeting organizer can edit this meeting.');
    if (session.status !== 'scheduled') {
      throw httpError(409, 'A meeting can be edited only after the candidate accepts the proposal.');
    }
    if (typeof session.calendarEventId !== 'string') {
      throw httpError(409, 'This meeting has no Google Calendar event to update.');
    }

    const accessToken = await calendarAccessToken(user);
    let eventResponse;
    try {
      eventResponse = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(session.calendarEventId)}?sendUpdates=all`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            summary: body.title.trim(),
            description: body.description.trim(),
            start: { dateTime: start },
            end: { dateTime: end },
          }),
          signal: AbortSignal.timeout(15_000),
        },
      );
    } catch (error) {
      console.error('Google Calendar event update request failed:', error.message);
      throw httpError(502, 'Google Calendar is unavailable right now. Please try again.');
    }
    if (!eventResponse.ok) {
      console.error('Google Calendar event update was rejected:', {
        status: eventResponse.status,
        statusText: eventResponse.statusText,
      });
      if (eventResponse.status === 401 || eventResponse.status === 403) {
        throw httpError(503, 'Google Calendar denied access. Reconnect your calendar and try again.');
      }
      if (eventResponse.status === 404 || eventResponse.status === 410) {
        throw httpError(404, 'The Google Calendar event no longer exists.');
      }
      throw httpError(502, 'Google Calendar could not update the meeting. Please try again.');
    }

    const updated = {
      ...session,
      title: body.title.trim(),
      description: body.description.trim(),
      startsAt: start,
      durationMinutes: 60,
      status: 'scheduled',
      endsAt: end,
    };
    delete updated.endedAt;
    sessions[index] = updated;
    await saveSessions(sessions);
    return updated;
  });

  scheduleMeetingEnd(updatedSession);
  sendJson(response, 200, { session: publicCalendarSession(updatedSession, userId) }, headers);
}

async function deleteCalendarSession(request, response, headers, sessionId) {
  const userId = sessionUserId(request);
  if (!userId) throw httpError(401, 'You are not signed in.');

  const result = await serializeSessionWrite(() => serializeUserWrite(() => (
    serializeNotificationWrite(async () => {
    const sessions = await readSessions();
    const index = sessions.findIndex((session) => session && session.id === sessionId);
    if (index < 0) throw httpError(404, 'Meeting not found.');
    const session = sessions[index];
    if (session.hostId !== userId) throw httpError(403, 'Only the meeting organizer can delete this meeting.');
    if (session.status === 'cancelled') throw httpError(409, 'This meeting has already been cancelled.');
    if (typeof session.calendarEventId !== 'string') {
      throw httpError(409, 'This meeting has no Google Calendar event to delete.');
    }

    const users = await readUsers();
    const host = users.find((candidate) => candidate.id === userId);
    const candidate = users.find((item) => item.id === session.peerId);
    if (!host) throw httpError(401, 'You are not signed in.');
    if (!candidate) throw httpError(404, 'Meeting participant could not be found.');

    const wasPendingAcceptance = session.status === 'pending_acceptance';
    const beforeStart = Number.isFinite(Date.parse(session.startsAt))
      && Date.now() < Date.parse(session.startsAt);
    const transfer = session.creditTransfer;
    const refundCP = session.status === 'scheduled'
      && Number.isSafeInteger(transfer?.amount)
      && transfer.amount === session.priceCP
      && transfer.from === candidate.id
      && transfer.to === host.id
      && beforeStart
      ? transfer.amount
      : 0;
    const notifications = await readJsonArray(NOTIFICATIONS_FILE, 'Notification');
    const previousUsers = structuredClone(users);
    const previousSessions = structuredClone(sessions);
    const previousNotifications = structuredClone(notifications);

    await deleteGoogleCalendarEvent(session, host);
    const now = new Date().toISOString();
    if (refundCP > 0) {
      candidate.creditPoints = (Number.isFinite(candidate.creditPoints) ? candidate.creditPoints : 200) + refundCP;
      host.creditPoints = (Number.isFinite(host.creditPoints) ? host.creditPoints : 200) - refundCP;
      session.creditRefund = {
        amount: refundCP,
        from: host.id,
        to: candidate.id,
        refundedAt: now,
      };
    }
    session.status = 'cancelled';
    session.cancelledAt = now;
    session.cancellationReason = beforeStart
      ? 'host_cancelled_before_start'
      : 'host_cancelled_after_start';

    if (wasPendingAcceptance) {
      const proposal = notifications.find((item) => (
        item && item.type === 'meeting_proposal' && item.relatedSessionId === session.id
      ));
      if (proposal) {
        proposal.status = 'cancelled';
        proposal.message = `The host cancelled "${session.title}" before you accepted the ${session.priceCP} CP price.`;
        proposal.respondedAt = now;
      }
    }

    const candidateNotification = {
      id: randomBytes(16).toString('hex'),
      type: refundCP > 0 ? 'meeting_refund' : 'meeting_response',
      recipientId: candidate.id,
      senderId: host.id,
      senderName: host.name,
      relatedSessionId: session.id,
      message: refundCP > 0
        ? `The host cancelled "${session.title}" before it started. ${refundCP} CP has been refunded to you.`
        : beforeStart
          ? `The host cancelled "${session.title}" before it started. No CP transfer had taken place, so there was nothing to refund.`
          : `The host cancelled "${session.title}". No refund was issued because the meeting had already started.`,
      createdAt: now,
    };
    const candidateNotifications = notifications.filter((item) => (
      item && item.recipientId === candidate.id
    ));
    const otherNotifications = notifications.filter((item) => (
      !item || item.recipientId !== candidate.id
    ));
    const updatedNotifications = [
      ...otherNotifications,
      ...candidateNotifications.slice(-49),
      candidateNotification,
    ];

    try {
      if (refundCP > 0) await saveUsers(users);
      await saveSessions(sessions);
      await saveJsonArray(NOTIFICATIONS_FILE, updatedNotifications);
    } catch (error) {
      const rollbackErrors = [];
      if (refundCP > 0) {
        try {
          await saveUsers(previousUsers);
        } catch (rollbackError) {
          rollbackErrors.push(rollbackError);
        }
      }
      try {
        await saveSessions(previousSessions);
        await saveJsonArray(NOTIFICATIONS_FILE, previousNotifications);
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
      if (rollbackErrors.length) {
        throw new AggregateError(
          [error, ...rollbackErrors],
          'Meeting cancellation failed and its changes could not be fully rolled back.',
        );
      }
      throw error;
    }

    const timer = meetingEndTimers.get(sessionId);
    if (timer) clearTimeout(timer);
    meetingEndTimers.delete(sessionId);
    return { refunded: refundCP > 0, refundCP, user: publicUser(host) };
    })
  )));

  sendJson(response, 200, { ok: true, ...result }, headers);
}

async function handle(request, response) {
  const headers = corsHeaders(request);
  const secure = isSecureRequest(request);
  if (request.method === 'OPTIONS') {
    if (!request.headers.origin || !origins.has(request.headers.origin)) {
      sendJson(response, 403, { error: 'Origin is not allowed.' });
      return;
    }
    response.writeHead(204, headers);
    response.end();
    return;
  }

  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  if (request.method === 'POST' && url.pathname === '/api/auth/signup') {
    await signup(request, response, secure, headers);
    return;
  }
  if (request.method === 'POST' && url.pathname === '/api/auth/signin') {
    await signin(request, response, secure, headers);
    return;
  }
  if (request.method === 'PATCH' && url.pathname === '/api/profile') {
    await updateProfile(request, response, headers);
    return;
  }
  if (request.method === 'DELETE' && url.pathname === '/api/profile') {
    await deleteProfile(request, response, headers, secure);
    return;
  }
  if (request.method === 'GET' && url.pathname === '/api/community') {
    await getCommunity(response, headers);
    return;
  }
  if (request.method === 'POST' && url.pathname === '/api/community/stories') {
    await shareCommunityStory(request, response, headers);
    return;
  }
  if (request.method === 'GET' && url.pathname === '/api/calendar') {
    await getCalendarSessions(request, response, headers);
    return;
  }
  if (request.method === 'POST' && url.pathname === '/api/calendar') {
    await createCalendarSession(request, response, headers);
    return;
  }
  const calendarProposalMatch = url.pathname.match(/^\/api\/calendar\/([a-f0-9]{32})\/respond$/);
  if (calendarProposalMatch && request.method === 'POST') {
    await respondToCalendarProposal(request, response, headers, calendarProposalMatch[1]);
    return;
  }
  const calendarSessionMatch = url.pathname.match(/^\/api\/calendar\/([a-f0-9]{32})$/);
  if (calendarSessionMatch && request.method === 'PATCH') {
    await updateCalendarSession(request, response, headers, calendarSessionMatch[1]);
    return;
  }
  if (calendarSessionMatch && request.method === 'DELETE') {
    await deleteCalendarSession(request, response, headers, calendarSessionMatch[1]);
    return;
  }
  if (request.method === 'GET' && url.pathname === '/api/calendar/google/connect') {
    if (!sessionUserId(request)) {
      redirect(response, new URL('/login', APP_ORIGIN).toString());
      return;
    }
    startCalendarAuthorization(response, secure);
    return;
  }
  if (request.method === 'GET' && url.pathname === '/api/calendar/google/callback') {
    await finishCalendarAuthorization(request, response, secure, url);
    return;
  }
  if (request.method === 'GET' && url.pathname === '/api/auth/me') {
    const id = sessionUserId(request);
    const user = id ? (await readUsers()).find((candidate) => candidate.id === id) : null;
    if (!user) throw httpError(401, 'You are not signed in.');
    sendJson(response, 200, { user: publicUser(user) }, headers);
    return;
  }
  if (request.method === 'POST' && url.pathname === '/api/auth/signout') {
    sendJson(response, 200, { ok: true }, {
      ...headers,
      'Set-Cookie': clearCookie(COOKIE_NAME, secure),
    });
    return;
  }
  if (request.method === 'GET' && url.pathname === '/api/auth/google') {
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
      redirect(response, googleErrorLocation('google_not_configured'));
      return;
    }
    if (!GOOGLE_WEB_CLIENT_ID_PATTERN.test(GOOGLE_CLIENT_ID)) {
      redirect(response, googleErrorLocation('google_invalid_client'));
      return;
    }
    startGoogleAuth(response, secure);
    return;
  }
  if (request.method === 'GET' && url.pathname === '/api/auth/google/callback') {
    await finishGoogleAuth(request, response, secure, url);
    return;
  }
  sendJson(response, 404, { error: 'Not found.' }, headers);
}

async function main() {
  if (process.env.SESSION_SECRET?.length < 32) {
    throw new Error('Set SESSION_SECRET to a private value at least 32 characters long.');
  }
  if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    throw new Error('PORT must be a valid TCP port.');
  }
  parseOrigin(APP_ORIGIN, 'APP_ORIGIN');
  for (const origin of origins) parseOrigin(origin, 'FRONTEND_ORIGINS');
  const callback = new URL(GOOGLE_REDIRECT_URI);
  if (!['http:', 'https:'].includes(callback.protocol)) {
    throw new Error('GOOGLE_REDIRECT_URI must use HTTP or HTTPS.');
  }
  const calendarCallback = new URL(GOOGLE_CALENDAR_REDIRECT_URI);
  if (!['http:', 'https:'].includes(calendarCallback.protocol)) {
    throw new Error('GOOGLE_CALENDAR_REDIRECT_URI must use HTTP or HTTPS.');
  }
  sessionSecret = process.env.SESSION_SECRET;
  await mkdir(DATA_DIR, { recursive: true });
  await readUsers();
  await endExpiredMeetings();
  const sessions = await readSessions();
  for (const session of sessions) {
    if (!['ended', 'cancelled'].includes(session.status)) scheduleMeetingEnd(session);
  }
  const meetingEndTimer = setInterval(endExpiredMeetings, 30_000);
  meetingEndTimer.unref?.();

  const server = createServer((request, response) => {
    handle(request, response).catch((error) => {
      if (response.headersSent) {
        response.destroy(error);
        return;
      }
      const requestUrl = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
      if (request.method === 'GET' && requestUrl.pathname === '/api/calendar/google/callback') {
        if (error.status >= 500) {
          console.error('Google Calendar authorization failed:', error.message);
        }
        redirect(response, calendarResultLocation(error.calendarErrorCode || 'authorization-failed'), {
          'Set-Cookie': clearCalendarOAuthCookies(isSecureRequest(request)),
        });
        return;
      }
      if (request.method === 'GET' && requestUrl.pathname === '/api/auth/google/callback') {
        if (error.status >= 500) {
          console.error('Google OAuth callback failed:', error.message);
        }
        redirect(response, googleErrorLocation(error.authError || 'google_failed'), {
          'Set-Cookie': [
            clearCookie('skillswap_oauth_state', isSecureRequest(request)),
            clearCookie('skillswap_oauth_verifier', isSecureRequest(request)),
            clearCookie('skillswap_oauth_nonce', isSecureRequest(request)),
          ],
        });
        return;
      }
      const status = Number.isInteger(error.status) ? error.status : 500;
      if (status >= 500) console.error(error);
      sendJson(response, status, {
        error: status >= 500 ? 'The authentication service could not complete the request.' : error.message,
      }, corsHeaders(request));
    });
  });
  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      fetch(`http://${HOST}:${PORT}/api/auth/me`)
        .then((response) => {
          if (response.status === 401) {
            console.log(`SkillSwap authentication API is already running at http://${HOST}:${PORT}.`);
            process.exitCode = 0;
          } else {
            console.error(`Port ${PORT} is occupied by a non-SkillSwap process.`);
            process.exitCode = 1;
          }
        })
        .catch(() => {
          console.error(`Port ${PORT} is already in use by another process.`);
          process.exitCode = 1;
        });
    } else {
      console.error('SkillSwap authentication API could not open its network listener.', error);
    }
    process.exitCode = 1;
  });
  server.listen(PORT, HOST, () => {
    console.log(`SkillSwap authentication API listening on port ${PORT}.`);
    console.log(`Google sign-in configured: ${Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET)}.`);
  });
}

main().catch((error) => {
  console.error('Could not start SkillSwap authentication API.', error);
  process.exitCode = 1;
});
