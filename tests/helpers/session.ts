import { Context } from '@deepseek-ai/cordis'
import { buildSessionHeader, checkSessionLog, type SessionEvent, type SessionId } from '@deepseek-ai/dsh-session'
import { ArraySessionData } from '@deepseek-ai/dsh-session-data'
import { Session } from '@deepseek-ai/dsh-session-store'
import { MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'

/** Detached-session fixture mirroring the old Session.create without publishing. */
export function createTestSession(id: SessionId, seed?: readonly SessionEvent[]): Session {
  const ctx = new Context()
  new MemorySessionDataService(ctx)
  const header = buildSessionHeader(id)
  const log = checkSessionLog(header.id, header, seed, undefined, 'snapshot')
  const data = new ArraySessionData(log, ctx.sessionData)
  return Session.fromData(data, { mode: 'create' })
}
