/**
 * The client portal's schedule. Web build spec § 4.1, W7.
 *
 * Three reads in one transaction under the household's own claims: the case and its
 * pattern, the people covering it, and the gaps in the next thirty days. The provider
 * names are readable because of migration 0007 — before it, a household lost sight of
 * its own nurse the moment the operator withdrew the shortlist.
 *
 * What this is not. There is no roster here, no shift allocation, no assignment. The
 * system records the pattern the household asked for and the availability the provider
 * stated, and shows where the two fail to meet. Generating cover would be work
 * direction (I2, § 1812.5095(b)(5)), and it is the operator who arranges it by phone.
 */
import type { Tx } from '@h-hallows/core/db';
import { asPortalUser } from './portalDb';
import { eligibleProviderIds } from './portal';
import type { PortalSession } from './session';

export interface CoverageGap {
  onDate: string;
  block: string;
  note: string | null;
  /** Set once somebody has agreed to cover it. */
  coveredBy: string | null;
}

export interface CaseSchedule {
  caseId: string;
  care: string;
  startsOn: string | null;
  hoursPerWeek: number | null;
  /** 'Mon:AM' — the same vocabulary a provider states availability in. */
  pattern: string[];
  /**
   * The regular provider's name, or null when they may not be named right now.
   *
   * NULL IS NOT "NOBODY ASSIGNED". It is either that or "assigned and not currently
   * eligible", and the screen must not distinguish them, because the difference is a
   * fact about a provider's credentials that a household has no business being told.
   * `primaryWithheld` says which so the copy can be honest without being specific.
   */
  primary: string | null;
  primaryWithheld: boolean;
  alternates: string[];
  /** How many alternates are assigned but may not be named. Never why. */
  alternatesWithheld: number;
  gaps: CoverageGap[];
}

interface CaseRow {
  id: string;
  care: string;
  starts_on: string | null;
  hours_per_week: number | null;
  schedule: string[] | null;
  primary_provider_id: string | null;
  alternate_provider_ids: string[] | null;
}

const GAP_WINDOW_DAYS = 30;

/**
 * A HOUSEHOLD IS NOT TOLD THE NAME OF SOMEBODY WHO MAY NOT BE REFERRED TO THEM.
 *
 * This module imported no eligibility machinery at all. It read
 * `cases.primary_provider_id` and `alternate_provider_ids`, resolved the names, and
 * `/portal/schedule` printed them: "X is the person you will usually see", "Y have
 * agreed to cover — you can read about anyone here before they arrive". So a provider
 * whose required credential expired on Tuesday was still named on Wednesday as the
 * household's regular, on the one screen a family reads the morning of a shift — while
 * the shortlist two clicks away, which re-checks on every render, had already stopped
 * offering them.
 *
 * Both lists now run through `eligibleProviderIds`, the same path the bench uses. An
 * ineligible provider is not named and no reason is given: the copy matches the
 * withheld-reason wording in lib/portal.ts, which exists because a credential problem
 * is between the registry and the provider.
 */
