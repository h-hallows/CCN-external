/**
 * W5 gates: a household sees only its own case's shortlist, and an ineligible provider
 * renders unavailable with no reason given.
 *
 * These run through `asPortalUser`, which drops to the non-owning `ccn_app` role before
 * every query. Without that the policies would be present and inert — the local
 * connection owns every table — and each assertion below would pass for the wrong
 * reason.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { ROOT, rel, walk } from './importGraph';
import type { DbHandle } from '@h-hallows/core/db';
import { seededDb } from '@h-hallows/core/testing';
import { publishBeforeLapse } from './benchFixture';
import { benchProvider, currentBenches } from '@/lib/portal';
import type { PortalSession } from '@/lib/session';

let db: DbHandle;
let ours: PortalSession;
let theirs: PortalSession;
let shortlistId: string;
let eligibleId: string;
let lapsedId: string;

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

  const kase = await one<{ id: string; household_id: string }>(
    `SELECT id, household_id FROM cases WHERE status = 'active' ORDER BY created_at LIMIT 1`);
  // Deterministic, and specifically a household with no bench of its own. An unordered
  // LIMIT 1 would happily pick a household that another test file had given a shortlist
  // to, and then "returns nothing to a different household" would fail for a reason
  // that has nothing to do with what it is testing.
  const other = await one<{ id: string }>(
    `SELECT h.id FROM households h
      WHERE h.id <> $1
        AND NOT EXISTS (
          SELECT 1 FROM published_shortlists p
            JOIN cases c ON c.id = p.case_id
           WHERE c.household_id = h.id)
      ORDER BY h.created_at, h.id
      LIMIT 1`, [kase.household_id]);

  ours = await makeHousehold('ours@example.com', kase.household_id);
  theirs = await makeHousehold('theirs@example.com', other.id);

  eligibleId = (await one<{ id: string }>(
    `SELECT id FROM providers WHERE full_name = 'Imelda Santoyo'`)).id;
  // Grace Okonkwo's TB clearance lapsed yesterday in the seed.
  lapsedId = (await one<{ id: string }>(
    `SELECT id FROM providers WHERE full_name = 'Grace Okonkwo'`)).id;

  shortlistId = (await one<{ id: string }>(
    `INSERT INTO published_shortlists (case_id, published_by, note)
     VALUES ($1, 'operator', 'Two people we would send.') RETURNING id`, [kase.id])).id;
  await db.query(
    `INSERT INTO published_shortlist_items (shortlist_id, provider_id, position)
     VALUES ($1,$2,1)`, [shortlistId, eligibleId]);
  // Published while in date, then lapsed. See tests/benchFixture.ts: core 0030 refuses
  // to bench somebody who is already ineligible, which is I12, so the only way onto a
  // bench is the way this happens in real life.
  await publishBeforeLapse(db, shortlistId, lapsedId, 2);
});

describe('a household sees its own bench and nobody else\'s', () => {
  it('returns the bench published to its own case', async () => {
    const benches = await currentBenches(ours);
    expect(benches).toHaveLength(1);
    expect(benches[0]!.shortlistId).toBe(shortlistId);
    expect(benches[0]!.providers).toHaveLength(2);
  });

  it('returns nothing to a different household', async () => {
    expect(await currentBenches(theirs)).toEqual([]);
  });

  it('will not open a provider on another household\'s bench', async () => {
    expect(await benchProvider(theirs, eligibleId)).toBeNull();
  });

  it('disappears when the operator withdraws it', async () => {
    await db.query(`UPDATE published_shortlists SET withdrawn_at = now() WHERE id = $1`,
      [shortlistId]);
    expect(await currentBenches(ours)).toEqual([]);
    await db.query(`UPDATE published_shortlists SET withdrawn_at = NULL WHERE id = $1`,
      [shortlistId]);
  });
});

describe('staleness is re-checked at render, and the reason never leaves', () => {
  it('marks a provider with a lapsed credential unavailable', async () => {
    const bench = (await currentBenches(ours))[0]!;
    const lapsed = bench.providers.find((p) => p.providerId === lapsedId)!;
    expect(lapsed.available).toBe(false);
  });

  it('leaves an eligible provider available', async () => {
    const bench = (await currentBenches(ours))[0]!;
    const fine = bench.providers.find((p) => p.providerId === eligibleId)!;
    expect(fine.available).toBe(true);
  });

  /*
   * T06. `availability()` called `eligibility()` with `transports: false` and
   * `status: 'active'` written in as literals, because the client view did not expose
   * either column. Two consequences, both live:
   *
   *   - `requiredFor()` adds auto insurance and a driving licence when `transports` is
   *     true, so a provider who drives a household's parent with neither on file passed
   *     the client portal's check — and `lib/request.ts` uses the same call, so the
   *     request succeeded too.
   *   - the only thing keeping a `do_not_refer` provider off the bench was
   *     `p.status = 'active'` inside the view, while the comment above this function
   *     said the view was a net for the expired case only and that this was the real
   *     check.
   *
   * `lib/pro.ts` passed the real `self.transports` all along, so the two surfaces
   * disagreed about the same person. Nothing caught it because every provider in the
   * seed is `transports = false` and `active`: the invented pair and the real pair agree
   * on all of them, which is why the fixtures below change one and watch.
   */
  it('excludes a provider who drives with no auto insurance on file', async () => {
    const before = (await currentBenches(ours))[0]!
      .providers.find((p) => p.providerId === eligibleId)!;
    expect(before.available, 'the fixture must start from an available provider').toBe(true);

    await db.query(`UPDATE providers SET transports = true WHERE id = $1`, [eligibleId]);
    try {
      const after = (await currentBenches(ours))[0]!
        .providers.find((p) => p.providerId === eligibleId)!;
      expect(after.available).toBe(false);
    } finally {
      await db.query(`UPDATE providers SET transports = false WHERE id = $1`, [eligibleId]);
    }
  });

  it('keeps a transporting provider available once both documents are on file', async () => {
    // The other half: `transports` must not be a blanket exclusion, only a wider matrix.
    await db.query(`UPDATE providers SET transports = true WHERE id = $1`, [eligibleId]);
    const written: string[] = [];
    try {
      for (const type of ['auto_insurance', 'drivers_license']) {
        const [row] = await db.query<{ id: string }>(
          `INSERT INTO credentials
             (provider_id, type, expires_on, verified_on, verified_by, verification_source)
           VALUES ($1, $2::credential_type,
                   (now() AT TIME ZONE 'America/Los_Angeles')::date + 180,
                   (now() AT TIME ZONE 'America/Los_Angeles')::date, 'test', 'test fixture')
           RETURNING id`, [eligibleId, type]);
        written.push(row!.id);
      }
      const after = (await currentBenches(ours))[0]!
        .providers.find((p) => p.providerId === eligibleId)!;
      expect(after.available).toBe(true);
    } finally {
      for (const id of written) {
        await db.query(`UPDATE credentials SET deleted_at = now() WHERE id = $1`, [id]);
      }
      await db.query(`UPDATE providers SET transports = false WHERE id = $1`, [eligibleId]);
    }
  });

  it('excludes a provider the registry has stopped referring', async () => {
    /*
     * `do_not_refer` is the forward-only stop in I4: the registry cannot end a
     * relationship, but it can decline to make new referrals, and the household must
     * not be offered somebody the registry would not send.
     *
     * WHICH LAYER THIS TEST IS WATCHING. The view's `appears_available` already includes
     * `p.status = 'active'`, so this passes whether or not `availability()` is handed
     * the real status — a provider cannot be `do_not_refer` and `appears_available` at
     * the same time, so nothing written here can separate the two. Sabotaging the status
     * literal leaves this green, correctly. It is the view that does the work, which is
     * the reverse of what the comment in lib/portal.ts used to say.
     */
    await db.query(`UPDATE providers SET status = 'do_not_refer' WHERE id = $1`,
      [eligibleId]);
    try {
      const after = (await currentBenches(ours))[0]!
        .providers.find((p) => p.providerId === eligibleId)!;
      expect(after.available).toBe(false);
    } finally {
      await db.query(`UPDATE providers SET status = 'active' WHERE id = $1`, [eligibleId]);
    }
  });

  it('carries no credential reason anywhere in what the page receives', async () => {
    const bench = (await currentBenches(ours))[0]!;
    const serialised = JSON.stringify(bench).toLowerCase();
    for (const leak of ['expired', 'lapsed', 'missing', 'tb clearance', 'live scan', 'not eligible']) {
      expect(serialised, `the bench leaks "${leak}"`).not.toContain(leak);
    }
    const detail = await benchProvider(ours, lapsedId);
    const detailJson = JSON.stringify(detail).toLowerCase();
    for (const leak of ['expired', 'lapsed', 'missing', 'not eligible']) {
      expect(detailJson, `the profile leaks "${leak}"`).not.toContain(leak);
    }
  });

  it('catches a credential that lapses after publication, which the view alone would not', async () => {
    // The view covers an EXPIRED credential. A MISSING required one needs the per-type
    // matrix, so only the eligibility() call at render catches this.
    await db.query(
      `UPDATE credentials SET deleted_at = now()
        WHERE provider_id = $1 AND type = 'cpr_bls'`, [eligibleId]);
    const bench = (await currentBenches(ours))[0]!;
    expect(bench.providers.find((p) => p.providerId === eligibleId)!.available).toBe(false);
    await db.query(
      `UPDATE credentials SET deleted_at = NULL
        WHERE provider_id = $1 AND type = 'cpr_bls'`, [eligibleId]);
  });
});

