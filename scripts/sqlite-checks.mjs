/**
 * SQLite runtime diagnostics for `dsh-doctor`.
 *
 * Upstream Magic Context v0.49.96 added a warning for the SQLite WAL reset
 * concurrency bug (https://sqlite.org/wal.html#the_wal_reset_bug): versions
 * 3.7.0 through 3.51.2 are affected; 3.51.3 fixes it, and backports exist in
 * 3.44.6+ and 3.50.7+. This is a warning only — never a blocking doctor finding.
 */

const SQLITE_VERSION = /^(\d+)\.(\d+)\.(\d+)$/

/**
 * @param {unknown} version
 * @returns {boolean}
 */
export function isAffectedWalResetVersion(version) {
  if (typeof version !== 'string') return false
  const match = SQLITE_VERSION.exec(version.trim())
  if (match === null) return false
  const major = Number(match[1])
  const minor = Number(match[2])
  const patch = Number(match[3])
  return major === 3
    && minor >= 7
    && (minor < 51 || (minor === 51 && patch < 3))
    && !(minor === 44 && patch >= 6)
    && !(minor === 50 && patch >= 7)
}

/**
 * @param {unknown} version
 * @returns {{ level: 'ok' | 'info' | 'warn'; text: string }}
 */
export function sqliteWalRiskFinding(version) {
  if (typeof version !== 'string' || version.trim() === '') {
    return {
      level: 'info',
      text: 'SQLite 运行时版本未知：无法读取 sqlite_version()，跳过 WAL reset 风险判断',
    }
  }
  const normalized = version.trim()
  if (!SQLITE_VERSION.test(normalized)) {
    return {
      level: 'info',
      text: `SQLite 运行时版本 ${normalized} 无法解析，跳过 WAL reset 风险判断`,
    }
  }
  if (isAffectedWalResetVersion(normalized)) {
    return {
      level: 'warn',
      text: `SQLite 运行时 ${normalized} 处于 WAL reset 并发损坏缺陷影响范围（3.7.0–3.51.2；`
        + '修复版 3.51.3，回移 3.44.6/3.50.7）；多进程并发写 WAL 有损坏风险，建议升级运行时到 SQLite 3.51.3+',
    }
  }
  return {
    level: 'ok',
    text: `SQLite 运行时 ${normalized} 不受 WAL reset 并发损坏缺陷影响`,
  }
}
