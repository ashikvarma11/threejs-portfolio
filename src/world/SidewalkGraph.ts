import type { RoadNetwork } from './RoadNetwork.ts';

export interface SidewalkNode {
  x: number;
  z: number;
  /** True only for road-crossing (zebra) tiles — the sole place a pedestrian may switch which side of the road it hugs. */
  isCrossing: boolean;
  neighbors: SidewalkNode[];
}

const NEIGHBOR_DELTAS = [
  { dx: 1, dz: 0 },
  { dx: -1, dz: 0 },
  { dx: 0, dz: 1 },
  { dx: 0, dz: -1 },
];

/**
 * One node per road tile, edges between orthogonally adjacent road tiles —
 * lets a pedestrian wander the whole street network (straights, bends,
 * crossroads) rather than a single fixed run. Each node also records whether
 * it's a marked crossing tile, since pedestrians must only step off their
 * side of the sidewalk and onto the road at a crossing (see SidewalkPedestrian).
 */
export function buildSidewalkGraph(road: RoadNetwork): SidewalkNode[] {
  const nodeByKey = new Map<string, SidewalkNode>();
  for (const { x, z, isCrossing } of road.getTileCoords()) {
    nodeByKey.set(`${x},${z}`, { x, z, isCrossing, neighbors: [] });
  }
  for (const node of nodeByKey.values()) {
    for (const { dx, dz } of NEIGHBOR_DELTAS) {
      const neighbor = nodeByKey.get(`${node.x + dx},${node.z + dz}`);
      if (neighbor) node.neighbors.push(neighbor);
    }
  }
  return [...nodeByKey.values()];
}
