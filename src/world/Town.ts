import * as THREE from 'three';
import { loadGltf } from '../core/AssetLoader.ts';
import { InstancedGltf } from '../core/InstancedGltf.ts';
import { isInCore, type RoadNetwork, type TileSpec } from './RoadNetwork.ts';

// Flat, dark-roofed variants from the suburban pack read as small commercial
// blocks rather than houses — used for the downtown core, scaled taller.
// Everything else keeps the green-roof house look for the suburb ring.
const CORE_BUILDING_URLS = ['/models/buildings/building-type-o.glb', '/models/buildings/building-type-p.glb'];
const CORE_BUILDING_HEIGHT_SCALE = 1.6;

const SUBURB_BUILDING_URLS = [
  'a',
  'b',
  'c',
  'd',
  'e',
  'f',
  'g',
  'h',
  'i',
  'j',
  'k',
  'l',
  'm',
  'n',
  'q',
  'r',
  's',
  't',
  'u',
].map((letter) => `/models/buildings/building-type-${letter}.glb`);

const TREE_URLS = ['/models/props/tree-large.glb', '/models/props/tree-small.glb'];
const TREE_SCALE = 2.2;
// Varied foliage tints applied on top of the base texture so trees don't all
// read as one flat shade of green.
const TREE_TINTS = [0x6fae4a, 0x4f9a3f, 0x3f8f5a, 0x8ab04a, 0x5a9d6a];

const LIGHT_URL = '/models/roadprops/light-square.glb';

// Extra clutter scattered across tiles beyond the near-road tree ring (both
// interior gaps and the ground plane's far padding skirt) so the whole
// canvas reads as landscaped rather than flat green out to the horizon.
const PLANTER_URL = '/models/props/planter.glb';
const PATH_URLS = ['/models/props/path-stones-short.glb', '/models/props/path-stones-messy.glb'];
const FILLER_SCALE = 2.2;
// Fraction of eligible filler tiles that get a prop at all, and the relative
// share among tree/planter/path once a tile is chosen — trees dominate since
// they read fine at a distance, planters/paths add close-up variety.
const FILLER_DENSITY = 0.35;
const FILLER_TREE_SHARE = 0.7;
const FILLER_PLANTER_SHARE = 0.15;
// How far beyond the road network filler extends, in tiles — reaches well
// into Ground.ts's padding skirt so the far horizon isn't bare grass.
const FILLER_RADIUS = 18;

const PARKED_VEHICLE_URLS = ['/models/vehicles/van.glb', '/models/vehicles/taxi.glb', '/models/vehicles/suv.glb', '/models/vehicles/truck.glb'];
const PARKED_VEHICLE_SCALE = 0.5;
// World-unit inset from the lot tile's road-facing edge so parked vehicles
// sit just off the curb rather than straddling the road/lot boundary.
const PARKED_VEHICLE_INSET = 0.6;

const FENCE_URL = '/models/props/fence-1x2.glb';
// fence-1x2.glb's native width (0.875 units) doesn't span a full 2.4-unit
// tile, so multiple copies are tiled edge-to-edge across the lawn's
// road-facing side rather than stretching a single piece non-uniformly.
const FENCE_SEGMENT_WIDTH = 0.875;
// This Kenney kit reads as roughly 1 world unit ≈ 10 real-world feet (a
// single-story house model is ~1 unit tall). A 5ft max fence setback from
// the house footprint is therefore ~0.5 units — also conveniently equal to
// CarController's ROAD_MARGIN, so a fence at this padding can never be the
// thing separating "on the house's tile" from "on the road."
const FENCE_MAX_PADDING = 0.5;

