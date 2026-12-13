import { trackEvent } from '../../shared/waitlist-client';
import type { Analytics } from '../features/contracts';

/** Only the public demo reports anything, and it never waits for the network. */
export function createAnalytics(opts: { demo: boolean; sessionId: string }): Analytics {
  return {
    sessionId: opts.sessionId,
    track(name, props) {
      if (!opts.demo) return;
      void trackEvent(name as 'demo_opened' | 'session_started', opts.sessionId, props);
    },
  };
}
