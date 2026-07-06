import * as THREE from 'three';
import './style.css';
import { Input } from './core/Input.ts';
import { FollowCamera } from './core/FollowCamera.ts';
import { RoadNetwork, buildLoopLayout } from './world/RoadNetwork.ts';
import { Town } from './world/Town.ts';
import { createGround, createWater } from './world/Ground.ts';
import { createLighting } from './world/Lighting.ts';
import { CarController } from './entities/CarController.ts';
import { SignBoard } from './entities/SignBoard.ts';
import { Pedestrian } from './entities/Pedestrian.ts';
import { SidewalkPedestrian } from './entities/SidewalkPedestrian.ts';
import { buildSidewalkGraph } from './world/SidewalkGraph.ts';
import { projects } from './data/projects.ts';
import { Hud } from './ui/Hud.ts';

const TOWN_WIDTH = 34;
const TOWN_HEIGHT = 22;

// A 2-tile-wide river band placed in the suburb strip beyond the downtown
// core, so it doesn't cut through the denser core grid.
const RIVER_MIN_X = TOWN_WIDTH - 7;
const RIVER_MAX_X = TOWN_WIDTH - 6;

// a through r covers the full cast Kenney ships for this pack; street NPCs
// cycle through all of them for variety. Missing files are skipped at load
// time (see PEDESTRIAN_MODEL_URLS below) rather than failing the whole scene.
const PEDESTRIAN_LETTERS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'r'];
const PEDESTRIAN_COUNT = 66;
const SIDEWALK_PEDESTRIAN_COUNT = 54;

/** Deterministic pseudo-random so pedestrian spawn selection is stable across reloads. */
function hash(x: number, z: number): number {
  const s = Math.sin(x * 91.7 + z * 53.1) * 43758.5453;
  return s - Math.floor(s);
}

/** Probes which character-<letter>.glb files actually exist, so the street cast grows automatically as more are added to public/models/character/. */
async function resolvePedestrianModelUrls(): Promise<string[]> {
  const checks = await Promise.all(
    PEDESTRIAN_LETTERS.map(async (letter) => {
      const url = `/models/character/character-${letter}.glb`;
      try {
        const res = await fetch(url, { method: 'HEAD' });
        return res.ok ? url : null;
      } catch {
        return null;
      }
    }),
  );
  const found = checks.filter((url): url is string => url !== null);
  return found.length > 0 ? found : ['/models/character/character-a.glb'];
}