/** Deterministic pseudo-random so the layout is stable across reloads. */
function hash(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** The 4 grid directions a tile can face, used to detect which side of a lawn tile borders the road. */
const DIRECTIONS: Array<{ dx: number; dz: number; rotationY: number }> = [
  { dx: 0, dz: -1, rotationY: 0 }, // road to the north (-z): fence faces north
  { dx: 1, dz: 0, rotationY: -Math.PI / 2 }, // road to the east
  { dx: 0, dz: 1, rotationY: Math.PI }, // road to the south
  { dx: -1, dz: 0, rotationY: Math.PI / 2 }, // road to the west
];

export interface Lot {
  houseX: number;
  houseZ: number;
  lawnX: number;
  lawnZ: number;
  /** Direction from lawn tile toward the road it faces. */
  roadDir: { dx: number; dz: number; rotationY: number };
}

export class Town {
  readonly group = new THREE.Group();
  /** Populated once load() resolves — house+lawn lots, e.g. for spawning pedestrians on a subset of them. */
  lots: Lot[] = [];
  /** World-space (x, z) of every placed streetlight — the car should brake against these as solid obstacles. */
  readonly streetlightPositions: THREE.Vector2[] = [];
  private readonly road: RoadNetwork;
  private readonly width: number;
  private readonly height: number;
  /** Tiles claimed by a lot (house or lawn) or a tree, keyed "x,z" — guarantees no two objects share a tile. */
  private readonly claimed = new Set<string>();

  constructor(road: RoadNetwork, width: number, height: number) {
    this.road = road;
    this.width = width;
    this.height = height;
  }

  async load(): Promise<void> {
    const [
      coreBuildingGltfs,
      suburbBuildingGltfs,
      treeGltfs,
      lightGltf,
      fenceGltf,
      planterGltf,
      pathGltfs,
      vehicleGltfs,
    ] = await Promise.all([
      Promise.all(CORE_BUILDING_URLS.map(loadGltf)),
      Promise.all(SUBURB_BUILDING_URLS.map(loadGltf)),
      Promise.all(TREE_URLS.map(loadGltf)),
      loadGltf(LIGHT_URL),
      loadGltf(FENCE_URL),
      loadGltf(PLANTER_URL),
      Promise.all(PATH_URLS.map(loadGltf)),
      Promise.all(PARKED_VEHICLE_URLS.map(loadGltf)),
    ]);

    const margin = 2;
    const lots = this.findLots(margin);
    this.lots = lots;

    for (const lot of lots) {
      this.placeLot(lot, coreBuildingGltfs, suburbBuildingGltfs, fenceGltf.scene);
    }

    // Fill remaining free tiles adjacent to the road network (inside and
    // outside the loop, a few tiles deep) with trees so the town reads as
    // landscaped rather than gapped, without colliding with any lot tile.
    for (let x = -margin; x <= this.width - 1 + margin; x++) {
      for (let z = -margin; z <= this.height - 1 + margin; z++) {
        if (this.road.isRoad(x, z)) continue;
        if (this.road.isWater(x, z)) continue;
        if (this.claimed.has(`${x},${z}`)) continue;
        if (!this.isNearRoad(x, z)) continue;
        this.addTree(treeGltfs, x, z);
        this.claimed.add(`${x},${z}`);
      }
    }

    const tileSpecs = this.road.getTileSpecs();
    this.addStreetlights(lightGltf.scene, tileSpecs);
    this.addParkedVehicles(vehicleGltfs, tileSpecs);
    this.addFiller(treeGltfs, planterGltf, pathGltfs);
    this.verifyNoOverlaps(lots);
  }

  /**
   * Scatters trees/planters/paths across every unclaimed, non-road tile
   * within FILLER_RADIUS of the town (interior gaps beyond the near-road tree
   * ring, plus the ground plane's padding skirt), using InstancedMesh so the
   * added density costs a handful of draw calls rather than one per prop.
   */
  private addFiller(
    treeGltfs: Awaited<ReturnType<typeof loadGltf>>[],
    planterGltf: Awaited<ReturnType<typeof loadGltf>>,
    pathGltfs: Awaited<ReturnType<typeof loadGltf>>[],
  ): void {
    const tileSize = this.road.tileSize;
    const trees = treeGltfs.map((gltf) => new InstancedGltf(gltf, FILLER_SCALE));
    const planter = new InstancedGltf(planterGltf, FILLER_SCALE);
    const paths = pathGltfs.map((gltf) => new InstancedGltf(gltf, FILLER_SCALE));

    for (let x = -FILLER_RADIUS; x <= this.width - 1 + FILLER_RADIUS; x++) {
      for (let z = -FILLER_RADIUS; z <= this.height - 1 + FILLER_RADIUS; z++) {
        if (this.road.isRoad(x, z) || this.road.isWater(x, z)) continue;
        if (this.claimed.has(`${x},${z}`)) continue;

        const densityRoll = hash(x * 13.7, z * 17.3);
        if (densityRoll >= FILLER_DENSITY) continue;
        this.claimed.add(`${x},${z}`);

        const worldX = x * tileSize;
        const worldZ = z * tileSize;
        const rotationY = hash(z * 8.1, x * 6.5) * Math.PI * 2;
        const kindRoll = hash(x * 4.9, z * 11.3);

        if (kindRoll < FILLER_TREE_SHARE) {
          const tree = trees[Math.floor(hash(x * 3.1, z * 7.7) * trees.length) % trees.length];
          tree.addInstance(worldX, worldZ, rotationY);
        } else if (kindRoll < FILLER_TREE_SHARE + FILLER_PLANTER_SHARE) {
          planter.addInstance(worldX, worldZ, rotationY);
        } else {
          const path = paths[Math.floor(hash(x * 2.3, z * 9.9) * paths.length) % paths.length];
          path.addInstance(worldX, worldZ, rotationY);
        }
      }
    }

    for (const tree of trees) if (tree.instanceCount > 0) this.group.add(tree.finalize());
    if (planter.instanceCount > 0) this.group.add(planter.finalize());
    for (const path of paths) if (path.instanceCount > 0) this.group.add(path.finalize());
  }

  /**
   * Places a handful of static, non-interactive parked vehicles directly on
   * the road shoulder (opposite side from the streetlights), oriented
   * lengthwise along the street, for extra street-level richness. Purely
   * decorative — no physics or collision with the drivable car. Uses road
   * tiles themselves (like addStreetlights) rather than adjacent lawn tiles,
   * since lawn tiles are almost always already claimed by a house lot.
   */
  private addParkedVehicles(vehicleGltfs: Awaited<ReturnType<typeof loadGltf>>[], tileSpecs: readonly TileSpec[]): void {
    const tileSize = this.road.tileSize;
    const instanced = vehicleGltfs.map((gltf) => new InstancedGltf(gltf, PARKED_VEHICLE_SCALE));
    const shoulderOffset = tileSize / 2 - PARKED_VEHICLE_INSET;

    for (const tile of tileSpecs) {
      if (tile.kind !== 'straight') continue;

      const roll = hash(tile.x * 6.1, tile.z * 5.3);
      if (roll >= 0.12) continue;

      const localOffset = new THREE.Vector3(0, 0, shoulderOffset / tileSize);
      localOffset.applyAxisAngle(new THREE.Vector3(0, 1, 0), tile.rotationY);

      const worldX = tile.x * tileSize + localOffset.x * tileSize;
      const worldZ = tile.z * tileSize + localOffset.z * tileSize;
      // Oriented lengthwise along the road (perpendicular to the tile's own facing).
      const vehicle = instanced[Math.floor(hash(tile.x * 4.4, tile.z * 8.8) * instanced.length) % instanced.length];
      vehicle.addInstance(worldX, worldZ, tile.rotationY + Math.PI / 2);
    }

    for (const vehicle of instanced) if (vehicle.instanceCount > 0) this.group.add(vehicle.finalize());
  }

  /**
   * Finds house+lawn lots: the lawn tile must be exactly 1 tile from the road
   * with exactly one unambiguous road-adjacent side (corners/multi-sided
   * tiles are skipped), and the house tile is the free tile directly behind
   * the lawn, away from the road. This guarantees every lot's lawn faces its
   * road and no lot needs a tile more than 1-deep from the road network.
   */
  private findLots(margin: number): Lot[] {
    const lots: Lot[] = [];
    for (let x = -margin; x <= this.width - 1 + margin; x++) {
      for (let z = -margin; z <= this.height - 1 + margin; z++) {
        if (this.road.isRoad(x, z) || this.road.isWater(x, z)) continue;

        const roadSides = DIRECTIONS.filter((d) => this.road.isRoad(x + d.dx, z + d.dz));
        if (roadSides.length !== 1) continue;

        const roadDir = roadSides[0];
        const houseX = x - roadDir.dx;
        const houseZ = z - roadDir.dz;
        if (this.road.isRoad(houseX, houseZ) || this.road.isWater(houseX, houseZ)) continue;

        const lawnKey = `${x},${z}`;
        const houseKey = `${houseX},${houseZ}`;
        if (this.claimed.has(lawnKey) || this.claimed.has(houseKey)) continue;
        this.claimed.add(lawnKey);
        this.claimed.add(houseKey);

        lots.push({ houseX, houseZ, lawnX: x, lawnZ: z, roadDir });
      }
    }
    return lots;
  }

  private placeLot(
    lot: Lot,
    coreBuildingGltfs: Awaited<ReturnType<typeof loadGltf>>[],
    suburbBuildingGltfs: Awaited<ReturnType<typeof loadGltf>>[],
    fenceScene: THREE.Object3D,
  ): void {
    const tileSize = this.road.tileSize;
    const inCore = isInCore(lot.houseX, lot.houseZ, this.width, this.height);
    const buildingGltfs = inCore ? coreBuildingGltfs : suburbBuildingGltfs;
    const roll = hash(lot.houseX, lot.houseZ);
    const gltf = buildingGltfs[Math.floor(roll * buildingGltfs.length) % buildingGltfs.length];
    const building = gltf.scene.clone(true);
    building.position.set(lot.houseX * tileSize, 0, lot.houseZ * tileSize);
    building.rotation.y = Math.floor(hash(lot.houseZ, lot.houseX) * 4) * (Math.PI / 2);
    if (inCore) building.scale.y *= CORE_BUILDING_HEIGHT_SCALE;
    building.traverse((child) => {
      if (child instanceof THREE.Mesh) child.castShadow = child.receiveShadow = true;
    });
    this.group.add(building);

    this.placeFence(lot, fenceScene);
  }

  /**
   * Fences a small padded box around just the house footprint (max
   * FENCE_MAX_PADDING beyond each wall), not the whole house+lawn lot — a
   * fence should read as bounding the house's yard, not swallowing the
   * lawn tile the sidewalk borders. The road-facing edge is additionally
   * clamped to at most half the lawn tile's depth, so it can never reach
   * (let alone cross) the lawn/road tile boundary where the sidewalk sits.
   */
  private placeFence(lot: Lot, fenceScene: THREE.Object3D): void {
    const tileSize = this.road.tileSize;
    const halfHouse = tileSize / 2;

    // Perpendicular direction to roadDir, i.e. the direction along which the
    // short sides of the house run.
    const perp = { dx: lot.roadDir.dz !== 0 ? 1 : 0, dz: lot.roadDir.dx !== 0 ? 1 : 0 };

    const houseCenterX = lot.houseX * tileSize;
    const houseCenterZ = lot.houseZ * tileSize;

    // Road-facing edge: padded out toward the lawn, but capped so it never
    // travels more than halfway into the lawn tile (i.e. never nears the
    // road/sidewalk boundary at the lawn tile's far edge).
    const roadFacingPadding = Math.min(FENCE_MAX_PADDING, halfHouse);
    this.placeFenceRun(
      fenceScene,
      houseCenterX + lot.roadDir.dx * (halfHouse + roadFacingPadding),
      houseCenterZ + lot.roadDir.dz * (halfHouse + roadFacingPadding),
      perp,
      tileSize + roadFacingPadding * 2,
      lot.roadDir.rotationY,
    );
    // Rear (away-from-road) edge.
    this.placeFenceRun(
      fenceScene,
      houseCenterX - lot.roadDir.dx * (halfHouse + FENCE_MAX_PADDING),
      houseCenterZ - lot.roadDir.dz * (halfHouse + FENCE_MAX_PADDING),
      perp,
      tileSize + FENCE_MAX_PADDING * 2,
      lot.roadDir.rotationY + Math.PI,
    );
    // Two side edges, running the house's own depth plus padding on the front/back.
    const sideRotation = lot.roadDir.rotationY + Math.PI / 2;
    const sideLength = tileSize + roadFacingPadding + FENCE_MAX_PADDING;
    const sideOffset = (roadFacingPadding - FENCE_MAX_PADDING) / 2;
    this.placeFenceRun(
      fenceScene,
      houseCenterX + perp.dx * (halfHouse + FENCE_MAX_PADDING) + lot.roadDir.dx * sideOffset,
      houseCenterZ + perp.dz * (halfHouse + FENCE_MAX_PADDING) + lot.roadDir.dz * sideOffset,
      lot.roadDir,
      sideLength,
      sideRotation,
    );
    this.placeFenceRun(
      fenceScene,
      houseCenterX - perp.dx * (halfHouse + FENCE_MAX_PADDING) + lot.roadDir.dx * sideOffset,
      houseCenterZ - perp.dz * (halfHouse + FENCE_MAX_PADDING) + lot.roadDir.dz * sideOffset,
      lot.roadDir,
      sideLength,
      sideRotation + Math.PI,
    );
  }

  /** Tiles fence-1x2 segments end-to-end across a straight run of the given world-space length, centered at (edgeX, edgeZ). */
  private placeFenceRun(
    fenceScene: THREE.Object3D,
    edgeX: number,
    edgeZ: number,
    along: { dx: number; dz: number },
    length: number,
    rotationY: number,
  ): void {
    const segmentCount = Math.ceil(length / FENCE_SEGMENT_WIDTH);
    const totalWidth = segmentCount * FENCE_SEGMENT_WIDTH;

    for (let i = 0; i < segmentCount; i++) {
      const offset = (i + 0.5) * FENCE_SEGMENT_WIDTH - totalWidth / 2;
      const fence = fenceScene.clone(true);
      fence.position.set(edgeX + along.dx * offset, 0, edgeZ + along.dz * offset);
      fence.rotation.y = rotationY;
      fence.traverse((child) => {
        if (child instanceof THREE.Mesh) child.castShadow = child.receiveShadow = true;
      });
      this.group.add(fence);
    }
  }

  /**
   * Dev-time check: computes each lot's house+lawn world-space bounding box
   * and warns if any two overlap beyond a small tolerance. Tile-index
   * claiming already guarantees no two lots share a tile; this additionally
   * catches mesh-level clipping a rotated building might cause into a
   * neighboring lot.
   */
  private verifyNoOverlaps(lots: Lot[]): void {
    const tileSize = this.road.tileSize;
    const half = tileSize / 2;
    const tolerance = 0.05;
    const boxes = lots.map((lot) => {
      const minX = Math.min(lot.houseX, lot.lawnX) * tileSize - half + tolerance;
      const maxX = Math.max(lot.houseX, lot.lawnX) * tileSize + half - tolerance;
      const minZ = Math.min(lot.houseZ, lot.lawnZ) * tileSize - half + tolerance;
      const maxZ = Math.max(lot.houseZ, lot.lawnZ) * tileSize + half - tolerance;
      return new THREE.Box3(new THREE.Vector3(minX, 0, minZ), new THREE.Vector3(maxX, 3, maxZ));
    });

    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        if (boxes[i].intersectsBox(boxes[j])) {
          console.warn('Town: lot overlap detected', lots[i], lots[j]);
        }
      }
    }
  }

  private addTree(treeGltfs: Awaited<ReturnType<typeof loadGltf>>[], x: number, z: number): void {
    const roll = hash(x * 3.1, z * 7.7);
    const gltf = treeGltfs[Math.floor(roll * treeGltfs.length) % treeGltfs.length];
    const tree = gltf.scene.clone(true);
    tree.position.set(x * this.road.tileSize, 0, z * this.road.tileSize);
    tree.scale.setScalar(TREE_SCALE);
    tree.rotation.y = hash(z * 5.3, x * 2.9) * Math.PI * 2;

    const tint = TREE_TINTS[Math.floor(hash(x * 9.1, z * 4.3) * TREE_TINTS.length) % TREE_TINTS.length];
    tree.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = child.receiveShadow = true;
        const material = (child.material as THREE.MeshStandardMaterial).clone();
        material.color = new THREE.Color(tint);
        child.material = material;
      }
    });
    this.group.add(tree);
  }

  /**
   * Places a streetlight every few tiles along every 'straight' road tile's
   * baked-in sidewalk (road-side.glb's curb strip sits along that tile's
   * local -Z edge before its placement rotation is applied), spaced along
   * the run so the whole street network is lit, not just the outer loop.
   */
  private addStreetlights(lightScene: THREE.Object3D, tileSpecs: readonly TileSpec[]): void {
    const spacing = 3;
    let index = 0;
    for (const tile of tileSpecs) {
      if (tile.kind !== 'straight') continue;
      if (index % spacing === 0) this.placeStreetlight(lightScene, tile);
      index += 1;
    }
  }

  /**
   * road-side.glb's sidewalk curb runs along the tile's local -Z edge, so a
   * light sits just inside that edge (STREETLIGHT_SIDEWALK_INSET short of the
   * tile's own -0.5-unit boundary) after rotating by the tile's own
   * rotationY. The lamp head model overhangs toward its own local -Z, so an
   * extra +PI turn is needed to swing that overhang around to face local
   * +Z — the road side — once the tile's rotation is applied.
   */
  private placeStreetlight(lightScene: THREE.Object3D, tile: TileSpec): void {
    const tileSize = this.road.tileSize;
    const inset = 0.4;
    const localOffset = new THREE.Vector3(0, 0, -(0.5 - inset));
    localOffset.applyAxisAngle(new THREE.Vector3(0, 1, 0), tile.rotationY);

    const light = lightScene.clone(true);
    const worldX = tile.x * tileSize + localOffset.x * tileSize;
    const worldZ = tile.z * tileSize + localOffset.z * tileSize;
    light.position.set(worldX, 0, worldZ);
    light.rotation.y = tile.rotationY + Math.PI;
    light.scale.setScalar(1.6);
    light.traverse((child) => {
      if (child instanceof THREE.Mesh) child.castShadow = child.receiveShadow = true;
    });
    this.group.add(light);
    this.streetlightPositions.push(new THREE.Vector2(worldX, worldZ));
  }

  /** True if (x, z) is within 2 tiles of any road tile — keeps buildings clustered along streets. */
  private isNearRoad(x: number, z: number): boolean {
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        if (this.road.isRoad(x + dx, z + dz)) return true;
      }
    }
    return false;
  }
}
