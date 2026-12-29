---
title: "dsh-doctor SQLite WAL 风险提示（上游 v0.49.96）"
source: "User request 2026-12-29: only the dsh-doctor SQLite WAL warning remains worth porting"
references:
  - "docs/upstream-port-candidates-2026-12-28.md"
  - "upstream cortexkit/magic-context v0.49.96: packages/cli/src/lib/host-sqlite-runtime.ts"
---

## Intent & Invariants

Port the upstream SQLite WAL reset-bug warning into `dsh-doctor`. It is a read-only
diagnostic warning only: it never changes exit codes, files, or databases.

- **INV-1:** The affected-version rule matches SQLite's WAL reset bug range (3.7.0 through
  3.51.2; fixed in 3.51.3; backports 3.44.6+ and 3.50.7+ are not affected).
- **INV-2:** `dsh-doctor` queries `SELECT sqlite_version() AS version` from an already-open
  read-only database handle and prints the runtime SQLite version. Affected versions produce
  a `⚠` line; unknown/invalid versions produce an informational line. No finding is added to
  `hard`, so the doctor's exit code policy is unchanged.

**Out of scope:** `/ctx-recomp` pause/resume, data-directory permission hardening,
old-conversation-summary search (`ck-mc-v1.0.0-alpha2` #992), real model runs,
host/Android/browser gates, package version bump, release, and git push.

**Must not change:** existing doctor sections, exit codes, journal/schema formats, config
keys, package payload, or runtime behavior.

## Requirements

- **REQ-01:** `scripts/sqlite-checks.mjs` exports `isAffectedWalResetVersion(version)` and
  `sqliteWalRiskFinding(version)`. The predicate accepts a dotted `major.minor.patch` string
  and returns true only for the affected range described above; malformed/unknown input is
  not affected and yields an informational finding, never a warning.
- **REQ-02:** `scripts/dsh-doctor.mjs` reads `sqlite_version()` from the opened read-only
  corpus or adapter database and prints the version and WAL-risk finding in the report. An
  affected version emits a warning that names the version and recommends SQLite 3.51.3+;
  it does not add to `hard` and does not change the exit code.
- **REQ-03:** The check is read-only and fail-open: if the version query fails or no database
  can be opened, the doctor reports the information/warning line without crashing.

## Verification

- **REQ-01:** Add `tests/sqlite-checks.spec.ts` covering affected boundaries (3.7.0,
  3.50.6, 3.51.2), fixed/backported versions (3.44.6, 3.50.7, 3.51.3, 3.52.0), older/newer
  majors, malformed/undefined input, and finding levels/text.
- **REQ-02/REQ-03:** Run `node scripts/dsh-doctor.mjs --json` against a temporary store fixture
  (or invoke the exported check through the doctor output) and assert the SQLite version
  line appears, the warning level is non-blocking, and exit code remains 0 when there are no
  other hard findings. Keep existing doctor sections intact.
- **Repository checks:** Run `git diff --check`, `npm run typecheck`, `npm test`,
  `npm run check:i18n`, and `npm run build` after the final edit. No host/Web/Android gate is
  required: no host seam, UI, config schema, or package payload contract changes.
- **Documentation:** Update `docs/upstream-port-candidates-2026-12-28.md` and `PARITY.md`
  to record that the SQLite WAL warning was ported and the other remaining candidates were
  intentionally not ported; do not bump package version.
