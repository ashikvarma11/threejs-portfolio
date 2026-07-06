# Progress Log

Status as of this session: **core prototype working end-to-end**. The
character is now controlled with free-roam, screen-relative movement (not a
car-style heading/turn scheme), and the procedural 3D bicycle+rider has been
replaced with a 2D billboarded sprite with a real 4-frame walk cycle (see
"Latest session's changes" below). One known cosmetic issue and one open
question remain from an earlier session, both noted further down. See
[PRD.md](PRD.md) for the full design spec agreed with the user before
building — note the PRD's bicycle/rider description in section 2 is now
superseded by the sprite swap described below; PRD not yet edited to match.

## Latest session's changes

**Movement changed from car-style (heading + turn) to free-roam,
screen-relative.** The user reported arrow keys felt wrong — Up moved the
character sideways instead of "up." Root cause: the previous scheme was a
car/bike model (Up = accelerate along current heading, Left/Right = turn that
heading), and the isometric camera angle meant the character's heading-zero
direction didn't align with any screen axis, so "Up" visually looked like a
diagonal/sideways move. Replaced entirely in `RiderController.ts`: arrow
keys/WASD now map directly to fixed screen-space directions (`SCREEN_UP` /
`SCREEN_RIGHT`), derived once from `FollowCamera`'s fixed offset vector
(projected onto the ground plane), independent of which way the character
sprite currently faces. Velocity lerps toward the input direction (accel/decel
via `THREE.Vector3.lerp`) rather than accelerating along a heading — this is
now a straightforward free-roam scheme, no turn-rate physics at all. Verified
with Playwright telemetry (reading `rider.position` before/after each arrow
key) that Up/Down/Left/Right each move along the expected orthogonal
screen-space axes.

**Bicycle replaced with a 2D sprite character.** The user asked to drop the
procedural bicycle (whose wheel-spin animation didn't read well) in favor of
a simpler running-person sprite. `Bicycle.ts` and its wheel/rider-attachment
logic are deleted; the 3D Kenney rider model is no longer used. New
`RunnerSprite.ts` renders a `THREE.Sprite` (always faces the camera —
billboarded) that cycles through 4 texture frames for a walk/run animation,
mirrored horizontally via negative X-scale when moving left vs right (the
source art faces right). `RiderController` drives it by calling
`runner.update(deltaSeconds, velocity.x, speedFraction)` each frame — animation
speed scales with how fast the character is moving, and it freezes on the
first frame when idle.
- Sprite source: Kenney's **RPG Urban Pack** (CC0, `assets-raw/rpg-urban-pack.zip`,
  cached like the other Kenney packs already in `assets-raw/`). This is a
  16×16 top-down tile pack; most individual NPC sprites in it are only 1-2
  static directional poses, but tiles 50–53 are a genuine 4-frame front-facing
  walk cycle (legs alternating stride) for one character — confirmed visually
  via a temporary tile-index montage script (not kept) before committing to
  using it.
- Frames upscaled 16px → 128px with nearest-neighbor filtering (keeps pixel-art
  edges crisp) and exported to `public/sprites/runner-{0..3}.png`.
- Considered Kenney's Top-down Shooter pack and Platformer Characters pack
  first: the former's character sprites are single static weapon-hold poses
  (no walk cycle), and the latter is side-view (wrong for this game's fixed
  isometric camera) — ruled both out before landing on RPG Urban Pack.
- This pack only yielded one directional walk cycle (front-facing); there's no
  matching back/side-view cycle in it. Per the user's explicit choice, the
  single cycle is reused for all directions with only a left/right mirror —
  not visually perfect for up/down-screen movement, but an accepted
  simplification over sourcing a second pack.

## Prior session's changes

