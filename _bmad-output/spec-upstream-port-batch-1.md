---
title: "上游 v0.49.181 低成本跟进：ctx_reduce 指导语、CJK 短词检索与日志脱敏"
source: "User request 2026-12-28: start porting the recommended upstream batch"
references:
  - "docs/upstream-port-candidates-2026-12-28.md"
  - "PARITY.md"
  - "upstream cortexkit/magic-context v0.49.181: packages/plugin/src/agents/magic-context-prompt.ts, packages/plugin/src/hooks/magic-context/ctx-reduce-nudge.ts, packages/plugin/src/features/magic-context/search.ts, packages/plugin/src/shared/redaction.ts"
---

## Intent & Invariants

Port the three low-risk upstream behaviors recommended for the first follow-up batch into the DSH adapter. Keep this batch independent of schema, configuration keys, host seams, and release metadata.

- **INV-1:** The `ctx_reduce` desk guidance and gentle housekeeping reminder state the upstream v0.49.139 stamping rules, adapted to DSH's tool-result-only handles; thresholds, refire rules, and the firm/urgent/sticky/channel2 reminders do not change.
- **INV-2:** Explicit `ctx_memory` searches supplement FTS with literal matches for 2–8-character Han, Hiragana, Katakana, or Hangul terms (at most four distinct terms). Automatic search hints and non-explicit searches remain unchanged, and all existing visibility, expiry, date, limit, suppression, and scoring rules still apply.
- **INV-3:** Journal writes redact secrets in summaries and structured data with the upstream redaction rules, while keeping non-secret diagnostics such as token counts, flags, and JSON object values readable. Existing journal bounds and schema remain unchanged.

**Out of scope:** `/ctx-recomp` pause/resume, data-directory permission tightening, `dsh-doctor` SQLite WAL warning, compartment-summary search, real model runs, host/Android/browser gates, package version bump, release, and git push.

**Must not change:** FTS scoring or ordering for queries without short CJK literal terms; existing reminder thresholds/refire behavior; journal store schema/queries; configuration keys; `cordis.patch.yml`; unrelated runtime behavior.

## Requirements

- **REQ-01:** The injected Magic Context desk section shall state that an agent stamps at most once per turn, at the end, by adding one `ctx_reduce` to the last batch of tool calls, naming every large item it no longer needs; it shall state that a stamp takes effect only at the next sweep, never call `ctx_reduce` on its own after the final answer, stamp in the next batch when a reminder arrives mid-turn, and stamp silently. It shall not claim that user messages carry `§N§` handles.
- **REQ-02:** The Channel 1 gentle reminder shall read: `Housekeeping: <summary> are reclaimable. In your next batch, add one ctx_reduce that names the ones you no longer need.` The firm, urgent, sticky, and Channel 2 reminder texts and all nudge thresholds/refire rules shall remain unchanged.
- **REQ-03:** The `ctx_reduce` tool description shall tell the agent to stamp at most once per turn in the last batch of tool calls, name every large item in one call, and leave small items alone. Existing queued/refused reply text and journal records shall remain unchanged.
- **REQ-04:** When an explicit memory search contains a whitespace-separated term of 2–8 characters that are all Han, Hiragana, Katakana, or Hangul, the search shall also return scoped memories whose content contains that term literally inside longer text. Terms of length 1, terms containing non-CJK characters, and terms longer than 8 characters shall not use the literal fallback. It shall use at most the first four distinct eligible terms.
- **REQ-05:** For a query with multiple eligible short CJK terms, the result shall include the scoped matches for every eligible term; a memory matching more eligible terms shall rank at least as high as a single-term match; a full-width space shall separate terms like an ASCII space. When short CJK terms and non-CJK terms are mixed, remaining non-CJK terms shall still be searched through the normal FTS path.
- **REQ-06:** Non-explicit memory searches (automatic search hints) shall not add short CJK literal fallback. CJK literal hits shall obey the same active/permanent, expiry, visibility, `from`/`to`, `visibleMemoryIds` suppression, `limit`, and fail-open rules as ordinary search hits, and shall remain available as semantic-only candidates when another hit is semantic-only.
- **REQ-07:** Journal summary and data strings shall redact secret text, including `key=value` and quoted/JSON secret values, numeric passwords under secret-naming keys, URL userinfo passwords, Bearer/API-key/authorization headers, and recognized token/key formats (OpenAI/Anthropic/GitHub/Hugging Face/AWS/Slack/Google/JWT). Non-secret scalar diagnostics (`max_tokens=4096`, `tokens.input=45000`, `hasUsageTokens=true`, `tokenWait=12s`, `unavailable`, `unknown`, `none`) and JSON object values shall remain readable; secret fields inside a JSON object shall still be redacted individually.
- **REQ-08:** Structured object values under secret-naming keys shall be redacted using the upstream key rules while token/key count fields such as `max_tokens`, `input_tokens`, `cache_key`, and `password_min_length` stay intact. Redaction shall be idempotent, and `redactData` shall keep its existing string-length (300), array (20), and depth (3) bounds.
- **REQ-09:** New journal entries shall store and mirror the redacted summary and data; existing historical journal rows shall not be rewritten. No journal schema migration shall occur.

## Verification

- **REQ-01/REQ-02:** Extend `tests/reduce-guidance.spec.ts` to assert the new desk wording, the exact gentle reminder sentence, the absence of the old "stamp as soon as..." copy, and unchanged firm/urgent/sticky/channel2 texts.
- **REQ-03:** Extend `tests/ctx-reduce-render.spec.ts` to capture the registered `ctx_reduce` description and assert the once-per-turn/last-batch/large-item/small-item wording; keep the existing reply-format tests passing.
- **REQ-04/REQ-05/REQ-06:** Extend `tests/memory-search.spec.ts` with real SQLite/FTS fixtures covering single and multiple CJK terms, full-width space, the four-term cap, limit and visible-memory suppression, automatic/non-explicit search unchanged, mixed CJK + ASCII query, visibility/date/expiry boundaries, and a semantic-only candidate case.
- **REQ-07/REQ-08/REQ-09:** Extend `tests/journal.spec.ts` with direct `redactData` cases and a real `openJournal`/mirror case asserting secrets disappear from summary, data, and mirror while counts/flags stay readable and existing bounds remain intact.
- **Repository checks:** Run `npm run typecheck`, `npx vitest run`, `npm run check:i18n`, and `npm run build` after the final edit; confirm `git diff --check` is clean. No host/Web/Android gate is required for this batch because no host seam, UI, config schema, or package payload contract changes.
- **Documentation:** Update `docs/upstream-port-candidates-2026-12-28.md` and `PARITY.md` to record that the recommended first batch was ported; do not claim the deferred candidates were implemented.
