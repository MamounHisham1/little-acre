/**
 * Public viewer-core contract (CONTRACTS.md section 6). Everything the game imports
 * lives behind these types; this file is strict-clean TypeScript on purpose.
 */
import type { Group, Object3D, PerspectiveCamera, Scene, WebGLRenderer } from 'three';

export type QualityTier = 'high' | 'super' | 'ultra';

export type Category =
  | 'fruit'
  | 'veggie'
  | 'crop'
  | 'animal'
  | 'character'
  | 'place'
  | 'machinery'
  | 'element'
  | 'production'
  | 'infra'
  | 'market'
  | 'decor'
  | 'fishing'
  | 'furniture'
  | 'nature';

export interface CameraPreset {
  theta: number;
  phi: number;
  radius: number;
  target: [number, number, number];
}

export interface PresetNameAlias {
  /** 'soft' is the contract alias for the viewer's overcast (UI "Soft") preset. */
  name: 'day' | 'golden' | 'soft';
}

/**
 * Damped spherical orbit. The fields theta/phi/radius/target (and their goal*)
 * counterparts are plain properties; setGoal/snap/update drive it.
 */
export interface OrbitRig {
  target: import('three').Vector3;
  goalTarget: import('three').Vector3;
  theta: number;
  goalTheta: number;
  phi: number;
  goalPhi: number;
  radius: number;
  goalRadius: number;
  dragging: boolean;
  autoRotate: boolean;
  setGoal(goal?: {
    theta?: number;
    phi?: number;
    radius?: number;
    target?: import('three').Vector3 | [number, number, number];
  }): void;
  snap(): void;
  update(dt: number): void;
}

export interface LightingRig {
  setPreset(name: 'day' | 'golden' | 'soft'): void;
  setSunHour(hour: number): void;
  update(): void;
}

export interface AnimationRecords {
  windClusters?: unknown[];
  windFruits?: unknown[];
  idleParts?: unknown[];
  /** The apple tree's drifting ambient leaves; an additive extension of the contract. */
  driftingLeaves?: unknown[];
}

export interface ModelInstance {
  id: string;
  speciesId: string;
  group: Group;
  windClusters: unknown[];
  windFruits: unknown[];
  idleParts: unknown[];
  /** Removes this clone; never disposes geometries or materials shared with the cache. */
  dispose(): void;
}

export interface SpeciesService {
  /** All 84 ids, stable registry order (fruit, veggie, animal, place, element, decor). */
  ids(): string[];
  categoryOf(id: string): Category;
  /** Display name for every one of the 84 species, including the five unnamed buildings. */
  displayName(id: string): string;
  cameraPreset(id: string): CameraPreset | undefined;
  /** Builds each species once per quality tier; every call returns a fresh clone with records rebound to it. */
  instantiate(id: string): Promise<ModelInstance>;
  /** Warms the build cache for the given ids (no clones created). */
  preload(ids: string[]): Promise<void>;
  stats(instance: ModelInstance): { triangles: number; meshes: number };
}

export interface AppleTreeApi {
  loadTextures(): Promise<unknown>;
  build(textures: unknown): Group;
}

export interface ViewerCore {
  THREE: typeof window.THREE;
  HP: typeof window.HP;
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  orbit: OrbitRig;
  lighting: LightingRig;
  species: SpeciesService;
  appleTree: AppleTreeApi;
  /** Wind and idle animation for the given records; t is the animation clock time. */
  animate(records: AnimationRecords, t: number): void;
  setQuality(tier: QualityTier): void;
  setShadows(on: boolean): void;
  resize(): void;
  render(): void;
  dispose(): void;
}

export interface CreateViewerCoreOptions {
  quality?: QualityTier;
  shadows?: boolean;
}

/** The types below are part of the module surface but not of the section 6 minimum. */
export type { Group, Object3D, PerspectiveCamera, Scene, WebGLRenderer };
