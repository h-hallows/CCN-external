/**
 * Spec § 11, intake block, plus the § 3.3 rule the whole public surface rests on: it
 * may record that somebody got in touch, and nothing else.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbHandle } from '@h-hallows/core/db';
import { seededDb } from '@h-hallows/core/testing';
import {
  InquirySchema, PartnerReferralSchema, ProviderApplicationSchema,
} from '@/lib/schemas/intake';
import { POST as inquiryRoute } from '@/app/api/inquiry/route';
import { POST as applyRoute } from '@/app/api/apply/route';
import { POST as referRoute } from '@/app/api/refer/route';

let db: DbHandle;

const VALID_INQUIRY = {
  name: 'Dov Rosenthal',
  phone: '(626) 555-0000',
  relationship: 'child',
  careType: 'companion',
  area: 'bel_air',
  urgency: 'discharge',
  paymentMethod: 'private',
  message: 'Mum is discharged tomorrow and nobody is local.',
  sourcePath: '/areas/bel-air',
} as const;

const VALID_APPLICATION = {
  fullName: 'A Applicant',
  phone: '(310) 555-0100',
  email: 'a@example.com',
  type: 'CNA',
  areas: ['beverly_hills'],
  languages: ['English'],
  specialties: [],
} as const;

const VALID_REFERRAL = {
  partnerName: 'Dolores Hwang',
  partnerOrg: 'Huntington Hospital',
  partnerRole: 'discharge_planner',
  partnerPhone: '(626) 555-0100',
  partnerEmail: 'd.hwang@example.org',
  // T59. Required, so a fixture without it is a 400 rather than the 202 this asserts.
  continuity: 'handover_at_discharge',
  patientInitials: 'JM',
  careType: 'post_surgical',
  area: 'beverly_hills',
  urgency: 'discharge',
  contactName: 'Grace Mwangi',
  contactPhone: '(626) 555-0199',
  consentNote: true,
} as const;

/** A request from a distinct caller, so the rate limiter does not bleed between tests. */
function post(body: unknown, ip: string): Request {
  return new Request('http://localhost/api/x', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify(body),
  });
}

async function count(table: string): Promise<number> {
  const [row] = await db.query<{ n: string }>(`SELECT count(*)::text AS n FROM ${table}`);
  return Number(row!.n);
}

beforeAll(async () => { db = await seededDb(); });
beforeEach(async () => { await db.query(`DELETE FROM rate_limit_hits`); });

describe('§ 11 — the schemas are strict', () => {
  it('InquirySchema rejects an unknown key', () => {
    const r = InquirySchema.safeParse({ ...VALID_INQUIRY, isAdmin: true });
    expect(r.success).toBe(false);
  });

  it('InquirySchema accepts a valid submission', () => {
    expect(InquirySchema.safeParse(VALID_INQUIRY).success).toBe(true);
  });

  it('InquirySchema requires a phone we can actually call', () => {
    expect(InquirySchema.safeParse({ ...VALID_INQUIRY, phone: 'call me' }).success).toBe(false);
    expect(InquirySchema.safeParse({ ...VALID_INQUIRY, phone: '' }).success).toBe(false);
  });

  it('ProviderApplicationSchema requires a licence number for RN and LVN', () => {
    for (const type of ['RN', 'LVN'] as const) {
      const r = ProviderApplicationSchema.safeParse({ ...VALID_APPLICATION, type });
      expect(r.success, `${type} should require a licence`).toBe(false);
      if (!r.success) {
        expect(r.error.issues[0]!.path).toEqual(['licenseNumber']);
      }
      expect(ProviderApplicationSchema.safeParse({
        ...VALID_APPLICATION, type, licenseNumber: 'RN-842113',
      }).success).toBe(true);
    }
  });

  it('ProviderApplicationSchema does not require one for an HCA', () => {
    expect(ProviderApplicationSchema.safeParse({ ...VALID_APPLICATION, type: 'HCA' }).success)
      .toBe(true);
  });

  it('PartnerReferralSchema requires the consent confirmation', () => {
    expect(PartnerReferralSchema.safeParse({ ...VALID_REFERRAL, consentNote: false }).success)
      .toBe(false);
    const { consentNote, ...without } = VALID_REFERRAL;
    void consentNote;
    expect(PartnerReferralSchema.safeParse(without).success).toBe(false);
  });

  it('PartnerReferralSchema takes initials, not a name — eight characters at most', () => {
    expect(PartnerReferralSchema.safeParse({
      ...VALID_REFERRAL, patientInitials: 'Joseph Mwangi',
    }).success).toBe(false);
  });
});

