/**
 * SpeciesService (CONTRACTS.md section 6): builds each species once per quality
 * tier via the classic-script registries, then hands out clones whose animation
 * records are rebound to the clone. Covers all 15 registries from the model library.
 */
import type { Group, Object3D } from 'three';
import type { HPRegistryEntry } from './globals.d';
import { CONTRACT_CATEGORY, speciesOrder, type ViewerCategory } from './species-registry';
import type { CameraPreset, Category, ModelInstance, SpeciesService } from './types';

interface BuiltTemplate {
  group: Group;
  windClusters: unknown[];
  windFruits: unknown[];
  idleParts: unknown[];
}

interface ResolvedSpecies {
  id: string;
  name: string;
  hpCat: string;
  category: Category;
  entry?: HPRegistryEntry;
}

const REGISTRY_SOURCES: ReadonlyArray<{
  hpCat: string;
  category: Category;
  get: () => Record<string, HPRegistryEntry> | undefined;
}> = [
  { hpCat: 'trees', category: 'fruit', get: () => window.FRUIT_SPECIES },
  { hpCat: 'veggies', category: 'veggie', get: () => window.VEGGIE_SPECIES },
  { hpCat: 'crops', category: 'crop', get: () => window.CROP_SPECIES },
  { hpCat: 'animals', category: 'animal', get: () => window.ANIMAL_SPECIES },
  { hpCat: 'characters', category: 'character', get: () => window.CHARACTER_SPECIES },
  { hpCat: 'places', category: 'place', get: () => window.PLACE_SPECIES },
  { hpCat: 'machinery', category: 'machinery', get: () => window.MACHINERY_SPECIES },
  { hpCat: 'elements', category: 'element', get: () => window.ELEMENT_SPECIES },
  { hpCat: 'production', category: 'production', get: () => window.PRODUCTION_SPECIES },
  { hpCat: 'infra', category: 'infra', get: () => window.INFRA_SPECIES },
  { hpCat: 'market', category: 'market', get: () => window.MARKET_SPECIES },
  { hpCat: 'decor', category: 'decor', get: () => window.DECOR_SPECIES },
  { hpCat: 'fishing', category: 'fishing', get: () => window.FISHING_SPECIES },
  { hpCat: 'furniture', category: 'furniture', get: () => window.FURNITURE_SPECIES },
  { hpCat: 'nature', category: 'nature', get: () => window.NATURE_SPECIES },
];

let instanceCounter = 0;

export function createSpeciesService(): SpeciesService & { clearTemplates(): void } {
  /** Cache key: `${tier}:${id}` — one template per species per quality tier. */
  const templates = new Map<string, BuiltTemplate>();

  function registryForCat(cat: ViewerCategory): Record<string, HPRegistryEntry> | undefined {
    switch (cat) {
      case 'trees':
        return window.FRUIT_SPECIES;
      case 'veggies':
        return window.VEGGIE_SPECIES;
      case 'animals':
        return window.ANIMAL_SPECIES;
      case 'characters':
        return window.CHARACTER_SPECIES;
      case 'places':
        return window.PLACE_SPECIES;
      case 'elements':
        return window.ELEMENT_SPECIES;
      case 'decor':
        return window.DECOR_SPECIES;
    }
  }

  function resolve(id: string): ResolvedSpecies | undefined {
    const meta = speciesOrder.find((s) => s.id === id);
    if (meta) {
      return {
        id: meta.id,
        name: meta.name,
        hpCat: meta.cat,
        category: CONTRACT_CATEGORY[meta.cat],
        entry: registryForCat(meta.cat)?.[meta.id],
      };
    }
    for (const source of REGISTRY_SOURCES) {
      const entry = source.get()?.[id];
      if (entry) {
        return {
          id,
          name: entry.name ?? id,
          hpCat: source.hpCat,
          category: source.category,
          entry,
        };
      }
    }
    return undefined;
  }

  function buildTemplate(resolved: ResolvedSpecies): BuiltTemplate {
    const entry = resolved.entry;
    if (!entry) throw new Error(`species ${resolved.id} is not in the ${resolved.hpCat} registry`);
    const built = window.HP.withContext(resolved.hpCat, () => entry.build());
    window.HP.enhanceAssetGroup(built.group, { category: resolved.hpCat });
    return {
      group: built.group,
      windClusters: built.windClusters ?? [],
      windFruits: built.windFruits ?? [],
      idleParts: built.idleParts ?? [],
    };
  }

  function ensureTemplate(resolved: ResolvedSpecies): BuiltTemplate {
    const key = `${window.HP.CONFIG.tier}:${resolved.id}`;
    const cached = templates.get(key);
    if (cached) return cached;
    const built = buildTemplate(resolved);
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
      if (!record || typeof record !== 'object') return record;
      const rec = record as { group?: unknown; mesh?: unknown } & Record<string, unknown>;
      const mappedGroup =
        rec.group && typeof rec.group === 'object' ? mapping.get(rec.group as Object3D) : undefined;
      const mappedMesh =
        rec.mesh && typeof rec.mesh === 'object' ? mapping.get(rec.mesh as Object3D) : undefined;
      if (!mappedGroup && !mappedMesh) return record;
      return {
        ...rec,
        ...(mappedGroup ? { group: mappedGroup } : {}),
        ...(mappedMesh ? { mesh: mappedMesh } : {}),
      };
    });
  }

  function cloneFromTemplate(id: string, template: BuiltTemplate): ModelInstance {
    const clone = template.group.clone(true);
    const mapping = buildNodeMapping(template.group, clone);
    instanceCounter += 1;
    const instance: ModelInstance = {
      id: `instance-${instanceCounter}`,
      speciesId: id,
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
      const seen = new Set(speciesOrder.map((s) => s.id));
      const all = [...seen];
      for (const source of REGISTRY_SOURCES) {
        const reg = source.get();
        if (!reg) continue;
        for (const id of Object.keys(reg)) {
          if (!seen.has(id)) {
            seen.add(id);
            all.push(id);
          }
        }
      }
      return all;
    },

    categoryOf(id: string): Category {
      const resolved = resolve(id);
      if (!resolved) throw new Error(`unknown species id: ${id}`);
      return resolved.category;
    },

    displayName(id: string): string {
      return resolve(id)?.name ?? id;
    },

    cameraPreset(id: string): CameraPreset | undefined {
      if (id === 'apple') return { theta: 0.16, phi: 1.44, radius: 9.7, target: [0.35, 2.75, 0] };
      const entry = resolve(id)?.entry;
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
      const resolved = resolve(id);
      if (!resolved) throw new Error(`unknown species id: ${id}`);
      const template = ensureTemplate(resolved);
      return cloneFromTemplate(resolved.id, template);
    },

    async preload(ids: string[]): Promise<void> {
      for (const id of ids) {
        const resolved = resolve(id);
        if (resolved) ensureTemplate(resolved);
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
