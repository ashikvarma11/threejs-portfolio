import * as THREE from 'three';
import { RunnerModel } from './RunnerModel.ts';

const WALK_SPEED = 1.0;
const MIN_IDLE_SECONDS = 1.5;
const MAX_IDLE_SECONDS = 4;
const FLAVOR_CLIP_CHANCE = 0.5;
const ARRIVE_DISTANCE = 0.15;
// How long a pedestrian lies on the ground after being hit before getting up
// and resuming its wander — struck NPCs are tossed aside, not killed.
const DOWNED_SECONDS = 2;
const TOSS_SPEED = 5;
const TOSS_DRAG = 6;

/** Deterministic pseudo-random so each pedestrian's wander path is stable across reloads. */
function hash(x: number, z: number): number {
  const s = Math.sin(x * 269.5 + z * 183.3) * 43758.5453;
  return s - Math.floor(s);
}

type State = 'walking' | 'idling' | 'flavor' | 'downed';

/**
 * A wandering NPC bounded to a single house+lawn lot: walks to a random point
 * within the lot, idles (sometimes playing a flavor animation like picking
 * something up), then picks a new point and repeats.
 */
export class Pedestrian {
  readonly runner = new RunnerModel();
  readonly position = new THREE.Vector3();

  private readonly minX: number;
  private readonly maxX: number;
  private readonly minZ: number;
  private readonly maxZ: number;
  private readonly seed: number;

  private target = new THREE.Vector3();
  private state: State = 'idling';
  private idleTimer = 0;
  private stepIndex = 0;
  private downedTimer = 0;
  private readonly tossVelocity = new THREE.Vector3();

  /** lotCenterX/Z and lotSpanX/Z describe the rectangle (in world units) the pedestrian may wander within. */
  constructor(lotCenterX: number, lotCenterZ: number, lotSpanX: number, lotSpanZ: number, seed: number) {
    const marginFactor = 0.35;
    this.minX = lotCenterX - (lotSpanX / 2) * (1 - marginFactor);
    this.maxX = lotCenterX + (lotSpanX / 2) * (1 - marginFactor);
    this.minZ = lotCenterZ - (lotSpanZ / 2) * (1 - marginFactor);
    this.maxZ = lotCenterZ + (lotSpanZ / 2) * (1 - marginFactor);
    this.seed = seed;
    this.position.set(lotCenterX, 0, lotCenterZ);
    this.pickNewTarget();
  }

  async load(modelUrl: string): Promise<void> {
    await this.runner.load(modelUrl);
    this.runner.group.position.copy(this.position);
  }

  /** True while lying on the ground after being hit — CarController skips further hits on it. */
  get isDowned(): boolean {
    return this.state === 'downed';
  }

  /** Knocks the pedestrian down and sends it tumbling away from the impact source; it recovers on its own after DOWNED_SECONDS. */
  knockDown(fromX: number, fromZ: number): void {
    if (this.state === 'downed') return;
    const awayX = this.position.x - fromX;
    const awayZ = this.position.z - fromZ;
    const length = Math.hypot(awayX, awayZ) || 1;
    this.tossVelocity.set((awayX / length) * TOSS_SPEED, 0, (awayZ / length) * TOSS_SPEED);
    this.state = 'downed';
    this.downedTimer = DOWNED_SECONDS;
    this.runner.playDowned();
  }

  update(deltaSeconds: number): void {
    if (this.state === 'downed') {
      this.position.addScaledVector(this.tossVelocity, deltaSeconds);
      const drag = Math.max(0, 1 - TOSS_DRAG * deltaSeconds);
      this.tossVelocity.multiplyScalar(drag);
      this.downedTimer -= deltaSeconds;
      if (this.downedTimer <= 0) {
        this.runner.playGetUp(() => this.beginIdle());
      }
      this.runner.group.position.copy(this.position);
      return;
    }

    if (this.state === 'walking') {
      const toTarget = this.target.clone().sub(this.position);
      toTarget.y = 0;
      const distance = toTarget.length();

      if (distance <= ARRIVE_DISTANCE) {
        this.position.copy(this.target);
        this.beginIdle();
      } else {
        const step = Math.min(WALK_SPEED * deltaSeconds, distance);
        toTarget.normalize().multiplyScalar(step);
        this.position.add(toTarget);
      }
    } else if (this.state === 'idling') {
      this.idleTimer -= deltaSeconds;
      if (this.idleTimer <= 0) this.pickNewTarget();
    }
    // 'flavor' state transitions via the RunnerModel's onDone callback, not here.

    this.runner.group.position.copy(this.position);
    const moveDir = this.state === 'walking' ? this.target.clone().sub(this.position) : new THREE.Vector3();
    const speedFraction = this.state === 'walking' ? 1 : 0;
    this.runner.update(deltaSeconds, moveDir.x, moveDir.z, speedFraction);
  }

  private beginIdle(): void {
    const roll = hash(this.seed, this.stepIndex);
    this.idleTimer = MIN_IDLE_SECONDS + roll * (MAX_IDLE_SECONDS - MIN_IDLE_SECONDS);
    this.stepIndex += 1;

    if (hash(this.seed * 7.1, this.stepIndex) < FLAVOR_CLIP_CHANCE) {
      this.state = 'flavor';
      this.runner.playFlavorClip(() => {
        this.state = 'idling';
      });
    } else {
      this.state = 'idling';
    }
  }

  private pickNewTarget(): void {
    const rollX = hash(this.seed, this.stepIndex * 2);
    const rollZ = hash(this.seed, this.stepIndex * 2 + 1);
    this.target.set(this.minX + rollX * (this.maxX - this.minX), 0, this.minZ + rollZ * (this.maxZ - this.minZ));
    this.state = 'walking';
  }
}
