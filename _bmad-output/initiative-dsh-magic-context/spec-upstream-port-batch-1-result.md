---
title: "Upstream port batch 1: ctx_reduce guidance, CJK short-term search, journal redaction"
ticket: ""
source: "_bmad-output/spec-upstream-port-batch-1.md"
status: built
interactive: true
review: "medium"
review_model: "deepseek-v4.1-flash"
baseline_revision: "d9acacbe5e7f56e3852a5bef0c5240cb3094b37a"
---

## Verification & AC Proof

| ID | Implementation (file:line) | Executed Test / Command | Observed Result |
| --- | --- | --- | --- |
| INV-1 | `src/dsh/reduce-guidance.ts:128,146-182` | `npx vitest run tests/reduce-guidance.spec.ts` | Passed; `ctx_reduce` desk text and gentle reminder match the spec; thresholds/refire tests unchanged. |
| INV-2 | `src/core/memory-search.ts:43-45,220-303,432-443`; `src/dsh/memory-lane.ts:493-503` | `npx vitest run tests/memory-search.spec.ts` | Passed; explicit short-CJK literal hits respect visibility, expiry, `from`/`to`, limit, suppression, and semantic-only candidates. |
| INV-3 | `src/core/journal.ts:24,217-263,356-366`; `src/core/redaction.ts:1-490` | `npx vitest run tests/journal.spec.ts` | Passed; journal summaries, data, and mirror lines redact secrets while bounded diagnostics remain readable. |
| REQ-01 | `src/dsh/reduce-guidance.ts:167-181` | `npx vitest run tests/reduce-guidance.spec.ts -t "carries the long-term-partner frame, the stamping rules and the refire framing"` (in full suite) | Passed; stamps once per turn in the last tool batch, next sweep semantics, no standalone call after the final answer, and no user-message handles. |
| REQ-02 | `src/dsh/reduce-guidance.ts:124-132` | `npx vitest run tests/reduce-guidance.spec.ts` | Passed; exact gentle sentence present; firm/urgent/sticky/channel2 texts and nudge thresholds/refire tests unchanged. |
| REQ-03 | `src/dsh/tool-bridge.ts:459-466` | `npx vitest run tests/ctx-reduce-render.spec.ts` | Passed; capture of the registered `ctx_reduce` description asserts once-per-turn, last-batch, name-every-large-item, leave-small-items wording; reply tests pass. |
| REQ-04 | `src/core/memory-search.ts:43-45,226-235,432-443` | `npx vitest run tests/memory-search.spec.ts -t "finds a 2-8 char CJK term"` (in full suite) | Passed; 2-8 char CJK literal fallback, 1-char and non-CJK exclusions, explicit-only gating, limit, and visibility suppression covered. |
| REQ-05 | `src/core/memory-search.ts:244-299` | `npm test` (tests/memory-search.spec.ts:436,473,494) | Passed; all eligible terms match, full-width space separates terms, four-term cap holds, mixed CJK/ASCII keeps FTS, and both FTS-matched and literal multi-term hits rank above single-term hits. |
| REQ-06 | `src/core/memory-search.ts:432-443`; `src/dsh/memory-lane.ts:493-503` | `npm test` (tests/memory-search.spec.ts:404,494,524,569) | Passed; non-explicit searches stay FTS-only; date/expiry/visibility bounds and semantic-only inclusion hold; `ctx_memory` tool path forwards `from`/`to` and filters dates. |
| REQ-07 | `src/core/redaction.ts:421-490`; `src/core/journal.ts:222-228,356-366` | `npx vitest run tests/journal.spec.ts -t "redacts secrets|strips secrets"` (in full suite) | Passed; key=value/JSON/quoted/URL userinfo/Bearer/token formats redact; `max_tokens`, `tokens.input`, `hasUsageTokens`, `tokenWait`, `unavailable`, `unknown`, and `none` stay readable; JSON fields redact individually. |
| REQ-08 | `src/core/journal.ts:217-263`; `src/core/redaction.ts:179-183,469-495` | `npm test` (tests/journal.spec.ts:54,103-107) | Passed; structured objects/arrays under secret-naming keys are replaced with `<REDACTED:...>` via the key predicate without traversing the container (except the readable `tokens` count map); circular payloads stay bounded with `[depth]`; count keys, idempotence, and 300/20/3 bounds remain. |
| REQ-09 | `src/core/journal.ts:356-366` | `npx vitest run tests/journal.spec.ts -t "strips secrets"` (in full suite) | Passed; new entries store and mirror redacted summary/data; no schema migration; existing historical rows untouched. |
| Repository checks | All changed files | `git diff --check`; `npm run typecheck`; `npm test`; `npm run check:i18n`; `npm run build` | All passed: diff check clean; typecheck exit 0; 86 files / 1084 tests passed; i18n ALL PASS; build exit 0. |
| Documentation | `CHANGELOG.md:14`; `PARITY.md:28-30`; `docs/upstream-port-candidates-2026-12-28.md:3,17-22,44-46` | Read-back diff | Batch marked ported; deferred candidates remain explicitly unimplemented. |