**Fixed: bicycle "can't be driven properly."** Root cause was in
`RiderController.ts` — `TURN_SPEED` (2.6 rad/s) was far too high relative to
`MAX_SPEED`, so holding forward+turn spun the bike almost in place (a full
360° in ~2.4s) instead of carving a road-sized arc. Verified via Playwright
telemetry (reading `rider.position`/`heading` every frame while driving) that
the old code produced heading changing at a constant rate while position
barely moved — a spin, not a turn. Fixed by (1) lowering `TURN_SPEED` to 1.6
and (2) scaling turn authority by current speed fraction
(`turnInput * TURN_SPEED * (|speed|/MAX_SPEED)`), so steering now behaves like
a real bike — no turning at a standstill, full lock only at full speed.
Also hardened `isWithinRoadBounds` collision: on rejecting a move, it now
tries sliding along each axis independently before hard-stopping, so clipping
a corner at speed no longer freezes the bike outright.

**Roads made a lot wider.** Kenney's road GLBs are modeled at exactly 1×1
world units per tile with no wider variant in the pack, so widening means
uniformly rescaling the tile grid: `RoadNetwork.ts`'s `TILE_SIZE` went from 1
to 2.4, applied to both tile mesh scale and grid spacing together (no gaps).
Because `RiderController`'s collision math and `Town.ts`'s building spacing
already read `road.tileSize` rather than a hardcoded constant, bumping this
one constant correctly widened the drivable road, the collision bounds, and
the town layout all at once.

**Road network + town density overhauled to fill ~90% of the screen.**
Previously the road was a single rectangular loop with buildings only along
its outer border — at the wider scale this looked *sparser*, not denser. Now:
- `RoadNetwork.buildLoopLayout` adds interior cross-streets (using the
  previously-unused `road-crossroad.glb`) splitting the loop into a real grid
  of blocks instead of one big hollow rectangle.
- `Town.ts` now fills every non-road tile within 2 tiles of any road (inside
  *and* outside the loop, multiple rows deep) instead of only the single
  outermost border ring, with a much lower gap rate (12% vs the old 35%).
- `Ground.ts` and the sign board's placement math were updated to scale with
  `road.tileSize` (previously hardcoded to the old 1-unit tile size, which had
  become stale and briefly caused the sign board to render half-sunk into the
  road after the width change — caught via screenshot during verification and
  fixed by scaling `Project.position`, documented as tile-grid units, by
  `road.tileSize` in `SignBoard`'s constructor).
- Sign board `TRIGGER_RADIUS` bumped 2.2 → 4.5: at the new road width and
  bike speed, the old radius was crossed in under a second, making the "Press
  E" prompt easy to miss even when driving deliberately toward it.

**Verification method used:** no `chromium-cli` available on this Windows
box, so verification used a throwaway Playwright script (`playwright` is
already a devDependency) driving the real dev server headlessly — screenshots
plus a temporary `window.__debug = { rider, road, ... }` hook (removed before
finishing) to read exact position/heading/distance-to-sign telemetry across
frames. This caught the turn-rate bug precisely (position orbiting a small
area while heading spun continuously) and confirmed `window.open()` still
fires correctly with the right URL on `E` — Playwright's own headless popup
blocking (not a real-browser issue) is why no new tab visibly opens under
test, consistent with the caveat already recorded below.

## What's done

### Scaffold
- Vite + vanilla three.js + TypeScript project set up at repo root (moved out of
  a `temp-scaffold/` subfolder used only to avoid the non-empty-directory
  prompt from `create-vite`, since `.claude/` already existed here).
- `three` + `@types/three` installed. `playwright` installed as a dev
  dependency **for verification only** during this session (see "Testing setup"
  below) — not part of the shipped app.
- `npx tsc --noEmit` passes clean.

### Assets (all CC0, downloaded and verified)
- Kenney **City Kit (Roads)** — road tiles (`public/models/road/*.glb`):
  straight, bend, crossroad, end-round.
- Kenney **City Kit (Suburban)** — 4 building variants
  (`public/models/buildings/building-type-{a,b,c,d}.glb`).
- Kenney **RPG Urban Pack** (CC0, `assets-raw/rpg-urban-pack.zip`) — source of
  the player character sprite, `public/sprites/runner-{0..3}.png` (a 4-frame
  walk cycle extracted from the pack's 16×16 tile sheet; see "Latest
  session's changes" above for how it was identified and why this pack over
  others).
- **Removed this session:** Kenney **Blocky Characters** (previously
  `public/models/character/rider.glb`) and the procedural bicycle
  (`src/entities/Bicycle.ts`) — both replaced by the 2D sprite character and
  deleted (including the now-unused `public/models/character/` directory) since
  nothing referenced them anymore. `assets-raw/blocky-characters.zip` is still
  cached locally (gitignored) in case a future session wants a 3D character
  again, but nothing in the shipped app depends on it.
- **Important gotcha discovered:** each Kenney GLB references its shared
  texture via a relative `Textures/<file>.png` path *inside the GLB's own
  JSON*, not just a flat file. Initially only `.glb` files were copied into
  `public/models/`, which left every model untextured (flat gray) with a
  silent `THREE.GLTFLoader: Couldn't load texture` console warning per model.
  Fixed by also copying each pack's `Textures/` folder alongside its models:
  - `public/models/road/Textures/colormap.png`
  - `public/models/buildings/Textures/colormap.png`
  - (previously also `public/models/character/Textures/texture-a.png` for the
    3D rider GLB — removed this session along with the rest of that model,
    see above)
- Raw downloaded zips are cached in `assets-raw/` (gitignored) in case more
  Kenney variants are needed later — not shipped, just a local cache.
- Kenney's roads are exactly 1×1 world units per tile (confirmed by reading
  GLB accessor min/max bounds directly). The road network math is built
  around a `TILE_SIZE` constant in `RoadNetwork.ts` that uniformly rescales
  both tile mesh size and grid spacing — currently `2.4` (widened in an
  earlier session from the original `1`; see "Prior session's changes"
  above).

