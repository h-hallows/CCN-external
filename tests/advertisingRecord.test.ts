/**
 * The § 1812.533(c) register, executed rather than grepped.
 *
 * WHAT THIS REPLACES. `tests/marketing.test.ts` asserted that
 * `scripts/record-advertisement.mjs` contained the strings `advertising_log` and
 * `exit(0)`. Both survive deleting the INSERT, and the INSERT had in fact been impossible
 * to execute since core migration 0025 renamed `published_on` to `appeared_from` and
 * added three NOT NULL columns. The script caught the error and exited 0, so the CI job
 * was green on every push to main while the register stayed empty — and LAUNCH.md
 * recorded the only blocker as a missing GitHub secret.
 *
 * So these run the real statement against a real migrated database. A statement that
 * cannot execute is a failure here.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { seededDb } from '@h-hallows/core/testing';
import { isoLA } from '@h-hallows/core/domain';
import { contentHash, recordAdvertisement } from '@/lib/advertisingRecord.mjs';

let db: Awaited<ReturnType<typeof seededDb>>;
const today = isoLA(new Date());

beforeAll(async () => {
  db = await seededDb();
  /*
   * NOTHING IS DELETED FIRST, and the attempt is how I learned why: `advertising_log`
   * carries `trg_advertising_log_append_only`, so a DELETE raises — the register is a
   * permanent record and that is the point of it. The seed also leaves an open website
   * entry, which `advertising_log_one_open_per_publication` would have collided with.
   *
   * So each test owns its own publication name. That is closer to the real thing anyway:
   * the register accumulates, and a new entry has to be correct in a table that already
   * has rows in it.
   */
});

const facts = (over: Record<string, unknown> = {}) => ({
  medium: 'website',
  publication: 'website-under-test',
  reference: 'abc1234',
  snapshotUrl: 'https://example.test',
  recordedBy: 'test',
  carriedName: 'Example Nurses Registry LLC',
  carriedContact: '(310) 555-0101',
  today,
  ...over,
});

describe('a deploy is recorded as an advertisement', () => {
  it('writes a row the register accepts, which the old statement could not', async () => {
    const out = await recordAdvertisement(db.query, facts());
    expect(out.kind, out.kind === 'refused' ? out.why : '').toBe('recorded');

    const [row] = await db.query<{
      medium: string; publication: string; appeared_from: string; appeared_to: string | null;
      reference: string; carried_name: string; carried_contact: string;
      content_hash: string; recorded_by: string;
    }>(`SELECT medium, publication, appeared_from, appeared_to, reference, carried_name,
               carried_contact, content_hash, recorded_by
          FROM advertising_log WHERE publication = 'website-under-test'
         ORDER BY created_at DESC, id LIMIT 1`);

    expect(row!.medium).toBe('website');
    expect(row!.publication).toBe('website-under-test');
    expect(new Date(row!.appeared_from).toISOString().slice(0, 10),
      'California\'s date, not the server\'s').toBe(today);
    // A website advertises on every day it is up, so its entry stays open.
    expect(row!.appeared_to, 'a continuous medium is still appearing').toBeNull();
    expect(row!.reference).toBe('abc1234');
    expect(row!.carried_name).toBe('Example Nurses Registry LLC');
    expect(row!.carried_contact).toBe('(310) 555-0101');
    expect(row!.content_hash).toBe(contentHash(
      'Example Nurses Registry LLC', '(310) 555-0101'));
  });

  it('records nothing the second time, instead of a second advertisement', async () => {
    /*
     * The unique index allows one open entry per (medium, publication), so a row per
     * deploy would have conflicted from the second deploy onward — and would have claimed
     * a hundred advertisements where there is one that has been running since launch.
     */
    const before = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM advertising_log`);
    const out = await recordAdvertisement(db.query, facts({ reference: 'def5678' }));
    expect(out.kind).toBe('unchanged');
    const after = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM advertising_log`);
    expect(after[0]!.n).toBe(before[0]!.n);
  });

  it('closes the old entry and opens a new one when the contact line changes', async () => {
    // § 1812.533(b)(2) is what the advertisement CARRIED, so a changed telephone number
    // is a new advertisement and the old run ended.
    const out = await recordAdvertisement(db.query, facts({
      carriedContact: '(310) 555-0202',
    }));
    expect(out.kind).toBe('recorded');
    if (out.kind !== 'recorded') return;
    expect(out.closed, 'the previous run must be closed, or the register double-counts '
      + 'the days they overlap').not.toBeNull();

    const rows = await db.query<{ appeared_to: string | null; carried_contact: string }>(
      `SELECT appeared_to, carried_contact FROM advertising_log
        WHERE publication = 'website-under-test'
        ORDER BY appeared_from, created_at`);
    const open = rows.filter((r) => r.appeared_to === null);
    expect(open, 'exactly one open entry per publication').toHaveLength(1);
    expect(open[0]!.carried_contact).toBe('(310) 555-0202');
  });

  it('refuses, without erroring, while the name is a placeholder', async () => {
    /*
     * The state this deployment is in today. It is not a failure: the register has
     * nothing lawful to hold, which is the same reason the marketing pages are noindex.
     * The script exits 0 and says so; what it must not do is write 'PENDING_LEGAL_NAME'
     * into a statutory record, which core's `advertising_log_contact_line` CHECK would
     * refuse anyway.
     */
    const out = await recordAdvertisement(db.query, facts({
      carriedName: 'PENDING_LEGAL_NAME', publication: 'unfilled-probe',
    }));
    expect(out.kind).toBe('refused');
    if (out.kind !== 'refused') return;
    expect(out.why).toMatch(/placeholder/i);

    const [row] = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM advertising_log WHERE publication = 'unfilled-probe'`);
    expect(row!.n).toBe(0);
  });

  it('refuses a contact line of "Telephone pending", which is what the footer serves',
    async () => {
    const out = await recordAdvertisement(db.query, facts({
      carriedContact: 'Telephone pending', publication: 'pending-probe',
    }));
    expect(out.kind).toBe('refused');
  });

  it('closes a dated medium on the day it ran, because core insists the two agree',
    async () => {
    // `advertising_log_dated_media_close`: a print advertisement with an open entry would
    // claim it is still appearing in February's issue.
    const out = await recordAdvertisement(db.query, facts({
      medium: 'print', publication: 'LA Times', reference: 'issue-2026-12',
    }));
    expect(out.kind, out.kind === 'refused' ? out.why : '').toBe('recorded');
    const [row] = await db.query<{ appeared_to: string; appeared_from: string }>(
      `SELECT appeared_from, appeared_to FROM advertising_log
        WHERE publication = 'LA Times'`);
    expect(row!.appeared_to).not.toBeNull();
    expect(new Date(row!.appeared_to).toISOString())
      .toBe(new Date(row!.appeared_from).toISOString());
  });

  it('refuses a medium core does not know, rather than letting the enum do it', async () => {
    const out = await recordAdvertisement(db.query, facts({ medium: 'skywriting' }));
    expect(out.kind).toBe('refused');
  });
});
