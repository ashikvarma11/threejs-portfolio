# Creative direction pass: neon night-market visual polish

## Context

`threejs-portfolio` is a Vite + vanilla three.js portfolio where a visitor walks a low-poly character around an isometric town and discovers projects via physical sign boards. Functionally it works, but visually it's an unmodified Kenney asset dump: default sky-blue background/fog, stock grey/green materials, system-ui text, a single plain "title-only" sign board (one project populated), and no loading feedback despite async GLB loads.

The user pointed to **thibault-introvigne.com** as inspiration — confirmed via screenshots to be the *same exact genre* (isometric walk-around portfolio with a character), but with real art direction: a cohesive neon pink/teal/purple night palette with bloom-glow on emissive props, a glowing waypoint ring, bold rounded glowing typography with a diegetic name/role header and wayfinding labels, and project "sign boards" upgraded into full billboards (thumbnail image + title/role/location/date) arranged along a literal glowing timeline path.

Goal: bring this project's execution up to that level of polish, reusing the existing architecture (`SignBoard`, `projects.ts`, `Hud`, `Lighting`, `Ground`, `Town`, `AssetLoader`) rather than rewriting it, and without adding animation/framework dependencies beyond what three.js already ships (`three/examples/jsm/postprocessing/*`).

## Approach, in priority order

### 1. Color grading & mood (highest payoff, do first)
Shift the whole scene from default daylight to a cohesive tinted night palette via material-color overrides on cloned materials — the exact pattern `Town.ts`'s `TREE_TINTS`/`addTree` already uses, so this is data changes, not new logic:
- `src/main.ts`: `scene.background`/`scene.fog` from `0xaee1ff` → deep indigo/purple night tone.
- `src/world/Lighting.ts` (`createLighting`): hemisphere sky/ground → magenta/teal pair; directional "sun" → cool moonlight tone, intensity trimmed slightly (bloom will add brightness back).
- `src/world/Ground.ts`: base material color → teal/cyan.
- `src/world/Town.ts`: `LAWN_COLOR` → hot pink/magenta; `TREE_TINTS` array → purple/violet/magenta set (same hashed per-tree selection, just swap values). Add a subtle cool/lavender tint pass on buildings in `placeLot` (clone + override, same pattern) so they read as night-lit facades rather than untouched grey boxes.
- `src/world/RoadNetwork.ts` (`load()`): optional subtle dark-asphalt/blue tint pass on road tile materials, same clone approach.
- No GLB/texture re-authoring needed — verify per-asset that Kenney materials are flat-shaded (tint multiplies cleanly) rather than photo-textured.

### 2. Bloom post-processing (do second, after colors are set so thresholds are tuned against the new baseline)
Use three.js's built-in `EffectComposer` + `RenderPass` + `UnrealBloomPass` + `OutputPass` (already present in the installed `three` package's `examples/jsm/postprocessing/` — no new dependency).
- New `src/core/PostProcessing.ts` (parallel to `FollowCamera.ts`): builds the composer/passes, exposes `setSize()` wired into `main.ts`'s existing `onResize()`.
- `main.ts`: swap `renderer.render(scene, followCamera.camera)` in `tick()` for `postProcessing.composer.render()`.
- Tune `UnrealBloomPass` threshold high enough that only genuinely bright/emissive materials bloom (not the whole regraded scene).
- Make emissive: streetlight lamp heads (`Town.ts` `placeStreetlight`, clone+override `emissive`), sign board frames/glow rings (section 4), any canvas-drawn diegetic text drawn with a bright `MeshBasicMaterial`.
- Single global bloom pass is proportionate for this scene's complexity; selective/layer-based bloom is a stretch item only if global bloom bleeds onto unwanted surfaces.

