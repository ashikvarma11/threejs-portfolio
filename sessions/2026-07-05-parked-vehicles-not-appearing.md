# Session: parked-vehicles-not-appearing
Date: 2026-07-05
Status: done

## Decisions
- [2026-07-05 20:25] Move parked-vehicle placement from lawn-adjacent tiles to road-tile shoulders — lawn tiles were already claimed by findLots() first, starving the vehicle spawner
- [2026-07-05 20:25] Mirror addStreetlights()'s road-tile-iteration pattern instead of Town.claimed-tile pattern — vehicles now independent of the lot system

## Attempts
- [2026-07-05 20:15] Read Town.ts addParkedVehicles/findLots — code looked correct at a glance, PARKED_VEHICLE_URLS wired into load()
- [2026-07-05 20:16] Verified van/taxi/suv/truck.glb exist on disk in public/models/vehicles/
- [2026-07-05 20:16] Playwright screenshot run 1 — hit transient "Failed to fetch" in Town.load(), aborted whole scene (likely caused by ~9 stale concurrent dev-server ports from prior sessions)
- [2026-07-05 20:19] Playwright screenshot run 2 (longer wait, clean load) — fully rendered intersection with houses/fences/trees/streetlights, zero parked vehicles visible

## Results
- [2026-07-05 20:22] Root cause: addParkedVehicles() and findLots() used the identical eligibility check (roadSides.length === 1 on a non-road, non-water tile). findLots() ran first and claimed nearly every such tile as a house lawn, leaving almost nothing for addParkedVehicles to place on.
- [2026-07-05 20:25] Fix in Town.ts: addParkedVehicles() now takes tileSpecs (like addStreetlights) and places vehicles directly on straight road tiles' far shoulder (opposite side from streetlights), oriented lengthwise, independent of this.claimed — no longer competes with lot placement.
- [2026-07-05 20:25] tsc --noEmit clean after fix
- [2026-07-05 20:26] Verified via Playwright: parked taxi visible sitting statically on road shoulder across multiple drive frames, distinct from the moving drivable car; no new console errors

## Next Steps
- [ ] None — fix verified working

## Self-Feedback Log
- [2026-07-05 20:27] Score: 5/5 | Diagnosed via actual browser screenshots rather than trusting the code read-through, caught a real structural bug (two placement functions competing for the same tile pool) | First Playwright run hit a flaky fetch error from too many stale dev-server ports left running by prior sessions — should proactively kill stale dev servers at task start