describe('§ 11 — the honeypot is silent', () => {
  it('a filled honeypot returns 202 and writes nothing', async () => {
    const before = await count('inquiries');
    const res = await inquiryRoute(
      post({ ...VALID_INQUIRY, honeypot: 'bot' }, '10.0.0.1') as never);
    /*
     * 202 EXACTLY, AND THIS USED TO ACCEPT EITHER.
     *
     * It read `expect([202, 400]).toContain(res.status)` with a comment calling the two
     * "the same outcome by a different route", on the grounds that nothing is written
     * either way. Nothing written was true. The rest was not: the schema makes
     * `honeypot` a `z.literal('')`, so a filled one was refused at parse time and the
     * 400 body came back naming the field —
     * `"honeypot":["Invalid literal value, expected \"\""]` — telling the one caller
     * the trap exists to catch exactly where it is. `silentlyDropped()` was unreachable
     * from every route in the application, and this assertion was green for both the
     * working case and the broken one.
     */
    expect(res.status).toBe(202);
    expect(await count('inquiries')).toBe(before);
  });

  it('an empty honeypot is a normal submission', async () => {
    const before = await count('inquiries');
    const res = await inquiryRoute(post({ ...VALID_INQUIRY, honeypot: '' }, '10.0.0.2') as never);
    expect(res.status).toBe(202);
    expect(await count('inquiries')).toBe(before + 1);
  });
});

describe('§ 11 — the rate limit holds', () => {
  it('refuses the sixth submission in ten minutes', async () => {
    const ip = '10.0.0.3';
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await inquiryRoute(post(VALID_INQUIRY, ip) as never);
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 202)).toBe(true);
    expect(statuses[5]).toBe(429);
  });

  it('counts each caller separately', async () => {
    const res = await inquiryRoute(post(VALID_INQUIRY, '10.0.0.4') as never);
    expect(res.status).toBe(202);
  });

  it('never stores a raw address beside a care enquiry', async () => {
    await inquiryRoute(post(VALID_INQUIRY, '203.0.113.9') as never);
    const rows = await db.query<{ key_hash: string }>(`SELECT key_hash FROM rate_limit_hits`);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.key_hash).not.toContain('203.0.113.9');
      expect(r.key_hash).toMatch(/^[0-9a-f]{64}$/);
    }
  });
});

describe('§ 3.3 — a public submission creates no live record', () => {
  it('records an enquiry and touches nothing else', async () => {
    const before = {
      households: await count('households'),
      cases: await count('cases'),
      providers: await count('providers'),
      referrals: await count('referrals'),
      timeline: await count('timeline_entries'),
      disclosures: await count('disclosures'),
    };

    const res = await inquiryRoute(post(VALID_INQUIRY, '10.0.1.1') as never);
    expect(res.status).toBe(202);
    const payload = await res.json() as { ok: boolean; message: string; reference: string };
    expect(payload.ok).toBe(true);
    expect(payload.message).toMatch(/within the hour/);
    expect(payload.reference).toHaveLength(8);

    expect(await count('households')).toBe(before.households);
    expect(await count('cases')).toBe(before.cases);
    expect(await count('providers')).toBe(before.providers);
    expect(await count('referrals')).toBe(before.referrals);
    expect(await count('timeline_entries')).toBe(before.timeline);
    expect(await count('disclosures')).toBe(before.disclosures);
  });

  it('leaves it unattached and unhandled, for the operator to convert', async () => {
    const [row] = await db.query<{ household_id: string | null; handled_at: string | null }>(
      `SELECT household_id, handled_at FROM inquiries ORDER BY received_at DESC LIMIT 1`);
    expect(row!.household_id).toBeNull();
    expect(row!.handled_at).toBeNull();
  });

  it('records an application without creating a provider', async () => {
    const providers = await count('providers');
    const res = await applyRoute(post(VALID_APPLICATION, '10.0.1.2') as never);
    expect(res.status).toBe(202);
    expect(await count('provider_applications')).toBeGreaterThan(0);
    expect(await count('providers')).toBe(providers);
  });

  it('takes a partner referral with no account, keeping the patient to initials', async () => {
    const res = await referRoute(post(VALID_REFERRAL, '10.0.1.3') as never);
    expect(res.status).toBe(202);

    const [row] = await db.query<{ name: string; referrer: Record<string, unknown> }>(
      `SELECT name, referrer FROM inquiries ORDER BY received_at DESC LIMIT 1`);
    // The person we call is the family contact, not the partner.
    expect(row!.name).toBe('Grace Mwangi');
    expect(row!.referrer.patientInitials).toBe('JM');
    expect(row!.referrer.consentConfirmed).toBe(true);
    expect(JSON.stringify(row!.referrer)).not.toContain('Joseph');
  });

  it('queues an operator notification that gives nothing away', async () => {
    const rows = await db.query<{ subject: string; body: string; payload: Record<string, unknown> }>(
      `SELECT subject, body, payload FROM operator_notifications ORDER BY created_at DESC`);
    expect(rows.length).toBeGreaterThan(0);
    for (const n of rows) {
      const message = `${n.subject} ${n.body}`;
      // Spec § 7: the message says something arrived; the console says what.
      for (const leak of ['Rosenthal', 'Mwangi', 'Bel Air', '555', 'discharged']) {
        expect(message, `notification leaks "${leak}"`).not.toContain(leak);
      }
    }
  });
});

