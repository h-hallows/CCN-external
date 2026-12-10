/**
 * Rate limiting for the public intake routes. Spec § 3.
 *
 * Not a CAPTCHA. A bot-filled enquiry costs one operator glance, not money, and a
 * CAPTCHA in front of somebody arranging care for a parent during a discharge is a
 * worse trade than reading a junk form. A limit plus a honeypot plus a timing check is
 * proportionate to what is actually at stake here.
 *
 * Shared state, not a per-process map: every serverless invocation gets its own
 * container, so an in-memory counter would reset constantly and limit nothing.
 */
import { createHash } from 'node:crypto';
import { getDb } from '@h-hallows/core/db';

export interface RateLimitOptions {
  key: string;
  max: number;
  windowSec: number;
  /**
   * What to do when the database cannot answer. 'allow' by default, which is the
   * decision argued at length in the catch below and asserted in `tests/intake.test.ts`.
   *
   * THIS OPTION EXISTS BECAUSE THAT ARGUMENT TOLD IT TO. Its closing paragraph: "What
   * would change this: a path where an unauthenticated write has a cost beyond an
   * operator's attention. There is none today, and when one arrives it should get its
   * own limiter rather than this one's failure direction being reversed underneath the
   * enquiry form."
   *
   * `/api/event` (T70) is that path. What is on each side of the decision is reversed
   * there: failing open means an unmetered write path to a table with no human reading
   * it, and failing closed costs a gap in a chart. So it passes 'deny' and the enquiry
   * form's direction is untouched — which is the whole reason this is an argument
   * attached to a call site rather than a switch on a module.
   */
  onUnavailable?: 'allow' | 'deny';
}

/**
 * The caller's identity for limiting purposes, hashed.
 *
 * Hashed because these are people enquiring about care for a parent, and an IP address
 * stored next to "post-surgical, Beverly Hills, discharging Monday" is identifying. A
 * hash counts just as well and is useless for anything else.
 */
function callerHash(request: Request, salt: string): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const ip = forwarded || request.headers.get('x-real-ip') || 'unknown';
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex');
}

/** True when the caller has exceeded the limit and the request should be refused. */
export async function rateLimit(
  request: Request,
  { key, max, windowSec, onUnavailable = 'allow' }: RateLimitOptions,
): Promise<boolean> {
  const hash = callerHash(request, key);

  try {
    /*
     * Inside the try, which is the whole point of the try.
     *
     * `getDb()` sat above it. It is the call that fails when there is no database — a
     * missing connection string, a host that is down, a pool that cannot be created —
     * and every one of those threw straight past the handler written to fail open and
     * out of the route, which answers 500. So the fallback the catch exists to provide
     * could not run in the case it was written for, and the copy under it ("We could
     * not record that just now. Please call us.") had never once rendered.
     */
    const { query } = await getDb();
    const [row] = await query<{ n: string }>(
      `SELECT count(*)::text AS n FROM rate_limit_hits
        WHERE route = $1 AND key_hash = $2 AND at > now() - ($3 || ' seconds')::interval`,
      [key, hash, String(windowSec)],
    );
    if (Number(row?.n ?? 0) >= max) return true;

    await query(
      `INSERT INTO rate_limit_hits (key_hash, route) VALUES ($1, $2)`, [hash, key],
    );

    // Opportunistic pruning, roughly one request in fifty. A cron for this would be a
    // moving part to maintain for a table nothing reads beyond its own window.
    if (Math.random() < 0.02) {
      /*
       * Through `prune_rate_limit_hits` (core 0067) so this app needs no DELETE grant.
       * The retention is decided in the function rather than passed in: a caller that
       * could name the interval could empty the table.
       */
      await query(`SELECT prune_rate_limit_hits()`);
    }
    return false;
  } catch (err) {
    /*
     * IT FAILS OPEN, DELIBERATELY, AND THIS IS THE REASONING.
     *
     * Every other gate in this system fails closed, and the two sibling comments in core
     * 0013 and 0027 say so in the same words. This one is the exception, and the reason
     * is what is on each side of it.
     *
     * Failing closed means a database blip turns into a refused enquiry from somebody
     * arranging care for a parent being discharged on Monday. There is no retry queue
     * and no second channel on that page; a refusal is a family who called somebody
     * else. Failing open means an operator reads a junk form, which costs one glance.
     *
     * It is also not the only control on this path. The honeypot field and the timing
     * check in each route run before this, and neither needs the database — so a
     * database outage does not leave the front door unguarded, it leaves it guarded by
     * two of three. And the thing being protected is a table nothing computes from: an
     * `inquiries` row is a note for a human, not a record anything acts on.
     *
     * What would change this: a path where an unauthenticated write has a cost beyond an
     * operator's attention. There is none today, and when one arrives it should get its
     * own limiter rather than this one's failure direction being reversed underneath the
     * enquiry form.
     *
     * Asserted in tests/intake.test.ts, so the direction is a decision with a test
     * rather than a line nobody revisits.
     */
    const allowing = onUnavailable === 'allow';
    console.error(
      `[rateLimit] could not check, ${allowing ? 'allowing through' : 'refusing'}`, err,
    );
    return !allowing;
  }
}
