# S4 evidence: wip/s4-a3-tracks a42139fb3

Docs only. No frames, no URLs, no tester content.

## Heads
- Head: a42139fb30a5c401c53f960da7f7fd1bc4371471 (wip/s4-a3-tracks): A3, no empty dashed track on a lane figure card that waits or has no figure. Core's words stay once in the Sheet's "Where this comes from".
- Parent and gate base: f9a0fcdee7f833a8f83d25ddb14105e1b988d3e3, which is the build now served (evidence: wip/s4-tonight-evidence 10e67cfef).
- One commit on top of the base. No merge.

## Gate
- Command: `MINGIB=<12|11> zsh chunked-gate.zsh <gate dir> <worktree at a42139fb3> <worktree at f9a0fcdee> a42139fb3 f9a0fcdee "A3 alone vs f9a0fcdee (195-spec union, base legs run)"`. The base legs were run live at f9a0fcdee, with no recorded base. Per chunk of 15 specs: `vitest run --maxWorkers=2 --no-cache --reporter=json`, with a `timeout 480`, through slot-wait.sh and heavy.sh. Then compare3.py. A disk/swap guard applied, plus an 8 GiB watchdog.
- Spec set: the same 195-spec union the P2 + A3 cut was held to (A3's face specs plus P2's chat and editor specs and their importers).
- Result: typecheck rc 0; 194 spec files ran, 2760 passed, 51 failed. NEW 1, ADDED_FAILED 0, LOST_PASS 0, INHERITED 50.
- Guards: ci:guard:cycles 0, ci:guard:popups 0, ci:guard:ds:enforce 0.
- Flake, accepted by the DL as a load flake: simple.spec 'S1 Simple draws every card…' is the one NEW. It failed once, at 1410 ms against its usual ~380 ms, under the full 195-spec load. At the same head it passed in 5 other runs: the 15-spec A3 gate, simple.spec alone ×2, and its exact gate chunk (chunk 9) ×2.
- The result file is GATE-RESULT.md beside this receipt, copied byte for byte (cmp checked).

## Bundle
- Built with `scripts/olumi-core/run.sh build` at a42139fb3 on a clean tree.
- Entry: assets/index-Nt1xnLJF.js, sha256 b541476404cf17c78caedaad7c251ac7ad85069480f994737f97b952aa23e0fa
- index.html sha256 ac6c6104ec5862845fea5e651ef87007cf069559fedb2d6cae8dd9ee43c08f60

## Render (S4 self-render, zero provider calls)
- Rig: a real Core at 9d8ae51b2 with a scripted gated caller. The seeded board is Core's saved bike-repair draft. One headless browser.
- Sizes: 2000x1205, 1232x704, and 1128x680 at 1.33 scale.
- Steps, all OK at each size, with every frame on index-Nt1xnLJF.js:
  - Frame opens;
  - Sharpen box under Options;
  - decision pencil disabled with its Tip;
  - an option opens its Sheet;
  - Journey A: aim Edit posts …/edit;
  - Journey B: Add an option posts …/strategy/items;
  - rig: scripted calls only.

## Known limit
- An unsized figure card now shows no word at rest in place of the removed box. A short gap word needs a Core field, which is parked with the panel's Core needs. "waits on: X" is not drawn.
