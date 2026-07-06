import * as THREE from 'three';

const WATER_COLOR = 0x3d7ea6;

export function createGround(width: number, height: number, tileSize: number): THREE.Mesh {
  // Extra padding beyond the road+building extent so the ground plane doesn't
  // visibly end before the town does — generous enough to stay off-screen
  // even at wide aspect ratios when the camera follows the car to the
  // outer edge of the road loop.
  const padding = 20 * tileSize;
  const geometry = new THREE.PlaneGeometry(width * tileSize + padding * 2, height * tileSize + padding * 2);
  const material = new THREE.MeshStandardMaterial({ color: 0x7cb96f });
  const ground = new THREE.Mesh(geometry, material);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(((width - 1) * tileSize) / 2, -0.01, ((height - 1) * tileSize) / 2);
  ground.receiveShadow = true;
  return ground;
}

/**
 * A strip of water covering the river's column band, running the full depth
 * of the ground plane so it reads as flowing through and past the town
 * rather than stopping abruptly at the road loop's edge.
 */
export function createWater(
  riverMinX: number,
  riverMaxX: number,
  height: number,
  tileSize: number,
): THREE.Mesh {
  const padding = 20 * tileSize;
  const riverWidth = (riverMaxX - riverMinX + 1) * tileSize;
  const geometry = new THREE.PlaneGeometry(riverWidth, height * tileSize + padding * 2);
  const material = new THREE.MeshStandardMaterial({ color: WATER_COLOR, roughness: 0.3, metalness: 0.1 });
  const water = new THREE.Mesh(geometry, material);
  water.rotation.x = -Math.PI / 2;
  water.position.set(((riverMinX + riverMaxX) / 2) * tileSize, 0.02, ((height - 1) * tileSize) / 2);
  water.receiveShadow = true;
  return water;
}
