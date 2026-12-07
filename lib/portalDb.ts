/**
 * Every portal read and write goes through here.
 *
 * Two things happen before the callback runs, and both matter:
 *
 *  1. `SET LOCAL ROLE ccn_app` — a superuser bypasses row-level security outright, and
 *     a table's owner bypasses it unless the table is FORCEd. On a managed Postgres the
 *     role you are handed usually owns everything. Dropping to the non-owning
 *     application role is what makes the § 4 matrix actually apply rather than merely
 *     exist.
 *
 *  2. `request.jwt.claims` is set from the session. The policies key off it, so a query
 *     run without it sees nothing — which is the right default for a database holding
 *     health-adjacent information about private individuals.
 *
 * Both are LOCAL, so they end with the transaction and cannot leak into the next
 * request through a pooled connection.
 */
import { getDb, type Tx } from '@h-hallows/core/db';
import { claimsFor, type PortalSession } from './session';

export async function asPortalUser<T>(
  session: PortalSession,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  const handle = await getDb();
  return handle.transaction(async (tx) => {
    await tx.query(`SET LOCAL ROLE ccn_app`);
    await tx.query(
      `SELECT set_config('request.jwt.claims', $1, true)`,
      [JSON.stringify(claimsFor(session))],
    );
    return fn(tx);
  });
}

/**
 * The two server-only reads the signed-in household could not perform itself, and
 * nothing else. There is no general hatch here any more — see below.
 *
 * WHY THESE EXIST. Spec § 3.2 requires eligibility to be re-checked at render, and
 * eligibility needs the provider's credentials. Spec § 4 gives a household no access to
 * `credentials` at all — correctly: a household has no business reading a provider's
 * credential record. Those two requirements cannot both be met by one query run as the
 * household, so the check runs with operator claims and returns only what the household
 * is entitled to: a boolean, and for the profile, which credential types were confirmed
 * and on what date.
 *
 * The alternative would be a SECURITY DEFINER function computing eligibility in SQL,
 * which means a second implementation of the per-type matrix — the exact drift
 * @h-hallows/core exists to prevent.
 *
 * WHAT THESE REPLACED, AND WHY THE SHAPE WAS THE PROBLEM. This was one exported
 * function, `forEligibilityCheck(fn)`, which dropped to `ccn_app`, asserted
 * `{ ccn_role: 'operator' }`, and then ran WHATEVER CALLBACK IT WAS GIVEN. Inside it
 * there was no row restriction on any table — the operator policies are `FOR ALL USING
 * (is_operator())` — and no table restriction beyond `ccn_app`'s GRANTs, which include
 * INSERT and UPDATE on most of the schema. Its own doc comment said "use it for nothing
 * else", and a comment is not a boundary: the callback is the hole, and every future
 * caller inherits it by writing one line.
 *
 * Nothing request-reachable abused it. That is the whole of the defence, and it is the
 * kind that stops being true silently, in a repository whose other half is an
 * unauthenticated front door.
 *
 * So the privilege keeps its callers and loses its generality. Fixed column lists, fixed
 * WHERE clauses, ids as parameters, and no function argument for anybody to pass a
 * statement through. `tests/portalPrivilege.test.ts` holds the rule.
 */

/** What eligibility needs from a credential row, and not a column more. */
export interface EligibilityCredential {
  provider_id: string;
  type: string;
  /** Null means it does not expire — core 0001 allows it; `verified_on` does not. */
  expires_on: string | null;
  verified_on: string;
}

/** What eligibility needs from a provider row. */
export interface EligibilityProvider {
  id: string;
  type: string;
  transports: boolean;
  status: string;
}

/**
 * The one transaction shape both reads share. Private, and it takes no callback from
 * outside this module: the SQL and its parameters are both supplied here.
 */
async function withOperatorClaims<T>(
  sql: string,
  params: unknown[],
): Promise<T[]> {
  const handle = await getDb();
  return handle.transaction(async (tx) => {
    /*
     * The role switch matters as much here as in asPortalUser, and was missing when this
     * was first written.
     *
     * Setting operator CLAIMS was the intent. Without `SET LOCAL ROLE ccn_app` the
     * statement also runs as the connecting role, which owns these tables and so
     * bypasses FORCEd row-level security outright — unrestricted twice over rather than
     * once. Operator claims alone are all this needs.
     */
    await tx.query(`SET LOCAL ROLE ccn_app`);
    await tx.query(
      `SELECT set_config('request.jwt.claims', $1, true)`,
      [JSON.stringify({ ccn_role: 'operator' })],
    );
    return tx.query<T>(sql, params);
  });
}

/**
 * The credential rows for the named providers.
 *
 * `liveOnly` keeps the lapsed ones out, and the comparison is California's date rather
 * than the server's: `current_date` on a managed Postgres is UTC, so at six in the
 * morning Pacific it is still yesterday and a clearance that lapsed overnight would read
 * as live. That decision stays in SQL, where the rows are.
 */
export async function credentialsForEligibility(
  providerIds: readonly string[],
  opts: { liveOnly?: boolean } = {},
): Promise<EligibilityCredential[]> {
  const wanted = [...new Set(providerIds)].filter(Boolean);
  // No ids, no statement. A read of every credential in the system is what an empty
  // `IN ()` would have been one careless rewrite away from.
  if (wanted.length === 0) return [];
  return withOperatorClaims<EligibilityCredential>(
    `SELECT provider_id, type::text AS type,
            expires_on::text AS expires_on, verified_on::text AS verified_on
       FROM credentials
      WHERE deleted_at IS NULL
        AND provider_id = ANY($1::uuid[])
        AND ($2 IS NOT TRUE
             OR expires_on IS NULL
             OR expires_on >= (now() AT TIME ZONE 'America/Los_Angeles')::date)
      ORDER BY provider_id, type`,
    [wanted, opts.liveOnly === true],
  );
}

/** The provider facts eligibility is computed from, for the named providers. */
export async function providersForEligibility(
  providerIds: readonly string[],
): Promise<EligibilityProvider[]> {
  const wanted = [...new Set(providerIds)].filter(Boolean);
  if (wanted.length === 0) return [];
  return withOperatorClaims<EligibilityProvider>(
    `SELECT id, type::text AS type, transports, status::text AS status
       FROM providers
      WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL
      ORDER BY id`,
    [wanted],
  );
}