### 3. Typography & diegetic UI overlay
- `index.html`: add a Google Fonts `<link>` (recommend **Poppins ExtraBold** — bold rounded sans, matches the reference's glow-friendly chunky look), keep `system-ui` fallback.
- Extend `src/ui/Hud.ts` with a persistent name/role header (e.g. `hud.showHeader(name, role)`), styled in `src/style.css` with the new font + CSS `text-shadow` neon glow — stays inside `#hud`'s existing `pointer-events: none` region like the current `.sign-prompt`.
- Restyle `.sign-prompt` with the same accent-glow treatment (keep the existing `sign-prompt-in` fade/slide keyframe as-is).
- Add a net-new movement-hint element (none exists today): small CSS-only "keycap" directional-pad graphic + "Use the keyboard to move" text, shown once and hidden after first movement (hook into `Input`'s existing callback style, e.g. via a "first move" check in `tick()`).

### 4. Project billboard upgrade
Extend the existing canvas-texture pattern in `SignBoard.ts` rather than introducing `CSS3DRenderer` — canvas-texture composites correctly with the WebGL bloom pass (section 2), whereas a separate DOM-based renderer would not be affected by it, and it avoids running a second synchronized renderer.
- `src/data/projects.ts`: extend `Project` with `role`, `location`, `dateRange`, `thumbnailUrl?` (additive, keeps existing `rental-advisor` entry valid).
- `src/entities/SignBoard.ts`: rework `createBoardTexture` to draw an optional thumbnail image plus title/role/location/date text in the new webfont (requires `document.fonts.load()` before first draw). Loading a thumbnail is async, so make `SignBoard.load()` an async method following the same convention `RoadNetwork.load()`/`Town.load()`/`RiderController.load()` already use, and add it to `main.ts`'s existing `await Promise.all([...])` orchestration.
- `src/core/AssetLoader.ts`: add a small `loadImage(url)` cached helper alongside the existing `loadGltf` cache-by-url pattern.
- Add a simple glowing ring waypoint marker per sign (flat `RingGeometry`/torus, additive-blended emissive material, slow rotation via a new `SignBoard.update(delta)` called from `tick()`) — approximates the reference's glow marker without a full particle system (explicit stretch item).
- Once projects have `dateRange`, add `src/world/Timeline.ts` (parallel to `Ground.ts`) to draw a glowing connecting line/strip along sign positions in chronological order — static line first; a lit "progress along path" shader is a stretch item.
- Populating additional real project entries (role/location/date/thumbnail) is a **content task** blocked on the user supplying that data, not a code task.

### 5. Loading screen
Cover the current silent gap in `main.ts`'s `await Promise.all([road.load(), town.load(), rider.load()])` (soon to include sign board + font-ready promises too).
- New `src/ui/LoadingScreen.ts` (same shape as `Hud.ts`): full-viewport overlay in the new palette/font with a count-based progress indicator (increment per resolved promise — simpler and sufficient given the small, known asset count; no need to plumb real byte-progress through `GLTFLoader`).
- Fade out/remove on completion using the same fade keyframe idiom as `.sign-prompt`.

## Explicitly out of scope for this pass
- GPU particle swirl effect (approximate with the simple rotating glow ring instead).
- Selective/layer-based bloom (only if global bloom bleeds after implementation).
- Timeline progress-bar shader tied to walked distance (ship static glowing line first).
- Any camera/orbit control changes (fixed isometric follow-cam stays as-is).
- Resolving the "bicycle" package name vs. actual walking character (cosmetic housekeeping, unrelated to visual polish).
- Touch/mobile controls for the new directional-pad graphic (it's a keyboard-onboarding hint, not a functional control).

## Verification
- Run the dev server (`npm run dev` / existing Vite setup) and walk the character through the town after each stage to confirm: night palette reads cohesively, bloom highlights only intended emissive elements without washing out the scene, header/HUD text is legible and appropriately glowing in both idle and near-sign states, the loading screen appears and clears correctly on a hard refresh (throttle network in devtools to confirm it's visible long enough to matter), and the upgraded sign board(s) render thumbnail + metadata correctly and still open their linked URL on interact.
- Since this is visual/UI work, testing must happen in an actual browser view, not just a type-check — confirm rendering interactively rather than relying on `tsc`/build success alone.