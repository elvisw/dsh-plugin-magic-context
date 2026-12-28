/**
 * T46 — the overflow lane on DSH 0.4's `agent/request-finish` seam.
 *
 * DSH 0.4 removed `agent/request-error` and dispatches `agent/request-finish`
 * after EVERY model-request attempt. The lane must therefore:
 *  - reclaim and return `{ kind: 'retry' }` for a provider-confirmed
 *    `CONTEXT_WINDOW_EXCEEDED` failure (real loop, real Agent);
 *  - pass every other finish reason through untouched — retrying a successful
 *    attempt would resend it without end;
 *  - still serve the legacy `agent/request-error` event for older hosts.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime, { LlmError, createUserMessage, type GenerateOptions, type LlmResolvedModelInfo } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import SessionStore from '@deepseek-ai/dsh-session-store'
import { MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import { defineContentToolFixture } from './helpers/tools.ts'
import AgentRegistry, { type Agent } from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import { MockAdapter, textResponse, toolCallResponse } from './helpers/mock-adapter.ts'
import mcDshPlugin from '../src/index.ts'

type AnyMessage = { role: string; content: Array<{ type: string; text?: string }> }

function textOf(message: AnyMessage): string {
  return message.content
    .filter(block => block.type === 'text')
    .map(block => block.text ?? '')
    .join('')
}

function toolTexts(request: { messages: AnyMessage[] } | undefined): string[] {
  return (request?.messages ?? [])
    .filter(message => message.role === 'tool')
    .map(message => textOf(message))
}

/** MockAdapter whose resolved model declares a large, known context window. */
class WindowedAdapter extends MockAdapter {
  constructor(
    script: ConstructorParameters<typeof MockAdapter>[0],
    private readonly contextWindow: number,
  ) {
    super(script)
  }

  override async resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    return {
      ...(await super.resolveModel(provider, model)),
      context: { contextWindow: this.contextWindow },
    }
  }
}

/** The band this spec drives: nobody protected by count, no early execute. */
const TEST_POLICY = { executeThreshold: 50, forceThreshold: 90, protectedToolResults: 0 }
/** ~6k tokens per tool result: the newest fits the 8k protected window, the older does not. */
const BIG = 'x'.repeat(24_000)

async function boot(adapter: MockAdapter, dataDir: string): Promise<Context> {
  const ctx = new Context()
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(MemorySessionDataService)
  await ctx.plugin(SessionStore)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolRegistry)
  await ctx.plugin(AgentRegistry)
  await ctx.plugin(AgentLoop, { agents: [] })
  await ctx.plugin(mcDshPlugin, { dataDir, policy: TEST_POLICY })
  ctx.llm.registerAdapter(['mock'], adapter)
  ctx.tools.register(defineContentToolFixture({
    name: 'echo',
    description: 'echo fixture',
    parameters: { text: { type: 'string', required: true } },
    async execute(args) {
      return [{ type: 'text', text: `echo:${String(args.text)}${BIG}` }]
    },
  }))
  return ctx
}

function waitForIdle(ctx: Context, agent: Agent): Promise<void> {
  return new Promise((resolve) => {
    const dispose = ctx.on('agent/status', ({ agent: subject, status }) => {
      if (subject === agent && status === 'idle') {
        dispose()
        resolve()
      }
    })
  })
}

async function sendAndIdle(ctx: Context, agent: Agent, text: string): Promise<void> {
  agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
  await waitForIdle(ctx, agent)
}

async function dispose(ctx: Context, dataDir: string): Promise<void> {
  try {
    await ctx.fiber.dispose()
  } catch {
    /* best effort */
  }
  try {
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  } catch {
    /* OS temp sweep covers residue */
  }
}

