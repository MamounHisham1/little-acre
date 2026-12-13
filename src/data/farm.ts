/**
 * Where things stand on the farm, in metres. The world reads the same table, so the
 * picture and the simulation never disagree (CONTRACTS.md section 9).
 */
export const FARM = {
  minX: -14,
  maxX: 14,
  minZ: -10,
  maxZ: 10,
  groundY: 0.16,
  gridStep: 0.5,
  plotSize: 2.4,
} as const;

export const PLOT_GRID = { columns: 5, rows: 2, pitch: 2.9 } as const;

export const PLOT_POSITIONS: ReadonlyArray<{ x: number; z: number }> = Array.from(
  { length: PLOT_GRID.columns * PLOT_GRID.rows },
  (_, index) => {
    const col = index % PLOT_GRID.columns;
    const row = Math.floor(index / PLOT_GRID.columns);
    return {
      x: (col - (PLOT_GRID.columns - 1) / 2) * PLOT_GRID.pitch,
      z: (row - (PLOT_GRID.rows - 1) / 2) * PLOT_GRID.pitch,
    };
  },
);

export function plotPosition(index: number): { x: number; z: number } {
  return PLOT_POSITIONS[index] ?? { x: 0, z: 0 };
}

/** Fixed homes. A second building of a kind stands three metres further along z. */
export const HOMES: Record<string, { x: number; z: number }> = {
  farmhouse: { x: -10, z: -6 },
  coop: { x: 8.5, z: -5.5 },
  pasture: { x: -10, z: 5.5 },
  windmill: { x: 13, z: -7.5 },
};

export function producerHome(kind: string, index: number): { x: number; z: number } {
  const home = HOMES[kind] ?? { x: 0, z: 8 };
  return { x: home.x + (index % 2) * 3.2, z: home.z + Math.floor(index / 2) * 3.2 };
}

export function snap(value: number): number {
  return Math.round(value / FARM.gridStep) * FARM.gridStep;
}

export function clampToFarm(position: { x: number; z: number }): { x: number; z: number } {
  return {
    x: Math.min(FARM.maxX, Math.max(FARM.minX, snap(position.x))),
    z: Math.min(FARM.maxZ, Math.max(FARM.minZ, snap(position.z))),
  };
}
