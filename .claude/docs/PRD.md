# PRD — 3D Bicycle Portfolio

## Summary

A three.js-based interactive portfolio for github.com/ashikvarma11. The user drives a
low-poly bicycle (with rider) around a small town using WASD/arrow keys. Riding up to a
sign board near a project triggers a prompt to open that project's live demo/repo link.
Built to scale: today the town has one destination (`rental-advisor`); adding future
projects should require only appending to a data file plus placing a sign board, not
code changes.

Reference for feel/tone: https://www.thibault-introvigne.com

## Goals

- Portfolio feels like a journey/exploration, not a scrolling resume.
- Ship with exactly one showcased project (`rental-advisor`) but the town, road network,
  camera system, and sign-board system must not assume a single destination.
- Use only open-source / CC0 3D assets — no paid or unlicensed models.
- Keep the whole thing statically hostable (Vercel/Netlify/GitHub Pages/etc.), no backend.

## Non-goals (for this iteration)

- Multiple projects wired up (only `rental-advisor` for now — see [[projects-data-model]]).
- Mobile touch controls (desktop keyboard-driven only, for now).
- Physics engine / realistic vehicle dynamics — simple arcade-style velocity+heading is enough.
- CMS or non-technical content editing — `projects.ts` is edited by hand.

## Tech stack

- **Build tool**: Vite
- **Language**: TypeScript
- **3D**: three.js (vanilla, no React/R3F wrapper)
- **Hosting target**: static site (any static host)

## Assets

All assets are CC0 (public domain, no attribution legally required; Kenney credited anyway
as courtesy).

| Asset | Source | License | Notes |
|---|---|---|---|
| Road tiles (straight, bend, crossroad, end-cap) | Kenney "City Kit (Roads)" | CC0 | `public/models/road/*.glb` |
| Buildings (4 variants: a–d) | Kenney "City Kit (Suburban)" | CC0 | `public/models/buildings/*.glb` |
| Rider character | Kenney "Blocky Characters" (`character-a`) | CC0 | `public/models/character/rider.glb` — has built-in `drive`/`sit`/`idle` animation clips |
| Bicycle | Built procedurally in three.js (primitives) | N/A | No suitable CC0 bicycle model found in Kenney's catalog; matches Kenney's flat-shaded low-poly style |

Raw downloaded asset zips are cached in `assets-raw/` (gitignored) in case more
building/road/character variants are needed later; only the specific `.glb` files in use
are copied into `public/models/`.

## Core systems

### 1. World / road network
- Small road loop/grid built from Kenney road tiles (straight, bend, crossroad, end-cap).
- Buildings placed as set-dressing alongside roads.
- **Invisible collision bounds** keep the bicycle constrained to the road network (walls/curbs),
  so the user reliably reaches sign boards instead of riding into empty space.
- Road layout must be extensible — adding a new project later means extending the road
  network and placing one more sign board, not redesigning the town.

### 2. Bicycle + rider
- Bicycle: procedural low-poly model (frame + 2 wheels), wheels rotate based on travel speed.
- Rider: Kenney blocky character, seated on the bicycle.
- Animation: use the character's built-in **`drive`** animation clip (fallback: `sit`) — chosen
  over walk/run cycles because `drive` is purpose-built for a seated pose and looks correct
  without custom retargeting.
- Bicycle + rider move and steer together as one unit.

### 3. Controls
- WASD / arrow keys drive the bicycle: forward/back accelerate, left/right steer (heading).
- Simple velocity + heading model (arcade-style), not full physics simulation.

### 4. Camera
- Fixed-angle isometric-style camera (no rotation with bike heading).
- Camera **position tracks** the bicycle (smooth follow/damping) so the bike stays roughly
  centered on screen, while the camera's offset vector and angle never change.
- Chosen specifically so the town can grow larger than a single screen's view in the future
  without redesigning the camera system.

### 5. Sign boards / project destinations
- Each project has a sign board placed at a fixed point along the road network.
- Interaction flow: bike enters a **proximity trigger radius** → HUD prompt fades in
  (e.g. "rental-advisor — Press E to view →") → pressing **E** or **clicking** opens the
  project's link via `window.open(url, '_blank')`.
- Deliberately **not** an instant redirect-on-collision (avoids accidental navigation from
  just riding past) and **not** a raycaster-click-from-anywhere (keeps the "arrive at a
  destination" journey feel).

### 6. Data model — `src/data/projects.ts` {#projects-data-model}
Single typed array driving sign-board placement. This is the extension point for future
projects — adding one is appending an object here (plus deciding its road position), no
other code changes required.

```ts
export interface Project {
  id: string;
  title: string;
  description: string;
  repoUrl: string;
  position: [x: number, z: number]; // sign board world position
  heading: number;                  // sign board facing angle (radians)
}

export const projects: Project[] = [
  {
    id: 'rental-advisor',
    title: 'Rental Advisor',
    description: '...',
    repoUrl: 'https://github.com/ashikvarma11/rental-advisor',
    position: [x, z],
    heading: 0,
  },
];
```

## Current showcased project

| id | title | link | notes |
|---|---|---|---|
| `rental-advisor` | Rental Advisor | https://github.com/ashikvarma11/rental-advisor | C# project, no live demo/homepage published — links to the GitHub repo itself |

## Open items / future work

- Add more projects to `projects.ts` as they're ready to showcase (extend road network + place sign board per project).
- Mobile/touch controls if the portfolio needs to work on phones/tablets.
- If `rental-advisor` (or future projects) gets a real deployed live demo, swap `repoUrl`
  usage for a dedicated `demoUrl` field.
- Consider loading screen / asset preloading UX once model count grows.