describe('what a household may be shown about a provider', () => {
  it('never includes the background screening — counsel question 13 is open', async () => {
    const detail = await benchProvider(ours, eligibleId);
    expect(detail!.verified.some((v) => /background|live scan/i.test(v.label))).toBe(false);
  });

  it('never includes a licence number', async () => {
    const detail = await benchProvider(ours, eligibleId);
    const [row] = await db.query<{ license_number: string | null }>(
      `SELECT license_number FROM providers WHERE id = $1`, [eligibleId]);
    if (row?.license_number) {
      expect(JSON.stringify(detail)).not.toContain(row.license_number);
    }
  });

  it('says what was verified and when, which is the part that is useful', async () => {
    const detail = await benchProvider(ours, eligibleId);
    expect(detail!.verified.length).toBeGreaterThan(0);
    for (const v of detail!.verified) {
      expect(v.verifiedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('withholds a photo that has no recorded consent', async () => {
    await db.query(
      `UPDATE providers SET photo_consent_on = NULL, photo_url = NULL WHERE id = $1`,
      [eligibleId]);
    const detail = await benchProvider(ours, eligibleId);
    expect(detail!.photoUrl).toBeNull();
  });

  it('offers no rating, review or score of any kind', async () => {
    const detail = await benchProvider(ours, eligibleId);
    const keys = Object.keys(detail!).join(' ').toLowerCase();
    for (const banned of ['rating', 'review', 'score', 'rank', 'star', 'badge']) {
      expect(keys, `the profile exposes "${banned}"`).not.toContain(banned);
    }
  });
});

/**
 * Everything a signed-in portal screen reads goes through `asPortalUser`.
 *
 * That function does two things nothing else does: it drops to the non-owning `ccn_app`
 * role, and it sets `request.jwt.claims` from the session. Without the first, Postgres
 * exempts the owner and the § 4 matrix is present and inert; without the second, the
 * policies key off nothing. A query that reaches `getDb()` directly gets neither, and
 * nothing about it looks wrong — it returns rows, and in the owner case it returns rows
 * it should not.
 *
 * So the rule is: `getDb()` is for infrastructure, and the list below is all of it, with
 * the reason each one is on it. A new file calling it fails here rather than quietly
 * reading past the policies.
 */
describe('the portal reads through its own role, not the owner\'s', () => {
  const ALLOWED: Record<string, string> = {
    'lib/portalDb.ts': 'it IS the wrapper, and the one documented elevation beside it',
    'lib/session.ts': 'identity lookup across tables no single role can see; returns no data',
    'lib/availability.ts': 'the health probe, which asks whether a database answers at all',
    'lib/rateLimit.ts': 'infrastructure counter keyed on an address, holding nobody’s record',
    'lib/rates.ts': 'the published fee schedule — public by § 1812.527, no claim to key on',
    'lib/events.ts': 'the funnel write — one INSERT as ccn_app into a table the role '
      + 'cannot SELECT, holding a route, a timestamp and a random per-visit value '
      + 'that is joined to nothing',
    'lib/intake.ts': 'the public intake writes, made by people with no session \u2014 a '
      + 'signed-in partner\u2019s referral goes through asPortalUser in the same file',
    'lib/notify.ts': 'writes operator notifications; reads nothing about anyone',
    'app/login/page.tsx': 'issues an invite for an address that has no session yet',
    'app/invite/[token]/route.ts': 'accepts one, which is how a session begins',
  };

  function filesCallingGetDb(): string[] {
    const found: string[] = [];
    for (const file of walk(path.join(ROOT, 'lib')).concat(walk(path.join(ROOT, 'app')))) {
      if (!/\.tsx?$/.test(file)) continue;
      if (readFileSync(file, 'utf8').includes('await getDb()')) found.push(rel(file));
    }
    return found.sort();
  }

  it('finds the callers', () => {
    expect(filesCallingGetDb().length).toBeGreaterThan(5);
  });

  it('nothing outside the infrastructure list reaches the database directly', () => {
    const unexpected = filesCallingGetDb().filter((f) => !(f in ALLOWED));
    expect(
      unexpected,
      `${unexpected.join(', ')} calls getDb() directly. Portal data goes through `
      + 'asPortalUser, which drops to ccn_app and sets the claims. If this file really '
      + 'is infrastructure, add it to ALLOWED with the reason.',
    ).toEqual([]);
  });

  it('the list has no dead entries, so it cannot quietly grow stale', () => {
    const actual = new Set(filesCallingGetDb());
    const dead = Object.keys(ALLOWED).filter((f) => !actual.has(f));
    expect(dead, `${dead.join(', ')} no longer calls getDb()`).toEqual([]);
  });
});

/**
 * § 1812.533(b)(1) — the profile made a currency claim about a dead credential.
 *
 * `benchProvider` read `type, verified_on` from `credentials` with no expiry filter, and
 * the profile page renders each row as "Registered nurse licence — confirmed {date}"
 * followed by "re-checked as it comes up for renewal". For a lapsed licence that is an
 * affirmative statement that a dead credential is current, on the page a household reads
 * before deciding who comes into the house. § 1812.533(b)(1) prohibits publishing false
 * or misleading information.
 *
 * The page still renders for an ineligible provider, which is right: a household that
 * was shown somebody is owed an explanation of where they went rather than a 404.
 */
describe('what the profile says it has verified', () => {
  it('lists a credential that is still in date', async () => {
    const p = await benchProvider(ours, eligibleId);
    expect(p, 'the fixture provider is not on this bench').toBeTruthy();
    expect(p!.verified.length, 'nothing verified at all, so the next test proves nothing')
      .toBeGreaterThan(0);
    for (const v of p!.verified) {
      expect(v.verifiedOn, `${v.label} has no confirmation date`).toBeTruthy();
    }
  });

  it('omits one that has lapsed, rather than relabelling it', async () => {
    /*
     * Built on this fixture's own provider so the assertion is a delta rather than a
     * count: expire one required credential, and exactly that label leaves the list.
     *
     * Omitted and not relabelled. "Expired" would hand the household the reason, and
     * the reason is withheld by the same rule the bench and the schedule follow.
     */
    const before = (await benchProvider(ours, eligibleId))!.verified.map((v) => v.label);
    const [cred] = await db.query<{ id: string; type: string }>(
      `SELECT id, type::text AS type FROM credentials
        WHERE provider_id = $1 AND deleted_at IS NULL
          AND type = ANY(required_credentials(
            (SELECT type FROM providers WHERE id = $1),
            (SELECT transports FROM providers WHERE id = $1)))
        ORDER BY type LIMIT 1`, [eligibleId]);
    expect(cred, 'the provider has no required credential to expire').toBeTruthy();

    const [was] = await db.query<{ expires_on: string | null }>(
      `SELECT expires_on::text FROM credentials WHERE id = $1`, [cred!.id]);
    try {
      await db.query(
        `UPDATE credentials
            SET expires_on = (now() AT TIME ZONE 'America/Los_Angeles')::date - 1
          WHERE id = $1`, [cred!.id]);

      const after = (await benchProvider(ours, eligibleId))!.verified;
      const labels = after.map((v) => v.label);
      expect(labels.length, 'the lapsed credential is still listed')
        .toBe(before.length - 1);

      // And no word of why. The whole payload, not just the list.
      const serialised = JSON.stringify(after).toLowerCase();
      for (const leak of ['expired', 'lapsed', 'missing', 'renew', 'out of date']) {
        expect(serialised, `the profile leaks "${leak}"`).not.toContain(leak);
      }
    } finally {
      await db.query(`UPDATE credentials SET expires_on = $2::date WHERE id = $1`,
        [cred!.id, was!.expires_on]);
    }
  });

  it('keeps a non-expiring credential, which is not the same as a lapsed one', async () => {
    /*
     * `credStatus` calls a null expiry 'none', not 'expired'. Dropping such a row would
     * be the filter over-reaching in the other direction.
     *
     * `tb_clearance` and not `live_scan`: SHOWN_TO_HOUSEHOLD deliberately excludes the
     * Live Scan, because counsel question 13 and FCRA are open on whether a background
     * check result may be surfaced to a household at all. A test using it would have
     * been asserting the wrong list.
     */
    const [cred] = await db.query<{ id: string }>(
      `SELECT id FROM credentials
        WHERE provider_id = $1 AND deleted_at IS NULL AND type = 'tb_clearance'`,
      [eligibleId]);
    const [was] = await db.query<{ expires_on: string | null }>(
      `SELECT expires_on::text FROM credentials WHERE id = $1`, [cred!.id]);
    try {
      await db.query(`UPDATE credentials SET expires_on = NULL WHERE id = $1`, [cred!.id]);
      const labels = (await benchProvider(ours, eligibleId))!.verified.map((v) => v.label);
      expect(labels, 'a credential with no renewal date was dropped as if lapsed')
        .toContain('Tuberculosis clearance');
    } finally {
      await db.query(`UPDATE credentials SET expires_on = $2::date WHERE id = $1`,
        [cred!.id, was!.expires_on]);
    }
  });
});
