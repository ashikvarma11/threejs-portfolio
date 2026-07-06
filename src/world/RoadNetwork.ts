import * as THREE from 'three';
import { loadGltf } from '../core/AssetLoader.ts';

// Kenney's road GLBs are modeled at 1×1 world units per tile. Scaling both the
// mesh and its grid spacing by the same factor widens the whole road network
// (and everything derived from it — collision bounds, building spacing)
// without gaps, since it's a uniform re-scale of the same tile grid.
const TILE_SIZE = 4.8;

// Streets are spaced tighter inside the downtown core (see isInCore) and
// wider in the surrounding suburb, so the city reads as a dense center
// fading out to a looser residential grid.
const CORE_SPACING = 3;
const SUBURB_SPACING = 6;

// The river is a fixed-width band of tile columns, placed in the suburb band
// so it doesn't cut through the downtown core.
const RIVER_WIDTH = 2;

export type TileKind = 'straight' | 'bend' | 'crossroad' | 'crossing' | 'bridge';

export interface TileSpec {
  kind: TileKind;
  x: number;
  z: number;
  rotationY: number;
}

const MODEL_URLS: Record<TileKind, string> = {
  // road-side.glb / road-bend-sidewalk.glb are the same footprint as the
  // plain straight/bend tiles but with a curbed sidewalk baked into the same
  // 1×1 tile, so lots border a real sidewalk instead of bare road edge.
  straight: '/models/road/road-side.glb',
  bend: '/models/road/road-bend-sidewalk.glb',
  crossroad: '/models/road/road-crossroad.glb',
  crossing: '/models/road/road-crossing.glb',
  bridge: '/models/road/road-bridge.glb',
};

const BRIDGE_PILLAR_URL = '/models/road/bridge-pillar.glb';
const BRIDGE_PILLAR_DROP = -0.9;

/** The downtown core is the middle third of the map in both axes. */
export function isInCore(x: number, z: number, width: number, height: number): boolean {
  const coreXMin = Math.floor(width / 3);
  const coreXMax = Math.floor((width * 2) / 3);
  const coreZMin = Math.floor(height / 3);
  const coreZMax = Math.floor((height * 2) / 3);
  return x >= coreXMin && x <= coreXMax && z >= coreZMin && z <= coreZMax;
}

/** Interior street positions along one axis: tighter spacing inside the core, wider in the suburb. */
function buildStreetPositions(length: number, coreMin: number, coreMax: number): number[] {
  const positions: number[] = [];
  let x = SUBURB_SPACING;
  while (x < length - 1) {
    positions.push(x);
    const inCore = x >= coreMin && x <= coreMax;
    x += inCore ? CORE_SPACING : SUBURB_SPACING;
  }
  return positions;
}

/**
 * A rectangular road loop plus a full interior grid of cross-streets (denser
 * through the downtown core), a river band, and bridges where streets cross
 * it, so the town reads as a real city rather than one big empty-centered ring.
 */
export function buildLoopLayout(
  width: number,
  height: number,
  riverMinX: number,
  riverMaxX: number,
): TileSpec[] {
  const tiles: TileSpec[] = [];
  const placed = new Map<string, TileSpec>();

  const place = (kind: TileKind, x: number, z: number, rotationY: number): void => {
    const key = `${x},${z}`;
    if (placed.has(key)) return;
    const spec: TileSpec = { kind, x, z, rotationY };
    placed.set(key, spec);
    tiles.push(spec);
  };

  const coreXMin = Math.floor(width / 3);
  const coreXMax = Math.floor((width * 2) / 3);
  const coreZMin = Math.floor(height / 3);
  const coreZMax = Math.floor((height * 2) / 3);

  // Interior cross-streets, denser through the core. Positions inside the
  // river band are excluded so no street runs parallel to (and inside) the
  // water — only the streets that cross it perpendicular get a bridge tile.
  const crossXs = buildStreetPositions(width, coreXMin, coreXMax).filter(
    (x) => x < riverMinX - 1 || x > riverMaxX + 1,
  );
  const crossZs = buildStreetPositions(height, coreZMin, coreZMax);

  for (const cx of crossXs) {
    for (let z = 1; z < height - 1; z++) {
      if (crossZs.includes(z)) continue;
      place('straight', cx, z, Math.PI / 2);
    }
  }
  for (const cz of crossZs) {
    for (let x = 1; x < width - 1; x++) {
      if (crossXs.includes(x)) continue;
      place('straight', x, cz, 0);
    }
  }
  for (const cx of crossXs) {
    for (const cz of crossZs) {
      place('crossroad', cx, cz, 0);
    }
  }

  // Outer loop. Skip columns/rows where an interior cross-street meets the
  // loop — those cells get a crossroad tile (placed below) instead of a
  // plain straight, so the T-junction actually connects visually.
  for (let x = 1; x < width - 1; x++) {
    if (crossXs.includes(x)) continue;
    place('straight', x, 0, 0);
    place('straight', x, height - 1, 0);
  }
  for (let z = 1; z < height - 1; z++) {
    place('straight', 0, z, Math.PI / 2);
    place('straight', width - 1, z, Math.PI / 2);
  }
  for (const cx of crossXs) {
    place('crossroad', cx, 0, 0);
    place('crossroad', cx, height - 1, 0);
  }

  place('bend', 0, 0, Math.PI / 2);
  place('bend', width - 1, 0, Math.PI);
  place('bend', width - 1, height - 1, -Math.PI / 2);
  place('bend', 0, height - 1, 0);

  // Any straight tile running east-west through the river band is the
  // river's bridge crossing — swap its mesh, keep its position/rotation.
  for (const tile of tiles) {
    if (tile.kind === 'straight' && tile.x >= riverMinX && tile.x <= riverMaxX) {
      tile.kind = 'bridge';
    }
  }

  // Real crosswalks are painted on the approach lanes leading into a
  // junction, not inside the junction square itself: convert the straight
  // tile immediately adjacent to each crossroad into a marked crossing.
  const NEIGHBORS: Array<{ dx: number; dz: number }> = [
    { dx: 1, dz: 0 },
    { dx: -1, dz: 0 },
    { dx: 0, dz: 1 },
    { dx: 0, dz: -1 },
  ];
  for (const tile of tiles) {
    if (tile.kind !== 'crossroad') continue;
    for (const { dx, dz } of NEIGHBORS) {
      const neighbor = placed.get(`${tile.x + dx},${tile.z + dz}`);
      if (neighbor && neighbor.kind === 'straight') neighbor.kind = 'crossing';
    }
  }

  return tiles;
}

