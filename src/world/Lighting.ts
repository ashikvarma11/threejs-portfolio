import * as THREE from 'three';

export function createLighting(): THREE.Group {
  const group = new THREE.Group();

  const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x4a6b3a, 0.8);
  group.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff2d0, 1.4);
  sun.position.set(20, 30, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -30;
  sun.shadow.camera.right = 30;
  sun.shadow.camera.top = 30;
  sun.shadow.camera.bottom = -30;
  sun.shadow.camera.far = 80;
  group.add(sun);

  return group;
}
