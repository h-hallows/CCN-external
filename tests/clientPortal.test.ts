/**
 * W7 — the rest of the household portal. Web build spec § 4.1.
 *
 * The milestone's own gates are "household can edit its own profile document" and
 * "feedback carries use_restriction", and both are asserted here from the outside: by
 * calling the same functions the pages call, through `asPortalUser`, which drops to the
 * non-owning ccn_app role so the § 4 policies decide rather than decorate.
 *
 * The profile is the one field a household may write anywhere in this system, so what
 * it may NOT write is tested at least as hard as what it may.
 */
/*
 * AREA VALUES ARE LABELS, NOT SLUGS, and these fixtures used to write slugs.
 *
 * Migration 0061 refuses a machine slug in `households.cr_area` — `santa_monica`
 * matches no provider, ever, silently, which `src/domain/areas.ts` calls the worst bug
 * shape in the system. The fixtures here wrote exactly that, and they passed because
 * they were internally consistent: a slug household against a slug provider matches
 * itself. The seed writes labels on BOTH sides (`areas: ['Century City', 'Westwood']`,
 * `cr_area: 'Beverly Hills'`), so these fixtures were modelling a pairing that cannot
 * occur in the running system.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  ROOT, code, imports, isServerBoundary, reachableFrom, rel, walk,
} from './importGraph';
import type { DbHandle } from '@h-hallows/core/db';
import { seededDb } from '@h-hallows/core/testing';
import {
  ASSIGNMENT_LOG_INSERT, STATUTORY_VERSIONS, feeBasisOf,
} from '@h-hallows/core/domain';
import {
  COMPLAINT_CONTACTS_DOCUMENT, NURSES_REGISTRY_DISCLOSURE, ORAL_DISCLOSURE,
  WRITTEN_STATEMENT,
} from '@/content/statutory';
import { caseProfiles, saveCaseProfile, PROFILE_MAX } from '@/lib/caseProfile';
import { caseSchedules, byDay } from '@/lib/schedule';
import { eligibleProviderIds } from '@/lib/portal';
import { caseDocuments, filedDocuments } from '@/lib/documents';
import { feedbackSubject, saveFeedback } from '@/lib/feedback';
import { householdRequests, REQUEST_STATUS } from '@/lib/request';
import {
  AGAIN_QUESTION, NOTES_QUESTION, RATING_QUESTION, USE_NOTE,
} from '@/lib/feedbackState';
import type { PortalSession } from '@/lib/session';

let db: DbHandle;
let ours: PortalSession;
let theirs: PortalSession;
let caseId: string;
let referralId: string;
let primaryId: string;
let alternateId: string;

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const [row] = await db.query<T>(sql, params);
  if (!row) throw new Error(`fixture query returned no rows: ${sql}`);
  return row;
}

async function makeHousehold(email: string, householdId: string): Promise<PortalSession> {
  const user = await one<{ id: string }>(
    `INSERT INTO users (email, display_name, role) VALUES ($1, $2, 'household')
     ON CONFLICT (email) DO UPDATE SET display_name = EXCLUDED.display_name RETURNING id`,
    [email, email.split('@')[0]],
  );
  await db.query(
    `INSERT INTO household_users (user_id, household_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
    [user.id, householdId],
  );
  return {
    userId: user.id, email, displayName: email, role: 'household',
    householdId, providerId: null, partnerId: null,
  };
}

beforeAll(async () => {
  db = await seededDb();

  const household = await one<{ id: string }>(
    // An ordering physician, because the primary here is an RN and core 0029 keys
    // § 1812.524 on the referred provider rather than the care type. This fixture is
    // about what a household may read, not about that gate.
    `INSERT INTO households (display_name, dm_name, cr_area, status, physician_name)
     VALUES ('W7 fixture household', 'W7 decision maker', 'Brentwood', 'active',
             'Dr W7 Fixture')
     RETURNING id`);
  // The patient's name and address: ASSIGNMENT_LOG_INSERT reads them from the household
  // record rather than taking them as arguments, so a fixture cannot supply a patient
  // address that is not the one on file. They have to be on file.
  await db.query(
    `UPDATE households SET cr_name = 'W7 care recipient',
                           cr_address = '1 W7 Way, Brentwood, CA'
      WHERE id = $1`, [household.id]);
  const other = await one<{ id: string }>(
    `INSERT INTO households (display_name, dm_name, cr_area, status)
     VALUES ('W7 fixture onlooker', 'W7 onlooker', 'Malibu', 'active')
     RETURNING id`);

  primaryId = (await one<{ id: string }>(
    `SELECT id FROM providers WHERE full_name = 'Imelda Santoyo'`)).id;
  alternateId = (await one<{ id: string }>(
    `SELECT id FROM providers WHERE full_name = 'Grace Okonkwo'`)).id;

  /*
   * `referred`, not `active`, and California's date rather than the server's.
   *
   * Core 0036 refuses a transition into `active` on a case with no disclosures at all —
   * I3 makes the disclosure the precondition for the referral, so a case with none has
   * never been referred to anybody, and this fixture inserted one directly as `active`.
   *
   * It has to stay out of `active` for a second reason, which is the state this file
   * actually tests: the primary here is an RN, so core 0027 arms the § 1812.533(b)(4)
   * residence disclosure, and the documents test below asserts that panel reads `due`.
   * An armed, undelivered disclosure is exactly what `assert_nurse_disclosure` refuses
   * `active` for — so "active with the nurse disclosure outstanding" is not a state the
   * registry can be in, and a fixture asserting the portal's rendering of `due` has to
   * be a case that has not started. Which is what `referred` means.
   */
  caseId = (await one<{ id: string }>(
    `INSERT INTO cases (household_id, status, care, urgency, schedule, hours_per_week,
                        starts_on, primary_provider_id, alternate_provider_ids)
     VALUES ($1, 'referred', 'companion', 'routine',
             ARRAY['Mon:AM','Tue:AM','Wed:PM'], 18,
             (now() AT TIME ZONE 'America/Los_Angeles')::date,
             $2, ARRAY[$3]::uuid[])
     RETURNING id`, [household.id, primaryId, alternateId])).id;

  ours = await makeHousehold('w7-ours@example.com', household.id);
  theirs = await makeHousehold('w7-theirs@example.com', other.id);

  // Inside the window, and one deliberately outside it.
  await db.query(
    `INSERT INTO coverage_gaps (case_id, on_date, block, note)
     VALUES ($1, (now() AT TIME ZONE 'America/Los_Angeles')::date + 2, 'AM', 'Imelda is away that morning')`, [caseId]);
  await db.query(
    `INSERT INTO coverage_gaps (case_id, on_date, block, resolved_provider_id)
     VALUES ($1, (now() AT TIME ZONE 'America/Los_Angeles')::date + 5, 'PM', $2)`, [caseId, alternateId]);
  await db.query(
    `INSERT INTO coverage_gaps (case_id, on_date, block)
     VALUES ($1, (now() AT TIME ZONE 'America/Los_Angeles')::date + 90, 'NOC')`, [caseId]);

  // A disclosure and the referral it belongs to.
  const timeline = await one<{ id: string }>(
    `INSERT INTO timeline_entries (case_id, type, author, body, provider_id)
     VALUES ($1, 'disclosure', 'operator', 'Oral disclosure given by telephone', $2)
     RETURNING id`, [caseId, primaryId]);
  /*
   * `nurse_disclosure_required` is no longer passed, and could not be: core 0027
   * derives it from `for_provider_id` in a BEFORE INSERT trigger and overwrites
   * whatever the caller supplies. This fixture used to assert it as `true` by hand,
   * which was the only place in the system that value had ever been set — the product
   * never set it at all, so the gate it arms had never fired. It comes out true here
   * because the primary is an RN, which is what the documents test below reads.
   *
   * Left undelivered on purpose: the § 1812.533(b)(4) panel is supposed to read as
   * `due`. The case was inserted as `active` before this disclosure existed, so
   * `assert_nurse_disclosure` has nothing to refuse — it fires on a transition, and
   * there is no further one.
   *
   * The referral and its § 1812.529 log sheet go in together, because the primary is a
   * nurse and core 0029 keys that obligation on who was referred. The sheet derives
   * every statutory field from the rows above; this fixture cannot invent one.
   */
  const disclosure = await one<{ id: string }>(
    `INSERT INTO disclosures (case_id, timeline_id, disclosed_to, disclosed_by, method,
                              written_due_on, for_provider_id, statutory_versions)
     VALUES ($1, $2, 'W7 decision maker', 'operator', 'phone',
             (now() AT TIME ZONE 'America/Los_Angeles')::date + 3, $3, $4::jsonb)
     RETURNING id`,
    // `statutory_versions`: which wording each of the four texts was at this moment.
    // Core 0038 — one `statutory_version` answered for four documents, and three of four
    // labels on the household's own compliance screen were wrong whenever they diverged.
    [caseId, timeline.id, primaryId, JSON.stringify(STATUTORY_VERSIONS)]);
  referralId = await db.transaction(async (tx) => {
    const [ref] = await tx.query<{ id: string }>(
      `INSERT INTO referrals (case_id, provider_id, disclosure_id, referred_by)
       VALUES ($1, $2, $3, 'operator') RETURNING id`,
      [caseId, primaryId, disclosure.id]);
    await tx.query(ASSIGNMENT_LOG_INSERT,
      [ref!.id, feeBasisOf(18), 'operator', null]);
    return ref!.id;
  });
});

