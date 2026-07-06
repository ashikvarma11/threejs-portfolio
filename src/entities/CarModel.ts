import * as THREE from 'three';
import { loadGltf } from '../core/AssetLoader.ts';

const MODEL_URL = '/models/vehicles/sedan.glb';
// Kenney's Car Kit is modeled much larger than this scene's other props;
// scaled down so the car's roof sits a bit below a standing character's
// height (character finishes at ~0.65 units, see RunnerModel's MODEL_SCALE)
// rather than towering over the town.
export const CAR_SCALE = 0.5;
const NATIVE_WHEEL_RADIUS = 0.3;
export const WHEEL_RADIUS = NATIVE_WHEEL_RADIUS * CAR_SCALE;
// Distance between front and rear axle, derived from the wheel nodes'
// authored z-offset (±0.66) in the source GLB.
export const WHEELBASE = 0.66 * 2 * CAR_SCALE;

interface Wheels {
  frontLeft: THREE.Object3D;
  frontRight: THREE.Object3D;
  backLeft: THREE.Object3D;
  backRight: THREE.Object3D;
}

/** The Kenney Car Kit sedan, with its wheel nodes exposed so CarController can roll and steer them. */
export class CarModel {
  readonly group = new THREE.Group();
  private wheels: Wheels | null = null;
  private rollAngle = 0;

  async load(): Promise<void> {
    const gltf = await loadGltf(MODEL_URL);
    const model = gltf.scene.clone(true);
    model.scale.setScalar(CAR_SCALE);
    model.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    this.group.add(model);

    this.wheels = {
      frontLeft: model.getObjectByName('wheel-front-left')!,
      frontRight: model.getObjectByName('wheel-front-right')!,
      backLeft: model.getObjectByName('wheel-back-left')!,
      backRight: model.getObjectByName('wheel-back-right')!,
    };
  }

  /**
   * @param speed signed world-units/second the car is currently travelling (negative = reverse)
   * @param steerAngle current front-wheel steer angle in radians
   */
  update(deltaSeconds: number, speed: number, steerAngle: number): void {
    this.rollAngle += (speed / WHEEL_RADIUS) * deltaSeconds;
    if (!this.wheels) return;

    this.wheels.frontLeft.rotation.set(this.rollAngle, steerAngle, 0);
    this.wheels.frontRight.rotation.set(this.rollAngle, steerAngle, 0);
    this.wheels.backLeft.rotation.x = this.rollAngle;
    this.wheels.backRight.rotation.x = this.rollAngle;
  }
}