### Architecture (`src/`)
```
core/
  Input.ts          — keyboard state (WASD/arrows) + onInteract() gesture-safe hook
  AssetLoader.ts     — cached GLTFLoader wrapper (used by road/building GLBs, not the sprite)
  FollowCamera.ts    — fixed-angle orthographic camera that tracks the character's position
data/
  projects.ts        — single typed Project[] array (the extension point for future projects)
entities/
  RunnerSprite.ts    — billboarded 2D sprite character, 4-frame walk-cycle animation
  RiderController.ts — free-roam screen-relative movement (accel/decel via velocity lerp) + road-bound collision
  SignBoard.ts       — canvas-textured sign mesh + proximity trigger + window.open
world/
  RoadNetwork.ts     — road tile placement from a TileSpec[] layout + occupancy lookup
  Town.ts            — building placement filling every tile near the road network
  Ground.ts          — flat ground plane, sized off road.tileSize + town extent
  Lighting.ts        — hemisphere + directional sun light w/ shadows
ui/
  Hud.ts             — DOM-based "Press E to view →" prompt
main.ts              — wires everything together, owns the render loop
```

### Gameplay implemented
- WASD/arrow-key **free-roam movement** (`RiderController.ts`): each key maps
  directly to a fixed screen-space direction (up/down/left/right on screen),
  derived once from the camera's offset — not a car-style heading/turn model.
  Velocity lerps toward the input direction for accel/decel feel.
- Road network is a rectangular outer loop (22×14 tiles) plus interior
  cross-streets, forming a real grid of blocks, built from straight + bend +
  crossroad tiles; invisible collision keeps the character within ~0.55
  tile-units of the road centerline (`isWithinRoadBounds`), sliding along one
  axis instead of hard-stopping when a move is rejected.
- Buildings fill every tile within 2 tiles of any road (inside and outside
  the loop, several rows deep) with occasional gaps (deterministic
  hash-based placement, not random-per-reload) — dense enough to fill most of
  the visible screen at the default camera distance.
- Fixed-angle isometric orthographic camera that follows the character's
  position with damped lerp, per the user's explicit choice (position tracks,
  angle never rotates) — built so the town can grow larger than one screen
  later.
