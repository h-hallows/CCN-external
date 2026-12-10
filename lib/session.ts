/**
 * Portal sessions for the three signed-in audiences.
 *
 * Architecture spec § 4 puts these on Supabase Auth. Supabase is not provisioned, so
 * this uses the same mechanism the console already has — a single-use invite token, a
 * hashed session row, an httpOnly cookie — and produces the same JWT-shaped claims the
 * RLS policies in migration 0003 read.
 *
 * That is the point of having made the policies read `request.jwt.claims` rather than
 * calling Supabase's auth.jwt() directly: the authority that issues a claim is
 * swappable, and nothing in the database layer changes when it is swapped.
 */
import { createHash, randomBytes } from 'node:crypto';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { getDb } from '@h-hallows/core/db';

export const PORTAL_COOKIE = 'ccn_portal';
const SESSION_TTL_DAYS = 14;

export type PortalRole = 'household' | 'provider' | 'partner';

/**
 * Where a signed-in person belongs, as a total function over the three roles.
 *
 * THE BUG THIS REPLACES LOCKED EVERY PARTNER OUT OF THE SITE. Three places branched on
 * the role by hand and each handled two of the three:
 *
 *   app/login/page.tsx        role === 'provider' ? '/pro' : '/portal'
 *   app/(client)/layout.tsx   role === 'provider' ? '/pro' : '/login'
 *   app/(provider)/layout.tsx role === 'household' ? '/portal' : '/login'
 *
 * A partner signing in was sent to `/portal`. The client layout saw a role that was not
 * `household`, read it as "not a provider either", and sent them to `/login`. `/login`
 * saw a session and sent them to `/portal`. Round it went until Next gave up — so a
 * discharge planner who opened either URL could not reach the site at all, and the
 * partner portal itself was faultless.
 *
 * A `Record` over the union rather than a chain of ternaries, because the compiler then
 * refuses the next role that is added and not handled, which is exactly the mistake
 * that was made three times here.
 */
const HOME: Record<PortalRole, string> = {
  household: '/portal',
  provider: '/pro',
  partner: '/partner',
};

export function portalHome(role: PortalRole): string {
  return HOME[role];
}