export async function caseSchedules(
  session: PortalSession,
  now = new Date(),
): Promise<CaseSchedule[]> {
  if (!session.householdId) return [];

  /*
   * TWO READS, SEQUENTIAL, AND THE ELEVATED ONE IS NOT INSIDE THE OTHER.
   *
   * `eligibleProviderIds` reads `credentials`, which a household cannot, so it runs
   * outside the household's transaction. It must also run outside it for a reason that
   * has nothing to do with authority: a pooled driver would hand the inner call a
   * second connection and it would work, while the embedded single-connection one
   * deadlocks against the transaction already open. lib/portal.ts says exactly this
   * above `currentBenches`, and nesting it here hung the suite until it was read.
   *
   * So the case rows come first, the eligibility check second, and only then are the
   * two put together.
   */
  const rows = await asPortalUser(session, async (tx: Tx) => {
    const cases = await tx.query<CaseRow>(
      `SELECT id, care::text AS care, starts_on::text, hours_per_week, schedule,
              primary_provider_id, alternate_provider_ids
         FROM cases
        WHERE status <> 'ended' AND deleted_at IS NULL
        ORDER BY created_at DESC`,
    );
    if (cases.length === 0) {
      return { cases, names: [] as [string, string][], gaps: [], wanted: [] as string[] };
    }

    const wanted = [...new Set(cases.flatMap((c) => [
      c.primary_provider_id, ...(c.alternate_provider_ids ?? []),
    ]).filter((id): id is string => Boolean(id)))];

    const names = new Map<string, string>();
    if (wanted.length > 0) {
      const rows = await tx.query<{ id: string; full_name: string }>(
        `SELECT id, full_name FROM providers WHERE id = ANY($1::uuid[])`, [wanted]);
      for (const r of rows) names.set(r.id, r.full_name);
    }



    /*
     * EVERY CASE ID THIS HOUSEHOLD HAS, including ended ones, read separately from the
     * live list above. Not for authorisation — for the index.
     *
     * `coverage_gaps_case_date` is `(case_id, on_date, block)`, `case_id` leading, and
     * the gap query below supplied no `case_id`. So the index could not be used at all:
     * the row restriction came entirely from the policy, whose predicate is
     * `household_owns_case(coverage_gaps.case_id)` — a SECURITY DEFINER function, out of
     * which a column equality cannot be pushed. Postgres therefore scanned every row in
     * the thirty-day window FOR EVERY HOUSEHOLD ON THE PLATFORM and called that function
     * once per row, each call an EXISTS on `cases`. One family's schedule page cost
     * whatever the whole platform's gap volume happened to be.
     *
     * `lib/documents.ts` already states this pattern and the reason: "The WHERE narrows;
     * it does not authorise... having them here lets the planner use the index instead
     * of evaluating `household_owns_case()` once per row."
     *
     * READ UNFILTERED, AND THAT MEANS NO FILTER AT ALL — not even `deleted_at`.
     *
     * The obvious thing is to reuse `cases` above, which is already in hand, but that
     * list is `status <> 'ended'`, so gaps on an ended case would stop appearing while
     * the policy lets them through. That is a behaviour change dressed as an
     * optimisation, and the point of the extra statement is to avoid making one.
     *
     * THE FIRST VERSION OF THIS STATEMENT CARRIED `WHERE deleted_at IS NULL` AND WAS
     * WRONG FOR THE SAME REASON. Neither `household_owns_case` (0003:88) nor
     * `cases_household_select` (0003:173) filters `deleted_at`, so the gaps policy
     * returns rows for a soft-deleted case — and narrowing to the undeleted ids would
     * have silently dropped them, under a comment claiming the answer was identical.
     * Avoiding one narrowing and introducing another is not better than introducing the
     * first one openly.
     *
     * So: every case id the household can see, which is exactly the set the policy
     * already authorises. If gaps on a removed case SHOULD stop appearing — an arguable
     * position — that belongs in the policy, where it would apply to every reader,
     * rather than in whichever query happens to be the fastest to change.
     *
     * It cannot widen anything either: this runs under the household's own claim, so
     * what comes back is already a subset of what the policy permits, and the policy
     * stays in the migration where an edit to this file cannot reach it.
     */
    const ownCases = await tx.query<{ id: string }>(`SELECT id FROM cases`);
    const gapCaseIds = ownCases.map((c) => c.id);

    type GapRow = {
      case_id: string; on_date: string; block: string; note: string | null;
      resolved_provider_id: string | null; covered_by: string | null;
    };
    const gaps: GapRow[] = gapCaseIds.length === 0 ? [] : await tx.query<{
      case_id: string; on_date: string; block: string; note: string | null;
      resolved_provider_id: string | null; covered_by: string | null;
    }>(
      // LEFT JOIN rather than a second lookup: a provider who resolved a gap is visible
      // under 0007, and a gap nobody has taken yet must still appear.
      `SELECT g.case_id, g.on_date::text, g.block::text AS block, g.note,
              g.resolved_provider_id, p.full_name AS covered_by
         FROM coverage_gaps g
         LEFT JOIN providers p ON p.id = g.resolved_provider_id
        -- The narrowing clause, leading, so coverage_gaps_case_date serves this.
        WHERE g.case_id = ANY($2::uuid[])
        -- California's date. No connection sets TimeZone, so current_date is the
        -- server's — UTC on a managed Postgres. From late afternoon Pacific that is
        -- already tomorrow, and this window would silently drop TONIGHT's gaps,
        -- including the overnight block, which is the one that matters at that hour.
          AND g.on_date >= (now() AT TIME ZONE 'America/Los_Angeles')::date
          AND g.on_date < (now() AT TIME ZONE 'America/Los_Angeles')::date + $1::int
        ORDER BY g.on_date, g.block`,
      [GAP_WINDOW_DAYS, gapCaseIds],
    );

    return { cases, names: [...names], gaps, wanted };
  });

  if (Array.isArray(rows) || rows.cases.length === 0) return [];
  const { cases, gaps, wanted } = rows;
  const names = new Map(rows.names);

  const eligible = await eligibleProviderIds(wanted, now);
  const nameIfAllowed = (id: string | null): string | null =>
    (id && eligible.has(id) ? names.get(id) ?? null : null);

  return cases.map((c) => ({
    caseId: c.id,
    care: c.care,
    startsOn: c.starts_on,
    hoursPerWeek: c.hours_per_week,
    pattern: c.schedule ?? [],
    primary: nameIfAllowed(c.primary_provider_id),
    primaryWithheld: Boolean(c.primary_provider_id)
      && !eligible.has(c.primary_provider_id!),
    alternates: (c.alternate_provider_ids ?? [])
      .map((id) => nameIfAllowed(id))
      .filter((n): n is string => Boolean(n)),
    alternatesWithheld: (c.alternate_provider_ids ?? [])
      .filter((id) => !eligible.has(id)).length,
    gaps: gaps
      .filter((g) => g.case_id === c.id)
      .map((g) => ({
        onDate: g.on_date,
        block: g.block,
        note: g.note,
        /*
         * The third place this screen names a provider, and it needed the gate as much
         * as the other two: "{coveredBy} is covering" on a specific date is the most
         * load-bearing sentence here, because a household reads it and stops arranging
         * anything else for that shift.
         */
        coveredBy: nameIfAllowed(g.resolved_provider_id),
      })),
  }));
}

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const BLOCKS = ['AM', 'PM', 'NOC'] as const;

export const BLOCK_LABEL: Record<string, string> = {
  AM: 'Morning', PM: 'Afternoon', NOC: 'Overnight',
};

/** `{ 'Mon': Set('AM','PM') }`, for rendering a week as a grid rather than a list. */
export function byDay(pattern: string[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const slot of pattern) {
    const [day, block] = slot.split(':');
    if (!day || !block) continue;
    const existing = out.get(day) ?? new Set<string>();
    existing.add(block);
    out.set(day, existing);
  }
  return out;
}
