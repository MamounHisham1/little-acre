/**
 * Ambient declarations for the classic-script model library (CONTRACTS.md section 5).
 * The library is loaded before any module code runs and exposes these globals on
 * `window`. Types come from @types/three 0.180.x; the vendored runtime is three r0.180.0.
 */
import type { Group, Object3D } from 'three';

export interface HPRegistryEntry {
  name?: string;
  latin?: string;
  color?: string;
  sub?: string;
  camera: { theta: number; phi: number; radius: number; target: number[] };
  build(): {
    group: Group;
    windClusters: unknown[];
    windFruits: unknown[];
    idleParts?: unknown[];
  };
}

export interface HPMeasuredStats {
  tris: number;
  verts: number;
  meshes: number;
}

declare global {
  interface Window {
    THREE: typeof import('three');
    HP: {
      CONFIG: { tier: string; enabled: boolean; context: string | null; rawDepth: number } & Record<
        string,
        unknown
      >;
      raw<T>(fn: () => T): T;
      withContext<T>(ctx: string, fn: () => T): T;
      enhanceAssetGroup(group: Object3D, opts: { category: string }): unknown;
      measureGroupStats(group: Object3D): HPMeasuredStats;
    } & Record<string, unknown>;
    FRUIT_SPECIES: Record<string, HPRegistryEntry>;
    VEGGIE_SPECIES: Record<string, HPRegistryEntry>;
    CROP_SPECIES?: Record<string, HPRegistryEntry>;
    ANIMAL_SPECIES: Record<string, HPRegistryEntry>;
    CHARACTER_SPECIES?: Record<string, HPRegistryEntry>;
    PLACE_SPECIES: Record<string, HPRegistryEntry>;
    MACHINERY_SPECIES?: Record<string, HPRegistryEntry>;
    ELEMENT_SPECIES: Record<string, HPRegistryEntry>;
    PRODUCTION_SPECIES?: Record<string, HPRegistryEntry>;
    INFRA_SPECIES?: Record<string, HPRegistryEntry>;
    MARKET_SPECIES?: Record<string, HPRegistryEntry>;
    DECOR_SPECIES: Record<string, HPRegistryEntry>;
    FISHING_SPECIES?: Record<string, HPRegistryEntry>;
    FURNITURE_SPECIES?: Record<string, HPRegistryEntry>;
    NATURE_SPECIES?: Record<string, HPRegistryEntry>;
    __TREE_APP__?: {
      selectSpecies(id: string, snapImmediate?: boolean): Promise<void>;
      orbit: Record<string, unknown>;
      camPresets: Record<string, { theta: number; phi: number; radius: number; target: number[] }>;
      speciesOrder: {
        id: string;
        name: string;
        latin: string;
        color: string;
        sub?: string;
        cat: string;
      }[];
      renderer?: {
        info: { render: { frame: number; calls: number; triangles: number } };
        shadowMap: { needsUpdate: boolean };
        [key: string]: unknown;
      };
      [key: string]: unknown;
    };
    __TREE_READY__?: boolean;
  }
}

export type { Group, Object3D };
