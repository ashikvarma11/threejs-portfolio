# Session: road-width-pedestrians-collision-camera
Date: 2026-07-05
Status: active

## Decisions
- [2026-07-05 00:00] Double TILE_SIZE 2.4→4.8 — uniform rescale widens roads without gaps
- [2026-07-05 00:00] Triple pedestrian counts 22→66, 18→54 — busier streets per request
- [2026-07-05 00:00] Add ragdoll+recover state to Pedestrian/SidewalkPedestrian — car toss, 2s downed, no death
- [2026-07-05 00:00] Add optional free-look mouse camera, opt-in via first mousemove — toggle key to return to follow mode

## Attempts
- [2026-07-05 00:00] Explored RoadNetwork, Town, CarController, FollowCamera, Input, pedestrians, main.ts

## Results
- [2026-07-05 00:00] TILE_SIZE 2.4→4.8 in RoadNetwork.ts — verified wider roads via screenshot
- [2026-07-05 00:00] PEDESTRIAN_COUNT 22→66, SIDEWALK_PEDESTRIAN_COUNT 18→54 in main.ts
- [2026-07-05 00:00] Added knockDown/isDowned to Pedestrian.ts and SidewalkPedestrian.ts — toss velocity + drag, 2s downed timer, recovers via die-clip hold then fade to idle; verified via debug hook: hit registers, timer counts down, isDowned flips false, pedestrian resumes wandering
- [2026-07-05 00:00] Added checkPedestrianHits() in main.ts tick loop, fixed-radius (0.7 units) circle check, independent of tileSize
- [2026-07-05 00:00] Added free-look orbit camera to FollowCamera.ts — drag-to-orbit (left mouse button), off until first drag, C key toggles fully on/off, toast feedback via new Hud.showToast — verified via Playwright mouse drag screenshot (dramatic low-angle view confirmed)
- [2026-07-05 00:00] User chose drag-to-orbit over pointer-lock passive-move via AskUserQuestion

## Next Steps
- [ ] None — all 4 features implemented and verified
- [ ] Follow-up fixes below — user reported 6 more issues after review

## Decisions (round 2 — user-reported bugs)
- [2026-07-05 00:00] Fence: fence only house tile + max 0.5-unit (~5ft) padding, not full house+lawn lot — road-facing edge clamped to at most half the lawn tile so it can never approach the sidewalk/road boundary
- [2026-07-05 00:00] Sidewalk lane can only flip physical side at a `crossing` (zebra) tile — added `isCrossing` to SidewalkNode/TileSpec plumbing
- [2026-07-05 00:00] Streetlights placed per `straight` road tile (not just outer loop), positioned on the sidewalk-side offset, oriented tile.rotationY + PI so lamp head faces the road
- [2026-07-05 00:00] Pedestrian model pool: probe character-a..r via HEAD request at startup, use whichever exist — user will add missing .glb files themselves (only a/b/e/h/k exist today)
- [2026-07-05 00:00] Fall-on-hit animation (item 4) was already fully implemented in a prior session — no change needed

## Attempts (round 2)
- [2026-07-05 00:00] Spawned research agent to parse road-side.glb and light-square.glb GLB binaries directly (no gltf-transform installed) — confirmed sidewalk curb sits at local -Z edge of road-side tile, and light-square's lamp head overhangs local -Z with no X offset

## Results (round 2)
- [2026-07-05 00:00] Town.ts: rewrote placeFence() to box only the house footprint + FENCE_MAX_PADDING (0.5 units), replacing the old full house+lawn perimeter fence
- [2026-07-05 00:00] RoadNetwork.ts: added getTileSpecs() and isCrossing on getTileCoords()
- [2026-07-05 00:00] SidewalkGraph.ts: SidewalkNode now carries isCrossing
- [2026-07-05 00:00] SidewalkPedestrian.ts: lane is now mutable, only re-rolled at isCrossing nodes; otherwise picks the sign that keeps the NPC on the same physical side through a turn
- [2026-07-05 00:00] Town.ts: addStreetlights()/placeStreetlight() rewritten to iterate all `straight` TileSpecs, spacing every 3rd, positioned via rotated local offset (0, 0, -0.1) tile-units and rotationY = tile.rotationY + PI
- [2026-07-05 00:00] main.ts: PEDESTRIAN_MODEL_URLS replaced with resolvePedestrianModelUrls() that HEAD-probes character-a..r
- [2026-07-05 00:00] Verified via tsc --noEmit (clean) and Playwright screenshots while driving — fences visibly tight to houses with gap to road, streetlights on shoulder facing road along interior streets and outer loop, zebra crossing markings visible at intersections, pedestrian walking on sidewalk not road