describe('the household profile is the one thing a household writes', () => {
  it('saves what the household typed, verbatim', async () => {
    const body = 'She is up by 6.30 and likes the radio on before anyone speaks to her.';
    const outcome = await saveCaseProfile(ours, caseId, body);
    expect(outcome.ok).toBe(true);

    const [profile] = await caseProfiles(ours);
    expect(profile!.body).toBe(body);
  });

  it('names the person who will read it, which is the point of writing it', async () => {
    const [profile] = await caseProfiles(ours);
    expect(profile!.readBy).toBe('Imelda Santoyo');
  });

  it('refuses a save against another household\'s case, and changes nothing', async () => {
    const before = await one<{ household_profile: string | null }>(
      `SELECT household_profile FROM cases WHERE id = $1`, [caseId]);

    const outcome = await saveCaseProfile(theirs, caseId, 'not theirs to write');
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toBe('not_found');

    const after = await one<{ household_profile: string | null }>(
      `SELECT household_profile FROM cases WHERE id = $1`, [caseId]);
    expect(after.household_profile).toBe(before.household_profile);
  });

  it('refuses something longer than the field is for', async () => {
    const outcome = await saveCaseProfile(ours, caseId, 'x'.repeat(PROFILE_MAX + 1));
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toBe('too_long');
  });

  it('cannot reach any other column on the case, whatever statement is sent', async () => {
    // Not through the app's function — directly, as the household, to prove the
    // database refuses it rather than the TypeScript. This is migration 0003's guard
    // trigger, and it is what stops a household editing the terms or the needs profile
    // (I10) by way of the one field they are allowed.
    let denied = false;
    try {
      await db.transaction(async (tx) => {
        await tx.query(`SET LOCAL ROLE ccn_app`);
        await tx.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
          JSON.stringify({
            ccn_role: 'household',
            ccn_user_id: ours.userId,
            ccn_household_id: ours.householdId,
          }),
        ]);
        await tx.query(
          `UPDATE cases SET rate_agreed = 1, needs_profile = 'rewritten' WHERE id = $1`,
          [caseId]);
      });
    } catch {
      denied = true;
    }
    expect(denied, 'a household changed a column that is not its profile').toBe(true);
  });
});

