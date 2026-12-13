/**
 * SpeciesService (CONTRACTS.md section 6): builds each species once per quality
 * tier via the classic-script registries, then hands out clones whose animation
 * records are rebound to the clone. Strict-clean TypeScript on purpose; the
 * untyped library surface it touches is declared in globals.d.ts.
 */
import type { Group, Object3D } from 'three';
import type { HPRegistryEntry } from './globals.d';
import {
  CONTRACT_CATEGORY,
  speciesOrder,
  type SpeciesMeta,
  type ViewerCategory,
} from './species-registry';
import type { CameraPreset, Category, ModelInstance, SpeciesService } from './types';

interface BuiltTemplate {
  group: Group;
  windClusters: unknown[];
  windFruits: unknown[];
  idleParts: unknown[];
}

let instanceCounter = 0;

export function createSpeciesService(): SpeciesService & { clearTemplates(): void } {
  /** Cache key: `${tier}:${id}` — one template per species per quality tier. */
  const templates = new Map<string, BuiltTemplate>();

  function metaOf(id: string): SpeciesMeta | undefined {
    return speciesOrder.find((s) => s.id === id);
  }

  function registryFor(cat: ViewerCategory): Record<string, HPRegistryEntry> {
    switch (cat) {
      case 'trees':
        return window.FRUIT_SPECIES;
      case 'veggies':
        return window.VEGGIE_SPECIES;
      case 'animals':
        return window.ANIMAL_SPECIES;
      case 'places':
        return window.PLACE_SPECIES;
      case 'elements':
        return window.ELEMENT_SPECIES;
      case 'decor':
        return window.DECOR_SPECIES;
    }
  }

  function buildTemplate(meta: SpeciesMeta): BuiltTemplate {
    const registry = registryFor(meta.cat);
    const entry = registry[meta.id];
    if (!entry) throw new Error(`species ${meta.id} is not in the ${meta.cat} registry`);
    // Exactly what the viewer has always done: build inside the engine's category
    // context, then enhance the group for that category.
    const built = window.HP.withContext(meta.cat, () => entry.build());
    window.HP.enhanceAssetGroup(built.group, { category: meta.cat });
    return {
      group: built.group,
      windClusters: built.windClusters ?? [],
      windFruits: built.windFruits ?? [],
      idleParts: built.idleParts ?? [],
    };
  }

  function ensureTemplate(meta: SpeciesMeta): BuiltTemplate {
    const key = `${window.HP.CONFIG.tier}:${meta.id}`;
    const cached = templates.get(key);
    if (cached) return cached;
    const built = buildTemplate(meta);
    templates.set(key, built);
    return built;
  }

  /** Disposes the geometries of a template tree unless the engine marked them shared. */
  function disposeGroupGeometries(root: Object3D): void {
    root.traverse((obj) => {
      const withGeo = obj as Object3D & {
        geometry?: { dispose(): void; userData?: Record<string, unknown> };
      };
      if (withGeo.geometry && !withGeo.geometry.userData?.hpShared) withGeo.geometry.dispose();
    });
  }

  function clearTemplates(): void {
    for (const tpl of templates.values()) disposeGroupGeometries(tpl.group);
    templates.clear();
  }

  /** Maps every original node to its clone by parallel traversal (clone(true) keeps order). */
  function buildNodeMapping(template: Group, clone: Group): Map<Object3D, Object3D> {
    const mapping = new Map<Object3D, Object3D>();
    const walk = (a: Object3D, b: Object3D): void => {
      mapping.set(a, b);
      for (let i = 0; i < a.children.length; i++) {
        const childB = b.children[i];
        if (childB) walk(a.children[i]!, childB);
      }
    };
    walk(template, clone);
    return mapping;
  }

  function rebindRecords(records: unknown[], mapping: Map<Object3D, Object3D>): unknown[] {
    return records.map((record) => {
      if (record && typeof record === 'object' && 'group' in record) {
        const rec = record as { group?: unknown } & Record<string, unknown>;
        const g = rec.group;
        if (g && typeof g === 'object') {
          const mapped = mapping.get(g as Object3D);
          if (mapped) return { ...rec, group: mapped };
        }
      }
      return record;
    });
  }

  function cloneFromTemplate(meta: SpeciesMeta, template: BuiltTemplate): ModelInstance {
    const clone = template.group.clone(true);
    const mapping = buildNodeMapping(template.group, clone);
    instanceCounter += 1;
    const instance: ModelInstance = {
      id: `instance-${instanceCounter}`,
      speciesId: meta.id,
      group: clone,
      windClusters: rebindRecords(template.windClusters, mapping),
      windFruits: rebindRecords(template.windFruits, mapping),
      idleParts: rebindRecords(template.idleParts, mapping),
      dispose() {
        // Only detaches the clone; geometries and materials are shared with the cache.
        clone.removeFromParent();
      },
    };
    return instance;
  }

  const service: SpeciesService & { clearTemplates(): void } = {
    ids(): string[] {
      return speciesOrder.map((s) => s.id);
    },

    categoryOf(id: string): Category {
      const meta = metaOf(id);
      if (!meta) throw new Error(`unknown species id: ${id}`);
      return CONTRACT_CATEGORY[meta.cat];
    },

    displayName(id: string): string {
      const meta = metaOf(id);
      return meta ? meta.name : id;
    },

    cameraPreset(id: string): CameraPreset | undefined {
      const meta = metaOf(id);
      if (!meta) return undefined;
      if (id === 'apple') return { theta: 0.16, phi: 1.44, radius: 9.7, target: [0.35, 2.75, 0] };
      const entry = registryFor(meta.cat)[meta.id];
      if (!entry) return undefined;
      const cam = entry.camera;
      return {
        theta: cam.theta,
        phi: cam.phi,
        radius: cam.radius,
        target: [cam.target[0]!, cam.target[1]!, cam.target[2]!],
      };
    },

    async instantiate(id: string): Promise<ModelInstance> {
      const meta = metaOf(id);
      if (!meta) throw new Error(`unknown species id: ${id}`);
      const template = ensureTemplate(meta);
      return cloneFromTemplate(meta, template);
    },

    async preload(ids: string[]): Promise<void> {
      for (const id of ids) {
        const meta = metaOf(id);
        if (meta) ensureTemplate(meta);
      }
    },

    stats(instance: ModelInstance): { triangles: number; meshes: number } {
      const st = window.HP.measureGroupStats(instance.group);
      return { triangles: st.tris, meshes: st.meshes };
    },

    clearTemplates,
  };

  return service;
}

export function disposeViewerGroup(root: Object3D): void {
  root.traverse((obj) => {
    const withGeo = obj as Object3D & {
      geometry?: { dispose(): void; userData?: Record<string, unknown> };
    };
    if (withGeo.geometry && !withGeo.geometry.userData?.hpShared) withGeo.geometry.dispose();
  });
}
