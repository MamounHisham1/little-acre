import { signal } from '@preact/signals';
import type { Teaser } from '../../data/levels';
import type { Feature } from '../contracts';

interface LevelUp {
  level: number;
  unlocks: string[];
  teaser: Teaser;
}

/** Level-ups (M9): what the new level unlocks, and a silhouette of what comes later. */
export const levels: Feature = {
  id: 'levels',
  mount(ctx) {
    let pending: LevelUp | null = null;
    let scheduled = false;

    // One action can cross several levels at once, and those events arrive together.
    // Only the screen for the highest level is worth showing, so they are collected
    // first and one screen is drawn afterwards.
    ctx.onEvent((event) => {
      if (event.name !== 'level.up') return;
      const level = Number(event.props.level);
      if (!pending || level > pending.level) {
        pending = {
          level,
          unlocks: (event.props.unlocks as string[]) ?? [],
          teaser: event.props.teaser as Teaser,
        };
      }
      if (scheduled) return;
      scheduled = true;
      window.setTimeout(() => {
        scheduled = false;
        const reached = pending;
        pending = null;
        if (reached) void show(reached);
      }, 0);
    });

    function show(reached: LevelUp): void {
      // The screen goes up at once; the silhouette is filled in once it is drawn, so a
      // slow phone celebrates on time instead of after a pause.
      const image = signal<string | null>(null);
      void ctx.world.silhouette(reached.teaser.model).then((drawn) => {
        image.value = drawn;
      });
      const LevelUp = () => (
        <div>
          <p class="la-kicker">Level {reached.level}</p>
          <h2>The farm grows</h2>
          {reached.unlocks.length > 0 && (
            <ul class="la-unlocks">
              {reached.unlocks.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ul>
          )}
          <div class="la-teaser">
            {image.value && <img src={image.value} alt="" />}
            <div>
              <strong>Coming up: {reached.teaser.name}</strong>
              <br />
              <small>{reached.teaser.text}</small>
            </div>
          </div>
          <button
            type="button"
            class="la-action la-action--primary"
            onClick={() => ctx.ui.modal.close()}
          >
            Keep farming
          </button>
        </div>
      );
      ctx.ui.modal.show(<LevelUp />);
    }
  },
};
