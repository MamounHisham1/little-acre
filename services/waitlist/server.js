// @ts-check
/**
 * The waitlist, feedback and events API (CONTRACTS.md section 10). Plain Node, no
 * dependencies: `node services/waitlist/server.js`.
 *
 * Configuration, through environment variables unless passed in:
 *   PORT              default 8787
 *   ADMIN_TOKEN       required for the stats endpoints
 *   SELF_EMAILS       comma-separated addresses that count as the developer's own
 *   ALLOWED_ORIGINS   comma-separated origins allowed to call the API
 *   WAITLIST_DB_PATH  default ./waitlist.db
 */
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createStore, DuplicateSignup } from './store.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_BODY = 16 * 1024;
const HOUR = 60 * 60 * 1000;
const EVENT_NAMES = new Set(['demo_opened', 'session_started']);

/**
 * Splits a comma-separated setting.
 * @param {unknown} value
 * @returns {string[]}
 */
const list = (value) =>
  String(value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

/**
 * @param {{ adminToken?: string, selfEmails?: string, allowedOrigins?: string,
 *           dbPath?: string, store?: ReturnType<typeof createStore>,
 *           rateLimit?: number, now?: () => number }} [options]
 */
export function createWaitlistServer(options = {}) {
  const adminToken = options.adminToken ?? process.env.ADMIN_TOKEN ?? '';
  const selfEmails = new Set(
    list(options.selfEmails ?? process.env.SELF_EMAILS).map((address) => address.toLowerCase()),
  );
  const allowedOrigins = new Set(list(options.allowedOrigins ?? process.env.ALLOWED_ORIGINS));
  const now = options.now ?? (() => Date.now());
  const rateLimit = options.rateLimit ?? 20;
  const store = options.store ?? createStore(options.dbPath ?? process.env.WAITLIST_DB_PATH ?? './waitlist.db');
  /** @type {Map<string, number[]>} ip to the times of its recent signups */
  const signupsByIp = new Map();

  /** @param {import('node:http').ServerResponse} res @param {number} status @param {unknown} body */
  function send(res, status, body) {
    const text = JSON.stringify(body);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(text),
      'Cache-Control': 'no-store',
    });
    res.end(text);
  }

  /** @param {import('node:http').IncomingMessage} req */
  function readJson(req) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = /** @type {Buffer[]} */ ([]);
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY) {
          reject(new Error('The request is too large'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (chunks.length === 0) return resolve({});
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch {
          resolve(null);
        }
      });
      req.on('error', reject);
    });
  }

  /**
   * True when this address has signed up too often in the last hour.
   * @param {string} ip
   */
  function limited(ip) {
    const since = now() - HOUR;
    const recent = (signupsByIp.get(ip) ?? []).filter((time) => time > since);
    signupsByIp.set(ip, recent);
    return recent.length >= rateLimit;
  }

  /**
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   */
  async function handle(req, res) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Max-Age': '86400',
      });
      res.end();
      return;
    }

    try {
      if (req.method === 'GET' && url.pathname === '/api/health') {
        send(res, 200, { ok: true });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/signup') {
        const body = await readJson(req);
        const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
        if (!EMAIL.test(email)) return send(res, 400, { ok: false, code: 'INVALID_EMAIL' });
        const ip = req.socket.remoteAddress ?? 'unknown';
        if (limited(ip)) return send(res, 429, { ok: false, code: 'RATE_LIMITED' });
        const signup = {
          email,
          source: body?.source ?? undefined,
          self: selfEmails.has(email),
          at: now(),
        };
        const added = store.addSignup(signup);
        signupsByIp.set(ip, [...(signupsByIp.get(ip) ?? []), now()]);
        return send(res, 200, { ok: true, id: added.id, self: added.self });
      }

      if (req.method === 'POST' && url.pathname === '/api/feedback') {
        const body = await readJson(req);
        const vote = body?.vote;
        if (vote !== 'fun' && vote !== 'boring') {
          return send(res, 400, { ok: false, code: 'INVALID_VOTE' });
        }
        store.addFeedback({
          vote,
          comment: typeof body?.comment === 'string' ? body.comment.slice(0, 500) : '',
          sessionId: typeof body?.sessionId === 'string' ? body.sessionId.slice(0, 80) : undefined,
          at: now(),
        });
        return send(res, 200, { ok: true });
      }

      if (req.method === 'POST' && url.pathname === '/api/events') {
        const body = await readJson(req);
        const name = body?.name;
        if (typeof name !== 'string' || !EVENT_NAMES.has(name)) {
          return send(res, 400, { ok: false, code: 'UNKNOWN_EVENT' });
        }
        store.addEvent({
          name,
          sessionId: typeof body?.sessionId === 'string' ? body.sessionId.slice(0, 80) : undefined,
          props: body?.props,
          at: now(),
        });
        return send(res, 200, { ok: true });
      }

      const markSelf = url.pathname.match(/^\/api\/signups\/(\d+)\/self$/);
      if (req.method === 'POST' && markSelf) {
        if (!adminToken || req.headers.authorization !== `Bearer ${adminToken}`) {
          return send(res, 401, { ok: false, code: 'UNAUTHORIZED' });
        }
        store.markSelf(Number(markSelf[1]));
        return send(res, 200, { ok: true });
      }

      if (req.method === 'GET' && url.pathname === '/api/stats') {
        if (!adminToken || req.headers.authorization !== `Bearer ${adminToken}`) {
          return send(res, 401, { ok: false, code: 'UNAUTHORIZED' });
        }
        return send(res, 200, store.stats());
      }

      send(res, 404, { ok: false, code: 'NOT_FOUND' });
    } catch (error) {
      if (error instanceof DuplicateSignup) {
        send(res, 409, { ok: false, code: 'DUPLICATE' });
        return;
      }
      console.error('The waitlist service hit an error:', error);
      send(res, 500, { ok: false, code: 'SERVER_ERROR' });
    }
  }

  const server = /** @type {import('node:http').Server & { store: ReturnType<typeof createStore> } } */ (
    createServer((req, res) => {
      void handle(req, res);
    })
  );
  server.store = store;
  return server;
}

/**
 * Starts the server on its port and resolves once it listens.
 * @param {ReturnType<typeof createWaitlistServer>} server
 * @param {number} [port]
 */
export function listen(server, port = Number(process.env.PORT ?? 8787)) {
  return new Promise((resolve) => {
    server.listen(port, () => resolve(server));
  });
}

const runningDirectly = process.argv[1] === fileURLToPath(import.meta.url);
if (runningDirectly) {
  if (!process.env.ADMIN_TOKEN) {
    console.warn('ADMIN_TOKEN is not set: the stats endpoints will stay locked.');
  }
  const server = createWaitlistServer();
  listen(server).then(() => {
    console.log(`Waitlist API listening on http://localhost:${process.env.PORT ?? 8787}`);
  });
}
