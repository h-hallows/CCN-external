/**
 * Putting a provider on a bench and then letting their clearance lapse.
 *
 * Three suites need a bench holding somebody who is no longer eligible, because that is
 * what the render-time check in `lib/portal.ts` exists for: a bench published on Monday
 * can hold a provider whose TB clearance lapses on Tuesday, and the household reads the
 * screen on Wednesday.
 *
 * They used to build it by inserting the bench row for an already-expired provider.
 * Core 0030 refuses that — I12 says an ineligible provider cannot reach a bench, and
 * until 0030 nothing enforced it, so the fixtures were constructing a state the registry
 * is not allowed to be in and then testing that the app coped with it.
 *
 * So the sequence is the real one. The credential is put back in date, the bench row is
 * written, and the credential is returned to exactly the value it had. Nothing else sees
 * a different database afterwards, which matters because every suite in this package
 * shares one.
 */
import type { DbHandle } from '@h-hallows/core/db';

export async function publishBeforeLapse(
  db: DbHandle,
  shortlistId: string,
  providerId: string,
  position: number,
): Promise<void> {
  const lapsed = await db.query<{ id: string; expires_on: string | null }>(
    `SELECT c.id, c.expires_on::text
       FROM credentials c
      WHERE c.provider_id = $1
        AND c.deleted_at IS NULL
        AND c.type = ANY(lapsed_required_credentials($1))`,
    [providerId],
  );

  try {
    for (const c of lapsed) {
      await db.query(
        `UPDATE credentials
            SET expires_on = (now() AT TIME ZONE 'America/Los_Angeles')::date + 90
          WHERE id = $1`,
        [c.id],
      );
    }
    await db.query(
      `INSERT INTO published_shortlist_items (shortlist_id, provider_id, position)
       VALUES ($1, $2, $3)`,
      [shortlistId, providerId, position],
    );
  } finally {
    // Back to what the seed said, to the day. A fixture that leaves a provider eligible
    // changes what every later suite in this process reads.
    for (const c of lapsed) {
      await db.query(`UPDATE credentials SET expires_on = $2::date WHERE id = $1`,
        [c.id, c.expires_on]);
    }
  }

  if (lapsed.length === 0) {
    throw new Error(
      `publishBeforeLapse: provider ${providerId} has no lapsed required credential, so `
      + 'this fixture is not building the state it claims to',
    );
  }
}
