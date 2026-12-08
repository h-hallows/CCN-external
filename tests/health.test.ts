/**
 * `/api/health` — the body a deployer reads when something is wrong.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seededDb } from '@h-hallows/core/testing';
import type { DbHandle } from '@h-hallows/core/db';

let db: DbHandle;

beforeAll(async () => { db = await seededDb(); });
afterAll(async () => { await db.close(); });

/**
 * The migration drift line — T70's side-finding.
 *
 * Migrations reach production by a person running `db:migrate` with the production
 * connection string, and nothing reported whether that had happened. The failure it
 * catches is silent: a build whose code expects a table a migration has not created
 * passes CI (which runs against a fully migrated database), builds, deploys, and fails
 * on the first request that touches the table.
 */
describe('the health probe says which migrations the deployment runs on', () => {
  it('reports every migration applied against a migrated database', async () => {
    const { migrationState } = await import('@/lib/availability');
    const state = await migrationState();
    expect(state).toMatchObject({ ok: true });
  });

  it('names what is missing', async () => {
    /*
     * Sabotage: a migration is removed from the applied table, which is exactly the
     * shape of a production database a release has run ahead of. Restored afterwards,
     * because every other test in this suite shares the fixture.
     */
    const removed = '0057_the_funnel_measured_without_a_third_party.sql';
    const { migrationState } = await import('@/lib/availability');
    /*
     * No `vi.resetModules()`, which the first version of this did and which broke it.
     * `migrationState` is wrapped in React's `cache()`, and `cache()` outside a render
     * is a no-op — established elsewhere in this project the hard way — so the second
     * call genuinely re-queries. Resetting the module graph instead handed the re-import
     * a database handle of its own, which answered 'unavailable' and made the assertion
     * pass for the wrong reason.
     */
    await db.query(`DELETE FROM _migrations WHERE name = $1`, [removed]);
    try {
      const state = await migrationState();
      expect(state).toMatchObject({ ok: false });
      expect((state as { missing: string[] }).missing).toContain(removed);
    } finally {
      await db.query(
        `INSERT INTO _migrations (name) VALUES ($1) ON CONFLICT DO NOTHING`, [removed],
      );
    }
    expect(await migrationState()).toMatchObject({ ok: true });
  });
});
