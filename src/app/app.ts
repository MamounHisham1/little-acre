import { h } from 'preact';
import { effect } from '@preact/signals';
import { clearSave, createInitialState, loadState, saveState, type GameState } from '../game';
import type { FeatureContext } from '../features/contracts';
import { features } from '../features';
import { Expand } from '../ui/icons';
import { createUi, type UiRoots } from '../ui/primitives';
import { mountHud } from '../ui/shell/hud';
import { installLandscapeGuard, requestLandscapeFullscreen } from '../ui/shell/landscape';
import type { WorldApi } from '../world/api';
import { createWorld, type GameQuality } from '../world/world';
import { createAnalytics } from './analytics';
import { createStore, type Store } from './store';
import { installTestHook } from './test-hook';

export interface AppOptions {
  canvas: HTMLCanvasElement;
  quality: GameQuality;
  fresh: boolean;
  demo: boolean;
  debug: boolean;
  /** Skips most of the scenery. For automated tests on machines without a GPU. */
  lite: boolean;
}

export interface App {
  readonly store: Store;
  readonly world: WorldApi;
  start(): void;
}

const SESSION_GAP_MS = 30 * 60 * 1000;
const AUTOSAVE_MS = 10_000;

const element = (id: string): HTMLElement => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`The page is missing #${id}`);
  return found;
};

const sessionId = (demo: boolean): string => {
  const key = demo ? 'little-acre.demo.session' : 'little-acre.session';
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const created = crypto.randomUUID();
    localStorage.setItem(key, created);
    return created;
  } catch {
    return 'unknown';
  }
};

export function createApp(opts: AppOptions): App {
  const now = Date.now();
  if (opts.fresh) clearSave({ demo: opts.demo });
  const loaded = loadState({ demo: opts.demo });
  const returning = loaded !== null && now - loaded.stats.lastSeenAt > SESSION_GAP_MS;
  const created: GameState = loaded ?? createInitialState(now);
  const initial: GameState = {
    ...created,
    stats: {
      ...created.stats,
      sessions: created.stats.sessions + (returning ? 1 : 0),
      lastSeenAt: now,
    },
  };

  installLandscapeGuard(document.getElementById('rotate'));

  const store = createStore(initial);
  const world = createWorld(opts.canvas, { quality: opts.quality, lite: opts.lite });
  const roots: UiRoots = {
    topLeft: element('hud-top-left'),
    task: element('task-root'),
    topRight: element('hud-top-right'),
    hudButtons: element('hud-buttons'),
    controlsLeft: element('controls-left'),
    controlsRight: element('controls-right'),
    labels: element('labels'),
    panel: element('panel-root'),
    modal: element('modal-root'),
    toasts: element('toast-root'),
    guide: element('guide-root'),
    feedback: element('feedback-root'),
  };
  const ui = createUi(roots);
  mountHud(store.state, { topLeft: roots.topLeft, topRight: roots.topRight }, ui);
  const analytics = createAnalytics({ demo: opts.demo, sessionId: sessionId(opts.demo) });

  const frames: Array<(dt: number, t: number) => void> = [];
  const disposers: Array<() => void> = [];

  const ctx: FeatureContext = {
    state: store.state,
    demo: opts.demo,
    dispatch(action) {
      const result = store.dispatch(action);
      if (!result.ok && result.code !== 'NOT_FOUND' && result.code !== 'INVALID') {
        ui.toast(result.message, result.code === 'STORAGE_FULL' ? 'error' : 'info');
      }
      return result;
    },
    onEvent: (handler) => store.onEvent(handler),
    onFrame(handler) {
      frames.push(handler);
      return () => {
        const at = frames.indexOf(handler);
        if (at >= 0) frames.splice(at, 1);
      };
    },
    world,
    ui,
    analytics,
    now: () => Date.now(),
  };
  for (const feature of features) feature.mount(ctx);

  // Full-screen landscape shortcut inside the Settings menu (helpful in mobile browsers).
  ui.addButton({
    id: 'fullscreen',
    label: 'Full screen',
    icon: h(Expand, { size: 20 }),
    area: 'menu',
    onClick: () => {
      ui.panel.close('settings');
      void requestLandscapeFullscreen().then((ok) => {
        if (!ok) ui.toast('Rotate your phone sideways for full-screen landscape.');
      });
    },
  });

  // ---- Saving: a second after any change, every ten seconds, and when the page goes away.
  let dirty = false;
  const save = () => {
    saveState(store.state.value, { demo: opts.demo, now: Date.now() });
    dirty = false;
  };
  disposers.push(
    effect(() => {
      void store.state.value;
      dirty = true;
    }),
  );
  window.setInterval(() => {
    if (dirty) save();
  }, 1000);
  window.setInterval(save, AUTOSAVE_MS);
  const onHide = () => save();
  window.addEventListener('pagehide', onHide);
  document.addEventListener('visibilitychange', onHide);
  save();

  analytics.track('session_started', { returning });

  const debugElement = document.getElementById('debug');
  debugElement?.classList.toggle('la-debug', opts.debug);

  let last = 0;
  let ticks = 0;
  const loop = (nowMs: number) => {
    requestAnimationFrame(loop);
    const dt = last ? Math.min(0.05, (nowMs - last) / 1000) : 0.016;
    last = nowMs;
    store.advance(Date.now());
    const t = nowMs / 1000;
    for (const onFrame of frames) onFrame(dt, t);
    ui.updateLabels(world.screenPositionOf);
    world.update(dt, t);
    if (opts.debug && debugElement && ticks++ % 20 === 0) {
      const stats = world.stats();
      debugElement.textContent = `${stats.fps.toFixed(0)} fps  ${stats.frameMs.toFixed(1)} ms\n${stats.calls} draw calls  ${(stats.triangles / 1000).toFixed(0)}k triangles`;
    }
  };

  installTestHook({
    ready: false,
    getState: () => store.state.value,
    dispatch: (action) => ctx.dispatch(action),
    targets: () => world.targets(),
    screenPositionOf: (targetId) => world.screenPositionOf(targetId),
    screenCenterOf: (targetId) => world.screenCenterOf(targetId),
    highlight: () => world.highlight(),
    stats: () => world.stats(),
    lookFrom: (target, radius) => world.lookFrom(target, radius),
  });

  return {
    store,
    world,
    start() {
      requestAnimationFrame(loop);
      document.body.dataset.ready = 'true';
      window.__acre.ready = true;
    },
  };
}
