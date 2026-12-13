/**
 * Public API of the viewer core (CONTRACTS.md section 6). Later slices import from
 * `src/viewer` — never from its internal modules.
 */
export { createViewerCore } from './viewer-core';
export type {
  AnimationRecords,
  AppleTreeApi,
  CameraPreset,
  Category,
  CreateViewerCoreOptions,
  LightingRig,
  ModelInstance,
  OrbitRig,
  QualityTier,
  SpeciesService,
  ViewerCore,
} from './types';
