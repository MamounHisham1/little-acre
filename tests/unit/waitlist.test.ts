import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWaitlistServer, listen } from '../../services/waitlist/server.js';

let server: ReturnType<typeof createWaitlistServer>;
let base: string;
let folder: string;

const post = (
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<Response> =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
const get = (path: string, headers: Record<string, string> = {}): Promise<Response> =>
  fetch(`${base}${path}`, { headers });
const uniqueAddress = (): string => `player-${Math.random().toString(36).slice(2)}@example.com`;

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'little-acre-waitlist-'));
  server = createWaitlistServer({
    dbPath: join(folder, 'waitlist.db'),
    adminToken: 'secret',
    selfEmails: 'me@example.com',
    allowedOrigins: 'http://localhost:4174',
    rateLimit: 3,
  });
  await listen(server, 0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  server.store.close();
  rmSync(folder, { recursive: true, force: true });
});

describe('the waitlist service', () => {
  it('answers its health check', async () => {
    const response = await get('/api/health');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('takes a signup, refuses a duplicate and rejects a malformed address', async () => {
    const email = uniqueAddress();
    const first = await post('/api/signup', {
      email: `  ${email.toUpperCase()}  `,
      source: { referrer: 'https://www.reddit.com/r/cozygamers', utm: { source: 'reddit' } },
    });
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ ok: true, self: false });

    const again = await post('/api/signup', { email });
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ ok: false, code: 'DUPLICATE' });

    const broken = await post('/api/signup', { email: 'not-an-address' });
    expect(broken.status).toBe(400);
    expect(await broken.json()).toEqual({ ok: false, code: 'INVALID_EMAIL' });
  });

  it('recognises the developer own address', async () => {
    const response = await post('/api/signup', { email: 'Me@Example.com' });
    expect(await response.json()).toMatchObject({ ok: true, self: true });
  });

  it('keeps the stats behind the admin token and never shows an address', async () => {
    expect((await get('/api/stats')).status).toBe(401);
    expect((await get('/api/stats', { Authorization: 'Bearer wrong' })).status).toBe(401);

    const response = await get('/api/stats', { Authorization: 'Bearer secret' });
    expect(response.status).toBe(200);
    const stats = await response.json();
    expect(stats.signups).toMatchObject({ total: 2, self: 1, strangers: 1 });
    expect(stats.signups.bySource).toEqual({ reddit: 1 });
    expect(Object.keys(stats.signups.byDay)).toHaveLength(1);
    expect(JSON.stringify(stats)).not.toContain('@example.com');
    // The counts behind the day-30 gate are there too.
    expect(stats.feedback).toMatchObject({ total: 0, fun: 0, boring: 0, recent: [] });
    expect(stats.events).toMatchObject({ demoOpened: 0 });
  });

  it('takes feedback and usage events, and refuses what it does not know', async () => {
    expect((await post('/api/feedback', { vote: 'fun', comment: 'Lovely light' })).status).toBe(
      200,
    );
    expect((await post('/api/feedback', { vote: 'boring' })).status).toBe(200);
    expect((await post('/api/feedback', { vote: 'meh' })).status).toBe(400);

    expect((await post('/api/events', { name: 'demo_opened', sessionId: 'phone-1' })).status).toBe(
      200,
    );
    expect((await post('/api/events', { name: 'demo_opened', sessionId: 'phone-1' })).status).toBe(
      200,
    );
    expect((await post('/api/events', { name: 'anything' })).status).toBe(400);

    const stats = await (await get('/api/stats', { Authorization: 'Bearer secret' })).json();
    expect(stats.feedback).toMatchObject({ total: 2, fun: 1, boring: 1 });
    expect(stats.feedback.recent).toEqual([
      { vote: 'fun', comment: 'Lovely light', at: expect.any(Number) },
    ]);
    // The same phone opening the demo twice is one player.
    expect(stats.events.demoOpened).toBe(1);
  });

  it('lets the developer mark a signup as their own, with the token', async () => {
    expect((await post('/api/signups/1/self', {})).status).toBe(401);
    expect((await post('/api/signups/1/self', {}, { Authorization: 'Bearer secret' })).status).toBe(
      200,
    );
    const stats = await (await get('/api/stats', { Authorization: 'Bearer secret' })).json();
    expect(stats.signups).toMatchObject({ self: 2, strangers: 0 });
  });

  it('allows only the listed origins', async () => {
    const allowed = await fetch(`${base}/api/health`, {
      headers: { Origin: 'http://localhost:4174' },
    });
    expect(allowed.headers.get('access-control-allow-origin')).toBe('http://localhost:4174');

    const other = await fetch(`${base}/api/health`, { headers: { Origin: 'http://evil.example' } });
    expect(other.headers.get('access-control-allow-origin')).toBeNull();

    const preflight = await fetch(`${base}/api/signup`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:4174', 'Access-Control-Request-Method': 'POST' },
    });
    expect(preflight.status).toBe(204);
  });

  it('answers an unknown route with a 404', async () => {
    expect((await get('/api/nope')).status).toBe(404);
  });

  it('rate-limits signups from one address', async () => {
    // Two signups from this address already count towards the limit of three.
    expect((await post('/api/signup', { email: uniqueAddress() })).status).toBe(200);
    const fourth = await post('/api/signup', { email: uniqueAddress() });
    expect(fourth.status).toBe(429);
    expect(await fourth.json()).toEqual({ ok: false, code: 'RATE_LIMITED' });
  });
});
