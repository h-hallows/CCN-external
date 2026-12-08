/**
 * Readiness, for diagnosing a deploy without reading build logs.
 *
 * Reports what is configured, by name only — never a value. All of these names are
 * already public in this repository, and when a deployment misbehaves the first
 * question is always which variable is missing.
 *
 * WHAT IT NO LONGER REPORTS: `signedInSurfacesNeedADatabase`, which listed the four
 * route prefixes that require a session. That was a map of this application's protected
 * surface, served to anybody, and it diagnosed nothing a deployer could act on — the
 * database line above already says whether those surfaces work. A list of what is
 * guarded is only ever useful to somebody deciding where to push.
 */
import { mailConfigured, mailDriver, mailMisconfiguration } from '@h-hallows/core/mail';
import { databaseAvailable, migrationState } from '@/lib/availability';
import {
  brandBlockers, contactResolved, indexable, legalNameResolved, nameIsFiled,
} from '@/lib/brand';
import { unfilledFeeCommitments } from '@/lib/feeSchedule';
import { unfilledCommitments } from '@/lib/site';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const db = await databaseAvailable();
  const blockers = brandBlockers();
  const migrations = await migrationState();

  /*
   * WHETHER A FAMILY, A NURSE OR A PARTNER CAN GET IN AT ALL — added 8 December 2026,
   * after an afternoon spent working out from the outside why nobody could sign in to
   * either application. The answer was one unset variable, and it was reportable from
   * nowhere: this endpoint could say the database was healthy and every brand blocker
   * clear on a deployment where no portal link could ever be delivered.
   *
   * The driver name and a sentence, never a key. The sentence is `mailMisconfiguration`,
   * which is the same text the sign-in page shows and names the variable to set.
   */
  const mailProblem = mailConfigured() ? null : mailMisconfiguration();
  const signIn = {
    ok: !mailProblem && db.ok,
    mail: mailDriver(),
    problem: mailProblem
      ?? (db.ok ? null : 'Signing in needs the database, which is not available.'),
  };

  const body = {
    /*
     * A DEPLOYMENT BEHIND ON MIGRATIONS IS NOT OK, and this is the one line that makes
     * the check worth having. Reporting the drift and still answering 200 would put the
     * fact in a body nobody reads; a 503 is what a deployer looks at.
     *
     * Only when the database answered. `migrations.ok === false` with reason
     * 'unavailable' is the no-database case, which the line above already reports and
     * which is a legitimate state for the marketing pages.
     */
    ok: db.ok && blockers.length === 0 && (migrations.ok || !db.ok),
    database: db.ok ? 'ok' : db.reason,
    /*
     * NOT IN `ok`. The marketing pages serve without a database and without a mailer,
     * and that is a legitimate state for this deployment — `ok` is about whether what
     * is configured is coherent, and an unconfigured mailer is a step not yet taken
     * rather than a deployment at odds with itself. Reported, loudly, and not conflated.
     */
    signIn,
    /**
     * Which migrations this deployment is running on — names only, and the first few
     * that are missing. They reach production by a person running `db:migrate` with the
     * production connection string, and until this existed nothing reported whether
     * that had happened for any given release.
     */
    migrations,
    brand: {
      legalName: legalNameResolved(),
      contact: contactResolved(),
      /**
       * Whether anyone has said the configured name is the one on file. A stand-in
       * renders the whole site and is never indexed; see lib/brand.ts.
       */
      nameIsFiled: nameIsFiled(),
      indexable: indexable(),
      blockers,
    },
    /*
     * The variables a page is waiting on, by name.
     *
     * These were printed on /pricing and /privacy themselves until 2 December 2026,
     * which put them in front of households rather than deployers. This is the right
     * side of that line: the route already reports what is configured by name, every
     * name is public in this repository, and somebody checking a deployment reads this
     * rather than reading the marketing copy for clues.
     *
     * An empty array is the finished state, and it is the thing to look at before
     * calling a deploy done — `ok` does not go false for these, because an unfilled fee
     * figure is a business fact nobody has decided and not a broken deployment.
     */
    unfilledConfiguration: [
      ...unfilledFeeCommitments().map((c) => c.env),
      ...unfilledCommitments().map((c) => c.env),
    ],
    marketingPagesServeWithoutADatabase: true,
  };

  return Response.json(body, {
    status: body.ok ? 200 : 503,
    headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
  });
}
