/**
 * The preStep band: the real-user-turn counter, cross-project drift
 * observation, maintenance identity registration, and the pressure decision
 * with its execute-band management pass. Moved verbatim out of index.ts; the
 * closure locals the body used are now the destructured fields of
 * {@link PreStepDeps} so the moved code keeps its names.
 *
 * Admission stamps nothing. §N§ handles belong to tool results (index.ts, on
 * `tools/post-execute`), the only content the reclaim lanes can resolve — a
 * handle on a user message or on a host-injected context node is dead weight
 * that also leaks into the record and the derived title (see preStepListener).
 *
 * Also home to the reduce-guidance SystemPrompt injection (the desk section
 * and the Channel 1/2 dynamic context) — the other half of the guidance band.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { AdapterStores } from '../core/stores.ts'
import type { Journal } from '../core/journal.ts'
import { decidePass, pressurePercent, pressureWindowTokens, type PressurePolicy } from '../core/policy.ts'
import { PROFILE_M0_BUDGET_TOKENS, resolveIdentitySpec } from '../core/memory-bridge.ts'
import type { MemoryFact } from '../core/memory-categories.ts'
import { errText } from '../core/types.ts'
import { estimateTokens } from '../core/compartments.ts'
import {
  DSH_EVENTS,
  type PreStepEnterDecision,
  type PreStepPayload,
  type Session,
  type UserMessage,
  enumerateSurfaceNodes,
  enumerateSurfaceToolResults,
  requestContextOf,
  wireStrandedResults,
} from './seams.ts'
import { repairWirePairing, runManagementPass } from './management-pass.ts'
import { landPendingDrops } from './drop-landing.ts'
import { syncMachineDomain } from '../core/machine-domain.ts'
import {
  historianInFlight,
  runHistorian,
  type HistorianDeps,
  type HistorianLlm,
} from './historian.ts'
import {
  clearWrapupMarker,
  planWrapupRange,
  readWrapupMarker,
  writeWrapupMarker,
  WRAPUP_MAX_ATTEMPTS,
  type WrapupMarker,
} from './wrapup-command.ts'
import {
  buildChannel1Reminder,
  buildChannel2Reminder,
  buildDeskSection,
  decideReduceNudge,
  type ReduceNudgeTracker,
} from './reduce-guidance.ts'
import { appendSessionNotice } from './session-notice.ts'
import { detectProjectDrift } from './project-drift.ts'
import type { MagicContextDshConfig } from './config.ts'
import type { MemoryLane } from './memory-lane.ts'
import { liveBoolean, liveRoute, liveString } from './volatile.ts'
import { planSearchHint, type SearchHintTracker } from './search-hint.ts'

function sameSeqList(left: readonly number[], right: readonly number[]): boolean {
  return left.length === right.length && left.every((seq, index) => seq === right[index])
}

/** Identities shared by the preStep, the maintenance sweep and the panel. */
export interface PreStepProjects {
  /** Every identity this process has actually served (sweep scope). */
  seenIdentities: Set<string>
  /** Session → project identity, so panel stats answer for the viewed project. */
  sessionIdentity: Map<string, string>
}

export interface PreStepDeps {
  ctx: Context
  config: MagicContextDshConfig
  stores: AdapterStores
  journal: Journal | undefined
  /** The LLM seam (declared inject); the historian's auxiliary call uses it. */
  llm: HistorianLlm | undefined
  reduceTracker: ReduceNudgeTracker
  lane: MemoryLane
  projects: PreStepProjects
  /** Sessions already announced, so the journal gets exactly one first-seen row. */
  seenSessions: Set<string>
  /** Live thresholds: a settings-form edit reaches the next pass immediately. */
  activePolicy: () => PressurePolicy
  /** Auto-search hint state: one hint per user turn, shared across preSteps. */
  searchHints?: SearchHintTracker
  /**
   * Records the main conversation's latest provider/model route, so the
   * maintenance lane can follow it (an explicit pin still wins). Optional so
   * drift tests and stand-alone constructions stay unchanged.
   */
  noteSessionRoute?: (route: { provider: string; model: string }) => void
  /**
   * Compaction-engine mount/unmount, invoked at EVERY pre-step so the live
   * `registerCompactionEngine` flag follows a settings-form toggle without a
   * restart (volatile commits never remount the plugin, so the old
   * mount-time branch made the form's switch a dead option). Optional for the
   * same reason as {@link noteSessionRoute}. Must not throw.
   */
  reconcileEngine?: () => void
}

/**
 * The newest REAL user prompt in this request, for the auto-search hint. Host
 * context nodes and this adapter's own entries are user-role messages too, so they
 * are skipped by their markers instead of by role alone.
 */
function latestUserPromptText(
  messages: readonly unknown[],
): { readonly text: string; readonly turnKey: string } | undefined {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index] as { id?: unknown; role?: unknown; content?: unknown } | undefined
    if (message === undefined || message.role !== 'user' || !Array.isArray(message.content)) continue
    const text = (message.content as Array<{ type?: string; text?: unknown }>)
      .filter(block => block.type === 'text' && typeof block.text === 'string')
      .map(block => block.text as string)
      .join('\n')
    if (text.trim().length === 0) continue
    if (text.includes('<magic-context>') || text.startsWith('Magic Context ·')) continue
    return { text, turnKey: typeof message.id === 'string' ? message.id : text.slice(0, 64) }
  }
  return undefined
}

/** The seam-local listener shape (kept here so upstream renames touch one file). */
export type PreStepListener = (
  payload: PreStepPayload,
  next: () => Promise<PreStepEnterDecision | { kind: 'reject' }>,
) => Promise<PreStepEnterDecision | { kind: 'reject' }>