describe('§ 10 — no code path from the front door reaches the compliance record', () => {
  /*
   * `referrals`, `disclosures` and `audit_log` are absolute: nothing in this
   * application may write to them, in any circumstances. A referral is a statutory
   * event that only the console's disclosure transaction may create.
   *
   * `timeline_entries` is not on that list any more, and the reason is written out in
   * the second test below rather than left as an omission. W9 gave providers one
   * permitted write to it, which architecture spec § 6.4 requires and migration 0003's
   * `timeline_provider_insert` policy was added to allow.
   */
  const FORBIDDEN_TABLES = ['referrals', 'disclosures', 'audit_log'];

  /** The one module allowed to add to a case timeline, and the only shape it may add. */
  const TIMELINE_WRITER = 'lib/opportunities.ts';

  function sourceFiles(dir: string, acc: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name === '.next' || name.startsWith('.')) continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) sourceFiles(full, acc);
      else if (/\.(ts|tsx)$/.test(name) && !full.includes('/tests/')) acc.push(full);
    }
    return acc;
  }

  it('writes to none of them, anywhere in the app', () => {
    const root = new URL('..', import.meta.url).pathname;
    const offenders: string[] = [];
    for (const file of sourceFiles(join(root, 'app')).concat(sourceFiles(join(root, 'lib')))) {
      const code = readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      for (const table of FORBIDDEN_TABLES) {
        if (new RegExp(`(INSERT INTO|UPDATE|DELETE FROM)\\s+${table}\\b`, 'i').test(code)) {
          offenders.push(`${file.replace(root, '')} writes to ${table}`);
        }
      }
    }
    expect(offenders, offenders.join('\n')).toEqual([]);
  });

  it('adds to a case timeline from exactly one module, and only ever a note', () => {
    /*
     * Architecture spec § 6.4: a provider's answer to an opportunity is "a timeline
     * entry on the case, author = provider" — deliberately a note rather than a column,
     * so that declining sets no flag anything could later count. That needs one write
     * to `timeline_entries`, and migration 0003's `timeline_provider_insert` policy
     * exists to permit exactly it: type 'note', the provider's own provider_id, a case
     * they were referred to.
     *
     * So the gate narrows from "never" to "here, and in this shape". The database
     * refuses anything else regardless; this catches a second writer appearing in the
     * app before anyone has to find out whether the policy covers it.
     */
    const root = new URL('..', import.meta.url).pathname;
    const writes = /(INSERT INTO|UPDATE|DELETE FROM)\s+timeline_entries\b/i;
    const writers: string[] = [];

    for (const file of sourceFiles(join(root, 'app')).concat(sourceFiles(join(root, 'lib')))) {
      const code = readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      if (writes.test(code)) writers.push(file.replace(root, ''));
    }

    expect(writers).toEqual([TIMELINE_WRITER]);

    const writer = readFileSync(join(root, TIMELINE_WRITER), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    // Insert only — never an update or a delete, because a timeline that can be
    // rewritten is not a timeline.
    expect(/UPDATE\s+timeline_entries\b/i.test(writer)).toBe(false);
    expect(/DELETE FROM\s+timeline_entries\b/i.test(writer)).toBe(false);
    // And the only type it writes is 'note'.
    expect(writer).toContain("'note'");
    for (const type of ['disclosure', 'referral', 'written_disclosure', 'status_change']) {
      expect(writer, `it writes a '${type}' entry`).not.toContain(`'${type}'`);
    }
  });
});

/**
 * The three public writes drop the role, and a source rule is the only way to say so.
 *
 * They used the raw `getDb()` handle, so the one path an unauthenticated stranger
 * reaches ran as the table owner — and core 0032 gave it a policy to run under instead.
 *
 * WHY THIS IS A SOURCE TEST AND NOT A BEHAVIOURAL ONE. The role the application connects
 * as bypasses row-level security outright (core INVARIANTS.md I16), so an insert made on
 * the owner's handle and an insert made under `withRole(..., 'ccn_app', …)` both succeed
 * today, and no assertion about rows can tell them apart. The difference only becomes
 * visible the day the application is given a role the policies constrain — which is
 * exactly when a regression here would stop being invisible and start being an outage on
 * the enquiry form. So the shape is pinned now, while it costs nothing.
 */
