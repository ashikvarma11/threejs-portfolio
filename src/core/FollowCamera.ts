import * as THREE from 'three';

const OFFSET = new THREE.Vector3(14, 16, 14);
const FOLLOW_LERP = 3.5;

// Free-look orbit: mouse-drag yaw/pitch around the follow point, applied on
// top of the fixed isometric OFFSET rather than replacing it, so toggling
// back to auto-follow snaps back to the same familiar framing.
const ORBIT_DISTANCE = Math.hypot(OFFSET.x, OFFSET.z);
const ORBIT_HEIGHT = OFFSET.y;
const MOUSE_YAW_SPEED = 0.005;
const MOUSE_PITCH_SPEED = 0.005;
const MIN_PITCH = 0.15;
const MAX_PITCH = 1.4;
const baseYaw = Math.atan2(OFFSET.x, OFFSET.z);
const basePitch = Math.atan2(ORBIT_HEIGHT, ORBIT_DISTANCE);

export class FollowCamera {
  readonly camera: THREE.OrthographicCamera;
  private readonly target = new THREE.Vector3();

  /** True once the user has moved the mouse and free-look has kicked in. */
  private freeLookActive = false;
  /** True while free-look is enabled at all — toggled by the user; when false, mouse movement is ignored. */
  private freeLookEnabled = true;
  private yaw = baseYaw;
  private pitch = basePitch;

  constructor(aspect: number) {
    const viewSize = 16;
    this.camera = new THREE.OrthographicCamera(
      (-viewSize * aspect) / 2,
      (viewSize * aspect) / 2,
      viewSize / 2,
      -viewSize / 2,
      0.1,
      100,
    );
    this.camera.position.copy(OFFSET);
    this.camera.lookAt(0, 0, 0);
  }

  setAspect(aspect: number): void {
    const viewSize = 16;
    this.camera.left = (-viewSize * aspect) / 2;
    this.camera.right = (viewSize * aspect) / 2;
    this.camera.top = viewSize / 2;
    this.camera.bottom = -viewSize / 2;
    this.camera.updateProjectionMatrix();
  }

  /** Called from a window mousemove listener with movement deltas; only takes effect once free-look is enabled. */
  onMouseMove(movementX: number, movementY: number): void {
    if (!this.freeLookEnabled) return;
    this.freeLookActive = true;
    this.yaw -= movementX * MOUSE_YAW_SPEED;
    this.pitch = Math.min(MAX_PITCH, Math.max(MIN_PITCH, this.pitch + movementY * MOUSE_PITCH_SPEED));
  }

  /** Toggles free-look on/off; turning it off resets to the fixed follow offset and requires a new mouse move to re-engage. */
  toggleFreeLook(): boolean {
    this.freeLookEnabled = !this.freeLookEnabled;
    if (!this.freeLookEnabled) {
      this.freeLookActive = false;
      this.yaw = baseYaw;
      this.pitch = basePitch;
    }
    return this.freeLookEnabled;
  }

  get isFreeLookActive(): boolean {
    return this.freeLookActive;
  }

  update(followPoint: THREE.Vector3, deltaSeconds: number): void {
    this.target.lerp(followPoint, Math.min(1, FOLLOW_LERP * deltaSeconds));

    if (this.freeLookActive) {
      const horizontalDistance = ORBIT_DISTANCE * Math.cos(this.pitch);
      const height = ORBIT_DISTANCE * Math.sin(this.pitch);
      this.camera.position.set(
        this.target.x + horizontalDistance * Math.sin(this.yaw),
        this.target.y + height,
        this.target.z + horizontalDistance * Math.cos(this.yaw),
      );
    } else {
      this.camera.position.set(
        this.target.x + OFFSET.x,
        this.target.y + OFFSET.y,
        this.target.z + OFFSET.z,
      );
    }
    this.camera.lookAt(this.target);
  }
}