export function preStepListener(deps: PreStepDeps): PreStepListener {
  const { ctx, config, stores, journal, llm, reduceTracker, lane, projects, seenSessions, activePolicy } = deps
  const { seenIdentities, sessionIdentity } = projects
  const { memoryRecall, memoryWriter, profileWriter, visibleMemoryIdsBySession } = lane
  /** Consecutive defers per session, keyed by reason, to log transitions only. */
  const deferStreak = new Map<string, { reason: string; count: number }>()
  /** One-shot flag: a drifted pre-step payload must warn once, not every step. */
  let payloadDriftWarned = false

  return async (payload: PreStepPayload, next): Promise<PreStepEnterDecision | { kind: 'reject' }> => {
    // Engine mount/unmount rides the step band: reconcile is two boolean
    // reads when nothing changed and must never fail the turn.
    deps.reconcileEngine?.()
    const decision = await next()
    if (decision.kind !== 'enter') return decision
    // Shape-tolerant identity read: this line sits BEFORE every fail-open band
    // below, so a host refactor that drops `agent` from the pre-step payload
    // (the agent dispatcher injects it today) would otherwise throw into the
    // host's waterfall and fail the whole turn. Skipping this step's adapter
    // work degrades to "adapter idle" instead; the doctor heartbeat is what
    // surfaces the drift durably.
    const sessionId = payload.agent?.session?.id
    if (sessionId === undefined) {
      if (!payloadDriftWarned) {
        payloadDriftWarned = true
        journal?.error('error', 'pre-step payload has no agent.session.id — adapter bands skipped this step (host payload drift?)', { scope: 'pre-step' })
      }
      return decision
    }
    // Admission stamps NOTHING — deliberately. `ctx_reduce` and the drop /
    // emergency lanes resolve tags against surface TOOL RESULTS; `ctx_expand`
    // resolves the persisted tag record and its call's original event, so it
    // needs no live placeholder. A handle on a user message or on a
    // host-injected context node (runtime-context, skill-catalog, time-context)
    // could never be acted on: `ctx_reduce` would answer "no such tool-output
    // tag on the current surface", and `ctx_expand` would answer "not a
    // tool-result tag". Unlike opencode/pi — which stamp a throwaway per-call
    // array, so the stamp never reaches the record — DSH has ONE surface shared
    // by the model and the UI, and no wire-only seam. A dead handle is not
    // free: it shows up in the conversation transcript, and `session-title`
    // derives its deterministic fallback from the first `source: 'user'`
    // message, so it becomes the session title too (measured live: seq 9
    // `§1§ …` -> seq 15 `title: "§1§ 一个新的问题：现在会话"`). Only tool
    // results carry handles; the stream is untouched.
    const messages = decision.messages
    // Manual `/ctx-flush`: the command only persisted markers. Land them here,
    // before the pressure decision, so the NEXT request sees the placeholders
    // even when the ordinary execute band would defer. This is the same landing
    // helper the automatic pass uses; it never starts a Historian or a summary.
    // `flushLanded` also makes the pressure reading stale: the surface changed
    // after that reading, so the same turn's force band must not reclaim a
    // second batch against it.
    let flushLanded = false
    const replacedTags: number[] = []
    const generationBeforeFlush = payload.agent.session.surface?.replaceGeneration
    try {
      const flushTags = deps.stores.listFlushRequestedDrops(sessionId)
      if (flushTags.length > 0) {
        const landing = landPendingDrops({
          session: payload.agent.session,
          sessionId,
          stores: deps.stores,
          tags: flushTags,
          journal: deps.journal,
          onReplaced: tag => {
            flushLanded = true
            replacedTags.push(tag)
          },
        })
        flushLanded = flushLanded || landing.landed.length > 0
        deps.stores.clearFlushRequests(sessionId, flushTags)
      }
    } catch (error) {
      // Keep the markers so a later preStep can retry; the command already
      // told the user the change is pending, not applied. No session notice is
      // appended: the flush lane must not mutate the surface outside landing.
      deps.journal?.warn(
        'error',
        `flush landing failed: ${errText(error)}`,
        { scope: 'flush', replacedTags },
        sessionId,
      )
    } finally {
      // A partial landing can throw after replacing a node but before the
      // caller sees `landing`; the surface generation is the authoritative
      // signal that this turn's pressure reading is stale.
      if (generationBeforeFlush !== undefined
        && payload.agent.session.surface.replaceGeneration !== generationBeforeFlush) {
        flushLanded = true
      }
    }
    // Reduce guidance (desk section + Channel 1/2) is wired through the
    // SystemPrompt service below — a static section and a dynamic context —
    // not by rewriting messages here. The only preStep duty is the REAL USER
    // TURN counter the sticky refire gap needs: observing the newest message
    // id is idempotent per step, so repeated preSteps on one turn count once.
    if (liveBoolean(config.reduceGuidance, true)) {
      try {
        const newest = messages.at(-1)
        if (newest !== undefined) reduceTracker.observeUserMessage(sessionId, newest.id)
      } catch {
        // counting is advisory; never fail the turn for it
      }
    }

    // Auto-search hint (upstream `auto-search-runner`): one hint per user turn,
    // built from the user's own words. Awaited, because the hint has to ride
    // the request it was computed for, but every path is fail-open and the
    // search carries its own deadline.
    //
    // The hint does NOT append to the session here. This waterfall band runs
    // BEFORE the host writes step/start and the first system/message, so a
    // direct append on a fresh session's first step took surface node 0 and the
    // loader rejected the log on replay (the 2026-10-09 protected-head
    // incident). The hint instead travels inside the admitted batch: the
    // appendix below joins `decision.messages`, which the host persists after
    // its own system-prompt commits — the head always lands first, on every
    // turn, and the hint still rides this request. First-half stopgap (skip
    // while the surface was headless) retired by this carrier change.
    let hintAppendix: UserMessage | undefined
    if (deps.searchHints !== undefined && liveBoolean(config.searchHint, true)) {
      try {
        const prompt = latestUserPromptText(messages)
        if (prompt !== undefined) {
          const outcome = await planSearchHint(
            {
              search: lane.searchForSession,
              tracker: deps.searchHints,
              ...journal === undefined ? {} : { journal },
            },
            { sessionId, session: payload.agent.session, text: prompt.text, turnKey: prompt.turnKey },
          )
          if (outcome.action === 'hinted') hintAppendix = outcome.message
        }
      } catch {
        // a hint is an optimisation; never fail the turn for it
      }
    }

    // Cross-project drift observation: the turn's own text is the only signal
    // DSH gives about WHERE work is happening (there is no per-turn working
    // directory). Foreign git roots in the newest message get one warn-level
    // journal row per turn — the data that quantifies how often cross-project
    // sessions actually happen (and whether facts land in the wrong project).
    try {
      const newestMessage = messages.at(-1)
      const driftText = newestMessage === undefined
        ? ''
        : newestMessage.content
          .map(block => (block.type === 'text' && typeof block.text === 'string' ? block.text : ''))
          .join('\n')
      if (driftText.length >= 8) {
        const drift = detectProjectDrift(driftText, payload.agent.session.header.cwd)
        if (drift !== undefined) {
          journal?.warn('project-drift', `cross-project work observed (${String(drift.foreignRoots.length)} foreign root(s))`, {
            sessionRoot: drift.sessionRoot,
            foreignRoots: drift.foreignRoots,
          }, sessionId)
        }
      }
    } catch {
      // observation only; never fail the turn for it
    }

    // Register the session's project identity for the maintenance sweep HERE,
    // not only in the pass-execute branch: a quiet conversation never crosses
    // the compaction threshold, and the sweep then had no identity to serve —
    // every tick spun empty (measured live 18:24, zero maintenance rows after
    // a remount despite an active session).
    try {
      const projectSpec = config.memory?.project ?? payload.agent.session.header.cwd
      const memoryIdentity = projectSpec === undefined ? undefined : resolveIdentitySpec(projectSpec)
      if (memoryIdentity !== undefined) {
        seenIdentities.add(memoryIdentity)
        sessionIdentity.set(sessionId, memoryIdentity)
        if (sessionIdentity.size > 512) {
          const oldest = sessionIdentity.keys().next().value
          if (oldest !== undefined) sessionIdentity.delete(oldest)
        }
      }
    } catch {
      // registration is advisory; never fail the turn for it
    }

    // ── Pressure decision + the execute-band management pass (Phase 1 + 2) ──
    // The session surface is mutated only inside the execute band or the
    // explicit `/ctx-flush` lane above: the execute band is where a priced
    // bust buys reclaim (MC's "drops land on the next bust cycle", translated
    // to durable surface); flush is the user's explicit exception.
    try {
      if (!seenSessions.has(sessionId)) {
        seenSessions.add(sessionId)
        journal?.info('session-first-seen', 'session first seen by the adapter', {
          turn: payload.turn,
          step: payload.step,
        }, sessionId)
      }
      const latest = stores.latestUsage(sessionId)
      const context = requestContextOf(payload.agent.session)
      // Live thresholds: a settings-form edit reaches this pass immediately.
      const policy = activePolicy()
      // A route that discloses no window is scheduled against the assumed one:
      // an undefined denominator defers 'no-window' on every step, so the
      // execute band — and every drop waiting behind it — would never open.
      const pressureWindow = pressureWindowTokens(context.contextWindow, policy)
      const pressure = pressurePercent(latest, pressureWindow)
      // A reading recorded before the injected surface last changed measures a
      // prompt that no longer exists (a compartment landed / the baseline was
      // re-frozen after it). It remains the only size signal for the pass
      // decision, but the force band must not reclaim against it — that is how
      // compaction ends up dropping a second batch of content for nothing.
      const historyChangedAt = stores.latestHistoryChangeAt(sessionId)
      const pressureStale = flushLanded || (latest !== undefined && historyChangedAt !== undefined
        && historyChangedAt > latest.recordedAt)
      // A queued /ctx-wrapup request forces one execute pass even below the
      // pressure bands. The marker itself is the queue; the command never calls
      // the model. Read it live so a malformed row cannot wedge the turn.
      let wrapup: WrapupMarker | undefined
      try {
        wrapup = readWrapupMarker(stores, sessionId)
      } catch (error) {
        journal?.warn('wrapup', `wrapup marker read failed: ${errText(error)}`, {}, sessionId)
      }
      const pass = wrapup === undefined
        ? decidePass({
          latest,
          pressure,
          now: Date.now(),
          policy,
          // Iron rule: a stranded tool_result 400s every strict-provider request,
          // so it forces the execute band regardless of pressure.
          wireDefects: wireStrandedResults(payload.agent.session).length,
        })
        : { kind: 'execute' as const, reason: 'wrapup-pending' as const }
      const usage = latest === undefined ? undefined : {
        input: latest.inputTokens ?? 0,
        cacheRead: latest.cacheReadTokens ?? 0,
        cacheWrite: latest.cacheWriteTokens ?? 0,
      }
      if (context.provider !== undefined && context.model !== undefined) {
        deps.noteSessionRoute?.({ provider: context.provider, model: context.model })
      }
      const basePassData = {
        reason: pass.reason,
        pressure: pressure === undefined ? undefined : Number(pressure.toFixed(1)),
        // Visible in the pass row: a stale reading explains why a high
        // percentage did not reclaim (see the force-band guard).
        ...pressureStale ? { pressureStale: true } : {},
        // The denominator the decision actually used, flagged when it was the
        // assumption rather than the route's own reading.
        contextWindow: pressureWindow,
        ...context.contextWindow === undefined ? { contextWindowAssumed: true } : {},
        route: context.provider === undefined || context.model === undefined
          ? undefined
          : `${context.provider}/${context.model}`,
        usage,
      }
      if (pass.kind === 'execute') {
        // The project identity is resolved once per pass (the git lookup is
        // cached for the process). An explicit `git:`/`dir:` value is already
        // an identity; only a directory has to be resolved.
        const projectSpec = config.memory?.project ?? payload.agent.session.header.cwd
        const memoryIdentity = projectSpec === undefined
          ? undefined
          : resolveIdentitySpec(projectSpec)
        // The maintenance sweep maintains every identity this process has
        // actually served (the configured project is added unconditionally),
        // and the session→identity map scopes the telemetry panel's stats to
        // the project the viewed conversation is working on.
        if (memoryIdentity !== undefined) {
          seenIdentities.add(memoryIdentity)
          if (sessionId !== undefined) {
            sessionIdentity.set(sessionId, memoryIdentity)
            if (sessionIdentity.size > 512) {
              const oldest = sessionIdentity.keys().next().value
              if (oldest !== undefined) sessionIdentity.delete(oldest)
            }
          }
        }
        // WP10: keep the machine domain's membership in step with the projects
        // this process has actually served, BEFORE the recall resolves peers —
        // otherwise a project's first pass would read the domain without being
        // in it. Idempotent, and a no-op until `memory.global.machine.enabled`.
        if (memoryRecall !== undefined) {
          syncMachineDomain(stores, {
            identities: [...seenIdentities],
            config: {
              ...config.memory?.global?.machine?.enabled === undefined
                ? {}
                : { enabled: liveBoolean(config.memory?.global?.machine?.enabled, true) },
              ...config.memory?.global?.machine?.excludeProjects === undefined
                ? {}
                : { excludeProjects: config.memory.global.machine.excludeProjects },
            },
            now: Date.now(),
          })
        }
        const memories = memoryRecall?.recall({
          ...projectSpec === undefined ? {} : { project: projectSpec },
          domainProjects: config.memory?.domainProjects,
          shareCategories: config.memory?.shareCategories,
          budgetTokens: policy.memoryBudgetTokens,
          limit: policy.memoryLimit,
          // B2 (MC m0_compose.rs:104-116): the frozen prefix evaluates expiry
          // against the HARD-rebuild clock — a row expiring mid-cycle must not
          // bust the cache. The next HARD rebuild re-composes with a live clock
          // and freezes the new time.
          now: stores.baselineState(sessionId)?.frozenAt ?? Date.now(),
          // The additive lane: everything above the stored watermark is an
          // in-session addition and renders in m[1], keeping m[0] byte-stable.
          ...stores.baselineState(sessionId)?.maxMemoryId === undefined
            ? {}
            : { maxMemoryId: stores.baselineState(sessionId)?.maxMemoryId },
          // S(t) decay scoring (schema v7): the sidecar stats + live config;
          // `enabled` inside gates the ranking takeover, stats always ride.
          ...memoryIdentity === undefined ? {} : { scoring: lane.memoryScoring(memoryIdentity) },
        })
        // WP8: the user profile. Its own read with its own watermark — the
        // profile is unaffected by project identity, and this lane can be
        // switched off (`memory.global.user.render`, default true) without
        // touching memory recall at all.
        const profileEnabled = liveBoolean(config.memory?.global?.user?.render, true)
        const profile = !profileEnabled || memoryRecall === undefined
          ? undefined
          : memoryRecall.profileRecall({
            // Frozen-prefix discipline, same as memory recall: the m[0] profile
            // evaluates against the HARD-rebuild clock, not a live one.
            now: stores.baselineState(sessionId)?.frozenAt ?? Date.now(),
            budgetTokens: PROFILE_M0_BUDGET_TOKENS,
            ...stores.baselineState(sessionId)?.profileWatermark === undefined
              ? {}
              : { maxId: stores.baselineState(sessionId)?.profileWatermark },
          })
        // A2 (MC getVisibleMemoryIds): the ids the injected block renders NOW
        // are what ctx_memory search suppresses as already-visible. Replaced
        // per pass, process-memory only, fail-open when absent.
        if (memories !== undefined) {
          visibleMemoryIdsBySession.delete(sessionId)
          visibleMemoryIdsBySession.set(sessionId, new Set<number>([
            ...memories.rows.map(row => row.id),
            ...memories.newRows.map(row => row.id),
          ]))
          if (visibleMemoryIdsBySession.size > 256) {
            const oldest = visibleMemoryIdsBySession.keys().next().value
            if (oldest !== undefined) visibleMemoryIdsBySession.delete(oldest)
          }
        }
        // S(t) sidecar (schema v7): recall injections strengthen the rows for
        // future ranking, and the orphan sweep drops stats rows whose memory
        // left the visible pool. Shadow collection — runs whether or not the
        // ranking takeover is enabled. Fail-open: scoring stats are advisory.
        if (memories !== undefined && memoryIdentity !== undefined) {
          try {
            const statsNow = Date.now()
            for (const row of memories.rows) stores.recordMemoryEvent(memoryIdentity, row.id, 'injection', statsNow)
            for (const row of memories.newRows) stores.recordMemoryEvent(memoryIdentity, row.id, 'injection', statsNow)
            const knownIds = new Set<number>(memories.eligibleIds)
            for (const row of memories.newRows) knownIds.add(row.id)
            stores.pruneMemoryStats(memoryIdentity, [...knownIds])
          } catch {
            /* scoring stats are advisory */
          }
        }
        // The watermark is read straight from the store, so a HARD rebuild can
        // freeze it even when this pass recalled no rows at all (the first
        // pass of a fresh session, which is exactly when it matters).
        const currentMaxMemoryId = memoryRecall?.maxMemoryId(projectSpec) ?? 0
        // The NON-additive lane (contract §6): `memory_mutation_log` rows above
        // the frozen cursor render as `<memory-updates>` in the m[1] region, so
        // an update/archive/supersede reaches the model without rebuilding m[0].
        // `afterId` is the cursor frozen by the last HARD rebuild (0 for a
        // session that never folded), and the epoch fingerprint is passed on
        // EVERY pass: management-pass only flags an epoch change when both the
        // previous fingerprint and this one are present.
        const mutations = memoryRecall?.mutations({
          ...projectSpec === undefined ? {} : { project: projectSpec },
          domainProjects: config.memory?.domainProjects,
          shareCategories: config.memory?.shareCategories,
          afterId: stores.baselineState(sessionId)?.maxMemoryMutationId ?? 0,
          limit: policy.memoryLimit,
          now: Date.now(),
        })
        if (memories !== undefined && (memories.lines.length > 0 || memories.newLines.length > 0)) {          journal?.info(
            'memory-recall',
            `recalled ${String(memories.rows.length)} project memories into m[0]`
              + `${memories.newLines.length > 0 ? `, ${String(memories.newLines.length)} new in m[1]` : ''}`,
            {
              rows: memories.rows.length,
              newRows: memories.newLines.length,
              digest: memories.digest.slice(0, 12),
              budgetTokens: policy.memoryBudgetTokens,
              estTokens: memories.lines.reduce((total, line) => total + estimateTokens(line), 0),
              identity: memories.identity,
              maxMemoryId: memories.currentMaxMemoryId,
              domains: memories.domains,
              members: memories.members?.length,
              projects: [...new Set(memories.rows.map(row => row.projectPath.slice(0, 24)))],
            },
            sessionId,
          )
        }
        if (profile !== undefined && (profile.lines.length > 0 || profile.newLines.length > 0)) {
          journal?.info(
            'profile-recall',
            `injected ${String(profile.lines.length)} profile row(s) into m[0]`
              + `${profile.newLines.length > 0 ? `, ${String(profile.newLines.length)} new in m[1]` : ''}`,
            {
              rows: profile.rows.length,
              newRows: profile.newRows.length,
              digest: profile.digest.slice(0, 12),
              watermark: stores.baselineState(sessionId)?.profileWatermark,
              currentMaxId: profile.currentMaxId,
              estTokens: profile.lines.reduce((total, line) => total + estimateTokens(line), 0),
            },
            sessionId,
          )
        }
        // The generation pin is a live settings-form field: re-read it every
        // pass, and treat a half-filled pair as "follow the session route".
        const generationRoute = liveRoute(config.historian?.provider, config.historian?.model)
        const generationEffort = liveString(config.historian?.reasoningEffort, '').trim()
        // Auto follows the session route; the effort still applies. Only when
        // neither a pin nor a live session route exists is there nothing to
        // attach it to.
        const sessionRoute = context.provider === undefined || context.model === undefined
          ? undefined
          : { provider: context.provider, model: context.model }
        const historianBaseRoute = generationRoute ?? sessionRoute
        const historianRoute = historianBaseRoute === undefined
          ? undefined
          : generationEffort === ''
            ? historianBaseRoute
            : { ...historianBaseRoute, reasoningEffort: generationEffort }
        const profileCollectSink = profileWriter === undefined || profileWriter.status.ok !== true
          || !liveBoolean(config.memory?.global?.user?.collect, true)
          ? undefined
          : (collect: {
            sessionId: string
            observations: readonly string[]
            compartmentStart: number | null
            compartmentEnd: number | null
          }) => profileWriter.recordCandidates(collect)

        // ── /ctx-wrapup: one manual historian, then the normal execute lane ──
        // The marker is the queue. The command never calls the model; this pass
        // owns the route/recall/profile inputs and therefore the only correct
        // place to run the historian and publish its compartment.
        let wrapupActive: WrapupMarker | undefined = wrapup
        let wrapupCompartmentId: number | undefined
        let wrapupRange: ReturnType<typeof planWrapupRange>
        if (wrapupActive !== undefined) {
          const attempted: WrapupMarker = { ...wrapupActive, attempts: wrapupActive.attempts + 1 }
          try {
            writeWrapupMarker(stores, sessionId, attempted)
            wrapupActive = attempted
          } catch (error) {
            try { clearWrapupMarker(stores, sessionId) } catch { /* best effort */ }
            journal?.warn('wrapup', `wrapup marker could not persist attempts: ${errText(error)}`, {}, sessionId)
            wrapupActive = undefined
          }
          if (wrapupActive !== undefined && wrapupActive.attempts > WRAPUP_MAX_ATTEMPTS) {
            try { clearWrapupMarker(stores, sessionId) } catch { /* best effort */ }
            journal?.warn('wrapup', `wrapup stopped after ${String(WRAPUP_MAX_ATTEMPTS)} attempts`, {
              attempts: wrapupActive.attempts,
            }, sessionId)
            wrapupActive = undefined
          }
        }
        if (wrapupActive !== undefined) {
          if (wrapupActive.compartmentIds.length > 0) {
            wrapupCompartmentId = wrapupActive.compartmentIds[wrapupActive.compartmentIds.length - 1]
          } else if (llm === undefined || liveBoolean(config.historianEnabled, true) === false) {
            try { clearWrapupMarker(stores, sessionId) } catch { /* best effort */ }
            journal?.warn('wrapup', 'wrapup dropped: the historian is unavailable or disabled', {}, sessionId)
            wrapupActive = undefined
          } else if (historianInFlight(sessionId) !== undefined) {
            journal?.info('wrapup', 'wrapup waiting: a historian run is already in flight', {}, sessionId)
          } else {
            try {
              const landing = landPendingDrops({
                session: payload.agent.session,
                sessionId,
                stores,
                tags: stores.listPendingDrops(sessionId),
                ...journal === undefined ? {} : { journal },
              })
              const repaired = repairWirePairing({
                session: payload.agent.session,
                sessionId,
                ...journal === undefined ? {} : { journal },
              })
              const baselineNodeSeq = stores.baselineState(sessionId)?.nodeSeq
              const nodesNow = enumerateSurfaceNodes(payload.agent.session)
              const coveredNow = stores.coveredSeqs(sessionId)
              // A previous attempt may have stored a compartment but failed to
              // persist its ID. Its own covered seqs make the normal planner
              // no-op, so try each recent compartment with its own claims
              // removed. Adopt only an exact span match; an unrelated automatic
              // run must never satisfy a manual wrapup silently.
              const recent = stores.listCompartments(sessionId)
                .filter(compartment => compartment.createdAt >= wrapupActive!.requestedAt)
                .filter(compartment => compartment.landedReason === undefined)
                .sort((left, right) => right.createdAt - left.createdAt)
              let adopted: (typeof recent)[number] | undefined
              for (const candidate of recent) {
                const withoutCandidate = new Set(coveredNow)
                for (const seq of candidate.coveredSeqs) withoutCandidate.delete(seq)
                const candidateRange = planWrapupRange({
                  nodes: nodesNow,
                  keep: wrapupActive.keep,
                  covered: withoutCandidate,
                  ...baselineNodeSeq === undefined ? {} : { baselineNodeSeq },
                })
                if (candidateRange !== undefined
                  && sameSeqList(candidate.coveredSeqs, candidateRange.prefix.map(node => node.seq))) {
                  adopted = candidate
                  wrapupRange = candidateRange
                  break
                }
              }
              if (adopted === undefined) {
                wrapupRange = planWrapupRange({
                  nodes: nodesNow,
                  keep: wrapupActive.keep,
                  covered: coveredNow,
                  ...baselineNodeSeq === undefined ? {} : { baselineNodeSeq },
                })
              }
              if (wrapupRange === undefined) {
                try { clearWrapupMarker(stores, sessionId) } catch { /* best effort */ }
                journal?.info('wrapup', 'wrapup no-op: the live surface no longer has an eligible span', {
                  landed: landing.landed.length,
                  wireRepaired: repaired,
                }, sessionId)
                wrapupActive = undefined
              } else {
                if (adopted !== undefined) {
                  wrapupCompartmentId = adopted.compartmentId
                  const withId: WrapupMarker = {
                    ...wrapupActive,
                    compartmentIds: [adopted.compartmentId],
                    retainedEligible: wrapupRange.retainedEligible,
                    compactedEntries: wrapupRange.compactedEntries,
                  }
                  try { writeWrapupMarker(stores, sessionId, withId) } catch { /* adoption still works this pass */ }
                  wrapupActive = withId
                  journal?.info('wrapup', `adopted compartment §C${String(adopted.compartmentId)}§ for the pending wrapup`, {
                    compartmentId: adopted.compartmentId,
                    retainedEligible: wrapupRange.retainedEligible,
                    compactedEntries: wrapupRange.compactedEntries,
                  }, sessionId)
                } else {
                  const deps: HistorianDeps = {
                    stores,
                    policy,
                    llm,
                    logger: ctx.logger,
                    ...journal === undefined ? {} : { journal },
                    ...historianRoute === undefined ? {} : { route: historianRoute },
                    ...profileCollectSink === undefined ? {} : { profileCollect: profileCollectSink },
                  }
                  const compartment = await runHistorian(deps, {
                    sessionId,
                    session: payload.agent.session,
                    nodes: enumerateSurfaceNodes(payload.agent.session),
                    forcedRange: wrapupRange.prefix,
                    ...context.contextWindow === undefined ? {} : { contextWindow: context.contextWindow },
                    ...historianRoute === undefined ? {} : { route: historianRoute },
                    ...payload.signal === undefined ? {} : { signal: payload.signal },
                    trigger: 'manual',
                  })
                  if (compartment === undefined) {
                    try { clearWrapupMarker(stores, sessionId) } catch { /* best effort */ }
                    journal?.info('wrapup', 'wrapup no-op: the historian returned no compartment', {
                      landed: landing.landed.length,
                      wireRepaired: repaired,
                    }, sessionId)
                    wrapupActive = undefined
                  } else {
                    wrapupCompartmentId = compartment.compartmentId
                    const withId: WrapupMarker = {
                      ...wrapupActive,
                      compartmentIds: [compartment.compartmentId],
                      retainedEligible: wrapupRange.retainedEligible,
                      compactedEntries: wrapupRange.compactedEntries,
                    }
                    try { writeWrapupMarker(stores, sessionId, withId) } catch (error) {
                      journal?.warn('wrapup', `wrapup ID could not persist; exact-span adoption will recover: ${errText(error)}`, {
                        compartmentId: compartment.compartmentId,
                      }, sessionId)
                    }
                    wrapupActive = withId
                    journal?.info('wrapup', `manual historian stored §C${String(compartment.compartmentId)}§`, {
                      compartmentId: compartment.compartmentId,
                      landed: landing.landed.length,
                      wireRepaired: repaired,
                      retainedEligible: wrapupRange.retainedEligible,
                      compactedEntries: wrapupRange.compactedEntries,
                    }, sessionId)
                  }
                }
              }
            } catch (error) {
              try { clearWrapupMarker(stores, sessionId) } catch { /* best effort */ }
              journal?.warn('wrapup', `wrapup failed before publish: ${errText(error)}`, {}, sessionId)
              wrapupActive = undefined
            }
          }
        }
        const outcome = runManagementPass({
          session: payload.agent.session,
          sessionId,
          stores,
          policy,
          logger: ctx.logger,
          pass,
          pressure,
          ...pressureStale ? { pressureStale: true } : {},
          ...pass.reason === 'wrapup-pending' ? { skipForce: true } : {},
          ...journal === undefined ? {} : { journal },
          ...context.provider === undefined || context.model === undefined
            ? {}
            : { route: { provider: context.provider, model: context.model } },
          ...context.contextWindow === undefined ? {} : { contextWindow: context.contextWindow },
          ...liveBoolean(config.historianEnabled, true) === false || llm === undefined || pass.reason === 'wrapup-pending'
            ? {}
            : {
              historian: {
                llm,
                ...historianRoute === undefined ? {} : { route: historianRoute },
              },
            },
          ...memoryRecall === undefined
            ? {}
            : {
              memories: {
                digest: memories?.digest ?? '',
                lines: memories?.lines ?? [],
                newLines: memories?.newLines ?? [],
                // An `update` on a memory that is still above the watermark
                // writes a mutation-log row without changing the id, so the row
                // would otherwise render once in `<new-memories>` (current
                // content) and again in `<memory-updates>` (same content).
                // Passing the ids lets the renderer suppress the duplicate.
                newMemoryIds: memories?.newRows.map(row => row.id) ?? [],
                // MC only announces a mutation whose target is a row the m[0]
                // baseline actually rendered (inject-compartments.ts:2843-2848):
                // mutations for budget-truncated rows would be phantom pointers.
                baselineIds: memories?.rows.map(row => row.id) ?? [],
                // A1: the pre-budget visible set — the authority for forced
                // rows in `<memory-updates>`/`<new-memories>`
                // (inject-compartments.ts:2822-2869).
                eligibleIds: memories?.eligibleIds ?? [],
                eligibleRows: memories?.eligibleRows ?? [],
                maxMemoryId: currentMaxMemoryId,
              },
            },
          ...profile === undefined ? {} : { profile },
          // `cursor` is deliberately the CURRENT max mutation id, not the paged
          // read cursor: on a HARD rebuild m[0] swallows everything up to now,
          // so freezing a partial page would re-render rows it already folded.
          ...mutations === undefined
            ? {}
            : {
              memoryUpdates: {
                updates: mutations.updates,
                cursor: mutations.currentCursor,
                projectEpochFingerprint: mutations.projectEpochFingerprint,
              },
            },
          ...memoryWriter === undefined || memoryIdentity === undefined || config.memory?.autoPromote === false
            ? {}
            : { memoryPromote: (promote: { identity: string; facts: readonly MemoryFact[]; sessionId: string }) => memoryWriter.promoteFacts(promote), memoryIdentity },
          // WP5: the `user` domain's collection switch — read LIVE, so it can be
          // flipped without a remount, and default OFF because this lane stages
          // rows in the shared contract. The historian journals what it staged
          // (including what normalization dropped), so the switch's effect is
          // visible from the journal rather than inferred from the pool size.
          ...profileCollectSink === undefined ? {} : { profileCollect: profileCollectSink },
        })
        if (wrapupActive !== undefined && wrapupCompartmentId !== undefined) {
          const target = stores.listCompartments(sessionId)
            .find(compartment => compartment.compartmentId === wrapupCompartmentId)
          if (target === undefined) {
            try { clearWrapupMarker(stores, sessionId) } catch { /* best effort */ }
            journal?.warn('wrapup', `wrapup target §C${String(wrapupCompartmentId)}§ disappeared; marker cleared`, {
              compartmentId: wrapupCompartmentId,
            }, sessionId)
          } else if (target.landedReason !== undefined) {
            try { clearWrapupMarker(stores, sessionId) } catch { /* best effort */ }
            journal?.warn('wrapup', `wrapup target §C${String(wrapupCompartmentId)}§ was rejected; marker cleared`, {
              compartmentId: wrapupCompartmentId,
              reason: target.landedReason,
            }, sessionId)
          } else if (target.landedEventSeq === undefined) {
            journal?.info('wrapup', `wrapup target §C${String(wrapupCompartmentId)}§ deferred; retrying next pre-step`, {
              compartmentId: wrapupCompartmentId,
              attempts: wrapupActive.attempts,
            }, sessionId)
          } else if (outcome.baselineOk) {
            try { clearWrapupMarker(stores, sessionId) } catch { /* best effort */ }
            journal?.info('wrapup', `wrapup complete: §C${String(wrapupCompartmentId)}§ published and baseline refreshed`, {
              compartmentId: wrapupCompartmentId,
            }, sessionId)
          } else {
            journal?.warn('wrapup', `wrapup published §C${String(wrapupCompartmentId)}§ but baseline refresh failed; retrying`, {
              compartmentId: wrapupCompartmentId,
            }, sessionId)
          }
        }
        journal?.info('pass', `execute (${pass.reason}) at ${pressure?.toFixed(1) ?? '?'}%`, {
          decision: 'execute',
          ...basePassData,
          landed: outcome.landedDrops,
          published: outcome.published,
          forceDropped: outcome.forceDropped,
          baseline: outcome.baselineUpdated ? 'refreshed' : 'unchanged',
          ...pass.reason === 'wrapup-pending'
            ? {
              wrapup: {
                compartmentId: wrapupCompartmentId ?? null,
                trigger: 'manual',
                retainedEligible: wrapupActive?.retainedEligible
                  ?? wrapupRange?.retainedEligible
                  ?? 0,
                compactedEntries: wrapupActive?.compactedEntries
                  ?? wrapupRange?.compactedEntries
                  ?? 0,
              },
            }
            : {},
          historianStarted: outcome.historianStarted,
          // Net reclaim proof: surface estimate before/after this pass.
          tokensBefore: outcome.tokensBefore,
          tokensAfter: outcome.tokensAfter,
          tokensDelta: outcome.tokensAfter - outcome.tokensBefore,
          factsPromoted: outcome.factsPromoted,
          factsSeenAgain: outcome.factsSeenAgain,
        }, sessionId)
        // Channel A of the live session stream: one notice entry per pass
        // that actually did something (publish / force-drop / promotion).
        // `appendSessionNotice` is fail-open, quiet on nothing-notable, and
        // refuses a headless surface (an out-of-band append before the host
        // wrote surface node 0 would make the log unloadable — 2026-10-09
        // incident; see docs/dsh-surface-write-audit-2026-10-09.md). A refusal
        // means the execute band opened on a headless surface, which should be
        // impossible (no surface ⇒ no usage and no wire defects ⇒ defer), so it
        // is journaled as an anomaly rather than silently dropped.
        if (liveBoolean(config.sessionNotices, true)) {
          const notice = appendSessionNotice({ session: payload.agent.session, result: outcome })
          if (notice.ok) {
            journal?.info('session-notice', notice.summary, { seq: notice.seq }, sessionId)
          } else if (notice.reason === 'headless-surface') {
            journal?.warn('session-notice', 'notice suppressed: session surface has no protected head yet', {
              reason: notice.reason,
            }, sessionId)
          } else if (notice.reason === 'append-failed') {
            journal?.warn('session-notice', `notice append failed: ${notice.detail ?? '?'}`, {
              detail: notice.detail,
            }, sessionId)
          }
        }
        deferStreak.delete(sessionId)
      } else {
        // Defer passes repeat every step: record the reason TRANSITIONS only,
        // carrying how many consecutive defers shared the current reason, so
        // the journal stays reviewable instead of flooding.
        const streak = deferStreak.get(sessionId)
        if (streak === undefined || streak.reason !== pass.reason) {
          deferStreak.set(sessionId, { reason: pass.reason, count: 1 })
          journal?.info('pass', `defer (${pass.reason}) at ${pressure?.toFixed(1) ?? '?'}%`, {
            decision: 'defer',
            ...basePassData,
            consecutive: 1,
          }, sessionId)
        } else {
          streak.count += 1
        }
      }
    } catch (error) {
      const detail = errText(error)
      journal?.error('error', `management pass failed: ${detail}`, { scope: 'pre-step', detail }, sessionId)
      // A failed management pass must never wedge the turn: log and continue
      // with the tagged messages (MC per-turn fail-open). The next pass
      // re-decides from durable state.
      ctx.logger.warn(`magic-context: management pass failed (continuing): ${detail}`)
    }

    return { ...decision, messages: hintAppendix === undefined ? messages : [...messages, hintAppendix] }
  }
}

