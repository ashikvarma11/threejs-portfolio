export class Input {
  private keys = new Set<string>();
  private interactHandler: (() => void) | null = null;

  constructor() {
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
  }

  /**
   * Registers the handler to run synchronously inside the real keydown event.
   * window.open() (used to navigate to a project link) only reliably counts as
   * user-gesture-triggered when called directly from an input event — deferring
   * it to the next animation frame breaks that chain in some browsers.
   */
  onInteract(handler: () => void): void {
    this.interactHandler = handler;
  }

  private onKeyDown(e: KeyboardEvent): void {
    this.keys.add(e.code);
    if (e.code === 'KeyE') this.interactHandler?.();
  }

  get forward(): boolean {
    return this.keys.has('KeyW') || this.keys.has('ArrowUp');
  }

  get backward(): boolean {
    return this.keys.has('KeyS') || this.keys.has('ArrowDown');
  }

  get left(): boolean {
    return this.keys.has('KeyA') || this.keys.has('ArrowLeft');
  }

  get right(): boolean {
    return this.keys.has('KeyD') || this.keys.has('ArrowRight');
  }
}
