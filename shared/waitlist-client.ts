/**
 * Browser client for the waitlist, feedback and events API (CONTRACTS.md section 10).
 * Used by the landing page and by the game in demo mode. Every call fails soft:
 * a missing or unreachable API never gets in the way of playing.
 */
const BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export const waitlistConfigured = (): boolean => BASE.length > 0;

export interface SignupInput {
  email: string;
  source?: { referrer?: string; utm?: Record<string, string>; page?: string };
  tag?: 'waitlist';
}

async function post(path: string, body: unknown): Promise<Response | null> {
  if (!BASE) return null;
  try {
    return await fetch(`${BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    });
  } catch {
    return null;
  }
}

export type SignupOutcome = 'ok' | 'duplicate' | 'invalid' | 'limited' | 'offline';

export async function signup(input: SignupInput): Promise<SignupOutcome> {
  const response = await post('/api/signup', input);
  if (!response) return 'offline';
  if (response.ok) return 'ok';
  if (response.status === 409) return 'duplicate';
  if (response.status === 429) return 'limited';
  return 'invalid';
}

export async function sendFeedback(
  vote: 'fun' | 'boring',
  comment: string,
  sessionId?: string,
): Promise<boolean> {
  const response = await post('/api/feedback', { vote, comment, sessionId });
  return response?.ok ?? false;
}

export async function trackEvent(
  name: 'demo_opened' | 'session_started',
  sessionId?: string,
  props?: Record<string, unknown>,
): Promise<boolean> {
  const response = await post('/api/events', { name, sessionId, props });
  return response?.ok ?? false;
}
