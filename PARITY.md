# DSH ↔ OpenCode / Pi: effective-behavior parity

This document records the **effective-behavior contract** between the DSH port
(`src/` in this repository) and the two upstream adapters — OpenCode 1/2
(`packages/plugin`) and Pi (`packages/pi-plugin`). Last comparison target as of
2026-10-30 (alignment re-verified to v0.49.30; host anchor refreshed to the
0.2.1-rc.1 desktop line on 2026-10-17): see
`docs/upstream-followup-2026-10-30.md` for the v0.46.0→v0.49.30 sweep.

> **Baseline note (2026-11-16):** The rows below were last **fully re-verified**
> to `v0.49.30` (2026-10-30). Release `0.11.2` separately followed the
> `v0.49.30 → v0.49.50` interval (375 non-merge commits) for three
> background-lane defects (see `CHANGELOG.md` 0.11.2); that was a targeted
> follow-up, not a re-walk of every row here. The decision baseline is
> `v0.49.55`; `v0.49.50 → v0.49.55` is still unswept. The latest upstream tag
> `v0.49.56` was reviewed on 2026-11-16 (`.55 → .56`, master identical): it is a
> patch with two host-specific fixes — OpenCode 2.3 hidden-helper-session wake,
> and Pi/Oh My Pi duplicate-tag repair chunking — neither of which applies to
> this port (no hidden child sessions; tags are allocated by one
> `tag_counters` upsert). No DSH change was required. Treat these rows as
> `v0.49.30`-level evidence, **not** a full `v0.49.56` parity claim; a later
> upgrade must re-walk §B/§C/§D before treating them as current.
>
> **Port-candidate review (2026-12-28):** upstream stable `v0.49.181` and the
> `ck-mc-v1.0.0-alpha` pre-release line were reviewed for new features worth
> porting; this was not a re-walk of §B/§C/§D. Candidate inventory and
> recommendations: [`docs/upstream-port-candidates-2026-12-28.md`](docs/upstream-port-candidates-2026-12-28.md).
> The first low-cost batch was then ported: `ctx_reduce` guidance and gentle
> reminder (`v0.49.127`/`v0.49.139`), explicit short-CJK literal memory search
> (`v0.49.138`/`v0.49.175`), and journal secret redaction (`v0.49.144`/`v0.49.175`).
> On 2026-12-29 the `dsh-doctor` SQLite WAL reset warning (`v0.49.96`) was
> ported; `/ctx-recomp` pause/resume and data-directory permission hardening were
> intentionally not ported, and the alpha-line summary search remains deferred.
> The other candidates stay deferred; this is still not a full parity claim.

| Item | Value |
|---|---|
| Magic Context (table last verified) | **v0.49.30** (`v0.49.30-0-g47bcd71a2`, released 2026-10-29; the alignment core is unchanged since v0.46.0 — inject-compartments/storage-memory/workspaces/search/emergency-drop/agents all 0 commits) |
| Targeted follow-up reviewed | **v0.49.50** (`v0.49.30 → v0.49.50`, 375 non-merge commits; three background-lane defects, not a full table re-walk) |
| Latest upstream reviewed | **v0.49.56** (2026-11-16; patch, no applicable DSH change — see the baseline note) |
| Decision baseline | **v0.49.55** — `v0.49.50 → v0.49.55` still not swept; `v0.49.55 → v0.49.56` reviewed with no port |
| MC store contract | shape inherited at the v95 cutover, **own lineage since 2026-10-13** (`src/core/memory-bridge.ts:45`; `MEMORY_SCHEMA_MAX_VERSION = 95`) |
| DeepSeek Harness | **Desktop 0.2.1-rc.1** (host paths below are relative to the DSH checkout) |
| Android native host | **dsh-go 1.1.0** (`e9d3239bee18029d48618c7514303bc7fa7bbf8f`); limited LOCAL device gate passed 2026-11-18 on the pre-release T23 candidate; scope below |
| DSH port | `@elvisw/dsh-magic-context` 0.18.6, own store **schema v11** (`src/core/stores.ts`) |

Scope split: `docs/dsh-plugin-upgrade-followup.md` says **how** to follow an
upgrade; this file says **where we differ**. Three verdicts are used below:

