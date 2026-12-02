/**
 * The client portal's reads. Spec § 4.1.
 *
 * Everything here runs through `asPortalUser`, so row-level security decides what is
 * visible rather than a WHERE clause we remembered to write. The queries still scope
 * explicitly — belt and braces — but if one of them forgot to, the policies would
 * return nothing rather than someone else's case.
 */
import { eligibility } from '@h-hallows/core/domain';
import type { CredentialType } from '@h-hallows/core/schema';
import type { Tx } from '@h-hallows/core/db';
import { asPortalUser, forEligibilityCheck } from './portalDb';
import type { PortalSession } from './session';

export interface BenchProvider {
  providerId: string;
  fullName: string;
  type: string;
  /** Only ever set when photo consent is recorded. */
  photoUrl: string | null;
  rateHourly: string | null;
  specialties: string[];
  languages: string[];
  restrictions: string | null;
  position: number;
  /**
   * False when a required credential is missing or lapsed. The reason is deliberately
   * NOT carried out of this module: a household has no business seeing a provider's
   * credential problem.
   */
  available: boolean;
}

export interface Bench {
  caseId: string;
  shortlistId: string;
  publishedAt: string;
  note: string | null;
  care: string;
  providers: BenchProvider[];
}

interface ItemRow {
  shortlist_id: string;
  case_id: string;
  published_at: string;
  note: string | null;
  care: string;
  provider_id: string;
  full_name: string;
  type: string;
  rate_hourly: string | null;
  specialties: string[];
  languages: string[];
  restrictions: string | null;
  photo_url: string | null;
  photo_consent_on: string | null;
  position: number;
  appears_available: boolean;
  /**
   * The real values, added to `v_shortlist_items_client` by core 0030. `availability`
   * used to pass `transports: false` and `status: 'active'` as literals because the
   * view did not expose them.
   */
  transports: boolean;
  status: string;
}

interface CredRow { provider_id: string; type: string; expires_on: string | null }

/**
 * Eligibility is re-checked here even though the view already reports
 * `appears_available`, and even though core 0030 now refuses to publish an ineligible
 * provider onto a bench at all.
 *
 * THREE CHECKS, AND WHAT EACH IS FOR — because the comment that used to be here got
 * two of the three wrong.
 *
 *  1. `trg_bench_eligible` (core 0030) refuses the INSERT. That is the strongest of the
 *     three and the only one that cannot be skipped by a query, but it can only ever
 *     speak about the moment of publication.
 *  2. `appears_available` on the view is the weakest: expired-only, and an advisory
 *     column, so `SELECT *` carries it past any query that does not test it.
 *  3. This function is the one that runs at RENDER time, which is the thing the other
 *     two cannot do: a bench published on Monday can hold a provider whose clearance
 *     lapses on Tuesday, and the household reads the screen on Wednesday.
 *
 * What the old comment claimed, and why both halves were false. It said the view was "a
 * safety net for the EXPIRED case only" and that this was "the check that is actually
 * correct" — while this function passed `transports: false` and `status: 'active'` as
 * literals.
 *
 * `transports` was the live defect. `requiredFor()` adds auto insurance and a driving
 * licence when it is true, so for a provider who drives a household's parent neither was
 * ever checked — and `lib/request.ts` calls the same path, so the request succeeded too.
 * `lib/pro.ts` passed the real `self.transports` all along, so the two surfaces
 * disagreed about the same person. Every provider in the seed is `transports = false`,
 * which is why the invented value and the real one agreed on all of them.
 *
 * `status` is the honest half of the correction, and smaller than it looks: the view's
 * `appears_available` already includes `p.status = 'active'`, and this function returns
 * false on it before reaching `eligibility()`. So the view, not this call, is what keeps
 * a `do_not_refer` provider off a bench — which is the opposite of what the old comment
 * said, and no test here can tell the two apart, because a provider cannot be
 * `do_not_refer` and `appears_available` at once. Passing the real value makes
 * `eligibility()`'s own answer and its `reason` true rather than accidentally agreeing,
 * and stops the next caller inheriting a literal that was never checked.
 */
function availability(
  item: ItemRow,
  creds: CredRow[],
  now: Date,
): boolean {
  if (!item.appears_available) return false;
  const mine = creds
    .filter((c) => c.provider_id === item.provider_id)
    .map((c) => ({ type: c.type as CredentialType, expiresOn: c.expires_on }));
  return eligibility(
    { type: item.type as never, transports: item.transports, status: item.status as never },
    mine,
    now,
  ).eligible;
}

