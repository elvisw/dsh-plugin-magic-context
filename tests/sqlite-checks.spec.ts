/**
 * SQLite WAL reset-bug warning (upstream v0.49.96).
 *
 * The doctor is a read-only diagnostic: an affected runtime must produce a
 * warning line, never a blocking finding or a changed exit code.
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { isAffectedWalResetVersion, sqliteWalRiskFinding } from '../scripts/sqlite-checks.mjs'
import { openStores } from '../src/core/stores.ts'
import { ensureOwnCorpusStore } from '../src/core/corpus-store.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const DOCTOR = join(HERE, '..', 'scripts', 'dsh-doctor.mjs')
const dirs: string[] = []

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true })
})

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

describe('sqlite WAL reset version predicate', () => {
  it('matches the affected range and excludes fixed/backported releases', () => {
    for (const version of ['3.7.0', '3.8.0', '3.44.5', '3.50.6', '3.51.0', '3.51.2']) {
      expect(isAffectedWalResetVersion(version), version).toBe(true)
    }
    for (const version of ['3.44.6', '3.50.7', '3.51.3', '3.52.0', '3.6.23', '4.0.0', '2.51.2']) {
      expect(isAffectedWalResetVersion(version), version).toBe(false)
    }
    for (const version of [undefined, null, '', '3.51', '3.51.2-rc1', 'abc']) {
      expect(isAffectedWalResetVersion(version), String(version)).toBe(false)
    }
  })

  it('reports affected versions as warnings and unknown/invalid versions as info', () => {
    const affected = sqliteWalRiskFinding('3.50.4')
    expect(affected.level).toBe('warn')
    expect(affected.text).toContain('3.50.4')
    expect(affected.text).toContain('3.51.3')

    const fixed = sqliteWalRiskFinding('3.51.3')
    expect(fixed.level).toBe('ok')
    expect(fixed.text).toContain('3.51.3')

    expect(sqliteWalRiskFinding(undefined).level).toBe('info')
    expect(sqliteWalRiskFinding('not-a-version').level).toBe('info')
  })
})

describe('dsh-doctor integration', () => {
  it('prints the runtime SQLite version without changing the exit code', () => {
    const root = tempDir('mc-doctor-sqlite-')
    const dataDir = join(root, 'data')
    const storePath = join(dataDir, 'memories.db')
    ensureOwnCorpusStore(storePath)
    const stores = openStores(dataDir)
    stores.close()

    const result = spawnSync(process.execPath, [
      DOCTOR,
      '--store', storePath,
      '--adapter-dir', dataDir,
      '--host-asar', join(root, 'missing-app.asar'),
      '--json',
    ], {
      encoding: 'utf8',
      env: { ...process.env, DSH_HOME: join(root, 'dsh-home') },
    })
    expect(result.status, result.stderr).toBe(0)
    const report = JSON.parse(result.stdout) as {
      hard: string[]
      blocks: Array<{ title: string; lines: string[] }>
    }
    const lines = report.blocks.flatMap(block => block.lines)
    expect(lines.some(line => line.includes('SQLite 运行时'))).toBe(true)
    expect(report.hard.some(line => line.includes('SQLite'))).toBe(false)
  })
})