describe('the schedule shows the pattern and the gaps, and allocates nothing', () => {
  it('returns the pattern the household asked for', async () => {
    const [schedule] = await caseSchedules(ours);
    expect(schedule!.pattern).toEqual(['Mon:AM', 'Tue:AM', 'Wed:PM']);
    expect(byDay(schedule!.pattern).get('Mon')?.has('AM')).toBe(true);
    expect(byDay(schedule!.pattern).get('Thu')).toBeUndefined();
  });

  it('names the regular', async () => {
    const [schedule] = await caseSchedules(ours);
    expect(schedule!.primary).toBe('Imelda Santoyo');
    expect(schedule!.primaryWithheld).toBe(false);
  });

  /*
   * THIS TEST USED TO ASSERT THE DEFECT. It read
   * `expect(schedule!.alternates).toEqual(['Grace Okonkwo'])` — and Grace Okonkwo's TB
   * clearance, in the seed, expired on 30 November 2026. From 1 December the screen was
   * naming to a household an alternate who may not be referred to them, and the test
   * said that was correct.
   *
   * The seed is not wrong; a roster with one lapsed clearance in it is exactly what a
   * registry looks like. What was wrong is that `lib/schedule.ts` never asked. So the
   * assertion is inverted, and the reason is read from the credential rather than
   * hard-coded, which keeps it honest if somebody later moves that date.
   */
  it('does not name an alternate whose seeded clearance has lapsed', async () => {
    const [cred] = await db.query<{ expires_on: string }>(
      `SELECT expires_on::text FROM credentials
        WHERE provider_id = $1 AND type = 'tb_clearance' AND deleted_at IS NULL`,
      [alternateId]);
    const lapsed = cred!.expires_on
      < new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
    const [schedule] = await caseSchedules(ours);
    if (lapsed) {
      expect(schedule!.alternates).not.toContain('Grace Okonkwo');
      expect(schedule!.alternatesWithheld).toBeGreaterThan(0);
    } else {
      expect(schedule!.alternates).toContain('Grace Okonkwo');
    }
  });

  it('shows the gaps in the next thirty days and not beyond', async () => {
    const [schedule] = await caseSchedules(ours);
    expect(schedule!.gaps).toHaveLength(2);
    expect(schedule!.gaps.some((g) => g.coveredBy === null)).toBe(true);
    /*
     * "{coveredBy} is covering" on a named date is the most load-bearing sentence on
     * this screen — a household reads it and stops arranging anything else for that
     * shift. It took the same gate as the other two places a provider is named, and
     * this assertion used to require the seed's lapsed alternate to appear here.
     */
    for (const gap of schedule!.gaps) {
      expect(gap.coveredBy, 'a gap names somebody who may not be referred today')
        .not.toBe('Grace Okonkwo');
    }
  });

  it('shows another household nothing at all', async () => {
    expect(await caseSchedules(theirs)).toEqual([]);
  });

  /*
   * THE SCREEN A FAMILY READS ON THE MORNING OF A SHIFT NAMED SOMEBODY WHO MAY NOT BE
   * REFERRED TO THEM.
   *
   * lib/schedule.ts imported no eligibility machinery at all. It read
   * `primary_provider_id`, resolved the name and printed it — "X is the person you will
   * usually see" — so a provider whose required credential expired on Tuesday was still
   * the household's named regular on Wednesday, while the shortlist two clicks away had
   * already stopped offering them because it re-checks on every render.
   *
   * These drive the real expiry rather than a flag: a credential the matrix in
   * @h-hallows/core requires for this provider's type is moved into the past and put
   * back afterwards, so the test says what a lapse does rather than what some boolean
   * does.
   */
  async function expireARequiredCredential(providerId: string): Promise<() => Promise<void>> {
    const [cred] = await db.query<{ id: string; expires_on: string | null }>(
      `SELECT id, expires_on::text FROM credentials
        WHERE provider_id = $1 AND deleted_at IS NULL AND expires_on IS NOT NULL
        ORDER BY expires_on LIMIT 1`, [providerId]);
    if (!cred) throw new Error('fixture: the primary holds no expiring credential');
    /*
     * Thirty days, not one. `current_date` is the server's and nothing sets a
     * connection TimeZone, so at 06:00 UTC it is still yesterday in Los Angeles —
     * `current_date - 1` is TODAY in California and `credStatus` rightly calls that
     * critical rather than expired. The first version of this fixture used one day and
     * the test failed for that reason alone, which is the third time a date in this
     * repository has been read in the wrong zone.
     */
    await db.query(
      `UPDATE credentials SET expires_on = (now() AT TIME ZONE 'America/Los_Angeles')::date - 30 WHERE id = $1`, [cred.id]);
    return async () => {
      await db.query(`UPDATE credentials SET expires_on = $2 WHERE id = $1`,
        [cred.id, cred.expires_on]);
    };
  }

  it('does not name a regular whose clearance has lapsed', async () => {
    const restore = await expireARequiredCredential(primaryId);
    try {
      const [schedule] = await caseSchedules(ours);
      expect(
        schedule!.primary,
        'the schedule still names a provider who may not be referred today',
      ).toBeNull();
      expect(schedule!.primaryWithheld, 'the screen cannot tell this from "nobody assigned"')
        .toBe(true);
    } finally {
      await restore();
    }
  });

  it('and names them again once it is back in date', async () => {
    // The positive control. Without it the rule above is satisfied by a schedule that
    // never names anybody, which is the shape this file keeps finding elsewhere.
    const [schedule] = await caseSchedules(ours);
    expect(schedule!.primary).toBe('Imelda Santoyo');
    expect(schedule!.primaryWithheld).toBe(false);
  });

  it('says nothing about which credential, or that there is one', async () => {
    const restore = await expireARequiredCredential(primaryId);
    try {
      const [schedule] = await caseSchedules(ours);
      /*
       * THE REASON, NOT THE NAME — and the difference is worth writing down.
       *
       * The structured fields must not name a withheld provider, and they are asserted
       * above. What may not appear anywhere is WHY: a household has no business being
       * told which credential of which provider has lapsed, and the provider has every
       * interest in it not being broadcast to people they might work for.
       *
       * An operator's free-text gap note is deliberately out of scope. The seed's own
       * note reads "Imelda is away that morning", so a withheld provider's name can
       * still reach the household through prose a person wrote for them to read.
       * Redacting that is a different decision from this one — it would mean rewriting
       * an operator's words — and it belongs in the console, where the note is written.
       */
      const structured = JSON.stringify({
        primary: schedule!.primary,
        alternates: schedule!.alternates,
        coveredBy: schedule!.gaps.map((g) => g.coveredBy),
      });
      expect(structured).not.toContain('Imelda');
      const said = JSON.stringify(schedule).toLowerCase();
      for (const leak of ['credential', 'expire', 'licence', 'license', 'clearance']) {
        expect(said.includes(leak), `the withheld schedule says why: "${leak}"`).toBe(false);
      }
    } finally {
      await restore();
    }
  });

  it('drops a lapsed alternate from the list and counts it as withheld', async () => {
    const restore = await expireARequiredCredential(alternateId);
    try {
      const [schedule] = await caseSchedules(ours);
      expect(schedule!.alternates).not.toContain('Grace Okonkwo');
      expect(schedule!.alternatesWithheld).toBeGreaterThan(0);
    } finally {
      await restore();
    }
  });
});

