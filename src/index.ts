/**
 * Magic Context — DeepSeek Harness adapter (Phase 2: historian + baseline).
 *
 * Composition root: boot probes → seam listeners → neutral stores.
 * All DSH contact happens through `./dsh/`; all policy logic is neutral
 * (`./core`). See docs/dsh-port-feasibility-2026-10-06.md for the seam map
 * and the upgrade-insulation contract.
 *
 * The wiring bands live in their own modules (each moved verbatim out of this
 * file, closure locals become the destructured fields of a deps object):
 *  - `dsh/config.ts` — the configuration interface;
 *  - `dsh/volatile.ts` — the volatile-reference readers + `policyOf`;
 *  - `dsh/memory-lane.ts` — the memory gate/bridge/writer/search lane and the
 *    ctx_memory closures;
 *  - `dsh/pre-step.ts` — the preStep band (tagging, drift, identity, the
 *    pressure decision and its execute pass) and the reduce-guidance inject;
 *  - `dsh/maintenance-wiring.ts` — the dreamer-slice sweep and its timers.
 *
 * What remains here is the composition itself: probe, open stores/journal,
 * wire each band, mount the compaction seam, telemetry, and the dispose list.
 *
 * Phase 1 — the context-management loop without an LLM historian:
 *  - §N§ tags at admission/landing (Phase 0);
 *  - pressure measurement from durable usage + the logged context window;
 *  - execute/defer pass decisions (threshold + cache TTL; MC scheduler);
 *  - ctx_reduce marks queue and LAND only inside the execute band;
 *  - ctx_expand returns a persisted original as a new tool result (read by tag or message seq);
 *  - emergency reclaim + retry on CONTEXT_WINDOW_EXCEEDED;
 *  - /ctx-status command.
 *
 * Phase 2 — the historian, the m[0]/m[1] baseline, project memories, and the
 * compaction seam:
 *  - the historian digests the oldest eligible span into a four-tier
 *    compartment, out of band, only writing a store row;
 *  - the execute band publishes compartments as `[compacted §C<n>§]` range
 *    replacements and refreshes the baseline node it composes;
 *  - project memories are recalled from the plugin's own corpus (memories.db)
 *    into m[0] (read-only);
 *  - a custom CompactionEngine occupies the `ctx.compaction` seam so no
 *    checkpoint-summarizing engine competes with the reclaim lanes.
 */
import type { Context } from '@deepseek-ai/cordis'
import { readFileSync } from 'node:fs'
import {
  CONTEXT_WINDOW_EXCEEDED_CODE,
  DSH_EVENTS,
  enumerateSurfaceNodes,
  enumerateSurfaceToolResults,
  probeDshSeams,
  readUsageFields,
  requestContextOf,
  tagToolResultContent,
  type ContentBlock,
  type Session,
  type SessionEvent,
} from './dsh/seams.ts'
import { estimateTokens, estimateTokensFromLength, renderCompartment, stripBaseline, type Compartment } from './core/compartments.ts'
import { reclaimForEmergency } from './dsh/emergency.ts'
import type { HistorianLlm } from './dsh/historian.ts'
import { historianInFlight } from './dsh/historian.ts'
import { publishReadyCompartments, surfaceTokens } from './dsh/management-pass.ts'
import { defineCtxExpandTool, defineCtxReduceTool, defineCtxMemoryTool, type LocalDefineTool } from './dsh/tool-bridge.ts'
import { ReduceNudgeTracker } from './dsh/reduce-guidance.ts'
import { registerCtxStatusCommand } from './dsh/status-command.ts'
import { registerCtxFlushCommand } from './dsh/flush-command.ts'
import { registerCtxRecompCommand } from './dsh/recomp.ts'
import { registerCtxWrapupCommand } from './dsh/wrapup-command.ts'
import { registerCtxGlobalCommand, registerCtxProfileCommand } from './dsh/command-surface.ts'
import { reviewGlobalCandidates, type GlobalReviewAsker } from './dsh/global-review.ts'
import { promoteMemoryToCandidate } from './core/global-domains.ts'
import { SearchHintTracker } from './dsh/search-hint.ts'
import { registerMagicCompactionEngine, type EngineHandle } from './dsh/compaction-engine.ts'
import { liveJournal } from './dsh/live-journal.ts'
import { createTelemetryService, type MessageCompositionSnapshot } from './dsh/telemetry.ts'
import { attachOptionalGoNative, installVolatileDisarm, type GoNativeEventHost } from './dsh/go-native.ts'
import { openMemoryLane } from './dsh/memory-lane.ts'
import type { EmbeddingCredentialProvider } from './dsh/embedding-lane.ts'
import { injectReduceGuidance, preStepListener, type PreStepProjects } from './dsh/pre-step.ts'
import { wireMaintenance } from './dsh/maintenance-wiring.ts'
import { SWITCH_SNAPSHOT_META_KEY, buildSwitchSnapshot, diffSwitches } from './dsh/config-switches.ts'
import { isQuotaExhaustedDetail, RouteHealth, type RouteChoice } from './core/route-health.ts'
import {
  legacyTagsRetentionWarning,
  type MagicContextDshConfig,
  type MagicContextDshConfigDefineTool,
} from './dsh/config.ts'
import { DEFAULT_POLICY, type PressurePolicy } from './core/policy.ts'
import z from '@deepseek-ai/schemastery'
import { ensureTag, tagPrefix } from './core/tagger.ts'
import { recoverOrphanHistorianRuns, type Journal, type JournalKind } from './core/journal.ts'
import { defaultDataDir, openStores, SCHEMA_VERSION } from './core/stores.ts'
import { errText, type UsageRecord } from './core/types.ts'
import { liveBoolean, liveNumber, liveRoute, liveString, policyOf } from './dsh/volatile.ts'
import {
  pressureUsedTokens,
  shouldLogContextPressure,
  type ContextPressureReading,
  type LoggedPressureReading,
} from './dsh/context-pressure.ts'

/**
 * Structural views of the host events this file listens to.
 *
 * Cordis types a listener from its declaration-merged event map; these events
 * arrive through the string table in `./dsh/seams.ts`, so each handler names the
 * fields it reads. Until the typecheck ran for real, `noCheck` let every one of
 * these parameters be an implicit `any`.
 */
interface WaterfallDecision {
  readonly kind: string
  readonly content?: readonly ContentBlock[]
  readonly value?: unknown
}

/** `tools/post-execute` — the landing waterfall for a tool result. */
interface PostToolExecuteExec {
  readonly callId: string
  readonly agent?: { readonly session: Session }
}
interface PostToolExecuteResult {
  readonly isError: boolean
  readonly content?: readonly ContentBlock[]
}

/** `agent/request-error` payload shape — the overflow path and the quota feed read it; the `agent/request-finish` adapter normalizes the DSH 0.4 payload into it. */
interface RequestErrorPayload {
  readonly failure: { readonly code: string; readonly message?: string }
  readonly provider?: string
  readonly signal?: { readonly aborted: boolean }
  readonly agent?: { readonly session: Session }
}

/**
 * DSH 0.4 `agent/request-finish` - dispatched after EVERY model-request
 * attempt. The listener acts only on a failed attempt (`reason.kind ===
 * 'error'` with a `reason.failure`) and passes every other finish reason
 * through untouched.
 */
interface RequestFinishPayload {
  readonly reason: {
    readonly kind: string
    readonly failure?: { readonly code: string; readonly message?: string }
  }
  readonly config?: { readonly provider?: string }
  readonly signal?: { readonly aborted: boolean }
  readonly agent?: { readonly session: Session }
}

export type { MagicContextDshConfig, MagicContextDshConfigDefineTool }

export const name = 'magic-context-dsh-poc'

/**
 * Required host services. Declaring the injection makes the loader wait for
 * availability (a bare `ctx.get()` does not) and unlocks guarded property
 * access inside apply. A host without a tools registry or LLM seam pends this
 * plugin visibly instead of half-mounting it.
 */
export const inject = ['tools', 'llm']

interface Registrar {
  register(definition: unknown): unknown
}

/** One legacy-config note per process, not one per mount. */
let legacyTagsWarningEmitted = false

/** Cached package version for the telemetry header; read once, fail-open. */
let adapterVersionCache: string | undefined
let adapterVersionRead = false
function adapterVersionOf(): string | undefined {
  if (adapterVersionRead) return adapterVersionCache
  adapterVersionRead = true
  try {
    const parsed = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version?: unknown }
    if (typeof parsed.version === 'string' && parsed.version !== '') adapterVersionCache = parsed.version
  } catch {
    /* a version read must never break the summary */
  }
  return adapterVersionCache
}

/**
 * Server-side split of `contextBreakdown.messageTokens`.
 *
 * This runs in the composition root because it needs the live `Session`
 * surface; the telemetry service only sees counts. The baseline block is
 * stripped before user/assistant text is counted, so Compartments, Memories and
 * Profile are not counted twice. Compartments are counted only when their
 * landed placeholder is still on the current surface.
 */
