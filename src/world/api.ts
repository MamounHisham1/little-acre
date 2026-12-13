/**
 * The world API (CONTRACTS.md section 9): everything a feature may ask of the 3D scene.
 * Features never touch three.js or the viewer core directly.
 */
import type { Signal } from '@preact/signals';
import type { Group } from 'three';
import type { ViewerCore } from '../viewer';

export type Vec3 = { x: number; y: number; z: number };

export interface BoxSpec {
  position: Vec3;
  size: Vec3;
}

export interface ModelHandle {
  readonly id: number;
  readonly speciesId: string;
  readonly group: Group;
  /** The scale the model was placed at; growth multiplies it. */
  readonly baseScale: number;
  /** 0 (sprout) to 1 (full grown). */
  setGrowth(t: number): void;
  setVisible(on: boolean): void;
  /** World-space bounds, padded by `pad` metres on each side. */
  bounds(pad?: number): { position: Vec3; size: Vec3 };
  remove(): void;
}

export interface TapEvent {
  targetId: string | null;
  screenX: number;
  screenY: number;
  /** Where the tap hits the ground, if it does. */
  ground: Vec3 | null;
}

export interface WorldStats {
  fps: number;
  frameMs: number;
  calls: number;
  triangles: number;
}

export interface WorldApi {
  readonly core: ViewerCore;
  /** Adds a model; `fit` scales it so its widest side spans that many metres. */
  addModel(
    speciesId: string,
    opts?: { position?: Vec3; rotationY?: number; scale?: number; fit?: number },
  ): Promise<ModelHandle>;
  registerPickable(targetId: string, box: BoxSpec): void;
  unregisterPickable(targetId: string): void;
  pickableBox(targetId: string): BoxSpec | null;
  setHighlight(targetId: string | null): void;
  highlight(): string | null;
  setTimeOfDay(hour: number): void;
  focusOn(target: { position: Vec3; radius: number }, immediate?: boolean): void;
  /** Shifts the camera's look target smoothly (e.g. to follow the walking farmer). */
  panTo(position: Vec3): void;
  /** Current camera yaw in radians, so joystick motion moves relative to the camera view. */
  cameraYaw(): number;
  /** Acts on a pickable target as though the player tapped it (used by the hand button). */
  activateTarget(targetId: string): void;
  resetCamera(): void;
  /** Points the camera at a spot, from a given distance, at once. For pictures and tests. */
  lookFrom(target: Vec3, radius: number): void;
  screenshot(): Promise<Blob>;
  /** A PNG data URL of the model as a flat dark silhouette on a transparent background. */
  silhouette(speciesId: string): Promise<string | null>;
  /** Fires once per tap. A new object every time, so `effect` sees each one. */
  readonly tap: Signal<TapEvent | null>;
  /** Where the pointer last touched the ground while `trackGround(true)` is on. */
  readonly pointerGround: Signal<Vec3 | null>;
  trackGround(on: boolean): void;
  screenPositionOf(targetId: string): { x: number; y: number } | null;
  /** Where the middle of a tap target appears on screen: the safest place to aim a tap. */
  screenCenterOf(targetId: string): { x: number; y: number } | null;
  targets(): string[];
  setUiHidden(hidden: boolean): void;
  stats(): WorldStats;
  update(dt: number, t: number): void;
  dispose(): void;
}
