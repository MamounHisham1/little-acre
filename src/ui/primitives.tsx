import { render } from 'preact';
import { effect, signal, type ReadonlySignal } from '@preact/signals';
import type { ComponentChild } from 'preact';
import { Close, Gear } from './icons';
import type { ActionButton, LabelSpec, PanelOptions, UiApi, UiButton } from '../features/contracts';

export interface UiRoots {
  /** The level badge and the experience bar. */
  topLeft: HTMLElement;
  /** The task banner under the level bar. */
  task: HTMLElement;
  /** Coins, gems and how full the stores are. */
  topRight: HTMLElement;
  /** Small round buttons: settings, and "cancel" while placing something. */
  hudButtons: HTMLElement;
  /** The virtual joystick at the bottom left. */
  controlsLeft: HTMLElement;
  /** The big buttons at the bottom right: the hand and the backpack. */
  controlsRight: HTMLElement;
  labels: HTMLElement;
  panel: HTMLElement;
  modal: HTMLElement;
  toasts: HTMLElement;
  guide: HTMLElement;
  feedback: HTMLElement;
}

type ToastKind = 'info' | 'success' | 'error';
interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
}

function ToastIcon({ kind }: { kind: ToastKind }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {kind === 'success' && <path d="M4.5 12.5l5 5 10-11" />}
      {kind === 'error' && <path d="M12 3.5l9.5 16.5h-19zM12 10v4.5M12 17.5v.2" />}
      {kind === 'info' && <path d="M4.5 5.5h15v11h-8l-4 3.5v-3.5h-3z" />}
    </svg>
  );
}

function RoundButton({
  label,
  icon,
  lit,
  badge,
  big,
  attributes,
  onClick,
}: {
  label: string;
  icon: ComponentChild;
  lit: boolean;
  badge: number;
  big?: boolean;
  attributes: Record<string, string>;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      class={`la-round${big ? ' la-round--big' : ''}${lit ? ' la-round--lit' : ''}`}
      aria-label={label}
      title={label}
      {...attributes}
      onClick={onClick}
    >
      <span class="la-round__icon" aria-hidden="true">
        {icon}
      </span>
      {badge > 0 && <span class="la-round__badge">{badge}</span>}
    </button>
  );
}

