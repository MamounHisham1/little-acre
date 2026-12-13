import type { Teaser } from '../../data/levels';
import type { Feature } from '../contracts';

/** Level-ups (M9): what the new level unlocks, and a silhouette of what comes later. */
export const levels: Feature = {
  id: 'levels',
  mount(ctx) {
    ctx.onEvent((event) => {
      if (event.name !== 'level.up') return;
      const level = Number(event.props.level);
      const unlocks = (event.props.unlocks as string[]) ?? [];
      const teaser = event.props.teaser as Teaser;
      void ctx.world.silhouette(teaser.model).then((image) => {
        const LevelUp = () => (
          <div>
            <p class="la-kicker">Level {level}</p>
            <h2>The farm grows</h2>
            {unlocks.length > 0 && (
              <ul class="la-unlocks">
                {unlocks.map((label) => (
                  <li key={label}>{label}</li>
                ))}
              </ul>
            )}
            <div class="la-teaser">
              {image && <img src={image} alt="" />}
              <div>
                <strong>Coming up: {teaser.name}</strong>
                <br />
                <small>{teaser.text}</small>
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
      });
    });
  },
};
