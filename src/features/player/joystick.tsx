import { useEffect, useRef, useState } from 'preact/hooks';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from '../../ui/icons';

export interface StickInput {
  /** -1 (left) to +1 (right) in screen space. */
  x: number;
  /** -1 (up / forward) to +1 (down / back) in screen space. */
  y: number;
}

const DEADZONE = 0.12;

/**
 * Translucent virtual joystick for the bottom-left corner, plus WASD / arrow keys on
 * desktop keyboards. Pointer events stay captured here so dragging never orbits the camera.
 */
export function Joystick({ onChange }: { onChange: (vec: StickInput) => void }) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  // Keyboard movement (WASD + arrow keys) for desktop play and quick navigation.
  useEffect(() => {
    const keys = new Set<string>();
    const emitKeys = () => {
      if (pointerIdRef.current !== null) return;
      let kx = 0;
      let ky = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) kx -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) kx += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) ky -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) ky += 1;
      const len = Math.hypot(kx, ky);
      const nx = len > 0 ? kx / len : 0;
      const ny = len > 0 ? ky / len : 0;
      setKnob({ x: nx, y: ny, active: len > 0 });
      onChange({ x: nx, y: ny });
    };
    const isTyping = (target: EventTarget | null) =>
      target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

    const onDown = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return;
      if (
        ![
          'KeyW',
          'KeyA',
          'KeyS',
          'KeyD',
          'ArrowUp',
          'ArrowDown',
          'ArrowLeft',
          'ArrowRight',
        ].includes(event.code)
      ) {
        return;
      }
      keys.add(event.code);
      emitKeys();
    };
    const onUp = (event: KeyboardEvent) => {
      if (!keys.delete(event.code)) return;
      emitKeys();
    };
    const onBlur = () => {
      if (keys.size === 0) return;
      keys.clear();
      emitKeys();
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [onChange]);

  const updateFromClient = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = Math.max(1, rect.width * 0.36);
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const nx = dist > 0.001 ? (dx / dist) * (clamped / maxR) : 0;
    const ny = dist > 0.001 ? (dy / dist) * (clamped / maxR) : 0;
    const mag = Math.hypot(nx, ny);
    setKnob({ x: nx, y: ny, active: true });
    if (mag < DEADZONE) {
      onChange({ x: 0, y: 0 });
    } else {
      const scaled = (mag - DEADZONE) / (1 - DEADZONE);
      onChange({ x: (nx / mag) * scaled, y: (ny / mag) * scaled });
    }
  };

  const reset = () => {
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0, active: false });
    onChange({ x: 0, y: 0 });
  };

  return (
    <div
      ref={padRef}
      class={`la-stick${knob.active ? ' la-stick--active' : ''}`}
      data-joystick="move"
      role="application"
      aria-label="Move farmer"
      onPointerDown={(event) => {
        event.stopPropagation();
        if (pointerIdRef.current !== null) return;
        pointerIdRef.current = event.pointerId;
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Synthetic pointers in tests may not support capture.
        }
        updateFromClient(event.clientX, event.clientY);
      }}
      onPointerMove={(event) => {
        if (pointerIdRef.current !== event.pointerId) return;
        event.stopPropagation();
        updateFromClient(event.clientX, event.clientY);
      }}
      onPointerUp={(event) => {
        if (pointerIdRef.current !== event.pointerId) return;
        event.stopPropagation();
        reset();
      }}
      onPointerCancel={(event) => {
        if (pointerIdRef.current !== event.pointerId) return;
        event.stopPropagation();
        reset();
      }}
    >
      <span class="la-stick__dir la-stick__dir--up" aria-hidden="true">
        <ArrowUp size={15} />
      </span>
      <span class="la-stick__dir la-stick__dir--down" aria-hidden="true">
        <ArrowDown size={15} />
      </span>
      <span class="la-stick__dir la-stick__dir--left" aria-hidden="true">
        <ArrowLeft size={15} />
      </span>
      <span class="la-stick__dir la-stick__dir--right" aria-hidden="true">
        <ArrowRight size={15} />
      </span>
      <span
        class="la-stick__knob"
        style={`transform:translate(${(knob.x * 34).toFixed(1)}px, ${(knob.y * 34).toFixed(1)}px)`}
      />
    </div>
  );
}
