/**
 * T59 — what a referring professional can reach, stated as a rule over the whole schema.
 *
 * THE VERIFY LINE FOR T59 IS "RLS CONFIRMS A PARTNER ROLE CANNOT READ HOUSEHOLD CLINICAL
 * FIELDS", and the tempting way to answer it is a list: select from `cases`, from
 * `households`, assert empty, done. That list is correct today and says nothing about
 * the table somebody adds next month — the same failure this whole project is organised
 * against. So the sweep below walks every table in the schema, reads each one as a
 * signed-in partner, and fails on any that returns a row unless it is on a declared list
 * of what a partner is entitled to.
 *
 * AND IT PROVES ITSELF NON-VACUOUS. A table that is empty in the seed would pass the
 * sweep while proving nothing, so each is counted as the operator first; an empty one is
 * reported rather than silently credited. The count of tables that actually carried rows
 * is asserted, so a seed that stopped populating anything cannot turn this file green.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { DbHandle } from '@h-hallows/core/db';
import { seededDb } from '@h-hallows/core/testing';
import { asPortalUser } from '@/lib/portalDb';
import { partnerReferrals } from '@/lib/partner';
import { rosterDepth } from '@/lib/partnerAvailability';
import { recordPartnerReferral } from '@/lib/intake';
import type { PortalSession } from '@/lib/session';

let db: DbHandle;
let partnerId: string;
let mine: PortalSession;

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const [row] = await db.query<T>(sql, params);
  if (!row) throw new Error(`fixture query returned no rows: ${sql}`);
  return row;
}

beforeAll(async () => {
  db = await seededDb();
  partnerId = (await one<{ id: string }>(
    `INSERT INTO referral_partners (name, org, role)
     VALUES ('T59 Care Manager', 'An ALCA practice', 'care_manager') RETURNING id`)).id;
  const user = await one<{ id: string }>(
    `INSERT INTO users (email, display_name, role)
     VALUES ('t59-surface@example.com', 'T59', 'partner') RETURNING id`);
  await db.query(
    `INSERT INTO partner_users (user_id, partner_id) VALUES ($1,$2)`, [user.id, partnerId]);
  mine = {
    userId: user.id, email: 't59-surface@example.com', displayName: 'T59',
    role: 'partner', householdId: null, providerId: null, partnerId,
  };

  /*
   * A real referral, written here rather than in the test that reads it.
   *
   * `inquiries` is empty in the seed, and the sweep below credits a table only when it
   * actually carries a row — so without this the one table on the partner surface that
   * most needs proving would be reported as vacuous and skipped. It is the positive
   * control for three different assertions, which is why it is in the fixture.
   */
  await recordPartnerReferral({
    partnerName: 'A Care Manager',
    partnerOrg: 'An ALCA practice',
    partnerRole: 'care_manager',
    partnerPhone: '(310) 555-0133',
    partnerEmail: 'cm@example.com',
    continuity: 'ongoing_engagement',
    patientInitials: 'P.Q.',
    careType: 'personal_care',
    area: 'brentwood',
    urgency: 'routine',
    contactName: 'A Daughter',
    contactPhone: '(310) 555-0134',
    consentNote: true,
  }, mine);
});

