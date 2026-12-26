import { signal } from '@preact/signals';
import { clearSave } from '../../game/save';
import { sendFeedback } from '../../../shared/waitlist-client';
import { Neutral, Smile } from '../../ui/icons';
import type { Feature } from '../contracts';

type Vote = 'fun' | 'boring';

/** The public demo (M11): a "fun or boring" widget, usage events, and a way to start over. */
export const demo: Feature = {
  id: 'demo',
  mount(ctx) {
    if (!ctx.demo) return;
    ctx.analytics.track('demo_opened');

    const voted = signal<Vote | null>(null);
    const sent = signal(false);
    let comment = '';

    const Widget = () => {
      if (sent.value) {
        return (
          <div class="la-feedback" data-feedback="sent">
            Thanks for playing!
          </div>
        );
      }
      if (voted.value) {
        const choice: Vote = voted.value;
        return (
          <div class="la-feedback">
            <strong>{choice === 'fun' ? 'Glad it feels fun!' : 'Sorry it fell flat.'}</strong>
            <textarea
              maxlength={280}
              placeholder="Tell me more (optional)"
              onInput={(event) => (comment = (event.target as HTMLTextAreaElement).value)}
            />
            <button
              type="button"
              class="la-action la-action--primary"
              onClick={() => {
                sent.value = true;
                ctx.analytics.track('feedback_sent', { vote: choice });
                void sendFeedback(choice, comment, ctx.analytics.sessionId);
              }}
            >
              Send
            </button>
          </div>
        );
      }
      return (
        <div class="la-feedback">
          <strong>How does it feel so far?</strong>
          <div class="la-feedback__row">
            <button
              type="button"
              class="la-action la-action--icon"
              data-feedback="fun"
              onClick={() => (voted.value = 'fun')}
            >
              <Smile size={16} /> Fun
            </button>
            <button
              type="button"
              class="la-action la-action--icon"
              data-feedback="boring"
              onClick={() => (voted.value = 'boring')}
            >
              <Neutral size={16} /> Boring
            </button>
          </div>
          <button
            type="button"
            class="la-skip"
            onClick={() => {
              clearSave({ demo: true });
              window.location.reload();
            }}
          >
            Start over
          </button>
        </div>
      );
    };
    ctx.ui.mountFeedback(<Widget />);
  },
};
