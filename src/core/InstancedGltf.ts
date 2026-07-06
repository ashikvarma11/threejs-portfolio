import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Wraps a loaded GLTF's meshes as one THREE.InstancedMesh per source mesh, so
 * scattering hundreds of copies of the same prop (trees, planters, fences,
 * parked vehicles) costs one draw call per submesh instead of one per copy.
 * Call addInstance() for each placement, then finalize() once all placements
 * are known (InstancedMesh needs a fixed capacity up front).
 */
export class InstancedGltf {
  private readonly group = new THREE.Group();
  private readonly templates: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material; matrix: THREE.Matrix4 }>;
  private readonly pending: THREE.Matrix4[] = [];
  private meshes: THREE.InstancedMesh[] = [];

  constructor(gltf: GLTF, scale: number) {
    this.templates = [];
    gltf.scene.updateWorldMatrix(true, true);
    gltf.scene.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const localMatrix = child.matrixWorld.clone();
      this.templates.push({ geometry: child.geometry, material: child.material as THREE.Material, matrix: localMatrix });
    });
    this.group.scale.setScalar(scale);
  }

  /** Registers one placement of the whole prop at the given world position/rotation. */
  addInstance(x: number, z: number, rotationY: number): void {
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(x, 0, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotationY),
      new THREE.Vector3(1, 1, 1),
    );
    this.pending.push(matrix);
  }

  get instanceCount(): number {
    return this.pending.length;
  }

  /** Builds the InstancedMesh(es) from all placements registered so far and adds them to the group. */
  finalize(): THREE.Group {
    const count = this.pending.length;
    for (const template of this.templates) {
      const mesh = new THREE.InstancedMesh(template.geometry, template.material, Math.max(count, 1));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.count = count;
      const combined = new THREE.Matrix4();
      for (let i = 0; i < count; i++) {
        combined.multiplyMatrices(this.pending[i], template.matrix);
        mesh.setMatrixAt(i, combined);
      }
      mesh.instanceMatrix.needsUpdate = true;
      this.meshes.push(mesh);
      this.group.add(mesh);
    }
    return this.group;
  }
}
