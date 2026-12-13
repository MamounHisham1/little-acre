import { signal } from '@preact/signals';
import type { Box3, BufferGeometry, Group, Object3D, Vector3 } from 'three';
import {
  createViewerCore,
  type AnimationRecords,
  type ModelInstance,
  type QualityTier,
} from '../viewer';
import { FARM, PLOT_POSITIONS } from '../data/farm';
import { flatten, spinningObjects } from './flatten';
import type { BoxSpec, ModelHandle, TapEvent, Vec3, WorldApi, WorldStats } from './api';

type Three = typeof window.THREE;
type Hp = { raw<T>(fn: () => T): T; Orig: typeof import('three') };

const CAMERA = { minPhi: 0.42, maxPhi: 1.32, minRadius: 7, maxRadius: 46, targetY: 0.4 };

/** What stands on the farm before the player touches anything. */
const SCENERY: ReadonlyArray<{ id: string; x: number; z: number; rotY?: number; fit?: number }> = [
  { id: 'farmhouse', x: -10, z: -6, rotY: 0.5 },
  { id: 'water_well', x: -6, z: -5.4 },
  { id: 'dog', x: -7.5, z: -4.0, rotY: 0.8 },
  { id: 'order_board', x: -2.5, z: -4.8, rotY: 0.35 },
  { id: 'oak_tree', x: -13.2, z: -8.6 },
  { id: 'pear', x: -13.2, z: -0.5 },
  { id: 'cherry', x: 3.4, z: -8.2 },
  { id: 'wheatfield', x: 11, z: 4, fit: 7 },
  { id: 'scarecrow', x: -8.2, z: 5.2 },
  { id: 'sunflower_patch', x: 6.4, z: -7.4 },
  { id: 'wildflower_bed', x: -5.4, z: 4.4 },
  { id: 'hedge_topiary', x: 13.4, z: 0.6 },
];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

class PlacedModel implements ModelHandle {
  readonly group: Group;
  readonly baseScale: number;
  private grown = 1;
  private onRemove: () => void;
  private merged: BufferGeometry[] = [];

  constructor(
    readonly id: number,
    readonly speciesId: string,
    instance: ModelInstance,
    baseScale: number,
    onRemove: () => void,
  ) {
    this.group = instance.group;
    this.baseScale = baseScale;
    this.onRemove = onRemove;
    this.merged = flatten(instance.group, spinningObjects(instance));
    this.applyScale();
  }

  setGrowth(t: number): void {
    this.grown = clamp(t, 0, 1);
    this.applyScale();
  }

  setVisible(on: boolean): void {
    this.group.visible = on;
  }

  bounds(pad = 0): BoxSpec {
    const raw = new window.THREE.Box3().setFromObject(this.group);
    const min = raw.min.clone().addScalar(-pad);
    const max = raw.max.clone().addScalar(pad);
    return {
      position: { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 },
      size: { x: max.x - min.x, y: max.y - min.y, z: max.z - min.z },
    };
  }

  remove(): void {
    this.onRemove();
    for (const geometry of this.merged) geometry.dispose();
  }

  private applyScale(): void {
    const factor = 0.1 + 0.9 * this.grown;
    this.group.scale.setScalar(this.baseScale * factor);
  }
}

export type GameQuality = 'mobile' | QualityTier;

/** The game's own tier: the models stay detailed enough to charm and light enough for a phone. */
const MOBILE_TIER = {
  segScale: 0.46,
  sdfScale: 0.6,
  instScale: 0.5,
  bevelSegs: 1,
  rockDetail: 2,
  texScale: 1.0,
};

