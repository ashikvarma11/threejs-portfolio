import * as THREE from 'three';
import { loadGltf } from '../core/AssetLoader.ts';

const DEFAULT_MODEL_URL = '/models/character/character-a.glb';
const TURN_LERP = 12;
// Kenney's Blocky Characters are modeled much larger than the City Kit
// buildings — character-a's native height (2.70 units) vs. average house
// height (~1.06 units) means a scale of 1 would make the character tower
// over houses. Scaled so the character stands roughly 3/5ths of house height.
export const MODEL_SCALE = 0.24;

/** Animated 3D character (Kenney Blocky Characters) replacing the billboarded sprite. */
export class RunnerModel {
  readonly group = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private idleAction: THREE.AnimationAction | null = null;
  private walkAction: THREE.AnimationAction | null = null;
  private downedAction: THREE.AnimationAction | null = null;
  private flavorActions: THREE.AnimationAction[] = [];
  private currentAction: THREE.AnimationAction | null = null;
  private targetYaw = 0;
  private playingFlavor = false;

  async load(modelUrl: string = DEFAULT_MODEL_URL): Promise<void> {
    const gltf = await loadGltf(modelUrl);
    const model = gltf.scene;
    model.scale.setScalar(MODEL_SCALE);
    model.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    this.group.add(model);

    this.mixer = new THREE.AnimationMixer(model);
    const idleClip = THREE.AnimationClip.findByName(gltf.animations, 'idle');
    const walkClip = THREE.AnimationClip.findByName(gltf.animations, 'walk');
    const downedClip = THREE.AnimationClip.findByName(gltf.animations, 'die');
    this.idleAction = idleClip ? this.mixer.clipAction(idleClip) : null;
    this.walkAction = walkClip ? this.mixer.clipAction(walkClip) : null;
    this.downedAction = downedClip ? this.mixer.clipAction(downedClip) : null;
    this.flavorActions = ['pick-up', 'interact-right', 'interact-left']
      .map((name) => THREE.AnimationClip.findByName(gltf.animations, name))
      .filter((clip): clip is THREE.AnimationClip => clip !== null)
      .map((clip) => this.mixer!.clipAction(clip));
    this.currentAction = this.idleAction;
    this.currentAction?.play();
  }

  /**
   * Plays a one-shot flavor animation (e.g. "pick-up") and calls onDone when
   * it finishes, so a wandering NPC can look like it's doing a bit of yard
   * work at a stop rather than only ever idling or walking.
   */
  playFlavorClip(onDone: () => void): void {
    if (this.flavorActions.length === 0) {
      onDone();
      return;
    }
    const action = this.flavorActions[Math.floor(Math.random() * this.flavorActions.length)];
    this.currentAction?.fadeOut(0.15);
    action.reset().setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.fadeIn(0.15).play();
    this.currentAction = action;
    this.playingFlavor = true;

    const mixer = this.mixer!;
    const onFinished = (e: { action: THREE.AnimationAction }): void => {
      if (e.action !== action) return;
      mixer.removeEventListener('finished', onFinished);
      this.playingFlavor = false;
      onDone();
    };
    mixer.addEventListener('finished', onFinished);
  }

  /** Plays the knocked-down pose and holds on its last frame until recovery. */
  playDowned(): void {
    this.playingFlavor = false;
    if (!this.downedAction) return;
    this.currentAction?.fadeOut(0.1);
    this.downedAction.reset().setLoop(THREE.LoopOnce, 1);
    this.downedAction.clampWhenFinished = true;
    this.downedAction.fadeIn(0.1).play();
    this.currentAction = this.downedAction;
  }

  /** Fades from the downed pose back to idle — there's no dedicated get-up clip, so this is a plain crossfade. */
  playGetUp(onDone: () => void): void {
    this.switchAction(this.idleAction);
    onDone();
  }

  /**
   * Advances the walk animation and turns the model to face its movement direction.
   * @param moveDirX/moveDirZ world-space movement direction (0,0 if idle).
   * @param speedFraction 0 (idle) to 1 (full speed) — walk animation speed scales with it.
   */
  update(deltaSeconds: number, moveDirX: number, moveDirZ: number, speedFraction: number): void {
    if (speedFraction > 0.05) {
      this.targetYaw = Math.atan2(moveDirX, moveDirZ);
      this.playingFlavor = false;
      this.switchAction(this.walkAction);
      if (this.walkAction) this.walkAction.timeScale = 0.6 + speedFraction * 0.8;
    } else if (!this.playingFlavor) {
      this.switchAction(this.idleAction);
    }

    let yawDelta = this.targetYaw - this.group.rotation.y;
    yawDelta = Math.atan2(Math.sin(yawDelta), Math.cos(yawDelta));
    this.group.rotation.y += yawDelta * Math.min(1, TURN_LERP * deltaSeconds);

    this.mixer?.update(deltaSeconds);
  }

  private switchAction(next: THREE.AnimationAction | null): void {
    if (!next || next === this.currentAction) return;
    this.currentAction?.fadeOut(0.15);
    next.reset().fadeIn(0.15).play();
    this.currentAction = next;
  }
}
