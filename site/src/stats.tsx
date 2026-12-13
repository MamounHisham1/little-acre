import { render } from 'preact';
import { signal } from '@preact/signals';
import type { WaitlistStats } from '../../services/waitlist/store.js';
import { Sprout } from './icons';
import './styles.css';

/** The private numbers page. Nothing loads until the admin token is given. */

const TOKEN_KEY = 'little-acre.admin-token';
const API = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

const token = signal(sessionStorage.getItem(TOKEN_KEY) ?? '');
const stats = signal<WaitlistStats | null>(null);
const error = signal('');
const loading = signal(false);

async function load(): Promise<void> {
  const secret = token.value.trim();
  if (!secret) {
    error.value = 'Enter the admin token to see the numbers.';
    return;
  }
  if (!API) {
    error.value = 'This page was built without an API address (VITE_API_BASE_URL), so it has nothing to ask.';
    return;
  }
  loading.value = true;
  error.value = '';
  try {
    const response = await fetch(`${API}/api/stats`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    if (response.status === 401) {
      stats.value = null;
      error.value = 'That token is not accepted.';
      return;
    }
    if (!response.ok) throw new Error(`The waitlist service answered ${response.status}.`);
    stats.value = (await response.json()) as WaitlistStats;
    sessionStorage.setItem(TOKEN_KEY, secret);
  } catch (reason) {
    stats.value = null;
    error.value =
      reason instanceof Error ? reason.message : 'The numbers could not be loaded.';
  } finally {
    loading.value = false;
  }
}

function Rows({ entries, bars }: { entries: Array<[string, number]>; bars: boolean }) {
  const most = Math.max(1, ...entries.map(([, count]) => count));
  if (entries.length === 0) return <p class="waitlist__hint">Nothing yet.</p>;
  return (
    <table>
      <tbody>
        {entries.map(([label, count]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td>
              {count}
              {bars && <span class="bar" style={`width: ${Math.round((count / most) * 100)}%`} />}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Stats() {
  const data = stats.value;
  return (
    <main class="stats" id="main">
      <header class="stats__head">
        <a class="wordmark" href="../">
          <Sprout size={22} />
          <span>Little Acre</span>
        </a>
        <p class="eyebrow">Private</p>
        <h1 class="stats__title">Waitlist numbers</h1>
        <p class="lede">
          The numbers behind the day-30 and day-90 gates. Your own sign-ups are counted
          apart and never inflate them.
        </p>
      </header>

      <form
        class="stats__unlock"
        onSubmit={(event) => {
          event.preventDefault();
          void load();
        }}
      >
        <label for="token">
          Admin token
          <input
            id="token"
            type="password"
            autocomplete="off"
            value={token.value}
            aria-describedby="token-note"
            onInput={(event) => (token.value = event.currentTarget.value)}
          />
        </label>
        <button class="button button--primary" type="submit" disabled={loading.value}>
          {loading.value ? 'Loading…' : 'Unlock'}
        </button>
        <p id="token-note" class="waitlist__hint">
          The ADMIN_TOKEN the waitlist service was started with. It is kept for this browser
          session only.
        </p>
      </form>

      {error.value && (
        <p class="stats__error" role="alert">
          {error.value}
        </p>
      )}

      {data && (
        <>
          <section class="totals" aria-label="Headline numbers">
            <div>
              <strong>{data.signups.strangers}</strong>
              <span>Strangers on the waitlist</span>
            </div>
            <div>
              <strong>{data.events.demoOpened}</strong>
              <span>Phones that opened the demo</span>
            </div>
            <div>
              <strong>
                {data.feedback.fun} / {data.feedback.boring}
              </strong>
              <span>Fun / boring votes</span>
            </div>
          </section>
          <p class="waitlist__hint">
            {data.signups.self} of {data.signups.total} sign-ups are yours and are left out of
            the counts above.
          </p>

          <div class="stats__tables">
            <section>
              <h2>Where strangers came from</h2>
              <Rows entries={Object.entries(data.signups.bySource)} bars={false} />
            </section>
            <section>
              <h2>Strangers by day</h2>
              <Rows bars entries={Object.entries(data.signups.byDay).reverse()} />
            </section>
          </div>

          <section>
            <h2>What people said</h2>
            {data.feedback.recent.length === 0 ? (
              <p class="waitlist__hint">No comments yet.</p>
            ) : (
              <ul class="comments">
                {data.feedback.recent.map((entry, index) => (
                  <li key={`${entry.at}-${index}`} class={entry.vote === 'boring' ? 'comment--boring' : ''}>
                    <strong>{entry.vote === 'fun' ? 'Fun' : 'Boring'}</strong> ·{' '}
                    {new Date(entry.at).toLocaleString()}
                    <br />
                    {entry.comment}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <p class="colophon__meta">
            Loaded at {new Date().toLocaleTimeString()} · <a href="../">Back to the page</a>
          </p>
        </>
      )}
    </main>
  );
}

const root = document.getElementById('app');
if (root) render(<Stats />, root);
