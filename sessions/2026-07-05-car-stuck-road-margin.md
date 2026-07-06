# Session: car-stuck-road-margin
Date: 2026-07-05
Status: done

## Decisions
- [2026-07-05 00:00] Raise ROAD_MARGIN 0.48→0.5 — closes dead gap between tile centers

## Attempts
- [2026-07-05 00:00] Added debug log to CarController.isWithinRoadBounds, drove car via Playwright script
- [2026-07-05 00:00] Confirmed block at tile x≈4.51 (between tile 4 and 5 centers), not a layout gap — all tiles present and marked road

## Results
- [2026-07-05 00:00] Root cause: adjacent tile coverage was [-0.48,+0.48], tiles spaced 1.0 apart, leaving 0.04-wide dead zone at every tile boundary where neither neighbor's margin reached — car halts there every ~1 tile-unit of travel
- [2026-07-05 00:00] Fix verified via Playwright: car now drives continuously past the old stopping point, no fence clipping observed in screenshot

## Next Steps
- [ ] None — issue resolved

## Self-Feedback Log
- [2026-07-05 00:00] Score: 5/5 | Found true root cause via instrumented repro rather than guessing | N/A