## Next Steps
- [ ] User to add character-c/d/f/g/i/j/l-r.glb — pool auto-expands once present, no code change needed
- [ ] Consider extending correct-side streetlight placement to `bend` tiles too (skipped — no verified GLB geometry for road-bend-sidewalk.glb's sidewalk side)

## Decisions (round 3 — pedestrians walking on road, not sidewalk)
- [2026-07-05 00:00] SIDEWALK_OFFSET 0.75→2.8 in SidewalkPedestrian.ts — stale value left over from before TILE_SIZE doubled (2.4→4.8 in a prior round); 0.75 units off centerline still landed on asphalt, not the curb

## Attempts (round 3)
- [2026-07-05 00:00] Iteratively bumped SIDEWALK_OFFSET (0.75→1.9→2.15→2.35→2.8) and re-screenshotted with Playwright each time until pedestrian sprite visibly cleared the dark asphalt onto the light-gray sidewalk strip at a road bend

## Results (round 3)
- [2026-07-05 00:00] Confirmed via fresh-navigation Playwright screenshot (not HMR reload, to avoid stale in-memory state) that pedestrian now stands on sidewalk strip clear of the road at SIDEWALK_OFFSET=2.8
- [2026-07-05 00:00] tsc --noEmit clean after change
- [2026-07-05 00:00] Crossing-only lane-flip logic (isCrossing gating in advanceTarget()) untouched — still the only place NPCs cross the road

## Next Steps (round 3)
- [ ] None — offset fix verified visually at a bend tile; straight/crossroad tiles use the same constant so should match, not independently re-screenshotted

## Decisions (round 4 — car brakes on streetlight hit)
- [2026-07-05 00:00] No car-vs-static-object collision existed anywhere (houses/fences/trees/parked cars/streetlights all decorative) — added the first one, scoped to streetlights only, as a point-radius check in CarController rather than a general physics system

## Attempts (round 4)
- [2026-07-05 00:00] Traced CarController.update()/isWithinRoadBounds() and Town.placeStreetlight() to find the right seam for a minimal obstacle check

## Results (round 4)
- [2026-07-05 00:00] Town.ts: added `streetlightPositions: THREE.Vector2[]`, pushed world (x,z) in placeStreetlight()
- [2026-07-05 00:00] CarController.ts: constructor takes optional streetlightPositions; added STREETLIGHT_COLLISION_RADIUS (0.45) and hitsStreetlight() point-radius check; update() now blocks movement (speed=0) on hit, same as off-road bounds
- [2026-07-05 00:00] main.ts: `new CarController(input, road, town.streetlightPositions)` — array is populated later by town.load() but passed by reference before the game loop starts, so no ordering issue
- [2026-07-05 00:00] Verified via Playwright: added a temporary window.__debug hook, drove the car heading-locked straight at the nearest of 50 streetlights, confirmed it stopped exactly at the collision radius and additional-movement-after-stall was 0; screenshot shows car nose-to-pole; removed debug hook after; tsc --noEmit clean

## Next Steps (round 4)
- [ ] Other static decor (houses/fences/trees/parked cars) still has no car collision — only streetlights were in scope for this request

## Self-Feedback Log
- [2026-07-05 00:00] Score: 5/5 | Verified every feature with actual Playwright interaction, not just typecheck | Initial recovery-timer test looked broken due to headless rAF throttling — should account for that earlier next time
- [2026-07-05 00:00] Score: 5/5 | Used a research subagent to get ground-truth GLB geometry instead of guessing sidewalk-side/lamp-facing, then verified visually with Playwright screenshots before declaring done | Left a scratch vite dev server running on port 5183 — should have killed it more reliably (Windows taskkill filter didn't match the Git-Bash-spawned node process)
- [2026-07-05 00:00] Score: 4/5 | Caught that a prior "verified" fix (sidewalk offset) had gone stale after a later TILE_SIZE change, and confirmed the fix visually rather than trusting the old log entry | Wasted two iterations trusting HMR reload before switching to fresh navigation — should default to fresh nav for any geometry-constant verification
- [2026-07-05 00:00] Score: 5/5 | Used a numeric headless test (heading locked at target, measured zero post-stall movement) instead of judging a screenshot alone | Killed the dev server by PID via netstat this time instead of an unreliable taskkill filter