export class RoadNetwork {
  readonly group = new THREE.Group();
  readonly tileSize = TILE_SIZE;
  readonly riverMinX: number;
  readonly riverMaxX: number;
  private readonly occupied = new Set<string>();
  private readonly tiles: TileSpec[];

  constructor(tiles: TileSpec[], riverMinX: number, riverMaxX: number) {
    this.tiles = tiles;
    this.riverMinX = riverMinX;
    this.riverMaxX = riverMaxX;
    for (const tile of tiles) {
      this.occupied.add(`${tile.x},${tile.z}`);
    }
  }

  async load(): Promise<void> {
    const kinds: TileKind[] = ['straight', 'bend', 'crossroad', 'crossing', 'bridge'];
    const [gltfs, pillarGltf] = await Promise.all([
      Promise.all(kinds.map((kind) => loadGltf(MODEL_URLS[kind]))),
      loadGltf(BRIDGE_PILLAR_URL),
    ]);
    const gltfByKind = Object.fromEntries(
      kinds.map((kind, i) => [kind, gltfs[i].scene]),
    ) as unknown as Record<TileKind, THREE.Object3D>;

    for (const tile of this.tiles) {
      const mesh = gltfByKind[tile.kind].clone(true);
      mesh.position.set(tile.x * TILE_SIZE, 0, tile.z * TILE_SIZE);
      mesh.scale.setScalar(TILE_SIZE);
      mesh.rotation.y = tile.rotationY;
      mesh.traverse((child) => {
        if (child instanceof THREE.Mesh) child.castShadow = child.receiveShadow = true;
      });
      this.group.add(mesh);

      if (tile.kind === 'bridge') {
        const pillar = pillarGltf.scene.clone(true);
        pillar.position.set(tile.x * TILE_SIZE, BRIDGE_PILLAR_DROP, tile.z * TILE_SIZE);
        pillar.scale.setScalar(TILE_SIZE);
        pillar.traverse((child) => {
          if (child instanceof THREE.Mesh) child.castShadow = child.receiveShadow = true;
        });
        this.group.add(pillar);
      }
    }
  }

  isRoad(x: number, z: number): boolean {
    return this.occupied.has(`${Math.round(x)},${Math.round(z)}`);
  }

  /** Tile-grid coordinates (and crossing status) of every placed road tile — used to build the sidewalk walk graph. */
  getTileCoords(): Array<{ x: number; z: number; isCrossing: boolean }> {
    return this.tiles.map((tile) => ({ x: tile.x, z: tile.z, isCrossing: tile.kind === 'crossing' }));
  }

  /** Full tile specs (kind + rotation) — used by Town to place streetlights on the correct, sidewalk-bearing side of each tile. */
  getTileSpecs(): readonly TileSpec[] {
    return this.tiles;
  }

  /** True for any tile in the river's column band that isn't a bridge crossing. */
  isWater(x: number, z: number): boolean {
    const rx = Math.round(x);
    if (rx < this.riverMinX || rx > this.riverMaxX) return false;
    return !this.isRoad(rx, Math.round(z));
  }
}

export const RIVER_WIDTH_TILES = RIVER_WIDTH;
