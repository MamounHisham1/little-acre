// @ts-check
/**
 * Storage for the waitlist: signups, feedback and usage events, in one SQLite file.
 * Plain Node with the built-in `node:sqlite`, so the service needs no dependencies.
 */
import { DatabaseSync } from 'node:sqlite';

/**
 * @typedef {Object} SignupInput
 * @property {string} email
 * @property {{ referrer?: string, utm?: Record<string, string>, page?: string }} [source]
 * @property {boolean} self
 * @property {number} at
 */

export class DuplicateSignup extends Error {
  constructor() {
    super('That address is already on the waitlist');
    this.name = 'DuplicateSignup';
  }
}

/**
 * What the private stats page shows.
 *
 * @typedef {Object} WaitlistStats
 * @property {{ total: number, self: number, strangers: number, bySource: Record<string, number>, byDay: Record<string, number> }} signups
 * @property {{ total: number, fun: number, boring: number, recent: Array<{ vote: string, comment: string, at: number }> }} feedback
 * @property {{ demoOpened: number, byDay: Record<string, number> }} events
 */

/**
 * @param {string} path
 */
export function createStore(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS signups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      self INTEGER NOT NULL DEFAULT 0,
      referrer TEXT,
      utm_source TEXT,
      utm_medium TEXT,
      utm_campaign TEXT,
      page TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vote TEXT NOT NULL,
      comment TEXT,
      session_id TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      session_id TEXT,
      props TEXT,
      created_at INTEGER NOT NULL
    );
  `);

  /** @type {import('node:sqlite').StatementSync} */
  const insertSignup = db.prepare(
    'INSERT INTO signups (email, self, referrer, utm_source, utm_medium, utm_campaign, page, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  );

  /**
   * The calendar day of a millisecond timestamp column, in the database's own clock.
   * @param {string} column
   */
  function dayOf(column) {
    return `strftime('%Y-%m-%d', ${column} / 1000, 'unixepoch')`;
  }

  return {
    /**
     * @param {SignupInput} input
     * @returns {{ id: number, self: boolean }}
     */
    addSignup(input) {
      try {
        const result = insertSignup.run(
          input.email,
          input.self ? 1 : 0,
          input.source?.referrer ?? null,
          input.source?.utm?.source ?? null,
          input.source?.utm?.medium ?? null,
          input.source?.utm?.campaign ?? null,
          input.source?.page ?? null,
          input.at,
        );
        return { id: Number(result.lastInsertRowid), self: input.self };
      } catch (error) {
        // SQLite reports a repeated address as a failed UNIQUE constraint.
        if (error instanceof Error && error.message.includes('UNIQUE constraint failed')) {
          throw new DuplicateSignup();
        }
        throw error;
      }
    },

    /** @param {number} id */
    markSelf(id) {
      db.prepare('UPDATE signups SET self = 1 WHERE id = ?').run(id);
    },

    /**
     * Counts only strangers where it matters, so the developer's own signups never
     * flatter the numbers. Email addresses are never returned.
     * @returns {WaitlistStats}
     */
    stats() {
      const totals = db
        .prepare('SELECT COUNT(*) AS total, COALESCE(SUM(self), 0) AS self FROM signups')
        .get() ?? { total: 0, self: 0 };
      const sources = db
        .prepare(
          `SELECT COALESCE(NULLIF(utm_source, ''), NULLIF(utm_medium, ''), 'direct') AS source, COUNT(*) AS n FROM signups WHERE self = 0 GROUP BY source ORDER BY n DESC`,
        )
        .all();
      const days = db
        .prepare(
          `SELECT ${dayOf('created_at')} AS day, COUNT(*) AS n FROM signups WHERE self = 0 GROUP BY day ORDER BY day`,
        )
        .all();
      const votes = db
        .prepare('SELECT vote, COUNT(*) AS n FROM feedback GROUP BY vote')
        .all();
      const recent = db
        .prepare(
          "SELECT vote, comment, created_at FROM feedback WHERE comment IS NOT NULL AND comment != '' ORDER BY id DESC LIMIT 20",
        )
        .all();
      const opened = db
        .prepare("SELECT COUNT(DISTINCT CASE WHEN session_id != '' THEN session_id ELSE id END) AS n FROM events WHERE name = 'demo_opened'")
        .get() ?? { n: 0 };
      const openedDays = db
        .prepare(
          `SELECT ${dayOf('created_at')} AS day, COUNT(DISTINCT CASE WHEN session_id != '' THEN session_id ELSE id END) AS n FROM events WHERE name = 'demo_opened' GROUP BY day ORDER BY day`,
        )
        .all();

      /**
       * Rows of `{ field, n }` turned into `{ value: count }`.
       * @param {Array<Record<string, unknown>>} rows
       * @param {string} field
       * @returns {Record<string, number>}
       */
      const countBy = (rows, field) => {
        const counts = /** @type {Record<string, number>} */ ({});
        for (const row of rows) counts[String(row[field])] = Number(row.n);
        return counts;
      };

      const byVote = countBy(votes, 'vote');
      return {
        signups: {
          total: Number(totals.total),
          self: Number(totals.self),
          strangers: Number(totals.total) - Number(totals.self),
          bySource: countBy(sources, 'source'),
          byDay: countBy(days, 'day'),
        },
        feedback: {
          total: (byVote.fun ?? 0) + (byVote.boring ?? 0),
          fun: byVote.fun ?? 0,
          boring: byVote.boring ?? 0,
          recent: recent.map((row) => ({
            vote: String(row.vote),
            comment: String(row.comment),
            at: Number(row.created_at),
          })),
        },
        events: { demoOpened: Number(opened.n), byDay: countBy(openedDays, 'day') },
      };
    },

    /**
     * @param {{ vote: string, comment: string, sessionId?: string, at: number }} input
     */
    addFeedback(input) {
      db.prepare('INSERT INTO feedback (vote, comment, session_id, created_at) VALUES (?, ?, ?, ?)').run(
        input.vote,
        input.comment,
        input.sessionId ?? null,
        input.at,
      );
    },

    /**
     * @param {{ name: string, sessionId?: string, props?: unknown, at: number }} input
     */
    addEvent(input) {
      db.prepare('INSERT INTO events (name, session_id, props, created_at) VALUES (?, ?, ?, ?)').run(
        input.name,
        input.sessionId ?? null,
        input.props ? JSON.stringify(input.props) : null,
        input.at,
      );
    },

    close() {
      db.close();
    },
  };
}

/**
 * Where a visitor came from, as one short word for the stats table.
 * @param {{ utm?: Record<string, string>, referrer?: string }} [source]
 */
export function sourceKey(source) {
  if (source?.utm?.source) return source.utm.source;
  if (source?.referrer) {
    try {
      return new URL(source.referrer).hostname.replace(/^www\./, '');
    } catch {
      return 'referrer';
    }
  }
  return 'direct';
}