- **aligned** — same effective behavior, different plumbing;
- **host-imposed** — the DSH surface cannot express MC's mechanism; every entry
  cites the host file that constrains it;
- **intentional** — decided and recorded; do not "fix" these on an upgrade.

When a new upstream tag appears (re-clone cortexkit/magic-context as needed —
`dsh-track` is retired, see `docs/dsh-plugin-upgrade-followup.md` §0), walk the
numbered entries of §B/§C/§D and re-verify the cited lines: line numbers drift
with every refactor, the semantics behind them do not.

---

## A. Aligned effective behavior

- **Memory write contract.** 29 columns, `UNIQUE` normalized hash, promotion as
  a pure append (`docs/dsh-plugin-memory-write-contract.md`, `src/core/memory-write.ts`).
- **Fusion retrieval.** 0.7/0.3 keyword↔vector fusion, id lookup, merge rules
  (upgrade guide §4, `src/core/memory-search.ts`).
- **Historian chunking.** ≤4 consecutive blocks plus the merge instruction
  (`src/dsh/historian.ts:380`); default timeout 120 s, matching `core/policy.ts`
  (`src/dsh/historian.ts:59`).
- **Maintenance tick** — the port's slice of MC's dreamer: TTL expiry through
  the archive contract, then batched LLM verification
  (`src/core/maintenance.ts:200`, wired at `src/dsh/maintenance-wiring.ts:40`;
  first sweep 60 s after mount, then every 30 min, floor 60 s —
  `src/dsh/maintenance-wiring.ts:97`).
- **Reduce guidance.** Desk section plus the dynamic reduce context, thresholds
  copied verbatim from MC (60k/25k floors, 20/40/60 % ladder, channel 2 at ≥75 %
  and ≥50k, sticky 5 turns) — upgrade guide §4, `src/dsh/reduce-guidance.ts`.