/**
 * Which of these providers a household may be shown by name, right now.
 *
 * WHY THIS IS EXPORTED, AND WHAT WAS HAPPENING WITHOUT IT. The bench re-checks
 * eligibility on every render because a shortlist published on Monday can hold a
 * provider whose clearance lapses on Tuesday. `lib/schedule.ts` imported none of this
 * machinery at all: it read `cases.primary_provider_id` and `alternate_provider_ids`,
 * looked the names up, and `/portal/schedule` printed them — "X is the person you will
 * usually see", "Y have agreed to cover". So the one screen a household reads on the
 * morning of a shift named a provider whose required credential expired the day before,
 * while the shortlist two clicks away had already stopped offering them.
 *
 * The credential read is elevated, as it is for the bench: a household cannot read
 * `credentials` and must not learn WHICH credential is the problem. Only the boolean
 * crosses back. The caller says "temporarily unavailable" and no more — naming the
 * credential would tell a household something about a provider that is the registry's
 * business and not theirs.
 */
export async function eligibleProviderIds(
  providerIds: string[],
  now = new Date(),
): Promise<Set<string>> {
  const wanted = [...new Set(providerIds)].filter(Boolean);
  if (wanted.length === 0) return new Set();

  const rows = await forEligibilityCheck((op) => op.query<{
    id: string; type: string; transports: boolean; status: string;
  }>(
    `SELECT id, type::text AS type, transports, status::text AS status
       FROM providers
      WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL`,
    [wanted],
  ));
  const creds = await forEligibilityCheck((op) => op.query<CredRow>(
    `SELECT provider_id, type::text AS type, expires_on::text
       FROM credentials
      WHERE deleted_at IS NULL AND provider_id = ANY($1::uuid[])`,
    [wanted],
  ));

  const out = new Set<string>();
  for (const p of rows) {
    const mine = creds
      .filter((c) => c.provider_id === p.id)
      .map((c) => ({ type: c.type as CredentialType, expiresOn: c.expires_on }));
    /*
     * The real `transports` and the real `status`, not the hardcoded pair the bench
     * check still passes. `requiredFor()` adds auto insurance and a driving licence
     * when a provider transports clients, so `transports: false` waves through somebody
     * who drives a household's parent with neither on file.
     */
    const ok = eligibility(
      { type: p.type as never, transports: p.transports, status: p.status as never },
      mine,
      now,
    ).eligible;
    if (ok) out.add(p.id);
  }
  return out;
}

export async function currentBenches(
  session: PortalSession,
  now = new Date(),
): Promise<Bench[]> {
  if (!session.householdId) return [];

  // Two reads, deliberately sequential rather than nested.
  //
  // The elevated credential read cannot happen inside the household's transaction: a
  // pooled driver would hand it a second connection and work, while the embedded
  // single-connection one deadlocks against the transaction already open. Running them
  // one after the other behaves identically on both.
  const items = await asPortalUser(session, (tx: Tx) => tx.query<ItemRow>(
    `SELECT s.id AS shortlist_id, s.case_id, s.published_at::text, s.note, c.care::text AS care,
            v.provider_id, v.full_name, v.type::text AS type, v.rate_hourly::text,
            v.specialties, v.languages, v.restrictions,
            v.photo_url, v.photo_consent_on, v.position, v.appears_available,
            v.transports, v.status::text AS status
       FROM published_shortlists s
       JOIN cases c ON c.id = s.case_id
       JOIN v_shortlist_items_client v ON v.shortlist_id = s.id
      WHERE s.withdrawn_at IS NULL
        AND c.status <> 'ended'
      ORDER BY s.published_at DESC, v.position`,
  ));
  if (items.length === 0) return [];

  // Outside the household's claim: they cannot see `credentials`, and should not. Only
  // the resulting boolean reaches them. See forEligibilityCheck.
  const creds = await forEligibilityCheck((op) => op.query<CredRow>(
    `SELECT provider_id, type::text AS type, expires_on::text
       FROM credentials
      WHERE deleted_at IS NULL
        AND provider_id = ANY($1::uuid[])`,
    [items.map((i) => i.provider_id)],
  ));

  const byShortlist = new Map<string, Bench>();
  for (const item of items) {
    const bench = byShortlist.get(item.shortlist_id) ?? {
      caseId: item.case_id,
      shortlistId: item.shortlist_id,
      publishedAt: item.published_at,
      note: item.note,
      care: item.care,
      providers: [],
    };
    bench.providers.push({
      providerId: item.provider_id,
      fullName: item.full_name,
      type: item.type,
      // The view returns photo_url regardless; consent is what decides whether it is
      // ever rendered. A photo without a recorded consent is not ours to show.
      photoUrl: item.photo_consent_on ? item.photo_url : null,
      rateHourly: item.rate_hourly,
      specialties: item.specialties ?? [],
      languages: item.languages ?? [],
      restrictions: item.restrictions,
      position: item.position,
      available: availability(item, creds, now),
    });
    byShortlist.set(item.shortlist_id, bench);
  }
  return [...byShortlist.values()];
}

