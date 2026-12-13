/**
 * createViewerCore (CONTRACTS.md section 6): assembles the renderer, damped orbit,
 * sky, lighting rig with its environment map, orchard ground, species service and
 * the apple tree builder. Nothing here touches the viewer page's DOM: the game can
 * create this core against any canvas.
 */
import type { Group } from 'three';
import { buildAppleTree, loadAppleTextures } from './apple-tree';
import { createGround } from './ground';
import { createLightingRig } from './lighting-rig';
import { createOrbitRig } from './orbit-rig';
import { createRenderer, createScene } from './renderer';
import { createSpeciesService } from './species-service';
import { createSky } from './sky';
import type {
  AppleTreeApi,
  AnimationRecords,
  CreateViewerCoreOptions,
  LightingRig,
  OrbitRig,
  QualityTier,
  ViewerCore,
} from './types';
import { animateRecords } from './wind';

export function createViewerCore(
  canvas: HTMLCanvasElement,
  opts: CreateViewerCoreOptions = {},
): ViewerCore & {
  orchardRoot: Group;
  grassInst: unknown;
  disposeGroup(group: Object3DLike): void;
} {
  const renderer = createRenderer(canvas);
  const scene = createScene(window.THREE);
  const camera = new window.THREE.PerspectiveCamera(
    42,
    window.innerWidth / window.innerHeight,
    0.1,
    140,
  );

  if (opts.quality) window.HP.CONFIG.tier = opts.quality;
  if (opts.shadows === false) renderer.shadowMap.enabled = false;

  const orbit = createOrbitRig(camera) as unknown as OrbitRig & {
    applyCameraImmediate(): void;
    attachControls(dom: HTMLCanvasElement): void;
  };
  orbit.attachControls(renderer.domElement);

  const sky = createSky();
  scene.add(sky.mesh);

  const lighting = createLightingRig({
    scene,
    skyUniforms: sky.uniforms,
    renderer,
  }) as LightingRig & {
    hemiLight: unknown;
    sunLight: import('three').DirectionalLight;
    lightPresets: Record<string, unknown>;
    updateEnvMap(skyTopHex: number, skyMidHex: number, groundHex: number): void;
  };

  const ground = createGround();
  scene.add(ground.group);

  const species = createSpeciesService();

  const orchardRoot = new window.THREE.Group();
  scene.add(orchardRoot);

  const appleTree: AppleTreeApi = {
    loadTextures: () => loadAppleTextures(renderer),
    build: (textures: unknown): Group => {
      const built = buildAppleTree(textures);
      // The contract's build() returns the group; the wind/idle records ride on
      // the group's userData for callers that animate the tree.
      built.group.userData.viewerRecords = {
        windClusters: built.windClusters,
        windFruits: built.windFruits,
        driftingLeaves: built.driftingLeaves,
      };
      return built.group;
    },
  };

  let lastT = 0;

  const core: ViewerCore & {
    orchardRoot: Group;
    grassInst: unknown;
    disposeGroup(group: Object3DLike): void;
  } = {
    THREE: window.THREE,
    HP: window.HP,
    renderer,
    scene,
    camera,
    orbit,
    lighting,
    species,
    appleTree,
    orchardRoot,
    grassInst: ground.grassInst,

    animate(records: AnimationRecords, t: number): void {
      const dt = Math.min(Math.max(t - lastT, 0), 0.05);
      lastT = t;
      animateRecords(records, t, dt);
    },

    setQuality(tier: QualityTier): void {
      window.HP.CONFIG.tier = tier;
      // Template caches of other tiers are dropped; callers must drop their clones
      // of the old tier first (the viewer app does, then re-instantiates).
      species.clearTemplates();
    },

    setShadows(on: boolean): void {
      renderer.shadowMap.enabled = on;
      renderer.shadowMap.needsUpdate = true;
    },

    resize(): void {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    },

    render(): void {
      renderer.render(scene, camera);
    },

    dispose(): void {
      species.clearTemplates();
      scene.clear();
      renderer.dispose();
    },

    disposeGroup(group: Object3DLike): void {
      group.traverse((obj: Object3DLike) => {
        const withGeo = obj as {
          geometry?: { dispose(): void; userData?: Record<string, unknown> };
        };
        if (withGeo.geometry && !withGeo.geometry.userData?.hpShared) withGeo.geometry.dispose();
      });
    },
  };

  return core;
}

type Object3DLike = {
  children: Object3DLike[];
  traverse(fn: (obj: Object3DLike) => void): void;
} & Record<string, unknown>;