export function messageCompositionOf(
  session: Session,
  compartments: readonly Compartment[],
  now: number,
  memories: number | null,
  profile: number | null,
): MessageCompositionSnapshot {
  const surfaceSeqs = new Set<number>(session.surface.nodes)
  const nodes = enumerateSurfaceNodes(session)
  let conversation = 0
  let toolCalls = 0
  for (const node of nodes) {
    if (node.isPlaceholder) continue
    if (node.role === 'user' || node.role === 'assistant') {
      const text = stripBaseline(node.text)
      if (text.trim() !== '') conversation += estimateTokens(text)
    } else if (node.role === 'tool') {
      toolCalls += estimateTokens(node.text)
    }
  }
  const compartmentTokens = compartments.reduce((total, compartment) => {
    if (compartment.landedEventSeq === undefined || compartment.landedReason !== undefined) return total
    if (!surfaceSeqs.has(compartment.landedEventSeq)) return total
    return total + estimateTokens(renderCompartment(compartment, now))
  }, 0)
  return {
    conversation,
    toolCalls,
    compartments: compartmentTokens,
    memories,
    profile,
    other: null,
    residualTokens: 0,
  }
}

export async function apply(ctx: Context, config: MagicContextDshConfig = {}): Promise<void> {
  if (config.enabled === false) {
    ctx.logger.info('magic-context dsh adapter: disabled by config')
    return
  }
  const probe = probeDshSeams(ctx)
  if (!probe.ok) {
    // Fail loud, not silent: an adapter that cannot see its seams must not
    // pretend to manage context (Magic Context's fail-closed discipline).
    throw new Error(
      `magic-context dsh adapter: DSH seam probe failed on this host build: ${probe.problems.join('; ')}`,
    )
  }

  const policy: PressurePolicy = policyOf(config.policy)
  /** Re-evaluated per pass so a settings-form edit applies immediately. */
  const activePolicy = (): PressurePolicy => policyOf(config.policy)
  /**
   * The generation pin (historian + `/compact` summaries), re-read at every use
   * point so a settings-form edit reaches the next run without a remount.
   * `undefined` = follow the session's own route (the pre-step lane passes it
   * as the fallback; the engine/command lanes pass no override).
   */
  const historianRouteOf = (): { provider: string; model: string } | undefined =>
    liveRoute(config.historian?.provider, config.historian?.model)
  /**
   * Effort is independent of the route pin: it must also apply when the
   * historian follows the session route. Each lane merges it with the route it
   * actually resolved (the pre-step has the live session route; the engine and
   * /ctx-recomp merge it into their active/fallback route).
   */
  const historianEffortOf = (): string | undefined => {
    const effort = liveString(config.historian?.reasoningEffort, '').trim()
    return effort === '' ? undefined : effort
  }
  /** Process start, for the telemetry uptime readout. */
  const startedAt = Date.now()
  const storeDir = config.dataDir ?? defaultDataDir()
  const stores = openStores(storeDir)
  ctx.logger.info(`magic-context dsh adapter: stores at ${stores.dbPath}`)
  // §N§ tags are not deleted by age. The fork's mount-time 30-day prune is
  // gone; message/session deletion and compaction are the original model's
  // retention paths, but this adapter does not implement deletion here.
  const legacyTagsWarning = legacyTagsRetentionWarning(config)
  if (legacyTagsWarning !== undefined && !legacyTagsWarningEmitted) {
    legacyTagsWarningEmitted = true
    ctx.logger.warn(legacyTagsWarning)
  }
  // Volatile config leaves arrive as live references (see `Config`), so every
  // consumer reads through the `live*` helpers instead of comparing the raw
  // value: `config.registerCompactionEngine !== false` is TRUE for a reference,
  // which would mount the engine a user had explicitly disabled.
  //
  // `journal` is a LIVE wrapper when the composition boots with the journal
  // on: enabled/level/mirror/retention are read at write time, so a
  // settings-form edit applies to the next entry (a volatile commit never
  // remounts, and the old mount-time construction made every journal edit a
  // dead option until restart — the audit, 2026-10-10). Booting with
  // `journal.enabled: false` still wires `undefined`: the maintenance tick
  // reads a missing journal as "do not run", and the boot-time opt-out keeps
  // that meaning (turning it back on then needs an app restart, which the
  // form's hint says).
  const journal: Journal | undefined = liveBoolean(config.journal?.enabled, true) === false
    ? undefined
    : liveJournal({ config, stores, storeDir, logger: ctx.logger })
  /** Sessions already announced, so the journal gets exactly one first-seen row. */
  const seenSessions = new Set<string>()
  // Journal repair: an hmr remount disposes stores mid-run and leaves a
  // historian `start` without a terminal sibling. At mount time no run of the
  // new composition is in flight yet, so every still-open start predates this
  // process and gets one synthetic `adapter-remount` terminal (journal.ts).
  const recoveredHistorianRuns = journal === undefined ? 0 : recoverOrphanHistorianRuns(stores, journal)
  /** Resolved tool-constructor path, recorded at boot for the review. */
  let toolMode = 'skipped'
  /** The LLM seam (declared inject); the historian's auxiliary call uses it. */
  const llm = (ctx as unknown as { llm?: HistorianLlm }).llm
  /** Reduce-guidance state per session (Channel 1/2 sticky bands, turn counts). */
  const reduceTracker = new ReduceNudgeTracker()

  // ── The memory lane ────────────────────────────────────────────────────────
  // `memory` is deliberately NOT declared in the exported Config: a schemastery
  // key would be materialized into every profile. It arrives as a plain object,
  // and since the distribution defaults (0.9.0) the gate is:
  //   absent config        → on    (defaults; corpus beside the adapter store)
  //   enabled: false       → off   (explicit opt-out; reported as disabled-by-config)
  //   anything else        → on
  // The bundle's presence in `dsh.profile.bundles` IS the consent: after
  // `dsh plugin add` the features must work with no profile hand-editing.
  // Read once, inside the lane, so a disabled adapter can never half-open.
  // The credential store is optional: a flat/headless composition may omit it.
  // `ctx.inject` waits for it without making it a required plugin service, and
  // the lane reads the ref lazily so a service mounted later is still seen.
  let credentialsRef: EmbeddingCredentialProvider | undefined
  ctx.inject(['credentials'], (scope) => {
    credentialsRef = (scope as unknown as { credentials?: EmbeddingCredentialProvider }).credentials
    return () => { credentialsRef = undefined }
  })
  const credentials = (): EmbeddingCredentialProvider | undefined => credentialsRef
  const lane = openMemoryLane(ctx, config, stores, credentials)
  const { memoryRecall, memoryWriter, profileWriter, memorySearch, describeMemoryWrite } = lane
  const { memorySettings } = lane
  if (journal !== undefined) {
    // T20: an explicit Start must run one bounded pass even when no agent tool
    // was registered (registerTools: false) or the maintenance tick is off.
    lane.embedding.setRunner(() => lane.vectorBackfill(
      Math.max(1, Math.floor(liveNumber(memorySettings?.vectorBackfillLimit, 24))),
      journal,
    ))
  }

  const disposers: Array<() => void> = []
  const on = (name: string, listener: unknown): void => {
    disposers.push((ctx.on as unknown as (n: string, l: unknown) => () => void).call(ctx, name, listener))
  }

  // T23: a committed local/off embedding provider disarms immediately, even
  // when no native panel or Web status read ever observes the new state. The
  // released loader emits `loader/volatile-update` after the reference commit,
  // synchronously; this listener is closed with the parent (disposers).
  disposers.push(installVolatileDisarm(
    ctx as unknown as GoNativeEventHost,
    lane.embedding,
    ctx.logger,
  ))

  // ── The compaction seam ────────────────────────────────────────────────────
  // Occupying `ctx.compaction` is what makes this adapter authoritative over
  // reclaim. The seam is FIRST-COME-FIRST-SERVED — measured on the real host
  // stack (tests/compaction-conflict.spec.ts, 2026-10-14): when compaction-
  // basic mounts first (a flat/headless stock composition — the base bundle
  // ships it), OUR engine's registration is rejected and the adapter stands
  // down (warn log + `unavailable:` meta; compaction-basic keeps compaction;
  // everything else about the adapter is unaffected). When the adapter mounts
  // first, compaction-basic cannot mount at all. Takeover therefore needs a
  // flat/headless profile that does not mount compaction-basic — defaulting the
  // switch on cannot win on stock and stays opt-in. On DSH Web and Desktop,
  // agents run in per-agent presets that own their own compaction groups; this
  // root switch does not replace a preset engine.
  // `registerCompactionEngine` is a LIVE switch: the pre-step band calls
  // `reconcileEngine` on every step, so a settings-form toggle mounts or
  // unmounts the engine without a restart. The switch is volatile, and a
  // volatile commit never remounts the plugin — the old mount-time branch
  // made the form's toggle a dead option: it saved, and nothing changed
  // until the app restarted (the audit, 2026-10-10). The state sits here,
  // before any `await` in apply, so a pre-step firing mid-apply (during the
  // tools section's dynamic import) cannot hit a temporal-dead-zone read.
  let adapterDisposed = false
  let engineHandle: EngineHandle | undefined
  let engineBusy = false
  /** One mount attempt per ON transition: a failing mount must not retry on every step. */
  let engineFailed = false
  const reconcileEngine = (): void => {
    const wanted = liveBoolean(config.registerCompactionEngine, false)
    if (engineBusy || adapterDisposed || wanted === (engineHandle !== undefined)) return
    if (wanted && engineFailed) return
    engineBusy = true
    if (wanted) {
      void (async () => {
        try {
          const base = config.compactionBase ?? (await import('@deepseek-ai/dsh-compaction')).CompactionEngine
          // Awaiting: a duplicate-mount rejection (`ctx.compaction` already
          // owned) must land in the catch below, not become an unhandled
          // rejection.
          engineHandle = await registerMagicCompactionEngine(ctx, {
            base,
            stores,
            policy,
            activePolicy,
            logger: ctx.logger,
            ...llm === undefined ? {} : { llm },
            ...journal === undefined ? {} : { journal },
            activeRoute: historianRouteOf,
            activeEffort: historianEffortOf,
            ...memoryRecall === undefined ? {} : { recall: memoryRecall },
            isDisposed: () => adapterDisposed,
          })
          ctx.logger.info('magic-context dsh adapter: CompactionEngine mounted on ctx.compaction')
          stores.setMeta('compaction_engine', 'magic-context-dsh')
          journal?.info('engine', 'CompactionEngine mounted on ctx.compaction', { action: 'mounted' })
        } catch (error) {
          const detail = errText(error)
          engineFailed = true
          stores.setMeta('compaction_engine', `unavailable: ${detail}`)
          journal?.warn('engine', `CompactionEngine not mounted: ${detail}`, { action: 'unavailable', detail })
          ctx.logger.warn(
            `magic-context dsh adapter: CompactionEngine not mounted `
            + `(${detail}); the management loop is unaffected`,
          )
        } finally {
          engineBusy = false
        }
      })()
      return
    }
    const handle = engineHandle
    if (handle === undefined) {
      // Unreachable past the guard above; kept so the narrowing is explicit.
      engineBusy = false
      return
    }
    engineHandle = undefined
    engineFailed = false
    void handle.dispose()
      .then(() => {
        // Record the opt-out explicitly: a stale "mounted" value from an
        // earlier composition would otherwise keep claiming the seam.
        stores.setMeta('compaction_engine', 'disabled-by-config')
        journal?.info('engine', 'CompactionEngine unmounted by configuration', { action: 'unmounted' })
        ctx.logger.info('magic-context dsh adapter: CompactionEngine unmounted (disabled by configuration)')
      })
      .catch((error: unknown) => {
        ctx.logger.warn(`magic-context dsh adapter: engine unmount failed: ${errText(error)}`)
      })
      .finally(() => { engineBusy = false })
  }
  // Boot: mount eagerly, or record the opt-out explicitly (a stale "mounted"
  // value from an earlier composition would otherwise keep claiming the seam).
  if (liveBoolean(config.registerCompactionEngine, false)) {
    reconcileEngine()
  } else {
    stores.setMeta('compaction_engine', 'disabled-by-config')
    journal?.info('engine', 'CompactionEngine disabled by configuration', { action: 'disabled-by-config' })
  }

  // Identities the preStep registers, the maintenance sweep serves and the
  // panel scopes by — one registry, three consumers.
  const projects: PreStepProjects = { seenIdentities: new Set<string>(), sessionIdentity: new Map<string, string>() }

  // Auto-search hint state: one hint per user turn (preStep runs per model step).
  const searchHints = new SearchHintTracker()

  // The main conversation's latest route (last-seen-wins across sessions) and
  // the volatile per-provider quota observations fed from `agent/request-finish` (legacy `agent/request-error`).
  // The maintenance lane follows the route when unpinned, and skips its LLM
  // steps while the route's latest observation is an exhausted quota — the
  // signal is owned by real traffic and never persisted, so an externally
  // reset quota cannot be trapped by a stale guess.
  let lastSessionRoute: RouteChoice | undefined
  const routeHealth = new RouteHealth()

  // ── §N§ tags + the pressure decision on the admitted user batch ───────────
  on(DSH_EVENTS.preStep, preStepListener({
    ctx,
    config,
    stores,
    journal,
    llm,
    reduceTracker,
    lane,
    projects,
    seenSessions,
    activePolicy,
    /** Engine mount/unmount rides the step band: a form toggle applies without a restart. */
    reconcileEngine: () => reconcileEngine(),
    searchHints,
    noteSessionRoute: route => { lastSessionRoute = route },
  }))

  // ── §N§ tags on tool results at landing (Phase 0) ─────────────────────────
  on(DSH_EVENTS.postToolExecute, async (exec: PostToolExecuteExec, result: PostToolExecuteResult, next: () => Promise<WaterfallDecision>) => {
    const decision = await next()
    if (decision.kind !== 'accept' || 'value' in decision || result.isError) return decision
    const sessionId = exec.agent?.session.id
    if (sessionId === undefined) return decision
    const tag = ensureTag(stores, sessionId, { kind: 'tool-result', callId: exec.callId })
    const base = decision.content ?? result.content
    // Nothing to tag (a result without content blocks); the decision is
    // already the host's, so it passes through unchanged.
    if (base === undefined) return decision
    return { kind: 'accept', content: tagToolResultContent(base, tagPrefix, tag) }
  })

  // ── Reduce guidance through the SystemPrompt service (MC parity) ──────────
  injectReduceGuidance({ ctx, config, stores, journal, llm, reduceTracker, lane, projects, seenSessions, activePolicy })

  // ── Usage recording from durable assistant/message events (Phase 0) ───────
  on(DSH_EVENTS.sessionEvent, (session: Session, event: SessionEvent) => {
    const fields = readUsageFields(event)
    if (fields === undefined) return
    const record: UsageRecord = { sessionId: session.id, recordedAt: Date.now(), ...fields }
    try {
      stores.recordUsage(record)
    } catch (error) {
      const detail = errText(error)
      journal?.warn('error', `usage recording failed: ${detail}`, { scope: 'usage', detail }, session.id)
      // Best effort by design (mirrors MC per-turn fail-open): the next
      // assistant/message anchors a fresh row.
      ctx.logger.warn(
        `magic-context: usage recording failed for ${session.id}@${String(fields.seq)}: ${detail}`,
      )
    }
  })

  // ── Emergency reclaim + retry on provider-confirmed overflow ──────────────
  /**
   * The overflow lane itself, shared by both seam events. `payload` is the
   * `agent/request-error` shape; the `agent/request-finish` adapter below
   * normalizes the DSH 0.4 payload into it before calling this.
   */
  const overflowLane = async (payload: RequestErrorPayload, next: () => Promise<WaterfallDecision>): Promise<WaterfallDecision> => {
    // Route-health feed, best-effort by design: these reads sit BEFORE the
    // band try/catch below, so a drifted payload shape would throw into the
    // host's waterfall. An exhausted-quota wording for a known
    // provider arms the maintenance lane's skip; anything else is ignored.
    try {
      const provider = payload?.provider
      const failure = payload?.failure
      if (typeof provider === 'string' && provider.length > 0 && failure !== undefined) {
        const detail = `${failure.code ?? ''} ${failure.message ?? ''}`
        if (isQuotaExhaustedDetail(detail)) routeHealth.observeQuotaFailure(provider, Date.now())
      }
    } catch (feedError) {
      ctx.logger.warn(`magic-context: route-health feed failed: ${errText(feedError)}`)
    }
    // Shape-tolerant guard: these reads sit BEFORE the band try/catch below, so
    // a drifted payload shape would throw into the host's
    // waterfall. Degrade to pass-through instead — the emergency lane simply
    // stays idle, and the doctor heartbeat is what surfaces the drift.
    if (payload?.failure?.code !== CONTEXT_WINDOW_EXCEEDED_CODE || payload?.signal?.aborted) return next()
    const session = payload.agent?.session
    const sessionId = session?.id
    if (session === undefined || sessionId === undefined) return next()
    const before = session.surface.replaceGeneration
    try {
      // C1: the token window scales with the route's context window.
      const context = requestContextOf(session)
      // ── Tier 0 (fusion, mon3stera's ready bank): land ready compartments
      // BEFORE the drop lane. One replacement reclaims a whole digested
      // span; an emergency drop only individual tool results — and the
      // request has already failed once, so this bust cannot lose more than
      // the failed retry did. This lane is a forced execute band in
      // everything but name (the same exception family as the wire-repair
      // iron rule: the provider rejected the wire as-is). Fail-open: a
      // publish failure falls through to the drop lane, never skips it. No
      // baseline refresh and no fact promotion here — both belong to the
      // next execute pass (facts stay durable in the compartment row).
      const publishedIds: number[] = []
      const publishOnce = (): void => {
        const bank = publishReadyCompartments({
          session,
          sessionId,
          stores,
          policy,
          ...journal === undefined ? {} : { journal },
        })
        publishedIds.push(...bank.ids)
      }
      publishOnce()
      // ── Tier 0.5 (OFF by default): a digest in flight gets a bounded
      // chance to finish before the drop lane fires (mon3stera's
      // waitReadyTimeout race). `forceWaitReadyMs: 0` — the shipped default —
      // skips the wait; flip it after the force-path observation window.
      if (publishedIds.length === 0) {
        const waitReadyMs = Math.max(0, policy.forceWaitReadyMs)
        const inFlight = historianInFlight(sessionId)
        if (waitReadyMs > 0 && inFlight !== undefined) {
          await Promise.race([
            inFlight.catch(() => undefined),
            new Promise<void>(resolve => {
              const timer = setTimeout(resolve, waitReadyMs)
              ;(timer as { unref?: () => void }).unref?.()
            }),
          ])
          journal?.info('force-path', `overflow path waited on the in-flight historian (${String(waitReadyMs)}ms cap)`, {
            tier: 'wait',
            waitReadyMs,
          }, sessionId)
          publishOnce()
        }
      }
      if (publishedIds.length > 0) {
        journal?.warn('force-path', `provider rejected the request as too long; landed ${String(publishedIds.length)} ready compartment(s) before the drop lane`, {
          tier: 'publish',
          published: publishedIds,
          reason: 'context-window-exceeded',
          generationBefore: before,
          generationAfter: session.surface.replaceGeneration,
        }, sessionId)
      }
      // Re-enumerate AFTER any publish: it shadows surface nodes, and
      // dropping against a stale seq would throw into the waterfall.
      const nodes = enumerateSurfaceToolResults(session, callId =>
        stores.getTag(sessionId, { kind: 'tool-result', callId }))
      // #731: the whole-surface estimate (measured AFTER any Tier-0 publish)
      // lets the drop lane refuse a reclaim that cannot fit the request.
      const reclaim = reclaimForEmergency(
        session, nodes, policy, context.contextWindow, surfaceTokens(session))
      journal?.warn('emergency-reclaim', `provider rejected the request as too long; dropped ${String(reclaim.dropped.length)} tool output(s)`, {
        dropped: reclaim.dropped.length,
        protected: reclaim.protectedCount,
        reason: 'context-window-exceeded',
        tier: reclaim.skipped === 'cannot-fit'
          ? 'skipped-cannot-fit'
          : reclaim.dropped.length > 0 ? 'drop' : publishedIds.length > 0 ? 'publish-only' : 'none',
        // #731: dropping everything reclaimable still leaves residualTokens
        // against the window — the results are preserved and no retry fires
        // (no drop ⇒ no surface progress ⇒ `next()` passes the error through).
        ...(reclaim.skipped === 'cannot-fit'
          ? { skipped: reclaim.skipped, residualTokens: reclaim.residualTokens, contextWindow: context.contextWindow }
          : {}),
        publishedBeforeDrop: publishedIds,
        generationBefore: before,
        generationAfter: session.surface.replaceGeneration,
        retried: session.surface.replaceGeneration > before,
      }, sessionId)
      ctx.logger.warn(
        `magic-context: overflow reclaim landed ${String(publishedIds.length)} compartment(s), dropped ${String(reclaim.dropped.length)} tool outputs `
          + `(${String(reclaim.protectedCount)} protected) after a context-overflow rejection`,
      )
    } catch (error) {
      const detail = errText(error)
      journal?.error('error', `emergency reclaim failed: ${detail}`, { scope: 'request-error', detail }, sessionId)
      ctx.logger.warn(
        `magic-context: emergency reclaim failed: ${detail}`,
      )
      return next()
    }
    // Durable surface progress is the retry proof (compaction-basic pattern):
    // a retry re-derives the request from the shrunken surface.
    if (!payload?.signal?.aborted && session.surface.replaceGeneration > before) {
      return { kind: 'retry' }
    }
    return next()
  }

  // Every published 0.3 host (through 0.3.0-rc.5) dispatches the old event.
  on(DSH_EVENTS.requestError, overflowLane)

  // DSH 0.4 removed `agent/request-error` and dispatches `agent/request-finish`
  // after EVERY model-request attempt, so this adapter acts only on a failed
  // attempt and passes every other finish reason through: returning
  // `{ kind: 'retry' }` for a successful attempt would resend it without end.
  on(DSH_EVENTS.requestFinish, async (payload: RequestFinishPayload, next: () => Promise<WaterfallDecision>) => {
    const reason = payload?.reason
    // `aborted` is the caller's cancel, not a provider overflow; `stop`,
    // `tool-calls`, `max-tokens` and any unknown kind are not failures at all.
    if (reason?.kind !== 'error') return next()
    const failure = reason.failure
    if (failure === undefined || failure === null || typeof failure.code !== 'string') return next()
    return overflowLane({
      failure,
      provider: payload.config?.provider,
      signal: payload.signal,
      agent: payload.agent,
    }, next)
  })

  // ── Tools + command ────────────────────────────────────────────────────────
  // Human approval for global-domain candidates (L1① second leg): the asker
  // resolves the session's live root Agent and forwards the cards to the
  // host's user-questions waterfall. Structural injection — the package is
  // not a dependency; the asker stays undefined (fail-closed at call time)
  // when the service is absent, e.g. headless.
  let askGlobalReview: GlobalReviewAsker | undefined
  ctx.inject(['userQuestions', 'agents'], (scope: unknown) => {
    const { userQuestions, agents } = scope as {
      userQuestions?: { ask(request: unknown): Promise<unknown> }
      agents?: { get(id: string): unknown }
    }
    if (userQuestions === undefined || agents === undefined) return
    askGlobalReview = async ({ questions, sessionId }) => {
      const agent = sessionId === undefined ? undefined : agents.get(sessionId)
      return userQuestions.ask({ questions, ...(agent === undefined ? {} : { agent }) })
    }
  })
  if (config.registerTools !== false) {
    // Constructor resolution: host-injected → dynamic import. The import is
    // the normal path (`@deepseek-ai/dsh-tools` is a hard dependency); when
    // neither resolves, the failure propagates and the mount aborts loudly —
    // the ctx_* tools are the only entry for the agent's reduce marks, so a
    // boot without them must not half-run. See dsh/tool-bridge.ts.
    let defineTool = config.defineTool
    toolMode = 'host-injected'
    if (defineTool === undefined) {
      defineTool = (await import('@deepseek-ai/dsh-tools')).defineTool
      toolMode = 'dynamic-import'
    }
    try {
      const registrar = (ctx as unknown as { tools: Registrar }).tools
      // The host's `defineTool` takes a wider option type than the subset this
      // package authors; `tool-bridge`'s seam names that subset so the three
      // tool bodies keep their argument types (see `LocalDefineTool`).
      const deps = { stores, defineTool: defineTool as LocalDefineTool, ...journal === undefined ? {} : { journal } }
      registrar.register(defineCtxReduceTool(deps))
      registrar.register(defineCtxExpandTool(deps))
      if (memoryRecall !== undefined) {
        registrar.register(defineCtxMemoryTool(lane.ctxMemoryRegistration({
          activePolicy,
          defineTool,
          journal,
          // L1① second leg: the review closure reads the asker binding lazily —
          // the inject above may land after this registration runs.
          reviewGlobal: exec => {
            const ask = askGlobalReview
            const pending = reviewGlobalCandidates({
              store: stores,
              ...(ask === undefined
                ? {}
                : { ask: ({ questions, sessionId }) => ask({ questions, sessionId }) }),
              ...memoryWriter === undefined || memoryWriter.status.ok !== true ? {} : { publisher: memoryWriter },
              ...journal === undefined ? {} : { journal },
              // Default 50 = the auto-stage pool cap: one review_global call
              // drains the whole pending queue through chained 5-question
              // cards (2026-10-13). The old call-site pin of 5 sliced a batch
              // into one card per invocation.
              batchLimit: liveNumber(config.memory?.global?.review?.batchLimit, 50),
              sessionId: exec?.agent?.session?.id,
              now: () => Date.now(),
            })
            return pending.then(r => ({
              outcome: `审批完成：批准 ${String(r.approved)} / 改判 ${String(r.reclassified)} / 拒绝 ${String(r.rejected)}`
                + ` / 跳过 ${String(r.skipped)} / 失败 ${String(r.failed)}；剩余待审 ${String(r.remaining)}`,
              detail: r.lines.length === 0 ? undefined : r.lines.join('\n'),
            }))
          },
          // L1① second leg, instant path: promote enqueues ONE project memory
          // into a global domain and raises its card at once (onlyCandidateId)
          // — the human-judged lane without the recurrence gate. Same asker
          // binding as reviewGlobal: the lazy read survives the inject landing
          // after this registration.
          promoteGlobal: (input, exec) => {
            if (memoryRecall === undefined) {
              return Promise.resolve({ outcome: '共享记忆库未接线，无法提升。' })
            }
            const domainId = input.domain === undefined || input.domain === '' || input.domain === 'org'
              ? 'dir:global:org'
              : input.domain === 'machine' ? 'dir:global:machine' : input.domain
            const promoted = promoteMemoryToCandidate(stores, {
              corpusDbPath: memoryRecall.dbPath,
              memoryId: input.memoryId,
              domainId,
              now: Date.now(),
            })
            if (!promoted.ok) {
              return Promise.resolve({ outcome: `提升失败：${promoted.error}` })
            }
            const ask = askGlobalReview
            const review = reviewGlobalCandidates({
              store: stores,
              ...(ask === undefined
                ? {}
                : { ask: ({ questions, sessionId }) => ask({ questions, sessionId }) }),
              ...memoryWriter === undefined || memoryWriter.status.ok !== true ? {} : { publisher: memoryWriter },
              ...journal === undefined ? {} : { journal },
              sessionId: exec?.agent?.session?.id,
              now: () => Date.now(),
              onlyCandidateId: promoted.candidate.id,
            })
            return review.then(r => ({
              outcome: `候选 #${String(promoted.candidate.id)} 已入池（${domainId}），审批卡已弹出：`
                + `批准 ${String(r.approved)} / 改判 ${String(r.reclassified)} / 拒绝 ${String(r.rejected)}`
                + ` / 跳过 ${String(r.skipped)} / 失败 ${String(r.failed)}`,
              detail: r.lines.length === 0 ? undefined : r.lines.join('\n'),
            }))
          },
        })))
      }
      ctx.logger.info(`magic-context dsh adapter: ctx_reduce / ctx_expand registered (${toolMode})`)
    } catch (error) {
      // Fail closed: without its tools the adapter cannot accept the
      // agent's reduce marks, so a mount without them must be loud, not
      // silently half-alive. Use registerTools: false to opt out explicitly.
      throw new Error(
        `magic-context dsh adapter: agent tools failed to register `
          + `(${errText(error)})`,
      )
    }
  }
  if (config.registerStatusCommand !== false) {
    registerCtxStatusCommand(ctx, {
      stores,
      policy: activePolicy,
      embedding: () => {
        const status = lane.embedding.status()
        return {
          state: status.state,
          provider: status.provider,
          model: status.model,
          dimensions: status.dimensions,
          coverage: status.coverage === null ? null : {
            total: status.coverage.total,
            covered: status.coverage.covered,
          },
        }
      },
    })
    // Flush shares the slash-command gate: it is a manual queue lever, not a
    // second recovery mode. The command only writes the durable marker; the
    // next preStep lands it through the same helper as the automatic pass.
    registerCtxFlushCommand(ctx, { stores })
    // Wrapup queues a request; the next preStep runs the manual historian and
    // the normal execute lane. It never calls the model from the handler.
    registerCtxWrapupCommand(ctx, { stores })
    // Recomp rides the same gate: it needs the same seams as the historian, and
    // its handler refuses with a readable message when the LLM is absent or the
    // historian is switched off.
    registerCtxRecompCommand(ctx, {
      stores,
      policy: activePolicy,
      logger: ctx.logger,
      // LIVE gate: the same volatile `historianEnabled` the pre-step band
      // reads at decision time (the old mount-time boolean disagreed with
      // the live gate after a settings-form toggle).
      enabled: () => liveBoolean(config.historianEnabled, true) !== false,
      ...journal === undefined ? {} : { journal },
      ...llm === undefined ? {} : { llm },
      activeRoute: historianRouteOf,
      activeEffort: historianEffortOf,
    })
    ctx.logger.info('magic-context dsh adapter: /ctx-status, /ctx-flush, /ctx-wrapup and /ctx-recomp registered')
    // The global-domain surface rides the same gate: with Magic Context's
    // dashboard gone these commands ARE the operating surface for the profile
    // queue and the domains.
    registerCtxProfileCommand(ctx, {
      stores,
      ...memoryRecall === undefined ? {} : { corpusDbPath: memoryRecall.dbPath },
      // WP12/DoD: retiring a profile row is the user domain's only write from
      // the command surface. Without the writer the command says so instead of
      // reporting a retirement that never happened.
      ...profileWriter === undefined || profileWriter.status.ok !== true ? {} : { profileWriter },
    })
    registerCtxGlobalCommand(ctx, {
      stores,
      ...memoryRecall === undefined ? {} : { corpusDbPath: memoryRecall.dbPath },
      // WP9: approving a candidate publishes it. Without the writer there is no
      // way to make it visible, and the command says so rather than marking a
      // candidate approved that nobody can see.
      ...memoryWriter === undefined || memoryWriter.status.ok !== true ? {} : { publisher: memoryWriter },
    })
    ctx.logger.info('magic-context dsh adapter: /ctx-profile and /ctx-global registered')
  }

  stores.setMeta('adapter_version', 'phase2')
  stores.setMeta('memory_bridge', memoryRecall === undefined
    ? memorySettings === undefined ? 'off' : 'disabled-by-config'
    : memoryRecall.status.ok
      ? `ok schema v${String(memoryRecall.status.schemaVersion)}`
      : `unavailable: ${String(memoryRecall.status.detail)}`)
  stores.setMeta('memory_write', describeMemoryWrite())
  // ── Telemetry for the browser half (validation-period observability) ──────
  // The Remote event whitelist is a compile-time constant, so a third-party
  // bundle cannot subscribe to plugin events; a web route we own is the
  // supported seam (verified by docs/dsh-plugin-ui-telemetry-contract.md).
  //
  // `ctx.get('webServer')` is a SNAPSHOT read: the web server's provider fiber
  // is normally not active yet when a bundle applies, so reading it eagerly
  // returned undefined and the route never registered (measured as a 404 in an
  // isolated profile while the desktop instance happened to win the race).
  // `ctx.inject` waits for the service and re-runs on its lifecycle, which is
  // how @deepseek-ai/dsh-client-modules attaches its own route.
  let sessionsRef: { get(id: string): Session | undefined } | undefined
  /** Set when the Web route is actually registered (the service itself is parent-owned now). */
  let telemetryRouteAttached = false
  let projectionRegistryRef: {
    snapshot(session: Session, keys?: readonly string[]): { values: { contextBreakdown?: { systemTokens?: number; toolsTokens?: number; messageTokens?: number } } }
    onChanged(listener: (session: { id?: string }, key: string, value: unknown) => void): () => void
  } | undefined
  const projectionCache = new Map<string, { systemTokens?: number; toolsTokens?: number; messageTokens?: number }>()
  const projectionMisses = new Set<string>()
  const rememberProjectionMiss = (sessionId: string): void => {
    projectionMisses.add(sessionId)
    if (projectionMisses.size > 64) {
      const oldest = projectionMisses.values().next().value
      if (oldest !== undefined) projectionMisses.delete(oldest)
    }
  }
  const cacheProjection = (sessionId: string | undefined, value: unknown): void => {
    if (sessionId === undefined || sessionId === '' || value === null || typeof value !== 'object') return
    const raw = value as { systemTokens?: unknown; toolsTokens?: unknown; messageTokens?: unknown }
    if (typeof raw.systemTokens !== 'number' || typeof raw.toolsTokens !== 'number' || typeof raw.messageTokens !== 'number') return
    projectionCache.set(sessionId, {
      systemTokens: raw.systemTokens,
      toolsTokens: raw.toolsTokens,
      messageTokens: raw.messageTokens,
    })
    projectionMisses.delete(sessionId)
    if (projectionCache.size > 64) {
      const oldest = projectionCache.keys().next().value
      if (oldest !== undefined) projectionCache.delete(oldest)
    }
  }
  ctx.inject(['sessions'], (scope) => {
    const sessions = (scope as unknown as { sessions?: { get(id: string): Session | undefined } }).sessions
    sessionsRef = sessions
    return () => { sessionsRef = undefined }
  })
  // The telemetry service is parent-owned (T23): the Web route and the
  // optional dsh-go bridge share ONE summary source. Constructing it inside
  // the webServer inject meant a route remount replaced the service and a
  // native-only host never had one; constructing it after `maintenance` also
  // removes the mount-order race where `maintenanceLast` was read before the
  // tick existed.
  const maintenance = wireMaintenance({
    ctx,
    config,
    stores,
    journal,
    llm,
    writer: memoryWriter,
    profileWriter,
    vectorBackfill: lane.vectorBackfill,
    routeHealth,
    lastSessionRoute: () => lastSessionRoute,
    projects,
    disposers,
    isDisposed: () => adapterDisposed,
  })

  const telemetry = createTelemetryService({
    stores,
    ...journal === undefined ? {} : { journal },
    meta: () => ({
      engine: stores.getMeta('compaction_engine'),
      memory: stores.getMeta('memory_bridge'),
      memoryWrite: stores.getMeta('memory_write'),
      toolsMode: toolMode,
    }),
    adapterVersion: adapterVersionOf,
    policy: () => {
      const current = activePolicy()
      return {
        executeThreshold: current.executeThreshold,
        forceThreshold: current.forceThreshold,
      }
    },
    projection: (sessionId: string) => {
      const session = sessionsRef?.get(sessionId)
      if (session === undefined) return undefined
      const cached = projectionCache.get(sessionId)
      if (cached !== undefined) return { contextBreakdown: cached }
      if (projectionMisses.has(sessionId)) return undefined
      if (projectionRegistryRef === undefined) return undefined
      try {
        const snapshot = projectionRegistryRef.snapshot(session, ['contextBreakdown'])
        const value = snapshot.values.contextBreakdown
        if (value === undefined) {
          rememberProjectionMiss(sessionId)
          return undefined
        }
        cacheProjection(sessionId, value)
        return { contextBreakdown: value }
      } catch {
        return undefined
      }
    },
    messageComposition: (sessionId: string, _messageTokens: number) => {
      const session = sessionsRef?.get(sessionId)
      if (session === undefined) return undefined
      const latest = (kind: JournalKind): Record<string, unknown> | undefined =>
        stores.listJournal({ kinds: [kind], limit: 1, sessionId })[0]?.data
      const numberField = (data: Record<string, unknown> | undefined, field: string): number | null => {
        const value = data?.[field]
        return typeof value === 'number' && Number.isFinite(value) ? value : null
      }
      return messageCompositionOf(
        session,
        stores.listCompartments(sessionId),
        Date.now(),
        numberField(latest('memory-recall'), 'estTokens'),
        numberField(latest('profile-recall'), 'estTokens'),
      )
    },
    historian: (sessionId: string) => {
      const compartments = stores.listCompartments(sessionId)
      const published = stores.listJournal({
        kinds: ['compartment-published'],
        limit: 1,
        sessionId,
      })[0]
      return {
        running: historianInFlight(sessionId) !== undefined,
        compartments: compartments.length,
        coveredTokens: compartments.reduce((total, compartment) => total + compartment.coveredTokens, 0),
        lastPublishedAt: published?.at ?? null,
      }
    },
    surface: (sessionId: string) => {
      const session = sessionsRef?.get(sessionId)
      if (session === undefined) return undefined
      const nodes = enumerateSurfaceToolResults(session, callId =>
        stores.getTag(sessionId, { kind: 'tool-result', callId }))
      return {
        tagged: nodes.filter(node => node.tagNumber !== undefined).length,
        dropped: nodes.filter(node => node.isPlaceholder).length,
        reclaimableTokens: nodes.reduce((total, node) =>
          total + (node.isPlaceholder ? 0 : estimateTokensFromLength(node.textLength)), 0),
      }
    },
    // Dreamer-slice KPIs for the panel: the viewed session's project
    // verification coverage + the newest maintenance tally. Lazy getters —
    // the panel polls them, nothing runs at mount.
    memoryStats: (sessionId?: string, identity?: string) => {
      if (memoryWriter === undefined) return undefined
      // The identity telemetry resolved from this scope's newest recall comes
      // first: it is the very project the header shows, and the process
      // serves several sessions (first-seen would answer for someone else's
      // project). Config and the session registry are the fallbacks.
      const resolved = identity
        ?? config.memory?.project
        ?? (sessionId !== undefined ? projects.sessionIdentity.get(sessionId) : undefined)
        ?? [...projects.seenIdentities][0]
      if (resolved === undefined) return undefined
      try {
        const stats = memoryWriter.stats(resolved)
        return { total: stats.rows, verified: stats.verified, unverified: stats.unverified }
      } catch {
        return undefined
      }
    },
    maintenanceLast: maintenance.maintenanceLast,
    startedAt,
  })

  // The browser half's routes. The service above is shared, so a webServer
  // remount only re-registers routes.
  ctx.inject(['webServer'], (scope) => {
    const webServer = (scope as unknown as {
      webServer: {
        register(route: {
          kind: 'prefix'
          path: string
          handler: (req: never, res: never) => void
        }): () => void
      }
    }).webServer
    scope.effect(() => webServer.register({
      kind: 'prefix',
      path: '/mc-telemetry',
      handler: (req, res) => telemetry.handle(
        req as unknown as Parameters<typeof telemetry.handle>[0],
        res as unknown as Parameters<typeof telemetry.handle>[1],
      ),
    }))
    journal?.info('boot', 'telemetry route attached for the browser half', {
      telemetry: '/mc-telemetry',
      routes: ['/mc-telemetry/summary', '/mc-telemetry/events'],
    })
    telemetryRouteAttached = true
    scope.effect(() => webServer.register({
      kind: 'prefix',
      path: '/mc-embedding',
      handler: async (req, res) => {
        // Refresh before every read/action: a key saved or cleared through the
        // host credential store must apply to the next request without a restart.
        await lane.embedding.refreshCredentials()
        return lane.embedding.handle(
          req as unknown as Parameters<typeof lane.embedding.handle>[0],
          res as unknown as Parameters<typeof lane.embedding.handle>[1],
        )
      },
    }))
    journal?.info('boot', 'embedding route attached for the browser half', {
      embedding: '/mc-embedding',
      routes: ['/mc-embedding/status', '/mc-embedding/models', '/mc-embedding/probe', '/mc-embedding/rebuild'],
    })
  })

  // The Android/desktop bridge is OPTIONAL. `['dshGo']` (never `['dshGo?']`)
  // keeps a bridge-less desktop mounting normally; the inject callback simply
  // never runs there. The same telemetry service and embedding lane feed it.
  attachOptionalGoNative(ctx as unknown as Parameters<typeof attachOptionalGoNative>[0], {
    telemetry,
    embedding: lane.embedding,
    logger: ctx.logger,
  })

  // ── Maintenance tick (the adapter's slice of MC's dreamer) ─────────────────
  // (wired above, before telemetry, because the summary's maintenance KPI
  // reads its tally).

  // The occupancy gauge the native meter shows, from the SAME source: the
  // host's `contextPressure` projection. projectedTokens is the last
  // request's prompt-side usage plus the surface's signed movement since the
  // sample — the answer for the NEXT request, not the last-request bill our
  // pass ledger carries (the two read differently and the user noticed).
  // A reading lands in the journal only when it is genuinely new (see
  // dsh/context-pressure.ts): every distinct reading used to write a row,
  // measured at ~10 rows/minute during heavy work. Telemetry serves the newest
  // row to the panel, so both gauges agree within one threshold step.
  ctx.inject(['sessionProjections'], (scope) => {
    // Structural, not host-typed on purpose: `SessionProjectionMap` is
    // merge-extensible and `contextPressure` is registered at runtime by the
    // token meter, so the host type's key union cannot name our key.
    const registry = (scope as { sessionProjections?: {
      snapshot(session: Session, keys?: readonly string[]): { values: { contextBreakdown?: { systemTokens?: number; toolsTokens?: number; messageTokens?: number } } }
      onChanged(listener: (session: { id?: string }, key: string, value: unknown) => void): () => void
    } }).sessionProjections
    if (registry === undefined) return
    projectionRegistryRef = registry
    const lastBySession = new Map<string, LoggedPressureReading>()
    const disposeListener = registry.onChanged((session, key, value) => {
      try {
        const sid = typeof session?.id === 'string' ? session.id : ''
        if (key === 'contextBreakdown') {
          cacheProjection(sid === '' ? undefined : sid, value)
          return
        }
        if (journal === undefined || key !== 'contextPressure') return
        const reading = value as ContextPressureReading
        if (!shouldLogContextPressure(lastBySession.get(sid), reading)) return
        lastBySession.set(sid, { used: pressureUsedTokens(reading), window: reading.contextWindow ?? 0 })
        if (lastBySession.size > 64) {
          const oldest = lastBySession.keys().next().value
          if (oldest !== undefined) lastBySession.delete(oldest)
        }
        const used = pressureUsedTokens(reading)
        journal.info('context-pressure', `context pressure reading: ${String(used)} / ${String(reading.contextWindow ?? 0)} tok`, {
          projectedTokens: reading.projectedTokens,
          pressureTokens: reading.pressureTokens,
          contextWindow: reading.contextWindow,
        }, sid === '' ? undefined : sid)
      } catch {
        // a failed reading must never break the host's projection drive
      }
    })
    // The listener's disposer rides this inject fiber — a scope reload
    // re-runs the whole inject and swaps listeners cleanly.
    return () => {
      disposeListener()
      if (projectionRegistryRef === registry) projectionRegistryRef = undefined
    }
  })

  // Config-drift alarm (2026-10-12): the profile's `config` block is REPLACE
  // semantics and once silently dropped three switch keys — the switches fell
  // back to defaults with no error row, found ~12h later by inference. Diff
  // this mount's effective snapshot against the previous mount's (persisted in
  // the adapter meta table) and say so LOUDLY when something went off. First
  // mount only seeds. Fail-open: a meta failure must not break the boot.
  const switches = buildSwitchSnapshot(config)
  try {
    const previousRaw = stores.getMeta(SWITCH_SNAPSHOT_META_KEY)
    if (previousRaw !== undefined) {
      const previous = JSON.parse(previousRaw) as Record<string, unknown>
      for (const row of diffSwitches(previous, switches)) {
        const detail = { key: row.key, before: row.before, after: row.after }
        if (row.severity === 'went-off') {
          journal?.warn('config-drift', `switch went OFF: ${row.key} (${String(row.before)} -> ${String(row.after)})`, detail)
        } else {
          journal?.info('config-drift', `switch changed: ${row.key} (${String(row.before)} -> ${String(row.after)})`, detail)
        }
      }
    }
    stores.setMeta(SWITCH_SNAPSHOT_META_KEY, JSON.stringify(switches))
  } catch (error) {
    journal?.warn('config-drift', `switch snapshot diff failed: ${error instanceof Error ? error.message : String(error)}`)
  }

  journal?.info('boot', `adapter booted (tools: ${toolMode}, historian: ${liveBoolean(config.historianEnabled, true) === false ? 'off' : llm === undefined ? 'no-llm' : 'on'})`, {
    version: 'phase2',
    dbPath: stores.dbPath,
    schemaVersion: SCHEMA_VERSION,
    recoveredHistorianRuns,
    switches,
    // Set only when this mount laid the own corpus down (fresh machine)
    ...lane.corpusBootstrap === undefined ? {} : { corpusBootstrap: lane.corpusBootstrap },
    tools: { mode: toolMode, registered: config.registerTools !== false },
    engine: stores.getMeta('compaction_engine'),
    memory: stores.getMeta('memory_bridge'),
    memoryWrite: stores.getMeta('memory_write'),
    telemetry: telemetryRouteAttached ? '/mc-telemetry' : 'pending (registers with webServer)',
    // Resolved once for display; the tick itself resolves at decision time.
    maintenance: {
      enabled: liveBoolean(config.maintenance?.enabled, true) !== false,
      intervalMs: Math.max(60_000, liveNumber(config.maintenance?.intervalMs, 1_800_000)),
      verify: llm === undefined
        ? 'off (no llm)'
        : ((): string => {
            const provider = liveString(config.maintenance?.verifyProvider, '')
            const model = liveString(config.maintenance?.verifyModel, '')
            if (provider.length > 0 && model.length > 0) return `${provider}/${model}`
            // Unpinned: the tick follows the main conversation's latest route
            // (last-seen-wins); the per-tick journal rows carry the actual route.
            return 'follow-session'
          })(),
    },
    historian: {
      enabled: liveBoolean(config.historianEnabled, true) !== false && llm !== undefined,
      // Resolved once for display; the lanes themselves re-read at use time.
      route: historianRouteOf() === undefined
        ? 'follow-session'
        : `${historianRouteOf()!.provider}/${historianRouteOf()!.model}`,
      reasoningEffort: historianEffortOf() ?? 'default',
    },
    journal: { enabled: journal !== undefined, mirror: journal?.mirrorPath, retentionDays: liveNumber(config.journal?.retentionDays, 30) },
    // 融合 v7 的待观察翻转（boot 行可见，巡检核对配置漂移）。
    // compartmentGuardMode 已于 2026-10-16 退役，不再进 boot 行。
    forceWaitReadyMs: liveNumber(config.policy?.forceWaitReadyMs, 0),
    memoryScoringEnabled: liveBoolean(config.memory?.scoring?.enabled, true),
    policy: {
      executeThreshold: policy.executeThreshold,
      forceThreshold: policy.forceThreshold,
      assumedContextWindow: policy.assumedContextWindow,
      ttlMs: policy.ttlMs,
      protectedToolResults: policy.protectedToolResults,
      historianProtectedNodes: policy.historianProtectedNodes,
      historianMinNodes: policy.historianMinNodes,
      historianTimeoutMs: policy.historianTimeoutMs,
      historianMaxTokens: policy.historianMaxTokens,
      historianMaxTokensCeiling: policy.historianMaxTokensCeiling,
      historianMinBudgetTokens: policy.historianMinBudgetTokens,
      baselineTokens: policy.baselineTokens,
      memoryLimit: policy.memoryLimit,
    },
  })

  ctx.effect(() => () => {
    // Flag FIRST: a stale engine holding the old closure must see disposed
    // before it can touch any of the handles being closed below.
    adapterDisposed = true
    for (const dispose of disposers.splice(0)) dispose()
    telemetry.close()
    memoryWriter?.close()
    profileWriter?.close()
    memorySearch?.close()
    memoryRecall?.close()
    stores.close()
  }, 'magic-context dsh adapter listeners and stores')

  ctx.logger.info('magic-context dsh adapter: phase-2 management loop wired')
}