export interface BenchProviderDetail extends BenchProvider {
  shortlistId: string;
  caseId: string;
  /**
   * What was verified and when. Never a licence number, never a Live Scan result —
   * counsel question 13 is open on whether a household may see those at all, and the
   * conservative reading costs a household nothing.
   */
  verified: { label: string; verifiedOn: string }[];
  /** Mean engagement length across this provider's ended engagements, in weeks. */
  continuityWeeks: number | null;
  availabilityBlocks: string[];
}

const CREDENTIAL_LABEL: Record<string, string> = {
  rn_license: 'Registered nurse licence',
  lvn_license: 'Licensed vocational nurse licence',
  cna_cert: 'Certified nursing assistant certification',
  hca_registry: 'Home care aide registration',
  live_scan: 'Background screening',
  tb_clearance: 'Tuberculosis clearance',
  cpr_bls: 'CPR and basic life support',
  auto_insurance: 'Auto insurance',
  drivers_license: "Driver's licence",
  immunization: 'Immunisation record',
  other: 'Other',
};

/**
 * What a household may be told was verified. An ALLOW-list, not a deny-list.
 *
 * This was `WITHHELD_FROM_HOUSEHOLD = new Set(['live_scan'])`, which took the
 * non-conservative reading of counsel question 13 for every type but one — and meant
 * any credential type added to the enum later was disclosed to households by default.
 * The module's own header says the conservative reading costs a household nothing.
 *
 * These four are the ones that answer "is this person safe and current to do this
 * work". A driving licence, insurance certificate or immunisation record is not the
 * household's business, and `live_scan` stays out entirely while question 13 is open.
 */
const SHOWN_TO_HOUSEHOLD = new Set([
  'rn_license', 'lvn_license', 'cna_cert', 'hca_registry', 'tb_clearance', 'cpr_bls',
]);

export async function benchProvider(
  session: PortalSession,
  providerId: string,
  now = new Date(),
): Promise<BenchProviderDetail | null> {
  const benches = await currentBenches(session, now);
  for (const bench of benches) {
    const found = bench.providers.find((p) => p.providerId === providerId);
    if (!found) continue;

    /*
     * Same reasoning: the household cannot read `credentials`, so the facts it is
     * entitled to see are selected here and filtered before they cross.
     *
     * AND ONLY THE ONES STILL IN DATE. This query had no expiry filter, and the
     * profile page renders each row as "Registered nurse licence — confirmed
     * {date}", followed by "re-checked as it comes up for renewal". For a lapsed
     * licence that is an affirmative statement that a dead credential is current, on a
     * page a household reads before deciding who comes into the house —
     * § 1812.533(b)(1) prohibits publishing false or misleading information, and this
     * is the clearest form of it in the product.
     *
     * The page still renders for an ineligible provider: only the rate and the request
     * form are gated, which is right, because a household that was shown somebody is
     * owed an explanation of where they went rather than a 404.
     *
     * OMITTED, NOT RELABELLED. A lapsed credential simply does not appear. Saying
     * "expired" would hand the household the reason, and the reason is withheld by the
     * same rule the bench and the schedule follow: a household has no business being
     * told which credential of which provider has lapsed, and the provider has every
     * interest in it not being broadcast to the people they might work for.
     *
     * Expiry is California's, not the server's: `current_date` on a managed Postgres is
     * UTC, so at six in the morning Pacific it is still yesterday and a clearance that
     * lapsed overnight would read as live.
     */
    const creds = await forEligibilityCheck((op) => op.query<{ type: string; verified_on: string }>(
      `SELECT type::text AS type, verified_on::text
         FROM credentials
        WHERE provider_id = $1 AND deleted_at IS NULL
          AND (expires_on IS NULL
               OR expires_on >= (now() AT TIME ZONE 'America/Los_Angeles')::date)
        ORDER BY type`,
      [providerId],
    ));

    return asPortalUser(session, async (tx) => {
      const [extra] = await tx.query<{ availability: string[] }>(
        `SELECT availability FROM providers WHERE id = $1`, [providerId],
      );

      return {
        ...found,
        shortlistId: bench.shortlistId,
        caseId: bench.caseId,
        verified: creds
          .filter((c) => SHOWN_TO_HOUSEHOLD.has(c.type))
          .map((c) => ({
            label: CREDENTIAL_LABEL[c.type] ?? c.type,
            verifiedOn: c.verified_on,
          })),
        continuityWeeks: null,
        availabilityBlocks: extra?.availability ?? [],
      };
    });
  }
  return null;
}