describe('a partner reaches nothing in the schema except their own four things', () => {
  /**
   * What a partner is entitled to see a row of, and why. Everything else is refused.
   *
   * `partner_users` is their own membership; `users` is their own account row. Both are
   * about them. The referral and roster projections are FUNCTIONS rather than tables —
   * `partner_referrals()` and `partner_availability()` — which is the whole posture of
   * migration 0012: a row policy on `inquiries` would hand over `household_id`, and the
   * presence of a value there is itself the fact the consent gate protects.
   */
  const PERMITTED = new Set(['partner_users', 'users']);

  it('reads no table carrying a household, a case or a provider', async () => {
    const tables = await db.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'
        ORDER BY table_name`);
    expect(tables.length, 'no tables found, so this sweep asserts nothing')
      .toBeGreaterThan(20);

    const leaked: string[] = [];
    const vacuous: string[] = [];
    let proven = 0;

    for (const { table_name: table } of tables) {
      if (PERMITTED.has(table)) continue;
      const { n } = await one<{ n: string }>(
        `SELECT count(*)::text AS n FROM "${table}"`);
      if (Number(n) === 0) { vacuous.push(table); continue; }
      proven += 1;

      const rows = await asPortalUser(mine, (tx) =>
        tx.query(`SELECT * FROM "${table}" LIMIT 1`).catch(() => []));
      if (rows.length > 0) leaked.push(table);
    }

    expect(leaked, 'a partner read a table they are not entitled to').toEqual([]);
    /*
     * The seed does not fill everything, and an empty table proves nothing either way.
     * Named rather than hidden, and the number that DID carry rows is asserted so this
     * sweep cannot go quiet.
     */
    expect(proven, `only ${proven} tables had rows; empty: ${vacuous.join(', ')}`)
      .toBeGreaterThan(10);
  });

  it('and the clinical ones specifically, which is what T59 asks', async () => {
    /*
     * Named as well as swept, because these are the ones the verify line is about and a
     * sweep that skipped an empty table would not say so. `cases.care` is the care type,
     * `inquiries.message` is what a family typed about their parent, `referral_feedback`
     * is what the household said afterwards.
     */
    for (const [table, column] of [
      ['cases', 'care'], ['households', 'name'], ['inquiries', 'message'],
      ['referrals', 'id'], ['disclosures', 'id'], ['timeline_entries', 'note'],
      ['credentials', 'identifier'], ['providers', 'rate_hourly'],
    ] as const) {
      const { n } = await one<{ n: string }>(
        `SELECT count(*)::text AS n FROM "${table}"`);
      expect(Number(n), `${table} is empty, so reading it proves nothing`).toBeGreaterThan(0);
      const rows = await asPortalUser(mine, (tx) =>
        tx.query(`SELECT "${column}" FROM "${table}" LIMIT 1`).catch(() => []));
      expect(rows, `a partner read ${table}.${column}`).toEqual([]);
    }
  });

  it('but is served their own referrals, so the refusals above are not refusing everybody', async () => {
    const rows = await partnerReferrals(mine);
    expect(rows.some((r) => r.patientInitials === 'P.Q.')).toBe(true);
  });
});

describe('what they said about their own involvement', () => {
  it('is stored under the key the database constrains', async () => {
    const row = await one<{ continuity: string | null }>(
      `SELECT referrer ->> 'continuity' AS continuity FROM inquiries
        WHERE referrer ->> 'patientInitials' = 'P.Q.'
        ORDER BY received_at DESC LIMIT 1`);
    expect(row.continuity).toBe('ongoing_engagement');
  });

  it('is refused by the database when it is not one of the five', async () => {
    // The vocabulary is core's and the CHECK is migration 0059's. Asserted here as well
    // because this repository is where a sixth option would be invented.
    await expect(db.query(
      `INSERT INTO inquiries (name, phone, area, urgency, referrer)
       VALUES ('x', '310', 'brentwood', 'routine',
               '{"continuity":"their_care_manager"}'::jsonb)`,
    )).rejects.toThrow(/continuity/);
  });

  it('does not reach the partner view, because it is a fact and not a key', async () => {
    const serialised = JSON.stringify(await partnerReferrals(mine));
    expect(serialised).not.toContain('continuity');
    expect(serialised).not.toContain('ongoing_engagement');
  });
});

describe('how much depth there is, by area and licence level', () => {
  it('counts people and names none of them', async () => {
    const areas = await rosterDepth(mine);
    expect(areas.length, 'the seed has providers in areas, so this should not be empty')
      .toBeGreaterThan(0);
    const total = areas.reduce((n, a) => n + a.total, 0);
    expect(total).toBeGreaterThan(0);

    const serialised = JSON.stringify(areas).toLowerCase();
    const names = await db.query<{ full_name: string }>(`SELECT full_name FROM providers`);
    for (const { full_name: name } of names) {
      expect(serialised, `the roster depth names ${name}`)
        .not.toContain(name.toLowerCase());
    }
  });

  it('carries no rate, and the figures are whole people', async () => {
    const areas = await rosterDepth(mine);
    const serialised = JSON.stringify(areas);
    for (const word of ['rate', 'hourly', 'price', 'cost', '$']) {
      expect(serialised.toLowerCase(), `the roster depth carries "${word}"`)
        .not.toContain(word);
    }
    for (const area of areas) {
      for (const [level, people] of Object.entries(area.byLevel)) {
        expect(Number.isInteger(people), `${area.area}/${level} is not a head count`).toBe(true);
      }
    }
  });

  it('tells a partner with no partner id nothing, without asking the database', async () => {
    const rows = await rosterDepth({ ...mine, partnerId: null });
    expect(rows).toEqual([]);
  });

  it('each area totals its own levels', async () => {
    for (const area of await rosterDepth(mine)) {
      const summed = Object.values(area.byLevel).reduce((n, v) => n + v, 0);
      expect(summed, `${area.area} total disagrees with its levels`).toBe(area.total);
    }
  });
});