describe('the public write paths run as ccn_app', () => {
  const source = readFileSync(join(process.cwd(), 'lib/intake.ts'), 'utf8')
    // Comments first. The explanation above `recordInquiry` names `getDb()` as the thing
    // it stopped using, and a scan over raw source reads that as the violation. Seventh
    // time this trap has been hit in this project.
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

  it('inserts only inside a withRole or asPortalUser callback', () => {
    /*
     * Every INSERT in the file, and what encloses it. A bare `handle.query(\`INSERT`
     * would be the regression, and it is the shape the file had before T09.
     */
    const inserts = [...source.matchAll(/INSERT\s+INTO\s+(\w+)/gi)].map((m) => m[1]!);
    expect(inserts.length, 'no inserts found; this test is scanning the wrong file')
      .toBeGreaterThan(0);
    for (const table of inserts) {
      expect(['inquiries', 'provider_applications'],
        `lib/intake.ts writes to ${table}, which is not a front-door table`)
        .toContain(table);
    }

    const bare = [...source.matchAll(/(?:await\s+)?(?:handle|db)\.query\s*\(\s*`\s*INSERT/gi)];
    expect(
      bare.map((m) => m[0]),
      'an insert on the raw handle: the public write paths must drop to ccn_app through '
      + 'withRole, or write as the signed-in partner through asPortalUser',
    ).toEqual([]);
  });

  it('names ccn_app explicitly, and never the operator', () => {
    const roles = [...source.matchAll(/withRole\(\s*\w+\s*,\s*'([a-z_]+)'/g)].map((m) => m[1]!);
    expect(roles.length, 'no withRole calls found in lib/intake.ts').toBeGreaterThan(0);
    for (const role of roles) {
      expect(role, 'a public write path asserting the operator role').toBe('ccn_app');
    }
    // And no claim. A front-door caller is somebody signed in to nothing; core 0032's
    // policies are keyed on `current_role_name() IS NULL`, so a claim would refuse them.
    const claims = [...source.matchAll(/withRole\(\s*\w+\s*,\s*'ccn_app'\s*,\s*([^,]+),/g)]
      .map((m) => m[1]!.trim());
    for (const claim of claims) {
      expect(claim, 'a front-door write asserting a claim; 0032 requires none').toBe('null');
    }
  });

  it('generates its reference ids rather than asking for them back', () => {
    /*
     * 0032 gives the front door insert and no select, so `INSERT ... RETURNING` is
     * refused — and refused as "new row violates row-level security policy", which
     * points at the WITH CHECK and is the wrong place to look. That trap has been hit
     * twice here already, which is why it is a test and not a comment.
     */
    expect(source).not.toMatch(/RETURNING/i);
    expect(source).toMatch(/randomUUID\(\)/);
  });
});

/**
 * The failure direction is a decision per call site, not a property of the module.
 *
 * The limiter's own argument ends by saying that a path whose unauthenticated write has
 * a cost beyond an operator's attention "should get its own limiter rather than this
 * one's failure direction being reversed underneath the enquiry form". `/api/event`
 * (T70) is that path, so the direction became an option rather than a constant — and
 * these two assert both halves, because an option with one tested branch is a constant
 * with extra steps.
 */
describe('the limiter fails in the direction its caller asked for', () => {
  /*
   * The database is made unreachable by replacing `getDb` rather than by pointing
   * `DATABASE_URL` somewhere dead, which was the first attempt and silently proved
   * nothing: the suite's handle is already open by the time this runs, so the limiter
   * queried the live fixture, succeeded, and returned the answer that happens to match
   * "allowed through". A test for a catch block has to reach the catch block.
   */
  function limiterWithNoDatabase() {
    vi.resetModules();
    vi.doMock('@h-hallows/core/db', () => ({
      getDb: async () => { throw new Error('ECONNREFUSED'); },
    }));
    return import('@/lib/rateLimit');
  }

  const caller = () => new Request('http://localhost:3003/api/x', {
    method: 'POST',
    headers: { 'x-forwarded-for': '198.51.100.7' },
  });

  afterEach(() => {
    vi.doUnmock('@h-hallows/core/db');
    vi.resetModules();
  });

  it('lets an enquiry through when it cannot check, which is the default', async () => {
    const { rateLimit } = await limiterWithNoDatabase();
    await expect(rateLimit(caller(), { key: 'inquiry', max: 5, windowSec: 600 }))
      .resolves.toBe(false);
  });

  it('refuses a measurement when it cannot check', async () => {
    const { rateLimit } = await limiterWithNoDatabase();
    await expect(rateLimit(caller(), {
      key: 'event', max: 60, windowSec: 60, onUnavailable: 'deny',
    })).resolves.toBe(true);
  });
});