export function createUi(
  roots: UiRoots,
): UiApi & { updateLabels(placement: (id: string) => { x: number; y: number } | null): void } {
  // The truth lives in plain variables and the signals only mirror it for the components.
  // That keeps every method safe to call from inside a signal effect: reading and then
  // writing the same signal there is rejected as a cycle.
  const buttons: UiButton[] = [];
  const buttonList = signal<UiButton[]>([]);
  const actions: ActionButton[] = [];
  const actionList = signal<ActionButton[]>([]);
  let openPanel: PanelOptions | null = null;
  const panelState = signal<PanelOptions | null>(null);
  const modalState = signal<ComponentChild | null>(null);
  const toastList: Toast[] = [];
  const toasts = signal<Toast[]>([]);
  const labelList: LabelSpec[] = [];
  const labels = signal<LabelSpec[]>([]);
  const labelElements = new Map<string, HTMLElement>();
  const guideContent = signal<ComponentChild | null>(null);
  const placing = signal(false);
  let nextToast = 1;

  const showPanel = (panel: PanelOptions | null): void => {
    openPanel = panel;
    panelState.value = panel;
  };

  // While something covers the scene, the joystick and the action buttons step aside.
  effect(() => {
    const busy = panelState.value !== null || modalState.value !== null || placing.value;
    document.body.classList.toggle('la-ui-busy', busy);
  });

  function Guide() {
    const content = guideContent.value;
    return content ? <div>{content}</div> : null;
  }

  function Panel() {
    const current = panelState.value;
    if (!current) return null;
    return (
      <div class="la-backdrop" onClick={() => showPanel(null)}>
        <section
          class="la-panel"
          role="dialog"
          aria-label={current.title}
          onClick={(e) => e.stopPropagation()}
        >
          <header class="la-panel__head">
            <h2>{current.title}</h2>
            <button
              type="button"
              class="la-close"
              aria-label="Close"
              onClick={() => showPanel(null)}
            >
              <Close size={18} />
            </button>
          </header>
          <div class="la-panel__body" key={current.id}>
            {current.content}
          </div>
        </section>
      </div>
    );
  }

  function Modal() {
    const content = modalState.value;
    if (!content) return null;
    return (
      <div class="la-backdrop la-backdrop--dim">
        <section class="la-modal" role="dialog">
          {content}
        </section>
      </div>
    );
  }

  function Toasts() {
    return (
      <div class="la-toasts" aria-live="polite">
        {toasts.value.map((toast) => (
          <div key={toast.id} class={`la-toast la-toast--${toast.kind}`}>
            <span aria-hidden="true">
              <ToastIcon kind={toast.kind} />
            </span>
            {toast.message}
          </div>
        ))}
      </div>
    );
  }

  function Label({ spec }: { spec: LabelSpec }) {
    const ref = (element: HTMLElement | null) => {
      if (element) labelElements.set(spec.id, element);
      else labelElements.delete(spec.id);
    };
    return (
      <div
        ref={ref}
        class={`la-label la-label--${spec.kind ?? 'info'}`}
        data-label={spec.id}
        style="opacity:0"
      >
        {spec.text}
      </div>
    );
  }

  function Labels() {
    return (
      <div class="la-labels-inner">
        {labels.value.map((spec) => (
          <Label key={spec.id} spec={spec} />
        ))}
      </div>
    );
  }

  /** The small round buttons at the top right, starting with the settings gear. */
  function HudButtons() {
    return (
      <div class="la-hud-buttons">
        {buttonList.value
          .filter((button) => (button.area ?? 'menu') === 'topRight')
          .filter((button) => button.showWhen?.value !== false)
          .map((button) => (
            <RoundButton
              key={button.id}
              label={button.label}
              icon={button.icon}
              lit={button.highlight?.value === true}
              badge={button.badge?.value ?? 0}
              attributes={{ 'data-button': button.id, ...button.data }}
              onClick={button.onClick}
            />
          ))}
      </div>
    );
  }

  /** The hand and the backpack, at the bottom right. */
  function Actions() {
    return (
      <div class="la-actions">
        {actionList.value.map((button) => (
          <RoundButton
            key={button.id}
            label={button.label}
            icon={button.icon}
            big={button.size !== 'small'}
            lit={button.highlight?.value === true}
            badge={button.badge?.value ?? 0}
            attributes={{ 'data-button': button.id }}
            onClick={button.onClick}
          />
        ))}
      </div>
    );
  }

  /** Everything the settings gear opens: the entries features have added. */
  function SettingsSheet() {
    const entries = buttonList.value
      .filter((button) => (button.area ?? 'menu') === 'menu')
      .filter((button) => button.showWhen?.value !== false);
    return (
      <div class="la-list la-menu">
        {entries.map((button) => {
          const badge = button.badge?.value ?? 0;
          return (
            <button
              type="button"
              key={button.id}
              class="la-menu__row"
              data-button={button.id}
              {...button.data}
              onClick={button.onClick}
            >
              <span class="la-menu__icon" aria-hidden="true">
                {button.icon}
              </span>
              <span class="la-menu__label">{button.label}</span>
              {badge > 0 && <span class="la-btn__badge">{badge}</span>}
            </button>
          );
        })}
      </div>
    );
  }

  const openSettings = (): void =>
    showPanel({ id: 'settings', title: 'Menu', content: <SettingsSheet /> });

  buttons.push({
    id: 'settings',
    label: 'Settings',
    icon: <Gear size={22} />,
    area: 'topRight',
    onClick: openSettings,
  });
  buttonList.value = [...buttons];

  render(<HudButtons />, roots.hudButtons);
  render(<Actions />, roots.controlsRight);
  render(<Panel />, roots.panel);
  render(<Modal />, roots.modal);
  render(<Toasts />, roots.toasts);
  render(<Labels />, roots.labels);
  render(<Guide />, roots.guide);

  return {
    addButton(button) {
      const at = buttons.findIndex((item) => item.id === button.id);
      if (at >= 0) buttons[at] = button;
      else buttons.push(button);
      buttonList.value = [...buttons];
      return () => {
        const index = buttons.findIndex((item) => item.id === button.id);
        if (index <= 0) return; // the first one is the settings gear, which stays
        buttons.splice(index, 1);
        buttonList.value = [...buttons];
      };
    },
    addAction(button) {
      const at = actions.findIndex((item) => item.id === button.id);
      if (at >= 0) actions[at] = button;
      else actions.push(button);
      actionList.value = [...actions];
      return () => {
        const index = actions.findIndex((item) => item.id === button.id);
        if (index >= 0) actions.splice(index, 1);
        actionList.value = [...actions];
      };
    },
    open(id) {
      const button = buttons.find((item) => item.id === id);
      if (button) {
        if (button.showWhen?.value === false) return false;
        button.onClick();
        return true;
      }
      const action = actions.find((item) => item.id === id);
      if (action) {
        action.onClick();
        return true;
      }
      return false;
    },
    panel: {
      open(options) {
        showPanel(options);
      },
      close(id) {
        if (openPanel && (id === undefined || openPanel.id === id)) showPanel(null);
      },
      isOpen: (id) => openPanel?.id === id,
    },
    modal: {
      show(content) {
        modalState.value = content;
      },
      close() {
        modalState.value = null;
      },
    },
    toast(message, kind = 'info') {
      const toast = { id: nextToast++, message, kind };
      toastList.splice(0, Math.max(0, toastList.length - 2));
      toastList.push(toast);
      toasts.value = [...toastList];
      window.setTimeout(() => {
        const index = toastList.indexOf(toast);
        if (index >= 0) toastList.splice(index, 1);
        toasts.value = [...toastList];
      }, 3400);
    },
    confirm(options) {
      return new Promise<boolean>((resolve) => {
        modalState.value = (
          <div class="la-confirm">
            <h2>{options.title}</h2>
            <p>{options.body}</p>
            <div class="la-confirm__row">
              <button
                type="button"
                class="la-action"
                onClick={() => {
                  modalState.value = null;
                  resolve(false);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                class="la-action la-action--primary"
                onClick={() => {
                  modalState.value = null;
                  resolve(true);
                }}
              >
                {options.confirmLabel ?? 'OK'}
              </button>
            </div>
          </div>
        );
      });
    },
    labels: {
      set: (label) => {
        const index = labelList.findIndex((item) => item.id === label.id);
        if (index >= 0) labelList[index] = label;
        else labelList.push(label);
        labels.value = [...labelList];
      },
      remove: (id) => {
        const index = labelList.findIndex((item) => item.id === id);
        if (index >= 0) {
          labelList.splice(index, 1);
          labels.value = [...labelList];
        }
      },
      clear: () => {
        labelList.length = 0;
        labels.value = [];
      },
    },
    guide: {
      show: (content) => {
        guideContent.value = content;
      },
      hide: () => {
        guideContent.value = null;
      },
    },
    mountTask: (content) => {
      render(content, roots.task);
    },
    mountJoystick: (content) => {
      render(content, roots.controlsLeft);
    },
    mountFeedback: (content) => {
      render(content, roots.feedback);
    },
    isBusy: () => openPanel !== null || modalState.value !== null || placing.value,
    setPlacing(on) {
      placing.value = on;
    },
    updateLabels(placement) {
      for (const [id, element] of labelElements) {
        const at = placement(id);
        if (!at) {
          element.style.opacity = '0';
          continue;
        }
        element.style.opacity = '1';
        element.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -100%)`;
      }
    },
  };
}

export type { ReadonlySignal };