/**
 * Reduce guidance through the SystemPrompt service (MC parity): a STATIC desk
 * section (identical bytes every assembly, so the system prompt stays
 * prefix-cache stable) plus a DYNAMIC context whose provider re-measures the
 * unstamped tail at every assembly and renders the MC reminder copy only when
 * a band fires — an empty text contributes nothing. The listeners dispose with
 * the inject fiber (a scope reload re-runs the whole inject).
 */
export function injectReduceGuidance(deps: PreStepDeps): void {
  const { ctx, config, stores, journal, reduceTracker, lane } = deps
  if (liveBoolean(config.reduceGuidance, true) === false) return
  ctx.inject(['systemPrompt'], (scope) => {
    const systemPrompt = (scope as { systemPrompt?: {
      section(section: { name: string; text: string; order?: number }): () => void
      context(context: { name: string; order: number; text: (assembly: unknown) => string }): () => void
    } }).systemPrompt
    if (systemPrompt === undefined) return
    scope.effect(() => systemPrompt.section({
      name: 'magic-context-desk',
      text: buildDeskSection(lane.memoryEnabled),
      order: 900,
    }))
    scope.effect(() => systemPrompt.context({
      name: 'magic-context-reduce',
      order: 910,
      text: (assembly: unknown) => {
        try {
          const agent = (assembly as { agent?: { session?: Session } }).agent
          const session = agent?.session
          if (session === undefined) return ''
          const sessionId = session.id
          const tagged = enumerateSurfaceToolResults(session, callId =>
            stores.getTag(sessionId, { kind: 'tool-result', callId }))
            .filter(node => node.tagNumber !== undefined)
          if (tagged.length === 0) return ''
          const tailToolTokens = tagged.reduce((total, node) => total + Math.ceil(node.textLength / 4), 0)
          const undropped = tagged.filter(node => !node.isPlaceholder)
          const undroppedTokens = undropped.reduce((total, node) => total + Math.ceil(node.textLength / 4), 0)
          // DSH calls this provider twice per step: preStep's systemPrompt.assemble
          // passes a `toolStep` preview context, while step()'s refreshContext
          // (which actually builds the request) omits it. A preview must not
          // consume the fire state or journal the nudge, or the request assembly
          // sees the same band/turn as held and sends nothing.
          const isPreview = typeof assembly === 'object' && assembly !== null && 'toolStep' in assembly
          const state = reduceTracker.state(sessionId)
          const turn = state.realUserTurnCount
          const nudge = decideReduceNudge({
            tailToolTokens,
            undroppedTokens,
            realUserTurnCount: turn,
            ...state.lastBand === undefined ? {} : { lastBand: state.lastBand },
            lastOrdinal: state.lastOrdinal,
            ...state.lastOrdinalTurn === undefined ? {} : { lastOrdinalTurn: state.lastOrdinalTurn },
          })
          // Replay the first assembly's reminder for a same-turn reassembly so
          // the outgoing request carries it, without incrementing the ordinal or
          // journaling twice.
          if (!isPreview && !nudge.fire && nudge.sticky
            && state.lastReminder !== undefined
            && state.lastReminder.turn === turn
            && state.lastReminder.band === nudge.band) {
            return state.lastReminder.text
          }
          if (!isPreview) {
            // The turn MUST be the session's real user-turn count, not a literal:
            // record persists it as lastOrdinalTurn, and decideReduceNudge's
            // sticky gap is realUserTurnCount - lastOrdinalTurn. A literal 0 made
            // the gap read as the WHOLE turn count, so any session past 5 user
            // turns re-fired its channel2 reminder on every system-prompt
            // assembly (measured live 2026-10-25: 33 reminders in 11 minutes,
            // each double-journaled by the host's assemble→preStep-append→
            // reassemble cycle).
            reduceTracker.record(sessionId, nudge, turn)
          }
          if (!nudge.fire || nudge.level === undefined) return ''
          const hints = undropped.slice(0, 4).map(node => ({ tagNumber: node.tagNumber as number }))
          const reminder = nudge.level === 'channel2'
            ? buildChannel2Reminder(undroppedTokens, undropped.length, hints)
            : buildChannel1Reminder(nudge.level, undroppedTokens, undropped.length, hints, nudge.sticky)
          if (!isPreview) {
            state.lastReminder = { turn, band: nudge.band, text: reminder }
            journal?.info('pass', `reduce nudge (${nudge.level})`, {
              decision: 'reduce-nudge',
              band: nudge.band,
              tailToolTokens,
              undroppedTokens,
            }, sessionId)
          }
          return reminder
        } catch {
          // A closed store mid-remount must degrade to no reminder.
          return ''
        }
      },
    }))
  })
}