export interface PortalSession {
  userId: string;
  email: string;
  displayName: string;
  role: PortalRole;
  householdId: string | null;
  providerId: string | null;
  partnerId: string | null;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

/*
 * `tokensMatch` USED TO BE HERE, AND IS GONE.
 *
 * It was an exported constant-time compare that nothing in the application, and
 * nothing in the suite, ever called. Every token comparison in this file and in
 * `app/invite/[token]` is SQL equality on a SHA-256 hash — `WHERE token_hash = $1` —
 * which is the standard pattern: the compared values are digests, so what a timing
 * difference between two of them reveals is nothing about either preimage.
 *
 * A previous pass judged it misleading rather than exploitable and left it. That
 * judgement was right about the risk and the thing was still worth removing, because
 * what a dead exported helper does is get imported. It sat in the module a reader goes
 * to when they want to know how a token is checked, named as though it were the
 * answer, and it was not even correct as written: the `x.length === y.length &&`
 * short-circuit in front of `timingSafeEqual` is itself a timing branch, so the one
 * property its name promises was the one property it did not have.
 *
 * tests/sessionShape.test.ts asserts the absence as a rule: no bespoke token
 * comparison in this module, and the lookup stays an equality on a hash.
 */

/**
 * The claims this session carries into the database. Shape matches what
 * `current_role_name()`, `current_household()` and `current_provider()` read.
 */
export function claimsFor(session: PortalSession): Record<string, string> {
  const claims: Record<string, string> = {
    ccn_role: session.role,
    ccn_user_id: session.userId,
  };
  if (session.householdId) claims.ccn_household_id = session.householdId;
  if (session.providerId) claims.ccn_provider_id = session.providerId;
  if (session.partnerId) claims.ccn_partner_id = session.partnerId;
  return claims;
}

/*
 * WHY THE IDENTITY QUERY BELOW ORDERS ITS MEMBERSHIP JOINS.
 *
 * `household_users` is keyed on (user_id, household_id) and `partner_users` on
 * (user_id, partner_id) — both MANY-TO-ONE on the user, deliberately: a daughter
 * arranging care for two parents in separate households is the ordinary case, and so
 * is a discharge planner who moved hospital. Those LEFT JOINs therefore produce one
 * row per membership, and `LIMIT 1` keeps one of them.
 *
 * Without an ORDER BY, WHICH one is whatever the planner hands back, and that is free
 * to differ between two renders of the same page. So a household with two cases could
 * see one parent's short list on one request and the other parent's on the next, with
 * nothing on the screen saying which.
 *
 * The ORDER BY makes the choice stable. It does not make it RIGHT: the session can
 * still only carry one subject per role, because `current_household()` returns a
 * single uuid and the § 4 policies compare against it. Carrying a set needs that
 * function and those policies to take one, which is a core migration and not this
 * repository's to write. Reported rather than worked around — widening what a
 * household sees from a WHERE clause here would be stepping around the policies
 * instead of fixing them.
 */
/**
 * The current session, or null.
 *
 * Reads as the operator because it has to look across tables a household cannot see —
 * which is exactly why it returns nothing but identity, and why every query that
 * touches real data goes through `asPortalUser` instead.
 *
 * WRAPPED IN React's `cache`, which deduplicates it per request. Every portal layout
 * calls this and then every page calls it again, so each authenticated render was
 * issuing the same five-table join two or three times — /pro/resume three, because its
 * generateMetadata needs it too. Next deduplicates `fetch`, not database calls, so
 * nothing was doing this for us.
 */
export const getPortalSession = cache(async (): Promise<PortalSession | null> => {
  const jar = await cookies();
  const token = jar.get(PORTAL_COOKIE)?.value;
  if (!token) return null;

  const { query } = await getDb();
  const [row] = await query<{
    user_id: string; email: string; display_name: string; role: string;
    household_id: string | null; provider_id: string | null; partner_id: string | null;
    disabled_at: string | null;
  }>(
    `SELECT u.id AS user_id, u.email, u.display_name, u.role::text AS role, u.disabled_at,
            hu.household_id, pu.provider_id, ru.partner_id
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN household_users hu ON hu.user_id = u.id
       LEFT JOIN provider_users pu ON pu.user_id = u.id
       LEFT JOIN partner_users ru ON ru.user_id = u.id
      WHERE s.token_hash = $1 AND s.expires_at > now()
        AND s.audience = 'portal'
      -- ORDER BY: see the note above. Deterministic, not correct.
      ORDER BY hu.household_id, pu.provider_id, ru.partner_id
      LIMIT 1`,
    [hashToken(token)],
  );

  if (!row || row.disabled_at) return null;
  /*
   * Kept, and no longer the only thing holding this line.
   *
   * `s.audience = 'portal'` above now refuses a console session before the row is even
   * returned, which is the same boundary enforced one layer earlier and by a fact the
   * database maintains rather than by this comparison. This stays because the two ask
   * different questions — the audience asks who minted the session, this asks what the
   * person is — and because a row written before core 0041 by some future path would
   * still have to get past it.
   */
  if (row.role === 'operator') return null;   // the console is a different application

  return {
    userId: row.user_id,
    email: row.email,
    displayName: row.display_name,
    role: row.role as PortalRole,
    householdId: row.household_id,
    providerId: row.provider_id,
    partnerId: row.partner_id,
  };
});

/**
 * Replaces any session for this user, then issues a new one.
 *
 * The delete is the point. Without it a user accumulated a live `sessions` row per
 * sign-in for fourteen days each, with no way to end any of them — `endSession` was
 * written and never called from anywhere.
 */
export async function startSession(userId: string): Promise<void> {
  const token = newToken();
  const { query } = await getDb();
  /*
   * THROUGH A FUNCTION, SO THIS APP NEEDS NO DELETE GRANT.
   *
   * `ccn_app` has DELETE on nothing, deliberately — I16 and core 0003:359 — and that is
   * worth keeping literally true for the role the unauthenticated front door runs as.
   * `scripts/sql/app-role.sql` in the console repo names this statement as the reason
   * CCN-external cannot yet connect as `ccn_app` and has to connect as the schema owner
   * instead, which on the deployed database holds `rolbypassrls`. So row-level security
   * on all four portals rests on `asPortalUser` dropping privilege inside the process.
   *
   * `replace_portal_sessions` (core 0067) is SECURITY DEFINER, scoped to
   * `audience = 'portal'`, and granted to `ccn_app` alone. The scoping is a real
   * constraint rather than a flourish: the public platform has no business ending a
   * CONSOLE session, so a compromised connection here cannot sign the operator out of
   * the tool they would use to notice.
   */
  await query(`SELECT replace_portal_sessions($1::uuid)`, [userId]);
  /*
   * `audience` is named rather than left to the trigger that would derive it.
   *
   * Core migration 0041 fills it from the user's role when an INSERT omits it, so this
   * works either way — and saying `portal` turns a derivation into an assertion the
   * database checks: if this ever ran for an operator, the row is refused rather than
   * quietly written as a console session. That is the whole value of moving the
   * boundary into the schema, and it only pays if the writer states what it believes.
   */
  await query(
    `INSERT INTO sessions (user_id, token_hash, expires_at, audience)
     VALUES ($1, $2, now() + ($3 || ' days')::interval, 'portal')`,
    [userId, hashToken(token), String(SESSION_TTL_DAYS)],
  );
  await query(`UPDATE users SET last_seen_at = now() WHERE id = $1`, [userId]);

  const jar = await cookies();
  jar.set(PORTAL_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_DAYS * 86_400,
  });
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(PORTAL_COOKIE)?.value;
  if (token) {
    const { query } = await getDb();
    /*
     * Takes the token hash rather than a user id, which is the better authorisation:
     * possession of the token is what entitles somebody to end the session it names, and
     * a caller holding one hash can end exactly one session.
     */
    await query(`SELECT end_portal_session($1)`, [hashToken(token)]);
  }
  jar.delete(PORTAL_COOKIE);
}