- One sign board placed for the `rental-advisor` project, positioned in
  tile-grid units (scaled by `road.tileSize`, see `data/projects.ts`).
  Proximity trigger (4.5 unit radius) shows a HUD prompt; **pressing E or
  clicking the prompt opens the project's GitHub repo URL** in a new tab.

## Known issue (in progress when stopped)

**Bug found and partially fixed:** `window.open()` was originally called from
inside `Input.consumeInteract()`, polled once per `requestAnimationFrame`
tick. Verified via a real headless-browser test that deferring `window.open`
past the initiating input event — even by one animation frame — breaks the
browser's "was this triggered by a real user gesture" tracking, causing some
browsers to silently block the popup.

**Fix applied:** `Input.ts` now exposes `onInteract(handler)`, which registers
a callback invoked *synchronously inside the real `keydown` event* for the `E`
key (see `Input.ts` and the `nearbySign?.open()` wiring in `main.ts`). This is
the architecturally correct fix and should work in real end-user browsers.

**Still open:** when testing this fix under Playwright specifically, the
instrumented `window.open` call fires with the correct URL but still returns
`null` — Playwright's Chromium has its own default popup-blocking behavior for
test isolation, separate from the general "was there a user gesture" browser
heuristic that motivated the original fix. It's not yet confirmed whether:
(a) the gesture-chain fix alone is sufficient in real Chrome/Firefox/Safari
(most likely, based on how `window.open` gesture-tracking normally works), or
(b) Playwright's specific blocking would need
`context = await browser.newContext({ ... })` with popup permissions enabled
just to *verify* it, without indicating any remaining issue in real usage.

**Next step when resumed:** re-verify by loading the running dev server in a
real, non-automated browser (not headless Playwright) and pressing E near the
sign board to confirm the tab actually opens. If it does, the fix is done and
this note can be removed. If it still doesn't, revisit `SignBoard.open()` /
`Input.onInteract` wiring.

*(Re-checked this session while verifying the driving fix: monkey-patched
`window.open` to log its calls and confirmed it still fires synchronously
with the correct repo URL on `E` after all the road/turning changes — no
regression. Still only verifiable as "fires correctly," not "tab visibly
opens," under headless Playwright; the real-browser check above is still the
open item.)*

## Other known rough edges (not yet addressed)
- **(Resolved this session)** the previous note about the rider's seated
  orientation looking off is moot now that the bicycle+rider has been
  replaced by the sprite character.
- The sprite only has one directional walk-cycle (front-facing, mirrored for
  left/right) — no distinct up/down-facing art. Moving toward/away from the
  camera reuses the same cycle. Acceptable simplification per the user, but a
  true 4-direction (or 8-direction) sprite set would look better if revisited.
- Camera zoom/offset (`FollowCamera.ts`, `OFFSET = (14,16,14)`, `viewSize =
  16`) is unchanged from the original first guess. Checked this session at
  the new road/town scale (widened `TILE_SIZE`, denser town) and it still
  reads well — buildings and road fill most of the frame — so left as-is, but
  it hasn't been deliberately tuned for the new scale, just found acceptable.
- No mobile/touch controls yet (out of scope for this iteration per the PRD).

## Noteworthy side-discovery for the user

While debugging (checking for stray processes), found that a **separate,
already-running Angular dev server** exists on this machine at
`D:\Projects\portfolio-project\rental-advisor-frontend` (port 4200, `ng serve`).
This suggests `rental-advisor` may already have a real frontend/live demo
beyond just the GitHub repo we currently link to. Worth asking the user
whether the sign board should eventually link to a deployed version of that
frontend instead of (or in addition to) the bare GitHub repo URL — this was
raised in the PRD's "Open items" section (`repoUrl` → `demoUrl` swap) but
now has a concrete candidate.

## How to resume
```bash
cd /d/threejs-portfolio
npm run dev   # Vite dev server; check if PID 264 (or similar) is already running first
```
Dev server was last confirmed running at `http://localhost:5173`. TypeScript
checks clean (`npx tsc --noEmit`). No commits have been made yet — nothing is
version-controlled (`git status` / `git init` not yet run in this directory).