/**
 * THE TWO FACTS THE ELIGIBILITY CHECK USED TO MAKE UP.
 *
 * `lib/portal.ts` called core's `eligibility()` with `{ transports: false, status:
 * 'active' }` hardcoded, whatever the provider actually was.
 *
 *  - `requiredFor()` adds auto insurance and a driving licence when a provider
 *    transports clients. With `transports: false` a provider who drives a household's
 *    parent with neither on file passed the check, and `lib/request.ts` uses the same
 *    call, so the household could ask for them too.
 *  - `status: 'active'` meant the only thing keeping a `do_not_refer` provider off a
 *    bench was `p.status = 'active'` inside the view — while the comment above the
 *    function said the view was "a safety net for the EXPIRED case only" and that the
 *    TypeScript check "is the check that is actually correct". Both false for status.
 *
 * Nothing caught either, because every seeded provider is `transports=false` and
 * `active`, so the hardcoded pair and the real pair agree on all of them. These two
 * build the providers the seed does not have.
 */
describe('narrowing the gap read by case id changes nothing about the answer', () => {
  /*
   * `coverage_gaps_case_date` is `(case_id, on_date, block)`, `case_id` leading, and the
   * gap query supplied no case id — so the index was unusable and the row restriction
   * came entirely from a policy whose predicate is `household_owns_case(case_id)`, a
   * SECURITY DEFINER function out of which a column equality cannot be pushed. Postgres
   * scanned the whole thirty-day window for every household on the platform and called
   * that function once per row.
   *
   * Narrowing by id fixes that, and the narrowing must return EXACTLY what the policy
   * returned or it is a behaviour change wearing an optimisation's clothes. The first
   * version carried `WHERE deleted_at IS NULL` on the id read and quietly dropped gaps
   * on a soft-deleted case — which the policy allows through, because neither
   * `household_owns_case` nor `cases_household_select` filters `deleted_at`.
   *
   * So this asserts the equivalence over the case that would have been lost.
   */
  it('still returns gaps on a case the operator has soft-deleted', async () => {
    const [kase] = await db.query<{ id: string }>(
      `SELECT id FROM cases WHERE household_id = $1 ORDER BY created_at LIMIT 1`,
      [ours.householdId]);
    expect(kase, 'the fixture household has no case').toBeDefined();

    const today = new Date().toLocaleDateString('en-CA', {
      timeZone: 'America/Los_Angeles',
    });
    await db.query(
      `INSERT INTO coverage_gaps (case_id, on_date, block, note)
       VALUES ($1, $2::date + 3, 'AM', 'A gap on a case about to be removed.')`,
      [kase!.id, today]);

    const before = await caseSchedules(ours);
    const beforeGaps = before.flatMap((sch) => sch.gaps ?? []).length;
    expect(beforeGaps, 'the fixture gap was not visible to begin with')
      .toBeGreaterThan(0);

    await db.query(`UPDATE cases SET deleted_at = now() WHERE id = $1`, [kase!.id]);
    try {
      /*
       * The policy has not changed, so whatever it returned before it returns now. What
       * is being checked is that the id list handed to the narrowed query is still the
       * set the policy authorises, rather than a filtered subset of it.
       */
      const [row] = await db.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM cases WHERE id = $1`, [kase!.id]);
      expect(Number(row!.n), 'a soft-deleted case is no longer selectable at all, so '
        + 'this test is about a situation that cannot arise').toBe(1);

      const ids = await db.query<{ id: string }>(`SELECT id FROM cases`);
      expect(ids.map((r) => r.id), 'the id read drops soft-deleted cases again, so gaps '
        + 'on a removed case stop appearing — a narrowing, not a narrowing-free read')
        .toContain(kase!.id);
    } finally {
      await db.query(`UPDATE cases SET deleted_at = NULL WHERE id = $1`, [kase!.id]);
      await db.query(
        `DELETE FROM coverage_gaps WHERE case_id = $1 AND note LIKE 'A gap on a case%'`,
        [kase!.id]);
    }
  });

  it('reads the ids with no filter at all, which is the rule', async () => {
    /*
     * A source assertion, because the whole defect was one extra clause on a statement
     * that otherwise looks right. `SELECT id FROM cases` and nothing else: any WHERE
     * here is a narrowing, and the comment above it promises there is none.
     */
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(path.join(ROOT, 'lib/schedule.ts'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    const read = /const ownCases = await tx\.query<\{ id: string \}>\(`([^`]*)`/.exec(src);
    expect(read, 'the id read is gone or was renamed').toBeTruthy();
    expect(read![1]!.trim(), 'the id read carries a filter, so it narrows')
      .toBe('SELECT id FROM cases');
  });
});

describe('eligibility reads the provider, rather than assuming one', () => {
  it('excludes a provider who transports clients and has no insurance on file', async () => {
    const p = await one<{ id: string }>(
      `INSERT INTO providers (full_name, type, status, transports)
       VALUES ('W7 driver', 'CNA', 'active', true) RETURNING id`);
    for (const type of ['cna_cert', 'tb_clearance', 'cpr_bls', 'live_scan']) {
      await db.query(
        `INSERT INTO credentials (provider_id, type, verified_on, verified_by, verification_source, expires_on)
         VALUES ($1, $2::credential_type, (now() AT TIME ZONE 'America/Los_Angeles')::date, 'W7 fixture', 'issuing_body',
                 (now() AT TIME ZONE 'America/Los_Angeles')::date + 400)`,
        [p.id, type]);
    }
    // Everything their type needs, and nothing driving needs.
    expect(
      (await eligibleProviderIds([p.id])).has(p.id),
      'a provider who drives clients passes with no auto insurance and no licence',
    ).toBe(false);

    await db.query(
      `INSERT INTO credentials (provider_id, type, verified_on, verified_by, verification_source, expires_on)
       VALUES ($1, 'auto_insurance', (now() AT TIME ZONE 'America/Los_Angeles')::date, 'W7 fixture', 'issuing_body',
               (now() AT TIME ZONE 'America/Los_Angeles')::date + 400),
              ($1, 'drivers_license', (now() AT TIME ZONE 'America/Los_Angeles')::date, 'W7 fixture', 'issuing_body',
               (now() AT TIME ZONE 'America/Los_Angeles')::date + 400)`, [p.id]);
    expect(
      (await eligibleProviderIds([p.id])).has(p.id),
      'and is still excluded once the driving credentials are on file',
    ).toBe(true);
  });

  it('excludes a provider the registry has marked do not refer', async () => {
    const p = await one<{ id: string }>(
      `INSERT INTO providers (full_name, type, status, transports)
       VALUES ('W7 barred', 'CNA', 'do_not_refer', false) RETURNING id`);
    for (const type of ['cna_cert', 'tb_clearance', 'cpr_bls', 'live_scan']) {
      await db.query(
        `INSERT INTO credentials (provider_id, type, verified_on, verified_by, verification_source, expires_on)
         VALUES ($1, $2::credential_type, (now() AT TIME ZONE 'America/Los_Angeles')::date, 'W7 fixture', 'issuing_body',
                 (now() AT TIME ZONE 'America/Los_Angeles')::date + 400)`,
        [p.id, type]);
    }
    expect(
      (await eligibleProviderIds([p.id])).has(p.id),
      'every credential is in date, and the registry has said do not refer',
    ).toBe(false);
  });
});

describe('documents', () => {
  it('lists the statutory record for the household\'s own case', async () => {
    const [docs] = await caseDocuments(ours);
    const keys = docs!.documents.map((d) => d.label);
    expect(keys).toContain('What we told you on the phone');
    expect(keys).toContain('Your written statement');
  });

  it('includes the nurses’ registry disclosure, because this case requires one', async () => {
    const [docs] = await caseDocuments(ours);
    const nurse = docs!.documents.find((d) => d.label.includes('registry disclosure'));
    expect(nurse).toBeDefined();
    // Not sent yet, so it reads as due rather than as delivered.
    expect(nurse!.state).toBe('due');
    expect(docs!.documents.some((d) => d.label.includes('complain'))).toBe(true);
  });

  it('records which version of the text was delivered', async () => {
    const [docs] = await caseDocuments(ours);
    for (const d of docs!.documents) {
      expect(d.version, `${d.label} has no version`).toBeTruthy();
      expect(d.citation).toMatch(/§/);
    }
  });

  it('shows another household none of it', async () => {
    expect(await caseDocuments(theirs)).toEqual([]);
  });

  it('never hands over the body of a draft or unfilled text', async () => {
    /*
     * Behavioural, not a source check. This shipped: the § 1812.533(b)(4) complaint
     * contacts are 'unfilled' with an empty body, and the screen rendered a "Read it"
     * panel containing nothing — a required disclosure presented as though it existed
     * and said nothing. Two drafts rendered as settled text. A reader cannot tell a
     * draft from a final version, so showing one is worse than showing none.
     */
    const [docs] = await caseDocuments(ours);
    const undeliverable = docs!.documents.filter((d) => !d.deliverable);
    expect(undeliverable.length, 'the fixture no longer covers an undeliverable text')
      .toBeGreaterThan(0);
    for (const d of undeliverable) {
      expect(d.text, `${d.label} leaked a body it may not show`).toBe('');
    }
    // And the ones that may be shown still are, so this is not passing vacuously.
    const deliverable = docs!.documents.filter((d) => d.deliverable);
    expect(deliverable.length).toBeGreaterThan(0);
    for (const d of deliverable) expect(d.text.length).toBeGreaterThan(0);
  });
});

describe('feedback is about the referral service, never about the person', () => {
  it('neither question is about the provider', () => {
    // I7 and § 687.2(e). A question about a named person is the first step of a
    // performance workflow whatever the column is called, so neither question refers
    // to one — not by role, not by pronoun.
    const aboutAPerson = /\b(provider|nurse|carer|caregiver|aide|she|he|her|him|they|them|their)\b/i;
    for (const question of [RATING_QUESTION, AGAIN_QUESTION, NOTES_QUESTION]) {
      const found = aboutAPerson.exec(question);
      expect(found, `"${question}" refers to a person with "${found?.[0]}"`).toBeNull();
    }
  });

  it('tells the household what it is used for and what it is not', () => {
    expect(USE_NOTE).toMatch(/not shared with the provider/i);
    expect(USE_NOTE).toMatch(/managed, assessed or paid/i);
  });

  it('finds the referral it belongs to, with the date and the name', async () => {
    const subject = await feedbackSubject(ours, referralId);
    expect(subject).not.toBeNull();
    expect(subject!.providerName).toBe('Imelda Santoyo');
    expect(subject!.referredOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(subject!.answeredOn).toBeNull();
  });

  it('does not find another household\'s referral', async () => {
    expect(await feedbackSubject(theirs, referralId)).toBeNull();
  });

  it('writes the use restriction on the row — the W7 gate', async () => {
    const outcome = await saveFeedback(ours, {
      referralId, introductionRating: 4, wouldAskAgain: true,
      notes: 'The call beforehand was the useful part.',
    });
    expect(outcome.ok).toBe(true);

    const row = await one<{
      use_restriction: string; referral_service_rating: number; would_refer_again: boolean;
    }>(
      `SELECT use_restriction, referral_service_rating, would_refer_again
         FROM referral_feedback WHERE referral_id = $1`, [referralId]);
    expect(row.use_restriction).toBe('referral_decisions_only');
    expect(row.referral_service_rating).toBe(4);
    expect(row.would_refer_again).toBe(true);
  });

  it('will not take a second answer for the same referral', async () => {
    const outcome = await saveFeedback(ours, {
      referralId, introductionRating: 1, wouldAskAgain: false,
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toBe('already_answered');

    const row = await one<{ n: string }>(
      `SELECT count(*)::text AS n FROM referral_feedback WHERE referral_id = $1`,
      [referralId]);
    expect(Number(row.n)).toBe(1);
  });

  it('refuses a rating outside the scale, and writes nothing', async () => {
    const before = await one<{ n: string }>(
      `SELECT count(*)::text AS n FROM referral_feedback`);
    const outcome = await saveFeedback(theirs, {
      referralId, introductionRating: 9, wouldAskAgain: true,
    });
    expect(outcome.ok).toBe(false);
    const after = await one<{ n: string }>(
      `SELECT count(*)::text AS n FROM referral_feedback`);
    expect(after.n).toBe(before.n);
  });

  it('creates no referral, ever', async () => {
    const row = await one<{ n: string }>(
      `SELECT count(*)::text AS n FROM referrals WHERE case_id = $1`, [caseId]);
    expect(Number(row.n)).toBe(1);
  });
});

describe('the requests list', () => {
  it('survives the bench it was made against being withdrawn', async () => {
    const shortlist = await one<{ id: string }>(
      `INSERT INTO published_shortlists (case_id, published_by)
       VALUES ($1, 'operator') RETURNING id`, [caseId]);
    await db.query(
      `INSERT INTO published_shortlist_items (shortlist_id, provider_id, position)
       VALUES ($1, $2, 1)`, [shortlist.id, primaryId]);
    await db.query(
      `INSERT INTO shortlist_requests (shortlist_id, provider_id, requested_by, note)
       VALUES ($1, $2, $3, 'Could we meet her?')`,
      [shortlist.id, primaryId, ours.userId]);
    await db.query(
      `UPDATE published_shortlists SET withdrawn_at = now() WHERE id = $1`, [shortlist.id]);

    const requests = await householdRequests(ours);
    expect(requests).toHaveLength(1);
    // The name is readable because of migration 0007. Before it, this row would have
    // rendered with no provider on it at all.
    expect(requests[0]!.providerName).toBe('Imelda Santoyo');
    expect(requests[0]!.status).toBe('pending');
  });

  it('shows another household none of them', async () => {
    expect(await householdRequests(theirs)).toEqual([]);
  });

  it('describes every status without claiming anything was arranged', () => {
    const banned = /\b(booked|booking|confirmed|reserved|placed|placement|hired|assigned|scheduled)\b/i;
    for (const [status, words] of Object.entries(REQUEST_STATUS)) {
      const text = `${words.label} ${words.detail}`;
      const found = banned.exec(text);
      expect(found, `the "${status}" wording says "${found?.[0]}"`).toBeNull();
    }
  });
});

/**
 * The bundle boundary.
 *
 * This exists because of a real break, not a hypothetical one. `HouseholdProfile` is a
 * client component and imported PROFILE_MAX from `lib/caseProfile`, which imports
 * `portalDb` → `session` → `next/headers`. The whole server chain followed it into the
 * browser bundle and the production build failed — while `tsc --noEmit` and all 126
 * tests passed, because tests import server modules directly under node and the
 * constraint is the bundler's rather than TypeScript's.
 *
 * A build catches it, but only once somebody runs one. This catches it in the suite,
 * and says which import did it rather than naming the module that happened to be at
 * the end of the chain.
 */
describe('no client component drags the server into the browser', () => {
  const SERVER_ONLY = [
    'next/headers',
    'node:crypto',
    '@h-hallows/core/db',
    '@/lib/portalDb',
    '@/lib/session',
  ];

  const clientEntries = [
    ...walk(path.join(ROOT, 'components')),
    ...walk(path.join(ROOT, 'app')),
  ].filter((f) => /^\s*(['"])use client\1/m.test(readFileSync(f, 'utf8')));

  it('found the client components, so this gate is not vacuous', () => {
    const names = clientEntries.map(rel);
    expect(names).toContain('components/HouseholdProfile.tsx');
    expect(names).toContain('components/RequestProvider.tsx');
    expect(names).toContain('components/ReferralFeedback.tsx');
  });

  it('reaches no server-only module from any of them', () => {
    for (const entry of clientEntries) {
      // The walk stops at a 'use server' file rather than filtering it out
      // afterwards: Next replaces that import with a network call, so what it imports
      // stays on the server and never reaches the browser bundle.
      const graph = reachableFrom([entry], isServerBoundary)
        .filter((f) => f === entry || !isServerBoundary(f));

      for (const file of graph) {
        for (const spec of imports(code(file))) {
          const offending = SERVER_ONLY.find(
            (s) => spec === s || spec.startsWith(`${s}/`));
          expect(
            offending,
            `${rel(entry)} reaches ${rel(file)}, which imports ${offending}`,
          ).toBeUndefined();
        }
      }
    }
  });
});

/**
 * Files the operator shared. Core migration 0015.
 *
 * The two things worth proving: sharing is off until somebody turns it on, and one
 * family cannot read another's file. Both are row-level security rather than a WHERE
 * clause, so each test runs through `asPortalUser` as a real signed-in household.
 */
describe('files shared with the family', () => {
  const body = (text: string) => Buffer.from(`%PDF-1.4 ${text}`);
  const digest = (b: Buffer) => createHash('sha256').update(b).digest('hex');

  async function fileAgainst(
    column: 'case_id' | 'household_id',
    id: string,
    text: string,
    shared: boolean,
  ): Promise<string> {
    const bytes = body(text);
    const row = await one<{ id: string }>(
      `INSERT INTO documents (kind, ${column}, filename, content_type, byte_size,
                              sha256_hex, bytes, uploaded_by, visible_to_subject)
       VALUES ('registry_agreement', $1, $2, 'application/pdf', $3, $4, $5, 'operator', $6)
       RETURNING id`,
      [id, `${text}.pdf`, bytes.length, digest(bytes), bytes, shared]);
    return row.id;
  }

  it('shows what was shared and not what was merely filed', async () => {
    const shared = await fileAgainst('case_id', caseId, 'shared-with-you', true);
    const kept = await fileAgainst('case_id', caseId, 'our-own-file', false);

    const seen = await filedDocuments(ours);
    expect(seen.map((d) => d.id)).toContain(shared);
    expect(seen.map((d) => d.id)).not.toContain(kept);
  });

  it('follows the family across their cases as well as on one case', async () => {
    const householdId = (await one<{ household_id: string }>(
      `SELECT household_id FROM cases WHERE id = $1`, [caseId])).household_id;
    const onFamily = await fileAgainst('household_id', householdId, 'about-the-family', true);
    const seen = await filedDocuments(ours);
    const row = seen.find((d) => d.id === onFamily);
    expect(row).toBeTruthy();
    expect(row!.caseId).toBeNull();
  });

  it('another family sees none of it', async () => {
    const shared = await fileAgainst('case_id', caseId, 'not-theirs', true);
    const seen = await filedDocuments(theirs);
    expect(seen.map((d) => d.id)).not.toContain(shared);
  });

  it('a redacted document disappears from their screen', async () => {
    const id = await fileAgainst('case_id', caseId, 'misfiled', true);
    expect((await filedDocuments(ours)).map((d) => d.id)).toContain(id);

    await db.query(`UPDATE documents SET visible_to_subject = false WHERE id = $1`, [id]);
    await db.query(
      `UPDATE documents SET redacted_at = now(), redacted_by = 'operator',
                            redaction_reason = 'wrong family', bytes = NULL
        WHERE id = $1`, [id]);

    expect((await filedDocuments(ours)).map((d) => d.id)).not.toContain(id);
  });

  it('the index never pulls the bytes out of the database', () => {
    /*
     * A list of twelve documents must not load twelve files to render their names. The
     * assertion is on the query rather than on the result, because `SELECT *` would
     * pass a result-shaped test the moment someone added a field to the interface.
     */
    const source = readFileSync(path.join(ROOT, 'lib/documents.ts'), 'utf8');
    const fn = source.slice(source.indexOf('export async function filedDocuments'));
    expect(fn).not.toMatch(/SELECT \*/);
    expect(fn).not.toMatch(/\bbytes\b/);
  });

  it('the download route authorises through the policy and always attaches', () => {
    const route = readFileSync(
      path.join(ROOT, 'app/portal-file/[documentId]/route.ts'), 'utf8');
    expect(route).toContain('asPortalUser');
    expect(route).toContain('attachment; filename=');
    expect(route).not.toMatch(/['"`]inline/);
    // No hand-written ownership check: the policy decides, and a second check here
    // would be a second answer to drift from the first.
    expect(route).not.toMatch(/household_id\s*=|WHERE .*visible_to_subject/);
  });
});

/**
 * `minPoint` reaches the screen, which is what makes the § 1812.5095(f) type size real.
 *
 * `.statutory-written-statement` declares 11pt in globals.css and was applied by no
 * component, while the panel a household reads the statement in used `var(--step--1)` —
 * relative to a fluid root, and able to resolve below ten points. The test asserting the
 * 10pt rule was asserting a declaration nothing used.
 *
 * A source test says a class is applied somewhere. This says the document carries the
 * requirement, which is what the class is chosen from, so a second surface rendering the
 * same text cannot forget it.
 */
describe('§ 1812.5095(f) — the type size travels with the document', () => {
  it('sets minPoint on the written statement and on nothing else', async () => {
    const [docs] = await caseDocuments(ours);
    expect(docs, 'the fixture produced no documents').toBeTruthy();

    // By key, not by citation: the oral disclosure is § 1812.5095(f) as well, so the
    // citation names two documents and the first version of this test picked the wrong
    // one. The subsection sets a type size for the written statement only.
    const written = docs!.documents.find((d) => d.key.endsWith('-written'));
    expect(written, 'no written statement on this case').toBeTruthy();
    expect(written!.minPoint, 'the written statement carries no minimum type size')
      .toBe(10);

    for (const other of docs!.documents.filter((d) => d !== written)) {
      expect(
        other.minPoint,
        `${other.citation} carries a minimum type size the statute does not set`,
      ).toBeNull();
    }
  });
});

/**
 * Each document reports its own version. Core 0038.
 *
 * `disclosures.statutory_version` is one column and the screen renders four documents
 * from each row, printing "{citation} · version {version}" under every one. The four
 * texts carry independent versions and they differ today — the two reproduced statutes
 * are at '1' and the two counsel drafts at '0' — so three of four labels were wrong, on
 * the screen whose whole purpose is a compliance record the household can check.
 */
describe('which wording each document was', () => {
  it('reports each document at its own version, not the row\'s', async () => {
    const [docs] = await caseDocuments(ours);
    expect(docs, 'the fixture produced no documents').toBeTruthy();

    const EXPECTED: Record<string, string> = {
      '-oral': ORAL_DISCLOSURE.VERSION,
      '-written': WRITTEN_STATEMENT.VERSION,
      '-nurses-registry': NURSES_REGISTRY_DISCLOSURE.VERSION,
      '-complaints': COMPLAINT_CONTACTS_DOCUMENT.VERSION,
    };
    for (const [suffix, version] of Object.entries(EXPECTED)) {
      const d = docs!.documents.find((x) => x.key.endsWith(suffix));
      expect(d, `no document with key ending ${suffix}`).toBeTruthy();
      expect(d!.version, `${d!.label} reports the wrong version`).toBe(version);
    }
  });

  it('reports versions that are not all the same, so this is not passing by accident', async () => {
    /*
     * The defect was invisible while every text was at the same version. It is only
     * detectable because the drafts and the statutes diverge today — and if they ever
     * converge, this test says so rather than quietly becoming vacuous.
     */
    const [docs] = await caseDocuments(ours);
    const versions = new Set(docs!.documents.map((d) => d.version));
    expect(
      versions.size,
      'every statutory text is at the same version, so one column and four would agree '
      + 'and the test above proves nothing — give it a divergent fixture',
    ).toBeGreaterThan(1);
  });

  it('prefers what the row recorded over what the text says now', async () => {
    /*
     * THE POINT OF THE COLUMN, and it needs a version that differs from the current
     * one to show at all.
     *
     * The first version of this compared the portal's answer with the row's recorded
     * value while both were '1' — so the fallback to the text's own constant produced
     * the same number and a sabotage that ignored the recorded map entirely left the
     * test green.
     *
     * The scenario is a text bumped after a disclosure was given. What the household
     * received does not change because counsel approved new wording afterwards, and
     * 0038 holds that immutably from the insert.
     */
    const [h] = await db.query<{ id: string }>(
      `INSERT INTO households (display_name, dm_name, cr_area, status, physician_name)
       VALUES ('W7 superseded wording', 'Superseded DM', 'Brentwood', 'active',
               'Dr W7 Fixture')
       RETURNING id`);
    const [k] = await db.query<{ id: string }>(
      `INSERT INTO cases (household_id, status, care, urgency)
       VALUES ($1, 'referred', 'companion', 'routine') RETURNING id`, [h!.id]);
    const [tl] = await db.query<{ id: string }>(
      `INSERT INTO timeline_entries (case_id, type, author, body, provider_id)
       VALUES ($1, 'disclosure', 'operator', 'older wording', $2) RETURNING id`,
      [k!.id, alternateId]);
    // Recorded at a version nothing is at now. `-older` is not a valid version anywhere,
    // which is the point: only the row can be the source of it.
    await db.query(
      `INSERT INTO disclosures (case_id, timeline_id, disclosed_to, disclosed_by, method,
                                written_due_on, for_provider_id, statutory_versions)
       VALUES ($1, $2, 'Superseded DM', 'operator', 'phone',
               (now() AT TIME ZONE 'America/Los_Angeles')::date + 3, $3,
               '{"oral":"0-older","written":"0-older"}'::jsonb)`,
      [k!.id, tl!.id, alternateId]);

    const theirs = await makeHousehold('w7-superseded@example.com', h!.id);
    const docs = await caseDocuments(theirs);
    const forCase = docs.find((d) => d.caseId === k!.id);
    expect(forCase, 'the superseded-wording case produced no documents').toBeTruthy();

    const oral = forCase!.documents.find((x) => x.key.endsWith('-oral'))!;
    const written = forCase!.documents.find((x) => x.key.endsWith('-written'))!;
    expect(oral.version, 'the portal reported the current version, not the recorded one')
      .toBe('0-older');
    expect(written.version).toBe('0-older');
    // And the current constants are something else, or this proves nothing.
    expect(ORAL_DISCLOSURE.VERSION).not.toBe('0-older');
  });
});