async function main(): Promise<void> {
  const appEl = document.querySelector<HTMLDivElement>('#app')!;
  const hudEl = document.querySelector<HTMLDivElement>('#hud')!;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xaee1ff);
  scene.fog = new THREE.Fog(0xaee1ff, 30, 60);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  appEl.appendChild(renderer.domElement);

  const followCamera = new FollowCamera(window.innerWidth / window.innerHeight);

  scene.add(createLighting());

  const road = new RoadNetwork(
    buildLoopLayout(TOWN_WIDTH, TOWN_HEIGHT, RIVER_MIN_X, RIVER_MAX_X),
    RIVER_MIN_X,
    RIVER_MAX_X,
  );
  const town = new Town(road, TOWN_WIDTH, TOWN_HEIGHT);
  const ground = createGround(TOWN_WIDTH, TOWN_HEIGHT, road.tileSize);
  scene.add(ground);
  scene.add(createWater(RIVER_MIN_X, RIVER_MAX_X, TOWN_HEIGHT, road.tileSize));

  const input = new Input();
  const car = new CarController(input, road, town.streetlightPositions);
  const hud = new Hud(hudEl);

  // Free-look camera: drag with the left mouse button to orbit around the
  // car instead of the fixed follow angle. Off by default and only engages
  // once the user actually drags — a stray click doesn't change the view.
  // Press C to toggle it on/off entirely.
  let dragging = false;
  renderer.domElement.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    dragging = true;
  });
  window.addEventListener('mouseup', () => {
    dragging = false;
  });
  window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    followCamera.onMouseMove(e.movementX, e.movementY);
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyC') {
      const enabled = followCamera.toggleFreeLook();
      hud.showToast(enabled ? 'Free-look camera: ON (drag to orbit)' : 'Free-look camera: OFF');
    }
  });

  const signBoards = projects.map((project) => new SignBoard(project, road.tileSize));
  for (const sign of signBoards) scene.add(sign.group);

  const [, , , pedestrianModelUrls] = await Promise.all([
    road.load(),
    town.load(),
    car.load(),
    resolvePedestrianModelUrls(),
  ]);
  scene.add(road.group);
  scene.add(town.group);
  scene.add(car.model.group);

  // Start the car on the top edge of the road loop, facing along it (that
  // edge runs east-west, i.e. +X) rather than the default heading-0 (+Z),
  // which would immediately drive it off the road.
  car.position.set(road.tileSize, 0, 0);
  car.heading = Math.PI / 2;

  // Deterministically pick a random subset of lots to host a wandering
  // pedestrian each, sorted by hash so the choice is stable across reloads.
  const pedestrianLots = [...town.lots]
    .sort((a, b) => hash(a.lawnX, a.lawnZ) - hash(b.lawnX, b.lawnZ))
    .slice(0, PEDESTRIAN_COUNT);

  const pedestrians = pedestrianLots.map((lot, i) => {
    const centerX = lot.lawnX * road.tileSize;
    const centerZ = lot.lawnZ * road.tileSize;
    const pedestrian = new Pedestrian(centerX, centerZ, road.tileSize, road.tileSize, i + 1);
    return { pedestrian, modelUrl: pedestrianModelUrls[i % pedestrianModelUrls.length] };
  });
  await Promise.all(pedestrians.map(({ pedestrian, modelUrl }) => pedestrian.load(modelUrl)));
  for (const { pedestrian } of pedestrians) scene.add(pedestrian.runner.group);

  // Separate pool that wanders the full sidewalk network (straights, bends,
  // crossroads) rather than a single lot, for a busier street feel.
  const sidewalkGraph = buildSidewalkGraph(road);
  const sidewalkStartNodes = [...sidewalkGraph]
    .sort((a, b) => hash(a.x + 0.37, a.z + 0.61) - hash(b.x + 0.37, b.z + 0.61))
    .slice(0, SIDEWALK_PEDESTRIAN_COUNT);

  const sidewalkPedestrians = sidewalkStartNodes.map((node, i) => {
    const pedestrian = new SidewalkPedestrian(node, road.tileSize, i + 101);
    return { pedestrian, modelUrl: pedestrianModelUrls[i % pedestrianModelUrls.length] };
  });
  await Promise.all(sidewalkPedestrians.map(({ pedestrian, modelUrl }) => pedestrian.load(modelUrl)));
  for (const { pedestrian } of sidewalkPedestrians) scene.add(pedestrian.runner.group);

  const clock = new THREE.Clock();

  function onResize(): void {
    renderer.setSize(window.innerWidth, window.innerHeight);
    followCamera.setAspect(window.innerWidth / window.innerHeight);
  }
  window.addEventListener('resize', onResize);

  // Tracked so the keydown handler can open a sign's link synchronously (see Input.onInteract).
  let nearbySign: SignBoard | null = null;
  input.onInteract(() => nearbySign?.open());

  // Squared so per-frame hit checks avoid a sqrt; a fixed world-unit radius
  // (not tile-relative) matching the car+pedestrian model footprints.
  const HIT_DISTANCE = 0.7;
  const HIT_DISTANCE_SQ = HIT_DISTANCE * HIT_DISTANCE;

  function checkPedestrianHits(): void {
    for (const { pedestrian } of pedestrians) {
      if (pedestrian.isDowned) continue;
      const dx = pedestrian.position.x - car.position.x;
      const dz = pedestrian.position.z - car.position.z;
      if (dx * dx + dz * dz <= HIT_DISTANCE_SQ) pedestrian.knockDown(car.position.x, car.position.z);
    }
    for (const { pedestrian } of sidewalkPedestrians) {
      if (pedestrian.isDowned) continue;
      const dx = pedestrian.position.x - car.position.x;
      const dz = pedestrian.position.z - car.position.z;
      if (dx * dx + dz * dz <= HIT_DISTANCE_SQ) pedestrian.knockDown(car.position.x, car.position.z);
    }
  }

  let instructionsDismissed = false;

  function tick(): void {
    const delta = Math.min(clock.getDelta(), 0.1);

    if (!instructionsDismissed && (input.forward || input.backward || input.left || input.right)) {
      instructionsDismissed = true;
      hud.hideInstructions();
    }

    car.update(delta);
    followCamera.update(car.position, delta);
    for (const { pedestrian } of pedestrians) pedestrian.update(delta);
    for (const { pedestrian } of sidewalkPedestrians) pedestrian.update(delta);
    checkPedestrianHits();

    nearbySign = signBoards.find((sign) => sign.isInTriggerRange(car.position)) ?? null;
    if (nearbySign) {
      hud.showPrompt(nearbySign.project.id, nearbySign.project.title, () => nearbySign?.open());
    } else {
      hud.hidePrompt();
    }

    renderer.render(scene, followCamera.camera);
    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
}

main().catch((err) => {
  console.error('Failed to start scene', err);
});