// Public entry surface: only what external consumers (the POC suite and the
// loader's default export) actually import. Everything else is imported
// in-package from its owning module.
export { replaceToolResultWithPlaceholder } from './dsh/seams.ts'
export { reclaimForEmergency } from './dsh/emergency.ts'
export { openStores } from './core/stores.ts'
export { DEFAULT_POLICY } from './core/policy.ts'
export { openJournal, redactData, formatJournalLine, recoverOrphanHistorianRuns } from './core/journal.ts'
export { runManagementPass } from './dsh/management-pass.ts'
export { policyOf } from './dsh/volatile.ts'

/**
 * The runtime schema the loader (and the plugin page's settings form) reads.
 *
 * Only the fields a user may tune are declared, and only those are `.volatile()`
 * — the Host's `settings.describe` projects volatile fields exclusively, so an
 * undeclared or non-volatile field simply has no form control. schemastery
 * passes undeclared keys through untouched (verified), so `defineTool`,
 * `compactionBase`, `historian` and the rest stay exactly as configured.
 *
 * Volatility is also the mechanism behind "apply immediately": the loader
 * commits a volatile-only change into the live reference without remounting the
 * fiber, and this plugin reads those references through {@link policyOf} at
 * every decision point.
 *
 * `memory` is deliberately NOT declared here. schemastery materialises declared
 * nested objects with their defaults, so declaring it would hand every profile
 * a `memory` object even when the user configured none — and in this plugin the
 * mere presence of `memory` opens the read/write bridge on the shared store.
 * Memory is ON by default (the distribution default since 0.9.0); only an
 * explicit `memory.enabled: false` opts out. Its thresholds are edited in the
 * patch.
 *
 * dsh-go's released schema form derives field and group LABELS from
 * `meta.description` (schema_fields.dart `labelFor` → `_describedText`:
 * `_fitsTitle` is ≤18 runes and no newline; longer English descriptions cannot
 * use the Chinese-only `leadingPhrase` path). These descriptions are therefore
 * concise labels, not long hints, in both languages. Tests pin the 18-rune
 * limit so the phone gets real zh/en labels instead of humanized keys.
 */
