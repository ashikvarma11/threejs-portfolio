import * as THREE from 'three';
import type { Input } from '../core/Input.ts';
import type { RoadNetwork } from '../world/RoadNetwork.ts';
import { CarModel, WHEELBASE } from './CarModel.ts';

const MAX_SPEED_FORWARD = 5.5;
const MAX_SPEED_REVERSE = 2;
const ACCELERATION = 9;
const COAST_DECELERATION = 3;
const MAX_STEER_ANGLE = 0.6;
const STEER_LERP = 4;
// A road tile's own footprint extends 0.5 tile-units from its center, and
// lot fences sit exactly on that boundary (see Town.ts's placeFence) — so
// the margin must stay at or under 0.5, or the car visibly clips through
// the fence mesh before isWithinRoadBounds actually stops it. It must also
// be at least 0.5, or adjacent tiles' margins stop touching and leave a dead
// gap between tile centers where the car gets blocked despite still being on
// paved road — so 0.5 is the one value that satisfies both constraints.
const ROAD_MARGIN = 0.5;
// Streetlight pole model is thin, but the car's own footprint plus a little
// clearance for the lamp's base flare needs more than the pole's true radius
// to feel like a solid hit rather than clipping into the mesh.
const STREETLIGHT_COLLISION_RADIUS = 0.45;

/**
 * Kinematic bicycle-model car: forward/back accelerate or reverse along the
 * car's own heading, left/right steer the front wheels, and the heading's
 * turn rate depends on both current speed and steer angle — unlike the
 * free-roam screen-relative movement this replaces, the car can't strafe and
 * can't turn while stationary.
 */
export class CarController {
  readonly model = new CarModel();
  readonly position = new THREE.Vector3();
  /** Yaw in radians, same atan2(x, z) convention RunnerModel uses for facing. */
  heading = 0;

  private speed = 0;
  private steerAngle = 0;
  private readonly input: Input;
  private readonly road: RoadNetwork;
  private readonly streetlightPositions: readonly THREE.Vector2[];

  constructor(input: Input, road: RoadNetwork, streetlightPositions: readonly THREE.Vector2[] = []) {
    this.input = input;
    this.road = road;
    this.streetlightPositions = streetlightPositions;
  }

  async load(): Promise<void> {
    await this.model.load();
  }

  update(deltaSeconds: number): void {
    const steerInput = (this.input.left ? 1 : 0) - (this.input.right ? 1 : 0);
    const targetSteer = steerInput * MAX_STEER_ANGLE;
    this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, STEER_LERP * deltaSeconds);

    if (this.input.forward) {
      this.speed = Math.min(MAX_SPEED_FORWARD, this.speed + ACCELERATION * deltaSeconds);
    } else if (this.input.backward) {
      this.speed = Math.max(-MAX_SPEED_REVERSE, this.speed - ACCELERATION * deltaSeconds);
    } else if (this.speed > 0) {
      this.speed = Math.max(0, this.speed - COAST_DECELERATION * deltaSeconds);
    } else if (this.speed < 0) {
      this.speed = Math.min(0, this.speed + COAST_DECELERATION * deltaSeconds);
    }

    // Kinematic bicycle model: turn rate scales with both speed and steer
    // angle, so the car can't pivot in place and drifts wider at higher speed.
    const angularVelocity = (this.speed / WHEELBASE) * Math.tan(this.steerAngle);
    this.heading += angularVelocity * deltaSeconds;

    const forward = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
    const displacement = forward.multiplyScalar(this.speed * deltaSeconds);
    const nextPosition = this.position.clone().add(displacement);

    if (this.isWithinRoadBounds(nextPosition) && !this.hitsStreetlight(nextPosition)) {
      this.position.copy(nextPosition);
    } else {
      this.speed = 0;
    }

    this.model.group.position.copy(this.position);
    this.model.group.rotation.y = this.heading;
    this.model.update(deltaSeconds, this.speed, this.steerAngle);
  }

  private isWithinRoadBounds(point: THREE.Vector3): boolean {
    const tileX = point.x / this.road.tileSize;
    const tileZ = point.z / this.road.tileSize;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (!this.road.isRoad(Math.round(tileX) + dx, Math.round(tileZ) + dz)) continue;
        const cx = Math.round(tileX) + dx;
        const cz = Math.round(tileZ) + dz;
        const localX = tileX - cx;
        const localZ = tileZ - cz;
        if (Math.abs(localX) <= ROAD_MARGIN && Math.abs(localZ) <= ROAD_MARGIN) return true;
      }
    }
    return false;
  }

  /** True if `point` is close enough to any streetlight pole to count as a solid hit. */
  private hitsStreetlight(point: THREE.Vector3): boolean {
    for (const light of this.streetlightPositions) {
      const dx = point.x - light.x;
      const dz = point.z - light.y;
      if (dx * dx + dz * dz <= STREETLIGHT_COLLISION_RADIUS * STREETLIGHT_COLLISION_RADIUS) return true;
    }
    return false;
  }
}
