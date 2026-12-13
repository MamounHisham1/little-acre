import { render } from 'preact';
import { signal, type ReadonlySignal } from '@preact/signals';
import type { ComponentChild } from 'preact';
import type { LabelSpec, PanelOptions, UiApi, UiButton } from '../features/contracts';

export interface UiRoots {
  topLeft: HTMLElement;
  topRight: HTMLElement;
  bottom: HTMLElement;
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

const ICON: Record<ToastKind, string> = { info: '💬', success: '✅', error: '⚠️' };

function UiButtonView({ button }: { button: UiButton }) {
  const badge = button.badge?.value ?? 0;
  const lit = button.highlight?.value ?? false;
  return (
    <button
      type="button"
      class={`la-btn${lit ? ' la-btn--lit' : ''}`}
      data-button={button.id}
      onClick={() => button.onClick()}
    >
      <span class="la-btn__icon" aria-hidden="true">
        {button.icon}
      </span>
      <span class="la-btn__label">{button.label}</span>
      {badge > 0 && <span class="la-btn__badge">{badge}</span>}
    </button>
  );
}

function ButtonArea({
  list,
  area,
}: {
  list: ReadonlySignal<UiButton[]>;
  area: 'bottom' | 'topRight';
}) {
  return (
    <div class={`la-bar la-bar--${area}`}>
      {list.value
        .filter((button) => (button.area ?? 'bottom') === area)
        .map((button) => (
          <UiButtonView key={button.id} button={button} />
        ))}
    </div>
  );
}

export function createUi(
  roots: UiRoots,
): UiApi & { updateLabels(placement: (id: string) => { x: number; y: number } | null): void } {
  // The truth lives in plain variables and the signals only mirror it for the components.
  // That keeps every method safe to call from inside a signal effect: reading and then
  // writing the same signal there is rejected as a cycle.
  const buttons: UiButton[] = [];
  const list = signal<UiButton[]>([]);
  let openPanel: PanelOptions | null = null;
  const panelState = signal<PanelOptions | null>(null);
  const modalState = signal<ComponentChild | null>(null);
  const toastList: Toast[] = [];
  const toasts = signal<Toast[]>([]);
  const labelList: LabelSpec[] = [];
  const labels = signal<LabelSpec[]>([]);
  const labelElements = new Map<string, HTMLElement>();
  const guideContent = signal<ComponentChild | null>(null);
  let placingNow = false;
  let nextToast = 1;

  const showPanel = (panel: PanelOptions | null): void => {
    openPanel = panel;
    panelState.value = panel;
  };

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
              ✕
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
            <span aria-hidden="true">{ICON[toast.kind]}</span>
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

  render(<ButtonArea list={list} area="bottom" />, roots.bottom);
  render(<ButtonArea list={list} area="topRight" />, roots.topRight);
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
      list.value = [...buttons];
      return () => {
        const index = buttons.findIndex((item) => item.id === button.id);
        if (index >= 0) buttons.splice(index, 1);
        list.value = [...buttons];
      };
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
    mountFeedback: (content) => {
      render(content, roots.feedback);
    },
    isBusy: () => openPanel !== null || modalState.value !== null || placingNow,
    setPlacing(on) {
      placingNow = on;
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