export function createWorld(
  canvas: HTMLCanvasElement,
  opts: { quality: GameQuality; lite?: boolean },
): WorldApi {
  const tiers = window.HP.TIER_PRESETS as Record<string, object>;
  tiers.mobile ??= MOBILE_TIER;
  const core = createViewerCore(canvas, {
    quality: opts.quality as QualityTier,
    shadows: false,
  });
  const THREE = core.THREE;
  const HP = window.HP as unknown as Hp;
  const renderer = core.renderer;
  const scene = core.scene;
  const orbit = core.orbit;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  scene.fog = new THREE.FogExp2(0xdce8dc, 0.01);

  // The viewer shows one model on a display mound; a farm needs a flat meadow.
  const mound = (core.grassInst as Object3D | null | undefined)?.parent;
  if (mound) mound.visible = false;
  scene.add(makeMeadow(THREE, HP));

  const root = new THREE.Group();
  scene.add(root);
  const animated: AnimationRecords[] = [];
  const entries: Array<{ handle: PlacedModel }> = [];
  let nextId = 1;

  // ---- Tap targets.
  const pickables = new Map<string, BoxSpec>();
  const pickBoxes = new Map<string, Box3>();
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hit = new THREE.Vector3();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -FARM.groundY);

  function registerPickable(targetId: string, box: BoxSpec): void {
    pickables.set(targetId, box);
    const min = new THREE.Vector3(
      box.position.x - box.size.x / 2,
      box.position.y - box.size.y / 2,
      box.position.z - box.size.z / 2,
    );
    const max = new THREE.Vector3(
      box.position.x + box.size.x / 2,
      box.position.y + box.size.y / 2,
      box.position.z + box.size.z / 2,
    );
    pickBoxes.set(targetId, new THREE.Box3(min, max));
    if (highlighted === targetId) placeHighlight(targetId);
  }

  function unregisterPickable(targetId: string): void {
    pickables.delete(targetId);
    pickBoxes.delete(targetId);
    if (highlighted === targetId) setHighlight(null);
  }

  function aim(clientX: number, clientY: number): void {
    const rect = canvas.getBoundingClientRect();
    ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(ndc, core.camera);
  }

  function groundAt(clientX: number, clientY: number): Vec3 | null {
    aim(clientX, clientY);
    return raycaster.ray.intersectPlane(groundPlane, hit)
      ? { x: hit.x, y: FARM.groundY, z: hit.z }
      : null;
  }

  function pickAt(clientX: number, clientY: number): string | null {
    aim(clientX, clientY);
    let best: string | null = null;
    let bestDistance = Infinity;
    for (const [targetId, box] of pickBoxes) {
      if (!raycaster.ray.intersectBox(box, hit)) continue;
      const distance = hit.distanceTo(core.camera.position);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = targetId;
      }
    }
    return best;
  }

  // ---- Highlight ring.
  const highlightMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.8, 1, 48),
    new THREE.MeshBasicMaterial({
      color: 0xffe08a,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  highlightMesh.rotation.x = -Math.PI / 2;
  highlightMesh.visible = false;
  highlightMesh.renderOrder = 5;
  scene.add(highlightMesh);
  let highlighted: string | null = null;

  function placeHighlight(targetId: string): void {
    const box = pickables.get(targetId);
    if (!box) {
      highlightMesh.visible = false;
      return;
    }
    highlightMesh.visible = true;
    highlightMesh.position.set(box.position.x, FARM.groundY + 0.15, box.position.z);
    highlightMesh.userData.base = Math.max(box.size.x, box.size.z) * 0.6;
  }

  function setHighlight(targetId: string | null): void {
    highlighted = targetId;
    if (!targetId) highlightMesh.visible = false;
    else placeHighlight(targetId);
  }

  // ---- Plots: a rim and a soil patch for each, and a tap target above it.
  const plotGroup = new THREE.Group();
  root.add(plotGroup);
  const rimGeo = new HP.Orig.BoxGeometry(FARM.plotSize + 0.18, 0.08, FARM.plotSize + 0.18);
  const soilGeo = new HP.Orig.BoxGeometry(FARM.plotSize, 0.12, FARM.plotSize);
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x9a7a52, roughness: 1 });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 1 });
  PLOT_POSITIONS.forEach((position, index) => {
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.set(position.x, FARM.groundY + 0.01, position.z);
    const soil = new THREE.Mesh(soilGeo, soilMat);
    soil.position.set(position.x, FARM.groundY + 0.07, position.z);
    plotGroup.add(rim, soil);
    registerPickable(`plot:plot-${index + 1}`, {
      position: { x: position.x, y: FARM.groundY + 0.3, z: position.z },
      size: { x: FARM.plotSize, y: 0.6, z: FARM.plotSize },
    });
  });

  // ---- Models.
  async function addModel(
    speciesId: string,
    options: { position?: Vec3; rotationY?: number; scale?: number; fit?: number } = {},
  ): Promise<ModelHandle> {
    const instance = await core.species.instantiate(speciesId);
    const raw = new THREE.Box3().setFromObject(instance.group).getSize(new THREE.Vector3());
    const baseScale = options.fit
      ? options.fit / Math.max(raw.x, raw.z, 0.001)
      : (options.scale ?? 1);
    const group = instance.group;
    group.rotation.y = options.rotationY ?? 0;
    group.position.set(
      options.position?.x ?? 0,
      options.position?.y ?? 0,
      options.position?.z ?? 0,
    );
    root.add(group);
    const records = {
      windClusters: instance.windClusters,
      windFruits: instance.windFruits,
      idleParts: instance.idleParts,
    };
    const handle = new PlacedModel(nextId++, speciesId, instance, baseScale, () => {
      const at = entries.findIndex((entry) => entry.handle === handle);
      if (at >= 0) entries.splice(at, 1);
      const recordsAt = animated.indexOf(records);
      if (recordsAt >= 0) animated.splice(recordsAt, 1);
      instance.dispose();
    });
    animated.push(records);
    entries.push({ handle });
    return handle;
  }

  // ---- Camera (landscape-first: the game runs horizontally on mobile and desktop).
  const home = () => ({
    target: [0, CAMERA.targetY, 0.2] as [number, number, number],
    theta: 0,
    phi: 1.0,
    radius: 15.2,
  });

  function clampGoals(): void {
    orbit.goalPhi = clamp(orbit.goalPhi, CAMERA.minPhi, CAMERA.maxPhi);
    orbit.goalRadius = clamp(orbit.goalRadius, CAMERA.minRadius, CAMERA.maxRadius);
    orbit.goalTarget.x = clamp(orbit.goalTarget.x, FARM.minX + 2, FARM.maxX - 2);
    orbit.goalTarget.y = clamp(orbit.goalTarget.y, 0, 3);
    orbit.goalTarget.z = clamp(orbit.goalTarget.z, FARM.minZ + 2, FARM.maxZ - 2);
  }

  function resetCamera(immediate = false): void {
    const { target, theta, phi, radius } = home();
    orbit.setGoal({ target, theta, phi, radius });
    if (immediate) {
      clampGoals();
      orbit.snap();
    }
  }
  resetCamera(true);

  // ---- Input: taps, pinch zoom, and ground tracking for placement.
  const tap = signal<TapEvent | null>(null);
  const pointerGround = signal<Vec3 | null>(null);
  const pointers = new Map<number, { x: number; y: number }>();
  // A tap is a press that stays put, however long it lasts: on a slow phone a press can
  // take a while to be dealt with, and the game has no long-press gesture to protect.
  let press: { x: number; y: number } | null = null;
  let pinchDistance = 0;
  let tracking = false;

  canvas.addEventListener('pointerdown', (event) => {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) press = { x: event.clientX, y: event.clientY };
    else {
      press = null;
      pinchDistance = 0;
    }
  });
  canvas.addEventListener(
    'pointermove',
    (event) => {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size >= 2) {
        // Two fingers zoom; the orbit rig must not read the same fingers as a drag.
        orbit.dragging = false;
        const [a, b] = [...pointers.values()];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchDistance > 0 && distance > 0) {
          orbit.goalRadius = clamp(
            (orbit.goalRadius * pinchDistance) / distance,
            CAMERA.minRadius,
            CAMERA.maxRadius,
          );
        }
        pinchDistance = distance;
        return;
      }
      if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 12) press = null;
      if (tracking) pointerGround.value = groundAt(event.clientX, event.clientY);
    },
    { passive: true },
  );
  canvas.addEventListener('pointerup', (event) => {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinchDistance = 0;
    if (!press) return;
    press = null;
    const targetId = pickAt(event.clientX, event.clientY);
    if (targetId) setHighlight(targetId);
    tap.value = {
      targetId,
      screenX: event.clientX,
      screenY: event.clientY,
      ground: groundAt(event.clientX, event.clientY),
    };
  });
  canvas.addEventListener('pointercancel', (event) => {
    pointers.delete(event.pointerId);
    press = null;
  });

  // ---- Day and night. setSunHour rebuilds the environment map, which is not free, so
  // the sky moves in quarter-hour steps instead of every frame.
  let lastHour = -1;
  function setTimeOfDay(hour: number): void {
    const wrapped = ((hour % 24) + 24) % 24;
    if (lastHour >= 0 && Math.abs(wrapped - lastHour) < 0.25) return;
    lastHour = wrapped;
    core.lighting.setSunHour(wrapped);
  }
  setTimeOfDay(9.5);

  // ---- Screen helpers.
  const projected = new THREE.Vector3();
  function project(point: Vector3): { x: number; y: number } | null {
    projected.copy(point).project(core.camera);
    if (projected.z > 1) return null;
    return {
      x: (projected.x * 0.5 + 0.5) * window.innerWidth,
      y: (-projected.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  function topOf(targetId: string): Vector3 | null {
    const box = pickBoxes.get(targetId);
    return box
      ? new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2)
      : null;
  }

  // ---- The frame.
  let ema = 16;
  function update(dt: number, t: number): void {
    ema = ema * 0.92 + Math.min(dt, 0.1) * 1000 * 0.08;
    clampGoals();
    orbit.update(dt);
    for (const records of animated) core.animate(records, t);
    if (highlightMesh.visible) {
      const base = (highlightMesh.userData.base as number) ?? 1;
      highlightMesh.scale.setScalar(base * (1 + Math.sin(t * 4) * 0.05));
    }
    core.render();
  }

  function stats(): WorldStats {
    const info = renderer.info.render;
    return {
      fps: ema > 0 ? 1000 / ema : 0,
      frameMs: ema,
      calls: info.calls,
      triangles: info.triangles,
    };
  }

  async function screenshot(): Promise<Blob> {
    core.render();
    return new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('The screenshot came back empty'))),
        'image/png',
      );
    });
  }

  async function silhouette(speciesId: string): Promise<string | null> {
    const size = 256;
    const instance = await core.species.instantiate(speciesId);
    const studio = new THREE.Scene();
    studio.add(instance.group, new THREE.AmbientLight(0xffffff, 2));
    const box = new THREE.Box3().setFromObject(instance.group);
    const center = box.getCenter(new THREE.Vector3());
    const extent = box.getSize(new THREE.Vector3());
    const radius = Math.max(extent.x, extent.y, extent.z) * 0.62;
    const camera = new THREE.PerspectiveCamera(32, 1, 0.05, radius * 12);
    camera.position.set(center.x + radius * 1.2, center.y + radius * 0.7, center.z + radius * 1.6);
    camera.lookAt(center);
    const target = new THREE.WebGLRenderTarget(size, size);
    const previousAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(studio, camera);
    const pixels = new Uint8Array(size * size * 4);
    renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
    renderer.setRenderTarget(null);
    renderer.setClearAlpha(previousAlpha);
    target.dispose();
    instance.dispose();
    const canvas2d = document.createElement('canvas');
    canvas2d.width = canvas2d.height = size;
    const context = canvas2d.getContext('2d');
    if (!context) return null;
    const image = context.createImageData(size, size);
    const row = size * 4;
    for (let y = 0; y < size; y++) {
      const source = (size - 1 - y) * row;
      for (let x = 0; x < row; x += 4) {
        const at = y * row + x;
        const solid = pixels[source + x + 3] > 40 ? 255 : 0;
        image.data[at] = 0x1f;
        image.data[at + 1] = 0x2a;
        image.data[at + 2] = 0x1c;
        image.data[at + 3] = solid;
      }
    }
    context.putImageData(image, 0, 0);
    return canvas2d.toDataURL('image/png');
  }

  // ---- Scenery arrives one model at a time, so the farm shows without waiting for all of them.
  const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  // Without scenery the farm is just its plots: enough to play, and quick to build on a
  // machine that has no GPU. The full scene is covered by the scene test and the screenshots.
  const scenery = opts.lite ? [] : SCENERY;
  let disposed = false;
  (async () => {
    for (const item of scenery) {
      await nextFrame();
      if (disposed) return;
      try {
        await addModel(item.id, {
          position: { x: item.x, y: 0, z: item.z },
          rotationY: item.rotY,
          fit: item.fit,
        });
      } catch (error) {
        console.warn(`Scenery model ${item.id} could not be placed`, error);
      }
    }
    if (opts.lite) return;
    try {
      const textures = await core.appleTree.loadTextures();
      if (disposed) return;
      const tree = core.appleTree.build(textures);
      tree.position.set(-2.6, 0, -7.8);
      root.add(tree);
      const records = tree.userData.viewerRecords as AnimationRecords | undefined;
      flatten(tree, spinningObjects(records));
      if (records) animated.push(records);
    } catch (error) {
      console.warn('The apple tree could not be placed', error);
    }
  })();

  function onResize(): void {
    core.resize();
  }
  window.addEventListener('resize', onResize);

  return {
    core,
    addModel,
    registerPickable,
    unregisterPickable,
    pickableBox: (targetId) => pickables.get(targetId) ?? null,
    setHighlight,
    highlight: () => highlighted,
    setTimeOfDay,
    focusOn(target, immediate = false) {
      orbit.setGoal({
        target: [target.position.x, target.position.y, target.position.z],
        radius: clamp(target.radius * 2.8, CAMERA.minRadius, CAMERA.maxRadius),
        phi: 0.9,
      });
      if (immediate) {
        clampGoals();
        orbit.snap();
      }
    },
    panTo(position) {
      orbit.goalTarget.x = position.x;
      orbit.goalTarget.z = position.z;
    },
    cameraYaw: () => orbit.theta,
    activateTarget(targetId) {
      const box = pickables.get(targetId);
      if (!box) return;
      setHighlight(targetId);
      const center = pickBoxes.get(targetId)?.getCenter(new THREE.Vector3());
      const screen = center ? project(center) : null;
      tap.value = {
        targetId,
        screenX: screen?.x ?? window.innerWidth / 2,
        screenY: screen?.y ?? window.innerHeight / 2,
        ground: { x: box.position.x, y: FARM.groundY, z: box.position.z },
      };
    },
    resetCamera: () => resetCamera(false),
    lookFrom(target, radius) {
      orbit.setGoal({ target: [target.x, target.y, target.z], radius, theta: 0, phi: 1 });
      clampGoals();
      orbit.snap();
    },
    screenshot,
    silhouette,
    tap,
    pointerGround,
    trackGround(on) {
      tracking = on;
      if (!on) pointerGround.value = null;
    },
    screenPositionOf(targetId) {
      const top = topOf(targetId);
      return top ? project(top) : null;
    },
    screenCenterOf(targetId) {
      const box = pickBoxes.get(targetId);
      return box ? project(box.getCenter(new THREE.Vector3())) : null;
    },
    targets: () => [...pickables.keys()],
    setUiHidden(hidden) {
      document.body.classList.toggle('la-hide-ui', hidden);
    },
    stats,
    update,
    dispose() {
      disposed = true;
      window.removeEventListener('resize', onResize);
      for (const entry of [...entries]) entry.handle.remove();
      core.dispose();
    },
  };
}

/** A flat, lightly speckled meadow that reaches the fog. */
function makeMeadow(THREE: Three, HP: Hp): Group {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  const group = new THREE.Group();
  if (!context) return group;
  context.fillStyle = '#557a3a';
  context.fillRect(0, 0, 256, 256);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) {
    const x = random() * 256;
    const y = random() * 256;
    const shade = random();
    context.fillStyle =
      shade < 0.08
        ? 'rgba(112, 90, 58, 0.4)'
        : `rgba(${Math.floor(62 + shade * 46)}, ${Math.floor(122 + shade * 44)}, ${Math.floor(
            50 + shade * 28,
          )}, 0.38)`;
    context.beginPath();
    context.ellipse(
      x,
      y,
      1 + random() * 3,
      0.6 + random() * 1.6,
      random() * Math.PI,
      0,
      Math.PI * 2,
    );
    context.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(48, 48);
  texture.colorSpace = THREE.SRGBColorSpace;
  const geometry = new HP.Orig.PlaneGeometry(220, 220, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  const meadow = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.96 }),
  );
  meadow.position.y = FARM.groundY;
  group.add(meadow);
  return group;
}
