# Rework status

Each session appends its notes under its own heading.

## Owner checklist (when you are back)

- [ ] Run the wipe right before merging: `cd web && npm run reset-tabs -- --user <you> --confirm`
- [ ] Local test on the Android emulator and on your phone (notifications)

## 8. Product roadmap

- Done: `docs/ROADMAP-2027.md` — state after the rework per area (with gaps),
  principles, Now/Next/Later with why/size/dependency, risks, and self-use metrics
  (no analytics SDKs). Documentation only; no app code changed.
- Not done: the metrics that need new fields (`source` on writes, a notification
  log) are listed as part of MCP phase 2 and notifications quality, not built.
- Owner: reorder the Now/Next/Later tables to taste; the Play Store steps in
  `RELEASING.md` are still the blocker for the Play presence item.