## Review

Executed level: `medium` (independent two-pass diff and contract review plus target fix rechecks). Reviewer target: `deepseek-v4.1-flash` subagent; no fallback. Coverage: changed source/tests/docs, spec REQ-01 through REQ-09, and the real `ctx_memory` search path (`tool-bridge` -> `memorySearchForTool` -> `memorySearch.search`) and automatic hint path.

- **Round 1 verdict: NEEDS CHANGES.** Findings: (1) High, REQ-08 — structured objects/arrays under secret-naming keys were not redacted by `boundData`; fixed by container key redaction in `src/core/journal.ts` with tests for `credentials`, `api_key`, and `password` containers; (2) Medium, REQ-05 — multi-term CJK literal matches could rank below single-term relaxed-FTS matches; fixed by multi-term ranking and re-ranking with tests; (3) Medium, REQ-06 — `from`/`to` were dropped at the `memory-lane` `MemoryToolSearch` seam; fixed by adding fields and forwarding them, with a `ctx_memory` tool-path date test.
- **Round 2 fix verification verdict: NEEDS CHANGES.** Findings: (1) High, REQ-05 — FTS-matched multi-term literal memories were excluded from `multi`; fixed by classifying literal coverage across all scoped memories, skipping `multi` in the FTS/single fallback loops, and adding a spaced-token FTS-matched regression test; (2) Medium, REQ-08 — checking a container with `sanitizeConfigValue` traversed non-secret values unbounded and crashed on cycles; fixed with `secretConfigKeyPlaceholder(key)` using the key predicate only, plus a circular-payload bound test. REQ-06 forwarding was confirmed intact.
- **Round 3 targeted fix recheck verdict: APPROVE.** No findings. Confirmed: `addShortCjkTermScores` classifies FTS-matched multi-term literals into `multi`, skips them in the FTS/single loops, and re-ranks `multi` first while preserving single-term, mixed-term, `rest`, limit, and semantic behavior; `secretConfigKeyPlaceholder` avoids container traversal, scalar handling, `tokens` exception, and 300/20/3 bounds remain intact; the circular-payload test is bounded and non-throwing.
- **Rejected findings:** none.
- **Coverage gaps / unverified risks:** no host/Web/Android gate or real model run because this batch changes no host seam, UI, schema, config key, or package payload surface (per spec); deferred candidates remain unimplemented.

### Rulings

- `Ruling: multi-term CJK literal hits rank ahead of single-term hits (including full-search FTS matches) - spec REQ-05 requires a memory matching more eligible terms to rank at least as high and not be cut by limit; this deliberately differs from upstream v0.49.181's full-FTS-first ordering when a multi-term literal match also matches relaxed FTS - cost if wrong: mixed 3-8 character CJK query ordering differs from upstream.`
- `Ruling: journal container redaction uses the exported key predicate plus the reserved tokens count-map exception instead of deep-cloning via sanitizeConfigValue - keeps redaction bounded, idempotent, and cycle-safe while preserving upstream key rules and readable diagnostic counts - cost if wrong: a future upstream special key-path rule beyond the key predicate would need a matching update.`
