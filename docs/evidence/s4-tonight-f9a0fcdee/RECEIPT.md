# S4 evidence: wip/s4-tonight f9a0fcdee

Docs only. No frames, no URLs, no tester content.

## Heads
- Head: f9a0fcdee7f833a8f83d25ddb14105e1b988d3e3 (wip/s4-tonight)
- Base for the gate: 3ce2056381cbd19c69e8cfbae28fb3e0c0f2f433 (A1, wip/s4-afternoon)
- Components, in merge order:
  1. A1 3ce2056381cbd19c69e8cfbae28fb3e0c0f2f433 (afternoon batch: Sheet sentence once, option name wraps, board in view after an add, Stop/Try again one chip)
  2. P1 4491b10d0d1744a9d1fd26e9380f28b14d7b8508 (AI panel conversation; on A1). The branch head starts here.
  3. A2 bfa0a369634b402a8a8713f8b01fabec1a7d8605 (no empty bar on an option with no result; on A1), merged with --no-ff into P1, which gives f9a0fcdee.

## Gate
- Command: `MINGIB=<12|11> BASEJSON=tonight/gate/base.json zsh chunked-gate.zsh <gate dir> <worktree at f9a0fcdee> <unused base tree> f9a0fcdee 3ce205638 "Tonight (A1+A2+P1) vs A1/join (dedup base)"`. Per chunk of 15 specs: `vitest run --maxWorkers=2 --no-cache --reporter=json`, with a `timeout 480`, through slot-wait.sh and heavy.sh. Then compare3.py.
- Base: the recorded head results of the join 028008688 and of A1 3ce205638, merged by merge-base.py (one entry per spec file).
- Spec set: the union of the A1, A2 and P1 targeted spec lists, 147 files.
- Result: typecheck rc 0; 147 spec files, 2131 passed, 19 failed; NEW 0, ADDED_FAILED 0, LOST_PASS 0, INHERITED 19.
- Guards: ci:guard:cycles 0, ci:guard:popups 0, ci:guard:ds:enforce 0.
- The result file is GATE-RESULT.md beside this receipt, copied byte for byte (cmp checked).

## Bundle
- Built with `scripts/olumi-core/run.sh build` at f9a0fcdee on a clean tree.
- Entry: assets/index-DM19GJW1.js, sha256 fd627e8f18c01a8f8b3448e512a5b6bc52c3e12a775e57a8cb005b142e7a0b8c
- index.html sha256 907c58dba169c8027795f9031523f8a91179c16e63ce8072001caf94c238cb8d

## Render (S4 self-render, zero provider calls)
- Rig: a real Core at 9d8ae51b2 with a scripted gated caller. The seeded board is Core's saved bike-repair draft (20 cards). One headless browser.
- Sizes: 2000x1205, 1232x704, and 1128x680 at 1.33 scale.
- Steps, all OK at each size, with every frame on entry index-DM19GJW1.js:
  - Frame opens on the landed model;
  - Sharpen box under Options;
  - decision pencil disabled with its Tip;
  - an option opens its Sheet;
  - Journey A: aim Edit posts …/edit;
  - Journey B: Add an option posts …/strategy/items;
  - rig: scripted calls only.
- Separately, A4 ran the 6-step journey on this dist with Core 08a3f7466: PASS 6/6 (A4's own receipt).
