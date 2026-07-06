import * as THREE from 'three';
import { RunnerModel } from './RunnerModel.ts';
import type { SidewalkNode } from '../world/SidewalkGraph.ts';

const WALK_SPEED = 1.2;
const ARRIVE_DISTANCE = 0.12;
// Perpendicular distance from the road tile centerline toward the curb, so
// these NPCs read as walking along a sidewalk edge rather than down the
// middle of the street.
const SIDEWALK_OFFSET = 2.8;
// How long a pedestrian lies on the ground after being hit before getting up
// and resuming its route — struck NPCs are tossed aside, not killed.
const DOWNED_SECONDS = 2;
const TOSS_SPEED = 5;
const TOSS_DRAG = 6;

/** Deterministic pseudo-random so each NPC's route/lane is stable across reloads. */
function hash(x: number, z: number): number {
  const s = Math.sin(x * 74.7 + z * 13.9) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * A pedestrian that wanders the whole road network's sidewalk graph
 * (SidewalkGraph), turning naturally through bends and crossroads, instead
 * of being bounded to a single lot like Pedestrian.
 */
export class SidewalkPedestrian {
  readonly runner = new RunnerModel();
  readonly position = new THREE.Vector3();

  private readonly tileSize: number;
  private readonly seed: number;
  /**
   * +1 or -1: which physical side of the road this NPC hugs. Only allowed to
   * flip while routed through a marked crossing tile — otherwise the NPC
   * would appear to jaywalk across the road at an ordinary bend or T-junction
   * whenever its lane-relative-to-travel-direction formula flips sides.
   */
  private lane: number;

  private current: SidewalkNode;
  private previous: SidewalkNode | null = null;
  private target = new THREE.Vector3();
  private stepIndex = 0;
  private downed = false;
  private downedTimer = 0;
  private readonly tossVelocity = new THREE.Vector3();

  constructor(startNode: SidewalkNode, tileSize: number, seed: number) {
    this.current = startNode;
    this.tileSize = tileSize;
    this.seed = seed;
    this.lane = hash(seed, 0.5) < 0.5 ? 1 : -1;

    const firstOffset = this.advanceTarget();
    this.position.copy(this.centerOf(startNode)).add(firstOffset);
  }

  async load(modelUrl: string): Promise<void> {
    await this.runner.load(modelUrl);
    this.runner.group.position.copy(this.position);
  }

  /** True while lying on the ground after being hit — CarController skips further hits on it. */
  get isDowned(): boolean {
    return this.downed;
  }

  /** Knocks the pedestrian down and sends it tumbling away from the impact source; it recovers on its own after DOWNED_SECONDS. */
  knockDown(fromX: number, fromZ: number): void {
    if (this.downed) return;
    const awayX = this.position.x - fromX;
    const awayZ = this.position.z - fromZ;
    const length = Math.hypot(awayX, awayZ) || 1;
    this.tossVelocity.set((awayX / length) * TOSS_SPEED, 0, (awayZ / length) * TOSS_SPEED);
    this.downed = true;
    this.downedTimer = DOWNED_SECONDS;
    this.runner.playDowned();
  }

  update(deltaSeconds: number): void {
    if (this.downed) {
      this.position.addScaledVector(this.tossVelocity, deltaSeconds);
      const drag = Math.max(0, 1 - TOSS_DRAG * deltaSeconds);
      this.tossVelocity.multiplyScalar(drag);
      this.downedTimer -= deltaSeconds;
      if (this.downedTimer <= 0) {
        this.downed = false;
        this.runner.playGetUp(() => {});
      }
      this.runner.group.position.copy(this.position);
      return;
    }

    const toTarget = this.target.clone().sub(this.position);
    toTarget.y = 0;
    const distance = toTarget.length();

    if (distance <= ARRIVE_DISTANCE) {
      this.position.copy(this.target);
      this.advanceTarget();
    } else {
      const step = Math.min(WALK_SPEED * deltaSeconds, distance);
      toTarget.normalize().multiplyScalar(step);
      this.position.add(toTarget);
    }

    this.runner.group.position.copy(this.position);
    const moveDir = this.target.clone().sub(this.position);
    this.runner.update(deltaSeconds, moveDir.x, moveDir.z, 1);
  }

  private centerOf(node: SidewalkNode): THREE.Vector3 {
    return new THREE.Vector3(node.x * this.tileSize, 0, node.z * this.tileSize);
  }

  /** Picks the next node to walk to and updates this.target; returns the lateral offset used, so the constructor can align the initial spawn position. */
  private advanceTarget(): THREE.Vector3 {
    const candidates = this.current.neighbors.filter((n) => n !== this.previous);
    const pool = candidates.length > 0 ? candidates : this.current.neighbors;

    const roll = hash(this.current.x * 3.1 + this.seed, this.current.z * 7.7 + this.stepIndex);
    const next = pool[Math.floor(roll * pool.length) % pool.length];
    this.stepIndex += 1;

    const from = this.centerOf(this.current);
    const to = this.centerOf(next);
    const moveDir = to.clone().sub(from).normalize();
    const left = new THREE.Vector3(-moveDir.z, 0, moveDir.x);

    // "Left of travel" rotates with travel direction, so naively keeping the
    // same lane sign through a turn can flip which physical side of the road
    // the NPC walks on — i.e. it'd appear to jaywalk across at an ordinary
    // bend. Only actually re-roll/flip sides while routed through a marked
    // crossing tile; otherwise pick whichever sign keeps the NPC on the same
    // physical side it was already on (the offset closest to its last one).
    if (this.current.isCrossing) {
      this.lane = hash(this.current.x * 5.3 + this.seed, this.current.z * 2.1 + this.stepIndex) < 0.5 ? 1 : -1;
    } else if (this.previous) {
      const prevDir = from.clone().sub(this.centerOf(this.previous)).normalize();
      const prevLeft = new THREE.Vector3(-prevDir.z, 0, prevDir.x);
      const prevOffset = prevLeft.multiplyScalar(this.lane);
      const candidatePositive = left.clone().multiplyScalar(SIDEWALK_OFFSET);
      const candidateNegative = left.clone().multiplyScalar(-SIDEWALK_OFFSET);
      this.lane = candidatePositive.distanceTo(prevOffset) <= candidateNegative.distanceTo(prevOffset) ? 1 : -1;
    }

    const offset = left.multiplyScalar(SIDEWALK_OFFSET * this.lane);

    this.previous = this.current;
    this.current = next;
    this.target.copy(to).add(offset);
    return offset;
  }
}
