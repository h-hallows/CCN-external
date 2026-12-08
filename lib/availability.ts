/**
 * Is the database reachable?
 *
 * The marketing pages are static and need nothing. Everything behind sign-in does, and
 * without a database those routes threw a bare 500 — a stack-trace-shaped error page on
 * a public site, with nothing telling the visitor what to do instead.
 *
 * This is the same posture as the pricing page degrading to its empty state: the site
 * stays up and says something useful, rather than failing in a way that looks broken to
 * a family trying to arrange care at eight on a Sunday morning.
 */
import { cache } from 'react';
import { MIGRATION_NAMES, getDb } from '@h-hallows/core/db';

export type Availability = { ok: true } | { ok: false; reason: 'not_configured' | 'unreachable' };

/**
 * Deduplicated per request. Each portal layout probes before rendering, so without
 * this every authenticated page issued a `SELECT 1` of its own alongside the session
 * read — two round trips before any real work began.
 */
export const databaseAvailable = cache(async (): Promise<Availability> => {
  try {
    const { query } = await getDb();
    await query('SELECT 1');
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const notConfigured = message.includes('DATABASE_URL is not set');
    if (!notConfigured) console.error('[availability] database unreachable', err);
    return { ok: false, reason: notConfigured ? 'not_configured' : 'unreachable' };
  }
});

/**
 * WHICH MIGRATIONS THE DEPLOYMENT IS ACTUALLY RUNNING ON.
 *
 * WHY THIS HAD TO EXIST. Migrations reach production by a person running `db:migrate`
 * with the production connection string, and nothing anywhere reports whether that
 * happened. `NEXT.md` records "thirty-one migrations applied" from the day the database
 * was provisioned; core is on fifty-seven. Those two numbers are not evidence of a
 * problem — the gap is almost certainly closed — but nobody could tell you without
 * opening a SQL console, and "almost certainly" is the wrong state for the question
 * "does the schema this build was compiled against exist".
 *
 * The failure it prevents is specific and silent. A build whose code expects a table a
 * migration has not created does not fail at build time: it fails on the first request
 * that touches it, which for `site_events` is a measurement nobody is watching and for
 * a statutory write is the one that matters. CI is green either way, because CI runs
 * against its own database with every migration applied.
 *
 * It reports NAMES and not contents, and only through `/api/health`, which is already
 * `noindex` and already lists configuration by name. A migration file name is in a
 * public repository.
 */
export type MigrationState =
  | { ok: true; applied: number }
  | { ok: false; applied: number; expected: number; missing: string[] }
  | { ok: false; reason: 'unavailable' };

export const migrationState = cache(async (): Promise<MigrationState> => {
  try {
    const { query } = await getDb();
    const rows = await query<{ name: string }>(`SELECT name FROM _migrations`);
    const applied = new Set(rows.map((r) => r.name));
    const missing = MIGRATION_NAMES.filter((name) => !applied.has(name));
    if (missing.length === 0) return { ok: true, applied: applied.size };
    /*
     * The names, capped. A deployment twenty migrations behind does not need all twenty
     * in a health body to make the point, and the first few are the ones to run.
     */
    return {
      ok: false,
      applied: applied.size,
      expected: MIGRATION_NAMES.length,
      missing: missing.slice(0, 5),
    };
  } catch {
    /*
     * Not an error and not `ok`. A deployment with no database at all is a legitimate
     * state here — the marketing pages serve without one — and the line above already
     * says so; repeating it as a migration failure would make the health body read as
     * two problems where there is one.
     */
    return { ok: false, reason: 'unavailable' };
  }
});
