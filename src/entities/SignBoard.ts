import * as THREE from 'three';
import type { Project } from '../data/projects.ts';

const TRIGGER_RADIUS = 4.5;

function createBoardTexture(title: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f4ead2';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#5a3a22';
  ctx.lineWidth = 16;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

  ctx.fillStyle = '#2b1d10';
  ctx.font = 'bold 72px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  wrapText(ctx, title, canvas.width / 2, canvas.height / 2, canvas.width - 80, 80);

  return new THREE.CanvasTexture(canvas);
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
): void {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  lines.push(line);

  const startY = y - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((l, i) => ctx.fillText(l, x, startY + i * lineHeight));
}

export class SignBoard {
  readonly group = new THREE.Group();
  readonly worldPosition: THREE.Vector3;
  readonly project: Project;

  constructor(project: Project, tileSize: number) {
    this.project = project;
    const [tileX, tileZ] = project.position;
    const x = tileX * tileSize;
    const z = tileZ * tileSize;
    this.worldPosition = new THREE.Vector3(x, 0, z);

    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 2.1, 8),
      new THREE.MeshStandardMaterial({ color: 0x5a3a22 }),
    );
    post.position.y = 1.05;
    post.castShadow = true;
    this.group.add(post);

    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 1.1),
      new THREE.MeshStandardMaterial({
        map: createBoardTexture(project.title),
        // FrontSide, not DoubleSide: the fixed isometric camera always views
        // this plane from the same world-space direction (see heading doc in
        // Project), so a single correctly-facing texture is all that's ever
        // seen — DoubleSide would additionally render a horizontally
        // mirrored, unreadable back face toward it.
        side: THREE.FrontSide,
      }),
    );
    board.position.y = 2.0;
    board.castShadow = true;
    this.group.add(board);

    this.group.position.set(x, 0, z);
    this.group.rotation.y = project.heading;
  }

  distanceTo(point: THREE.Vector3): number {
    return this.worldPosition.distanceTo(point);
  }

  isInTriggerRange(point: THREE.Vector3): boolean {
    return this.distanceTo(point) <= TRIGGER_RADIUS;
  }

  open(): void {
    window.open(this.project.repoUrl, '_blank', 'noopener,noreferrer');
  }
}