export const Config = z.object({
  historianEnabled: z.boolean().default(true)
    .extra('description', { zh: '后台历史摘要', en: 'Historian' })
    .volatile(),
  registerCompactionEngine: z.boolean().default(false)
    .extra('description', { zh: '压缩接管', en: 'Compaction seam' })
    .volatile(),
  /** One notice entry in the session stream per action-bearing pass (see session-notice.ts). */
  sessionNotices: z.boolean().default(true)
    .extra('description', { zh: '会话提示', en: 'Session notices' })
    .volatile(),
  /**
   * Auto-search hint: one "you may recall something related" entry per user turn,
   * built from the user's own words (see search-hint.ts).
   */
  searchHint: z.boolean().default(true)
    .extra('description', { zh: '检索提示', en: 'Search hint' })
    .volatile(),

  /**
   * Maintenance tick (the adapter's slice of MC's dreamer): TTL expiry always
   * runs when the memory writer is writable; LLM verification additionally
   * needs an explicit route because a tick has no session to inherit one from.
   */
  maintenance: z.object({
    enabled: z.boolean().default(true)
      .extra('description', { zh: '启用维护', en: 'Maintenance on' })
      .volatile(),
    intervalMs: z.number().min(60_000).default(1_800_000)
      .extra('description', { zh: '维护间隔', en: 'Interval' })
      .volatile(),
    /** Empty provider/model = verify off (schemastery objects cannot be optional). */
    verifyProvider: z.string().default('')
      .extra('description', { zh: '验证服务', en: 'Verify provider' })
      .volatile(),
    verifyModel: z.string().default('')
      .extra('description', { zh: '验证模型', en: 'Verify model' })
      .volatile(),
  })
    .extra('description', { zh: '维护', en: 'Maintenance' })
    .collapse(),

  /**
   * Generation route: the out-of-band historian and `/compact` summaries.
   *
   * A PAIR, like the maintenance route: both halves must be non-empty to pin;
   * empty halves mean "follow the session's routed model", which is the
   * shipped default (and the right one — the digest becomes future context, so
   * the conversation's own model is usually the safe choice). Declaring the
   * block is safe: unlike `memory`, its only effect is a route override, so a
   * materialised empty object switches nothing on.
   */
  historian: z.object({
    provider: z.string().default('')
      .extra('description', { zh: '摘要服务', en: 'Historian provider' })
      .volatile(),
    model: z.string().default('')
      .extra('description', { zh: '摘要模型', en: 'Historian model' })
      .volatile(),
    /** Optional provider/model-specific reasoning effort; blank = host default. */
    reasoningEffort: z.string().default('')
      .extra('description', { zh: '推理强度', en: 'Reasoning effort' })
      .volatile(),
  })
    .extra('description', { zh: '历史摘要', en: 'Historian' })
    .collapse(),

  /**
   * T20: project-memory embedding provider. Local MiniLM is the default; the
   * remote path is OpenAI-compatible only. Declaring this block is safe: it
   * has no side effect unless `provider` is switched away from `local`.
   */
  embedding: z.object({
    provider: z.union([
      z.const('local').extra('description', { zh: '本地 MiniLM', en: 'Local MiniLM' }),
      z.const('openai-compatible').extra('description', { zh: 'OpenAI 兼容', en: 'OpenAI-compatible' }),
      z.const('off').extra('description', { zh: '关闭语义检索', en: 'Off' }),
    ]).default('local')
      .extra('description', { zh: '向量服务', en: 'Embedding provider' })
      .volatile(),
    preset: z.union([
      z.const('siliconflow').extra('description', { zh: '硅基流动', en: 'SiliconFlow' }),
      z.const('custom').extra('description', { zh: '自定义', en: 'Custom' }),
    ]).default('siliconflow')
      .extra('description', { zh: '服务预设', en: 'Service preset' })
      .volatile(),
    endpoint: z.string().default('')
      .extra('description', { zh: '接口地址（自定义预设）', en: 'Endpoint (Custom preset only)' })
      .volatile(),
    authHeader: z.union([
      z.const('authorization').extra('description', { zh: 'Authorization', en: 'Authorization' }),
      z.const('api-key').extra('description', { zh: 'api-key', en: 'api-key' }),
    ]).default('authorization')
      .extra('description', { zh: '认证头（自定义预设）', en: 'Auth header (Custom preset only)' })
      .volatile(),
    model: z.string().default('')
      .extra('description', { zh: '模型 ID（仅远程）', en: 'Remote provider only' })
      .volatile(),
    // The default must be non-empty: dsh-go's native form hides
    // `role('credential-ref')` fields and binds a secret through its sibling's
    // value OR schema default. Desktop users can clear it for a no-auth custom
    // endpoint; the runtime still treats an empty reference as unbound.
    apiKeyEnv: z.string().default('SILICONFLOW_API_KEY')
      .role('credential-ref')
      .extra('description', { zh: '密钥变量（仅远程）', en: 'Remote provider only' })
      .volatile(),
    apiKey: z.string().default('')
      .role('secret')
      .extra('description', { zh: '密钥（仅远程）', en: 'Remote provider only' })
      .volatile(),
    dimensions: z.union([z.number(), z.const(null)]).default(0)
      .extra('description', { zh: '向量维度（仅远程）', en: 'Remote provider only' })
      .volatile(),
    queryInstruction: z.string().default('')
      .extra('description', { zh: '查询前缀（仅远程）', en: 'Remote provider only' })
      .volatile(),
    documentPrefix: z.string().default('')
      .extra('description', { zh: '文档前缀（仅远程）', en: 'Remote provider only' })
      .volatile(),
    // Bounds live in `resolveEmbeddingConfig` so a malformed hand-edited value
    // falls back instead of aborting profile boot.
    timeoutMs: z.number().default(8_000)
      .extra('description', { zh: '请求超时（仅远程）', en: 'Remote provider only' })
      .volatile(),
    queryTimeoutMs: z.number().default(2_500)
      .extra('description', { zh: '查询超时（仅远程）', en: 'Remote provider only' })
      .volatile(),
    batchSize: z.number().default(16)
      .extra('description', { zh: '批大小（仅远程）', en: 'Remote provider only' })
      .volatile(),
  })
    .extra('description', { zh: '向量检索', en: 'Embedding' })
    .collapse(),

  journal: z.object({
    enabled: z.boolean().default(true)
      .extra('description', { zh: '启用日志', en: 'Journal on' })
      .volatile(),
    level: z.union([
      z.const('info').extra('description', { zh: 'info（全部）', en: 'info (all)' }),
      z.const('warn').extra('description', { zh: 'warn 起', en: 'warn and up' }),
      z.const('error').extra('description', { zh: '仅 error', en: 'errors only' }),
    ]).default('info')
      .extra('description', { zh: '日志级别', en: 'Log level' })
      .volatile(),
    /** min(1): a stray 0/negative would prune the whole table at open. */
    retentionDays: z.number().min(1).default(30)
      .extra('description', { zh: '保留天数', en: 'Retention days' })
      .volatile(),
    mirror: z.boolean().default(true)
      .extra('description', { zh: '文本镜像', en: 'Text mirror' })
      .volatile(),
  })
    .extra('description', { zh: '日志', en: 'Journal' })
    .collapse(),

  policy: z.object({
    /** Usage percent (0-100) at which the execute band opens. */
    executeThreshold: z.number().min(0).max(100).default(65)
      .extra('description', { zh: '执行阈值', en: 'Execute threshold' })
      .volatile(),
    /** Usage percent (0-100) at which reclaim becomes unconditional. */
    forceThreshold: z.number().min(0).max(100).default(85)
      .extra('description', { zh: '强制阈值', en: 'Force threshold' })
      .volatile(),
    /**
     * Window assumed for scheduling when the routed model discloses none.
     * Without it a route that publishes no window defers 'no-window' forever,
     * which silently disables the execute band.
     */
    assumedContextWindow: z.number().min(1).default(256_000)
      .extra('description', { zh: '假定窗口', en: 'Assumed window' })
      .volatile(),
    ttlMs: z.number().default(300_000)
      .extra('description', { zh: '决策缓存', en: 'Decision cache' })
      .volatile(),
    protectedToolResults: z.number().default(8)
      .extra('description', { zh: '保护结果', en: 'Protected results' })
      .volatile(),
    historianProtectedNodes: z.number().default(8)
      .extra('description', { zh: '摘要保护', en: 'Summary guard' })
      .volatile(),
    historianMinNodes: z.number().default(3)
      .extra('description', { zh: '摘要节点', en: 'Historian nodes' })
      .volatile(),
    /** Wall-clock budget for one historian run; a spent budget journals `failed`.
     *  120s: large backlogs (600+ pending nodes) measured ~60s+ per digest. */
    historianTimeoutMs: z.number().default(120_000)
      .extra('description', { zh: '摘要超时', en: 'Historian timeout' })
      .volatile(),
    /** Generation cap for the historian; the historian raises anything below 8192. */
    historianMaxTokens: z.number().default(8_192)
      .extra('description', { zh: '摘要上限', en: 'Historian cap' })
      .volatile(),
    /** Ceiling the historian may escalate to after a token-cap truncation (retry doubling). */
    historianMaxTokensCeiling: z.number().default(32_768)
      .extra('description', { zh: '摘要封顶', en: 'Summary ceiling' })
      .volatile(),
    historianMinBudgetTokens: z.number().default(5_000)
      .extra('description', { zh: '摘要预算', en: 'Historian budget' })
      .volatile(),
    baselineTokens: z.number().default(2_000)
      .extra('description', { zh: '基线预算', en: 'Baseline budget' })
      .volatile(),
    memoryBudgetTokens: z.number().default(8_000)
      .extra('description', { zh: '记忆预算', en: 'Memory budget' })
      .volatile(),
    memoryLimit: z.number().default(40)
      .extra('description', { zh: '记忆条数', en: 'Memory limit' })
      .volatile(),
    /**
     * Overflow-path wait on an in-flight historian before the drop lane
     * (0 = never wait — the shipped default; flip after observation).
     */
    forceWaitReadyMs: z.number().min(0).default(0)
      .extra('description', { zh: '溢出等待', en: 'Overflow wait' })
      .volatile(),
  })
    .extra('description', { zh: '回收策略', en: 'Reclaim policy' })
    .collapse(),
})

/**
 * The plugin as a loadable object. This is what every loading mode mounts:
 * the profile loader takes a package's default export, and in-tree glue and
 * tests pass it to `ctx.plugin` directly — one source of truth for the
 * required services (`inject`), the apply entry, and the runtime `Config`.
 *
 * `Config` MUST live on the default export: the loader's `unwrapExports` picks
 * the default object and reads `Config` from it, so a named `export const
 * Config` alone is silently ignored and the configuration never parses
 * (measured on cordis 4.0.4).
 */
export default { name, inject, apply, Config }