- **Emergency fit guard (#731, upstream `selection.rs` `floor_above_ceiling`).**
  The drop lane refuses to fire when the fixed floor alone busts the window:
  `surfaceEstimate − reclaimableTokens > contextWindow` ⇒ `skipped:'cannot-fit'`,
  results preserved, no retry (`src/dsh/emergency.ts`, both call sites pass the
  whole-surface estimate).
- **Historian no-progress gate (#802, upstream e9075bfec).** After an automatic
  run that published nothing, the next automatic run waits until a surface node
  NEWER than the failed span's end exists; manual/forced spans bypass. Watermark
  is a store-meta kv entry (`historian_no_progress:<sessionId>`, own store — no
  schema change), released by a stored compartment (`src/dsh/historian.ts`).
- **User-observation production toggle (upstream d02292d0d).** Observations are
  requested only when a profile-collect sink is armed; otherwise the per-call
  USER instruction carries `<user_observation_extraction>disabled</...>` and
  asks for `"userObservations": []`. The JSON contract bytes are unchanged
  (`src/dsh/historian.ts`).

## B. Host-imposed mechanism differences

### B1. No pre-request injection seam → the decision lives in `agent/pre-step`

The DSH request is derived from the append-only log; replacements are model-only
material (`host: packages/core/session/src/surface.ts:85`). The only interception
point is the `agent/pre-step` waterfall
(`host: packages/core/agent-loop/src/agent.ts:277`, payload shape
`host: packages/core/agent/src/runtime-types.ts:320`), which is where the plugin
composes m[0]/m[1]/`<memory-updates>` and takes its pressure decision
(`src/dsh/pre-step.ts:9`, `src/dsh/seams.ts:40`).

**Consequence:** tags are durable surface content, not a wire-level rewrite.
OpenCode mutates `output.messages` and Pi returns a replacement array; neither
touches the session log. Anything the plugin writes to the surface is visible to
the model *and* the GUI, and survives as the same artifact.

### B2. `§N§` can only be stamped on tool results

Because the model face and the UI face are one surface (B1), `ctx_reduce` and the
drop / emergency lanes resolve surface tool results only, and `ctx_expand`
refuses any target whose kind is not `tool-result`
(`src/dsh/tool-bridge.ts:307`), a tag on a user message is a dead handle: it is
refused by both tools, and it pollutes the deterministic session title, which
reads the first message whose `source.kind === 'user'`
(`host: packages/session/session-title/src/normalize.ts:70` and
`host: packages/session/session-title/src/index.ts:788`).

**Consequence:** admission tagging was removed; `tools/post-execute` stamping
stays (`src/dsh/seams.ts:41`, `src/dsh/seams.ts:72`). Tool-result cards in the
transcript still carry `§N§` — a model needs the handle, and this host has no
per-request projection seam to hide it. Without a host seam this cannot be
aligned with OpenCode/Pi (see §C, `per-request projection`).

### B3. Synthetic surface nodes must carry a real source

The GUI renders only append-surface events
(`host: packages/core/session/src/surface.ts:89`, used by
`host: packages/client/ui-chat/src/client/conversation-nodes/message.ts:67`,
`.../tool.ts:303`, `.../fallback.ts:19`), and the title fallback folds the first
`kind === 'user'` message (B2). A synthetic node that claims
`{ kind: 'user' }` therefore hijacks both.

**Consequence:** the plugin emits `{ kind: 'magic-context', form: 'notice',
summary }` for session notices (`src/dsh/seams.ts:441`,
`src/dsh/session-notice.ts:104`) and `{ kind: 'compact-checkpoint', compactionId,
sourceCommandId? }` for compaction checkpoints (`src/dsh/seams.ts:457`), mirroring
the host's own shape (`host: packages/compaction/compaction/src/checkpoint.ts:19`)
so the GUI's command node correlates its card
(`host: packages/client/ui-chat/src/client/conversation-nodes/command.ts:23`).

### B4. A surface replacement may change `content` only

The host validator rejects anything else for tool results:
`tool/result surface replacement may change only content`
(`host: packages/core/session/src/surface.ts:482`). `replaceSurfaceRange`
(`src/dsh/seams.ts:474`) therefore rewrites content and leaves the appended
event's type, id and source untouched; recovery works because the original event
stays in the log.

### B5. Occupancy is read from the host projection, not recomputed

The native meter reports `projectedTokens ?? pressureTokens`
(`host: packages/client/ui-conversation/src/client/context-occupancy.ts:18`),
where `projectedTokens` is the sample plus the surface's signed movement since it
was taken (`host: packages/llm/token-meter/src/usage-projection.ts:69`,
`:215`). Recomputing occupancy from the last billing row gave a number that never
moved after a compaction.

**Consequence:** the plugin subscribes to the `sessionProjections` service
(`src/index.ts:429`) and journals the `contextPressure` key
(`src/index.ts:439`, `src/dsh/context-pressure.ts:4`), so the panel and the
native pill show the same figure.

### B6. Project identity is per call, not per turn

DSH has no OpenCode-style per-turn working directory (the session header's `cwd`
is frozen at creation), so MC's three-layer `session_projects` cannot be ported
directly. The plugin instead takes an optional `project` argument on every
`ctx_memory` action (absolute path, `git:` or `dir:` identity) and observes
foreign roots per turn in `src/dsh/project-drift.ts`.

**Consequence:** an unresolvable `project` is rejected structurally (`ok:false`)
rather than guessed; facts written without it belong to the session's project.

### B7. Configuration loading

`cordis.patch.yml` config is **replaced wholesale, not deep-merged** — every key
that must survive has to be repeated in the patch — and the plugin's `Config`
must come off the **default export**; a named-only `Config` is silently ignored
by the loader (upgrade guide §3.3).

### B8. Storage boundary

Superseded 2026-10-13: the plugin owns its corpus. `memories.db` (own
data dir, shape inherited verbatim from the upstream v95 store) is read and
written directly; `MEMORY_SCHEMA_MAX_VERSION = 95`
(`src/core/memory-bridge.ts`) guards the plugin's OWN migration lineage —
a corpus newer than the build degrades the write path to read-only. The
legacy shared `context.db` is never opened. The plugin's own runtime store
keeps its `SCHEMA_VERSION` chain (`src/core/stores.ts`). Upstream MC is
followed for FEATURES only; there is no storage-compatibility obligation.

### B9. Historian budget shape

The plugin budgets one historian run as `Math.min(600_000, timeoutMs ×
plannedCalls + merge)` (`src/dsh/historian.ts:478`); MC keeps an independent
budget structure (upgrade guide §5). Same user-visible outcome, different
arithmetic.

### B10. Android native presentation (dsh-go 1.1.0)

The phone cannot render the browser half's `shell.overlay` or settings cards, so
the same package declares a `dshGo` v1 manifest and registers a strip plus two
panels inside `ctx.inject(['dshGo'], …)`. This is presentation, not a forked
lane:

- the Context panel maps the unchanged `TelemetryService.summary(sessionId?)`
  payload the desktop pill consumes; it never recounts tokens on the phone;
- the Embedding panel maps the unchanged `EmbeddingStatus` and calls the same
  `models` / `probe` / `start` / `pause` / `resume` / `disarm` methods the Web
  route uses; model IDs are copied, never written by a second settings writer;
- native config reuses the same volatile `Config` schema, with localized
  descriptions and collapsed groups; `memory` remains undeclared on purpose;
- a committed `local` / `off` provider disarms through the parent-owned
  `loader/volatile-update` listener, even with no panel open.

Host-imposed consequences: T24 exposes the key as a `role('secret')` config
field with a sibling `role('credential-ref')` reference. The desktop form writes
the host credential store instead of requiring a `.env` file. dsh-go 1.1.0's
bridge does not yet return `credentialRef` to the App, so the native secret input
renders as unbound and disabled ([issue #1493](https://github.com/ccch1mneyyy/dsh-Go/issues/1493));
desktop key entry is verified, Android native key entry is not. The runtime
still falls back to the referenced environment variable (including
`$DSH_HOME/.env`) for headless or older hosts; the plugin reads the value only
to send the auth header. The agent, panels, config values, logs and evidence
never receive the raw key. Remote probes use the host's deferred-action protocol, the schema
form's labels come from short localized descriptions (its `labelFor` treats a
description as a title only at ≤18 runes), and the Android device gate is
separate from the desktop Web matrix. iOS is not claimed.

The [T23 device report](_bmad-output/initiative-dsh-magic-context/acceptance-android-dsh-go-2026-11-17-t23/acceptance-report.md)
records Android LOCAL memory write/recall, session-scoped context, native config,
explicit simulated embedding probe/rebuild/pause/resume, and persistence across
an engine restart. The final observed rebuild was partial (2/3), not complete.
Real embedding vendors, English
phone rendering, and mobile failure/lifecycle matrices were not tested. The
shipped local MiniLM WASM primitive itself was verified on the Android device
(384 dimensions, 891 ms for two texts; T24 probe). The T23 evidence was taken on
the pre-release T23 candidate. 0.18.0 packages the T24 candidate runtime, which
also refreshed native credential state and error copy in `go-native`/`go-view`;
that device gate predates those edits. The final tarball differs from the tested
candidate only in version and docs.

The Android local vector lane was then verified end to end on the same device with
the published 0.18.0 artifact (T25): three memories backfilled to 384-dimension
vectors under `embedding-provider:<md5>`, `ctx_memory action=search` returned
`match=hybrid` for rows matched by both lanes and `match=semantic` for the row only
the vector lane could reach (`memory.embedBackfill` was off, so the vector had to be
a stored row), and after an engine restart the shared-space gate reported
`parity: 1` with no duplicate embedding rows. See the
[T25 report](_bmad-output/initiative-dsh-magic-context/acceptance-android-dsh-go-2026-11-18-t25-local-vector/acceptance-report.md).
Chinese keyword retrieval remains weak on both hosts because `porter unicode61`
does not segment CJK; that is recorded as a separate decision item, not covered here.

## C. Not ported

| MC module | Status here | Why |
|---|---|---|
| `dreamer` — full task set (~90 files: task-executor, scheduler, lease, verify, map-memories, retrospective, primers) | tick slice only (TTL + verify) | curate/verify/expire would double-archive against this plugin's own archive path, and DSH has no cron/lease infrastructure; only the tasks that pay for themselves belong on the existing tick |
| `caveman`, `decay_render` | absent | render-side product features, no DSH surface |
| `decision_calibration`, `divergence` | absent | analysis lanes with no consumer in this host |
| `healing` | absent | relies on MC's WAL recovery sweep (see §D) |
| `reply_pages` | absent | host-specific pagination UX |
| `historian_chunk` (MC side) | replaced | the plugin implements chunk planning directly (`src/dsh/historian.ts:380`) |
| per-request projection seam | absent | it would violate the host's reconstructability rule (`host: packages/core/session/src/surface.ts:85`), which is why §B2 stays host-imposed |
| `protected_tools` holds (per-tool kept results) | absent | not ported: the lane reached v0.46.0 through introduce → revert → restore → restrict, so it is not yet a stable target. This plugin's emergency model keeps the protection *window* (`clamp(contextWindow × 5%, 8k, 64k)`) plus a count floor (`src/dsh/emergency.ts`), which is what §B's reclaim lane needs |
| `/ctx-recomp` recompaction | **ported** (different carrier) | `src/dsh/recomp.ts` + the `ctx-recomp` command: it re-runs the historian over the compartment's original span — the shadowed events are still in the log (`seams.nodesForSeqs`) — and replaces the stored digest in place. Upstream's staging promotion, placeholder rewriting and compartment lease are unnecessary here because the digest is rendered from the store, not from the wire; the placeholder node only marks the span. Upstream pause/discard/resume staging (`v0.49.89`) is intentionally not ported (2026-12-29); a failed target keeps its old digest |
| data-directory permission tightening (`v0.49.89`) | absent (intentional) | POSIX `0700/0600` tree tightening is not ported (2026-12-29): the primary host is Windows and Windows ACL behavior must not be disturbed |
| old-conversation summary search (`ck-mc-v1.0.0-alpha2` #992) | deferred | alpha-line feature; revisit only after the upstream feature leaves alpha |
| `/ctx-flush` manual queue flush | **ported** (DSH adaptation) | `src/dsh/flush-command.ts` marks current-session pending drops; the next preStep's flush lane lands them through the same helper as the automatic execute band. Upstream's separate cache-refresh/materialization signals have no DSH equivalent: the next request is assembled from the mutated session surface. No Historian, recomp, summary, force reclaim, or compartment publish |
| watermark age reclaim (`tool-reclaim`) | absent | upstream auto-drops active tool tags at or below a watermark once they are worth `AGE_RECLAIM_MIN_TOKENS`; this plugin reclaims only on model stamps and in the force band |
| historian calibration anchors (`reference-retrieval` + 60 seeds) | absent | our historian prompt carries instructions but no scored anchors, so importance calibration is guesswork here (and importance drives tier, decay and promotion) |
| tokenizer calibration, image token estimate, decision calibration | absent | accounting is `chars/4` (`src/core/compartments.ts:59`); image-heavy sessions are underestimated |
| `edit-marker` (trim old edit/write inputs) | absent | only tool-result content is rewritten (§B4), so giant `edit` diffs stay resident |
| LKG replay + degraded-pass refusal | absent (structurally unnecessary) | the wire is derived from the append-only log: a failed pass appends nothing, so there is no degraded wire to replace. The premise would return with any in-place rewrite of landed messages — see the survey §3.4 |

Adding any of these is a product decision, not an upgrade task: record the
decision here before writing code. The current ruling — MC classifies its twelve
dreamer tasks by transport (seven need an agent tool loop, four are one-shot, one
is host-only), and that host-only task, `promote-primers`, turns out to need the
whole primer pipeline (producer prompt, tables, clustering, consumer), so **no
task is queued**; vector backfill stays off — is
`docs/dsh-plugin-dreamer-vector-decision-2026-10-08.md` (its §6 corrects the
earlier "add promote-primers next" reading).

### Command surface (upstream commands checked at v0.49.59)

Upstream's six host commands are documented in
`packages/docs/src/content/docs/reference/commands.md` at v0.49.59. This port
registers six (`src/dsh/status-command.ts:52`, `src/dsh/flush-command.ts:173`,
`src/dsh/wrapup-command.ts`, `src/dsh/recomp.ts:270`,
`src/dsh/command-surface.ts:455,469`):

| Upstream command | Here | Notes |
|---|---|---|
| `/ctx-status` | supported | DSH text command; no OpenCode/Pi native dialog or overlay. |
| `/ctx-flush` | supported | Marks pending drops only; no injection-cache refresh, no Historian/recomp/model call. |
| `/ctx-recomp` | supported | Rebuilds already compacted spans; args are `all` \| `last:<n>` \| `<startSeq>-<endSeq>` over **DSH log event seq**, not upstream message ordinals; no `--upgrade` flag. |
| `/ctx-wrapup` | supported | Queues a manual historian pass over the live tail for the next pre-step; keeps the newest N eligible surface entries, lands pending drops first, skips the force band for that pass, and publishes through the normal execute lane. DSH counts surface entries, not upstream message ordinals. |
| `/ctx-dream` | absent | Requires the full dreamer task set; this port has only the TTL + verify tick slice (§C). |
| `/ctx-embed` | absent | Upstream embeds session-history compartments, project memories and git commits; this port's embedding controls cover the memory vector lane only. |
| — | `/ctx-profile` | DSH-specific extra: user-profile candidate confirm / reject / retire. |
| — | `/ctx-global` | DSH-specific extra: global-domain membership and candidate approval. |

## D. Intentional deviations — do not "fix" on upgrade

- `ctx_expand` returns the persisted original as a new tool result; the old
  placeholder and its spent tag stay (contract D1, A-only). This matches
  cortexkit's `ctx_expand`, which is also a normal tool result and does not
  rewrite the session or its placeholder. The earlier DSH fork
  `wk544863858/dsh-plugin-magic-context` did rewrite the placeholder in place
  (`replaceToolResultContent` + `markDropLanded`); that fork behavior is what
  this port deliberately drops. `tag` is primary;
  `message` is a fallback keyed by the **DSH log event seq in the current
  session** (including a shadowed event), not the upstream message number, and
  only for an already dropped item. `[compacted §C…§]` is not a tool result and is refused; no
  recovery is promised once the raw event is gone.
- `ctx_expand` ranges (`start`/`end`, `verbose`) are DSH-specific: bounds are
  inclusive **DSH log event seq**, not upstream message ordinals; there is no
  compartment-end clamp; liveness is surface-based; and both views share a
  15k token budget with no separate event cap. `verbose` uses 200-character
  per-part previews. A fully live range returns a live-surface sentence instead
  of duplicating live events; literal `[dropped §N§]` markers appear only when
  the range reads raw/shadowed history. These are documented divergences, not
  upstream parity.
- `recordRetrieval` does **not** write `updated_at` (MC does), keeping the m[0]
  digest `id:updatedAt` stable.
- Above v94 the write path degrades to read-only; `seen_count` uses `COALESCE`;
  errors surface as `{ ok: false, reason }` instead of throwing.
- Tool-result cards keep their `§N§` prefix (§B2 — architectural, not cosmetic).
- Historian `start` rows that never get a terminal row inside the process are
  repaired on remount; MC's WAL scan is the counterpart we do not port.
- Proactive 95 % band, mid-turn deferral and leases are impossible with only
  `agent/pre-step`: there is no seam between a request and its response.
- `memory.embedBackfill` defaults **off** (`src/dsh/config.ts:74`,
  `src/dsh/memory-lane.ts:106`): the in-memory fill lane costs a local model load,
  so it stays opt-in.
- Emergency reclaim rides the `agent/request-finish` waterfall (legacy
  `agent/request-error` kept for older hosts) rather than a pre-request decision
  (`src/dsh/emergency.ts:3`, `src/dsh/seams.ts:44`).
- The settings surface is a DSH-specific single seat: `settings.section` for the
  top-level **Settings → Magic Context** page. The legacy `plugins.item` /
  `plugins.row.config` card is removed; a host without `settings.section` has no
  card. Upstream has no DSH slot model; the stored contract is still the optional
  `historian.reasoningEffort` string, and an unadvertised id is passed through
  unchanged (the provider remains the authority). See
  `docs/dsh-plugin-settings-ui-contract.md`.

## E. Pending parity (observation, no verdict yet)

- Historian done-rate under long sessions.
- `verify` quota rejections (provider 429) surfacing as `llm-failed` tick reasons.
- `project-drift` frequency — decides whether per-fact ownership or a DSH
  `session_projects` equivalent is worth building.
- Physical TTL cleanup (rows archived, bytes still on disk) — awaits a ruling.
- Storage-compat observations R3–R9 from the MC↔DSH audit (TTL asymmetry,
  owned-path equality, git-fault fallback, symlinked dirs, missing embeddings).