describe('agent/request-finish overflow lane (DSH 0.4)', () => {
  it('reclaims on a provider-confirmed overflow, retries the shrunken surface once, and never resends a successful attempt', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'mc-dsh-rf-retry-'))
    const attempts: string[] = []
    // The script is content-driven, not position-driven: any request that still
    // carries the full first tool result is rejected as too long, and the
    // request the lane derives from the shrunken surface succeeds.
    const overflowUntilShrunk = (options: GenerateOptions): ReturnType<typeof textResponse> => {
      const stillFull = toolTexts({ messages: options.messages as unknown as AnyMessage[] })
        .some(text => text.includes('echo:first'))
      attempts.push(stillFull ? 'overflow' : 'recovered')
      if (stillFull) throw new LlmError('context window exceeded', 'CONTEXT_WINDOW_EXCEEDED')
      return textResponse('recovered')
    }
    const adapter = new WindowedAdapter([
      toolCallResponse('call-1', 'echo', { text: 'first' }),
      toolCallResponse('call-2', 'echo', { text: 'second' }),
      ...Array.from({ length: 6 }, () => overflowUntilShrunk),
    ], 100_000)
    const ctx = await boot(adapter, dataDir)
    const agent = (await ctx.agents.create({
      sessionId: SessionId('mc-rf-1'),
      agentOptions: { provider: 'mock', model: 'mock' },
    })).agent
    try {
      const before = agent.session.surface.replaceGeneration
      await sendAndIdle(ctx, agent, 'generate two big outputs')

      // One rejected attempt, one retry that fits — and the successful attempt
      // is not sent again.
      expect(attempts).toEqual(['overflow', 'recovered'])
      const retried = toolTexts(adapter.requests.at(-1))
      expect(retried).toContain('[dropped §1§]')
      expect(retried.some(text => text.includes('echo:first'))).toBe(false)
      expect(agent.session.surface.replaceGeneration).toBeGreaterThan(before)
    } finally {
      await dispose(ctx, dataDir)
    }
  })

  it('still reclaims and asks for a retry on the legacy agent/request-error event', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'mc-dsh-rf-legacy-'))
    const adapter = new WindowedAdapter([
      toolCallResponse('call-1', 'echo', { text: 'first' }),
      toolCallResponse('call-2', 'echo', { text: 'second' }),
      textResponse('done'),
    ], 100_000)
    const ctx = await boot(adapter, dataDir)
    const agent = (await ctx.agents.create({
      sessionId: SessionId('mc-rf-2'),
      agentOptions: { provider: 'mock', model: 'mock' },
    })).agent
    try {
      await sendAndIdle(ctx, agent, 'generate two big outputs')
      const before = agent.session.surface.replaceGeneration
      // Older hosts dispatch this event; 0.4 never does, so the lane is driven
      // by hand here to prove it is still wired.
      const result = await ctx.waterfall(
        'agent/request-error',
        {
          provider: 'mock',
          failure: { code: 'CONTEXT_WINDOW_EXCEEDED', message: 'context window exceeded' },
          agent,
        },
        async () => ({ kind: 'passthrough' }),
      )
      expect(result).toEqual({ kind: 'retry' })
      expect(agent.session.surface.replaceGeneration).toBeGreaterThan(before)
      const derived = toolTexts({ messages: agent.session.deriveMessages() as unknown as AnyMessage[] })
      expect(derived).toContain('[dropped §1§]')
      expect(derived.some(text => text.includes('echo:first'))).toBe(false)
    } finally {
      await dispose(ctx, dataDir)
    }
  })

  it('passes every finish reason it does not handle through untouched', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'mc-dsh-rf-passthrough-'))
    const ctx = await boot(new MockAdapter([]), dataDir)
    try {
      const reasons = [
        { kind: 'stop' },
        { kind: 'tool-calls' },
        { kind: 'max-tokens' },
        { kind: 'aborted', failure: { code: 'ABORTED', message: 'cancelled' } },
        { kind: 'provider-specific-finish' },
        { kind: 'error', failure: { code: 'RATE_LIMIT', message: 'slow down' } },
        // An overflow without an agent is a drifted shape: degrade to pass-through.
        { kind: 'error', failure: { code: 'CONTEXT_WINDOW_EXCEEDED', message: 'too long' } },
      ]
      for (const reason of reasons) {
        const result = await ctx.waterfall(
          'agent/request-finish',
          { reason, config: { provider: 'mock' } },
          async () => ({ kind: 'passthrough' }),
        )
        expect(result).toEqual({ kind: 'passthrough' })
      }
    } finally {
      await dispose(ctx, dataDir)
    }
  })
})
