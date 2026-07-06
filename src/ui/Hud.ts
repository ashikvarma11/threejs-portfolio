export class Hud {
  private readonly promptEl: HTMLDivElement;
  private readonly toastEl: HTMLDivElement;
  private readonly instructionsEl: HTMLDivElement;
  private activeProjectId: string | null = null;
  private onPromptClick: (() => void) | null = null;
  private toastTimer: number | null = null;

  constructor(root: HTMLElement) {
    this.promptEl = document.createElement('div');
    this.promptEl.className = 'sign-prompt';
    this.promptEl.style.display = 'none';
    root.appendChild(this.promptEl);
    this.promptEl.addEventListener('click', () => this.onPromptClick?.());

    this.toastEl = document.createElement('div');
    this.toastEl.className = 'hud-toast';
    this.toastEl.style.display = 'none';
    root.appendChild(this.toastEl);

    this.instructionsEl = document.createElement('div');
    this.instructionsEl.className = 'hud-instructions';
    this.instructionsEl.textContent = 'Use the arrow keys (or WASD) to drive — explore the town!';
    root.appendChild(this.instructionsEl);
  }

  /** Fades out the start-of-game driving instructions; call once the player first moves the car. */
  hideInstructions(): void {
    this.instructionsEl.classList.add('hud-instructions-hidden');
  }

  /** Shows a short-lived status message (e.g. a camera-mode toggle), auto-hiding after a couple seconds. */
  showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.style.display = 'block';
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.style.display = 'none';
      this.toastTimer = null;
    }, 2000);
  }

  showPrompt(projectId: string, title: string, onClick: () => void): void {
    if (this.activeProjectId === projectId) return;
    this.activeProjectId = projectId;
    this.onPromptClick = onClick;
    this.promptEl.textContent = `${title} — Press E to view →`;
    this.promptEl.style.display = 'block';
  }

  hidePrompt(): void {
    if (this.activeProjectId === null) return;
    this.activeProjectId = null;
    this.onPromptClick = null;
    this.promptEl.style.display = 'none';
  }

  get isShowingProject(): string | null {
    return this.activeProjectId;
  }
}
