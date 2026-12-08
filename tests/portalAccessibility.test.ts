/**
 * THE HALF OF THE APPLICATION NO ACCESSIBILITY RULE HAD EVER REACHED.
 *
 * `tests/accessibility.test.ts` walks twelve public routes and asks thirty-five
 * questions of them. The other half of this application is eighteen screens behind a
 * session — the household's portal, the provider's, the partner's — and not one of
 * those questions had ever been asked of any of them. The file that opens with an
 * argument about mechanisms that are present, correct, green and never reached was
 * reaching only the pages somebody actually looks at.
 *
 * It is the wrong half to have covered. A marketing page is read once by somebody
 * deciding whether to call. The portals are where a family with a parent in hospital
 * reads a short list at eleven at night, and where a nurse who is working sets her
 * availability from a phone — the readers most likely to be using a screen reader, a
 * magnifier, or a keyboard because one hand is holding something else.
 *
 * `tests/portalDoors.test.ts` already asks the authorisation question of these screens
 * and asks it well: for every surface, who reaches it. This file asks the other one:
 * once they are through, can they read it.
 *
 * The rules live in `tests/a11y.ts` so there is one copy and the public walk and this
 * one cannot drift apart. What is NOT asserted here, and is in the public file, is the
 * statutory footer and the colour tokens: a portal has no footer by design, and the
 * `[data-surface='portal']` palette is checked on its own terms over there.
 */
import path from 'node:path';
import * as ReactRuntime from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { DbHandle } from '@h-hallows/core/db';
import { seededDb } from '@h-hallows/core/testing';
import {
  ariaIdProblems, headingProblems, hiddenFocusableProblems, labelProblems,
  landmarkProblems, linkProblems, realControls,
} from './a11y';
import { ROOT, walk } from './importGraph';

/* `jsx: "preserve"` in tsconfig means these .tsx modules resolve `React` as a free
 * variable; Next supplies it and a bare vitest process does not. Same single line, and
 * the same reason, as tests/accessibility.test.ts and tests/portalDoors.test.ts. */
(globalThis as { React?: unknown }).React = ReactRuntime;

// A cookie jar this file drives. Everything else — the database, the policies, the
// layouts' own refusals — is the real thing.
const jar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (k: string) => (jar.has(k) ? { name: k, value: jar.get(k) } : undefined),
    set: (k: string, v: string) => { jar.set(k, v); },
    delete: (k: string) => { jar.delete(k); },
  }),
  headers: async () => new Headers({ host: 'localhost:3003' }),
}));

type Role = 'household' | 'provider' | 'partner';

const TOKENS: Record<Role, string> = {
  household: 'a11y-household-token',
  provider: 'a11y-provider-token',
  partner: 'a11y-partner-token',
};

const GROUP: Record<Role, string> = {
  household: 'app/(client)',
  provider: 'app/(provider)',
  partner: 'app/(partner)',
};

interface Screen {
  /** What a person would see in the address bar. */
  route: string;
  /** Relative to the repository root. */
  file: string;
  role: Role;
  /** Dynamic segments, filled from the fixtures once they exist. */
  params?: () => Record<string, string>;
}

let db: DbHandle;
let ourReferralId = '';
let ourProviderId = '';

const SCREENS: Screen[] = [
  { route: '/portal', file: 'app/(client)/portal/page.tsx', role: 'household' },
  { route: '/portal/schedule', file: 'app/(client)/portal/schedule/page.tsx', role: 'household' },
  { route: '/portal/requests', file: 'app/(client)/portal/requests/page.tsx', role: 'household' },
  { route: '/portal/profile', file: 'app/(client)/portal/profile/page.tsx', role: 'household' },
  { route: '/portal/documents', file: 'app/(client)/portal/documents/page.tsx', role: 'household' },
  {
    route: '/portal/provider/[id]',
    file: 'app/(client)/portal/provider/[id]/page.tsx',
    role: 'household',
    params: () => ({ id: ourProviderId }),
  },
  {
    route: '/portal/feedback/[referralId]',
    file: 'app/(client)/portal/feedback/[referralId]/page.tsx',
    role: 'household',
    params: () => ({ referralId: ourReferralId }),
  },
  { route: '/pro', file: 'app/(provider)/pro/page.tsx', role: 'provider' },
  { route: '/pro/profile', file: 'app/(provider)/pro/profile/page.tsx', role: 'provider' },
  { route: '/pro/rate', file: 'app/(provider)/pro/rate/page.tsx', role: 'provider' },
  { route: '/pro/limits', file: 'app/(provider)/pro/limits/page.tsx', role: 'provider' },
  { route: '/pro/availability', file: 'app/(provider)/pro/availability/page.tsx', role: 'provider' },
  { route: '/pro/credentials', file: 'app/(provider)/pro/credentials/page.tsx', role: 'provider' },
  { route: '/pro/documents', file: 'app/(provider)/pro/documents/page.tsx', role: 'provider' },
  { route: '/pro/engagements', file: 'app/(provider)/pro/engagements/page.tsx', role: 'provider' },
  { route: '/pro/fee-schedule', file: 'app/(provider)/pro/fee-schedule/page.tsx', role: 'provider' },
  { route: '/pro/resume', file: 'app/(provider)/pro/resume/page.tsx', role: 'provider' },
  { route: '/partner', file: 'app/(partner)/partner/page.tsx', role: 'partner' },
  {
    route: '/partner/availability',
    file: 'app/(partner)/partner/availability/page.tsx',
    role: 'partner',
  },
  {
    route: '/partner/standing',
    file: 'app/(partner)/partner/standing/page.tsx',
    role: 'partner',
  },
];

/** Route to the html a signed-in person's browser receives for it. */
const documents = new Map<string, string>();

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const [row] = await db.query<T>(sql, params);
  if (!row) throw new Error(`fixture query returned no rows: ${sql}`);
  return row;
}

beforeAll(async () => {
  db = await seededDb();
  const { hashToken } = await import('@/lib/session');

  /*
   * A household that already HAS a referral in the seed, rather than one written here.
   * A referral needs a disclosure and a disclosure needs a timeline entry — I3,
   * enforced NOT NULL both ways — so manufacturing one would mean manufacturing the
   * statutory record the console exists to write. tests/portalDoors.test.ts makes the
   * same choice for the same reason.
   */
  /*
   * The household is one that already HAS a referral, because a referral needs a
   * disclosure and a disclosure needs a timeline entry — I3, enforced NOT NULL both
   * ways — so manufacturing one would mean manufacturing the statutory record the
   * console exists to write. tests/portalDoors.test.ts makes the same choice.
   */
  const seeded = await one<{ referral_id: string; case_id: string; household_id: string }>(
    `SELECT r.id AS referral_id, c.id AS case_id, c.household_id
       FROM referrals r
       JOIN cases c ON c.id = r.case_id
      WHERE c.status <> 'ended' AND c.deleted_at IS NULL
      ORDER BY r.referred_at, r.id
      LIMIT 1`);
  ourReferralId = seeded.referral_id;

  /*
   * A PUBLISHED SHORTLIST, WHICH THE SEED DOES NOT CREATE AND THIS SCREEN IS ABOUT.
   *
   * `/portal` is called "Your short list" and `/portal/provider/[id]` resolves its id
   * through `benchProvider`, which reads `published_shortlists`. The seed writes none —
   * so against a fresh database the household's landing screen renders its empty state
   * and the provider profile 404s outright, which is how the first version of this file
   * failed to run at all. Walking the portal's main screen in the state no household
   * ever sees would be a walk that proves very little.
   *
   * Written here rather than taken from the seed, and that is a different judgement
   * from the referral above: publishing a shortlist is an ordinary console action with
   * no statutory record attached — two plain tables, no disclosure, no timeline entry —
   * so manufacturing one teaches nobody to forge anything.
   */
  const shortlist = await one<{ id: string }>(
    `INSERT INTO published_shortlists (case_id, published_by, note)
     VALUES ($1, 'a11y fixture', 'Two people who fit what you described.')
     RETURNING id`, [seeded.case_id]);
  const bench = await db.query<{ id: string }>(
    // Eligible, because core 0030 refuses to bench anybody who is not. This read was
    // `status = 'active'` alone and happened to pick Grace Okonkwo, whose TB clearance
    // has expired — which this suite does not care about either way.
    `SELECT id FROM providers
      WHERE status = 'active' AND deleted_at IS NULL
        AND array_length(lapsed_required_credentials(id), 1) IS NULL
      ORDER BY created_at, id LIMIT 2`);
  if (bench.length < 2) throw new Error('the seed has fewer than two eligible providers');
  for (const [position, provider] of bench.entries()) {
    await db.query(
      `INSERT INTO published_shortlist_items (shortlist_id, provider_id, position)
       VALUES ($1, $2, $3)`, [shortlist.id, provider.id, position + 1]);
  }
  ourProviderId = bench[0]!.id;

  // `provider_users` is UNIQUE on provider_id — one portal account per provider — so
  // the signed-in provider must be one nothing else in the suite has claimed.
  const freeProvider = await one<{ id: string }>(
    `SELECT p.id FROM providers p
      WHERE NOT EXISTS (SELECT 1 FROM provider_users u WHERE u.provider_id = p.id)
      ORDER BY p.created_at, p.id LIMIT 1`);
  const partner = await one<{ id: string }>(
    `INSERT INTO referral_partners (name) VALUES ('A11y Test Partner') RETURNING id`);

  const mk = async (email: string, role: Role, token: string): Promise<string> => {
    const user = await one<{ id: string }>(
      `INSERT INTO users (email, display_name, role) VALUES ($1, $2, $3::user_role)
       ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role RETURNING id`,
      [email, 'A11y Reader', role]);
    await db.query(
      `INSERT INTO sessions (user_id, token_hash, expires_at)
       VALUES ($1, $2, now() + interval '1 day')
       ON CONFLICT (token_hash) DO NOTHING`, [user.id, hashToken(token)]);
    return user.id;
  };

  const household = await mk('a11y-household@example.com', 'household', TOKENS.household);
  await db.query(
    `INSERT INTO household_users (user_id, household_id) VALUES ($1, $2)
     ON CONFLICT DO NOTHING`, [household, seeded.household_id]);
  const provider = await mk('a11y-provider@example.com', 'provider', TOKENS.provider);
  await db.query(
    `INSERT INTO provider_users (user_id, provider_id) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET provider_id = EXCLUDED.provider_id`,
    [provider, freeProvider.id]);
  const partnerUser = await mk('a11y-partner@example.com', 'partner', TOKENS.partner);
  await db.query(
    `INSERT INTO partner_users (user_id, partner_id) VALUES ($1, $2)
     ON CONFLICT DO NOTHING`, [partnerUser, partner.id]);

  /*
   * `/refer` reads a session and the provider screens read cookies, both of which throw
   * outside a request in ways the pages catch and log. Silenced so a handled condition
   * does not print a stack trace in every CI run.
   */
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});

  for (const screen of SCREENS) {
    jar.clear();
    jar.set('ccn_portal', TOKENS[screen.role]);

    const { default: Layout } = await import(
      /* @vite-ignore */ path.join(ROOT, GROUP[screen.role], 'layout.tsx')
    ) as { default: (p: { children: React.ReactNode }) => Promise<React.ReactElement> };
    const { default: Page } = await import(
      /* @vite-ignore */ path.join(ROOT, screen.file)
    ) as { default: (p?: unknown) => unknown };

    let body: unknown;
    try {
      body = await Page({
        params: Promise.resolve(screen.params?.() ?? {}),
        searchParams: Promise.resolve({}),
      });
    } catch (err) {
      throw new Error(`${screen.route} (${screen.file}) threw: ${(err as { digest?: string }).digest ?? err}`);
    }
    /*
     * Through the real group layout, which is what contributes the header, the main
     * landmark, the skip link and the sign-out. Half of what is asserted below is about
     * how a page and its layout add up, exactly as on the public side.
     */
    documents.set(screen.route, renderToStaticMarkup(
      await Layout({ children: body as React.ReactNode }),
    ));
  }

  quiet.mockRestore();
});

describe('the walk reached the portals, so a pass means something', () => {
  it('rendered every screen in the list', () => {
    expect(documents.size).toBe(SCREENS.length);
    for (const [route, html] of documents) {
      expect(html.length, `${route} rendered almost nothing`).toBeGreaterThan(400);
    }
  });

  /*
   * THE LIST IS CHECKED AGAINST THE DISK, which is the only thing that stops this file
   * going the way of the one it is fixing. A screen added to a portal and not to
   * SCREENS would simply never be examined, and nothing would say so — the same shape
   * as eighteen screens no rule had ever reached.
   */
  it('and the list is every page under the three portal trees', () => {
    const onDisk = ['app/(client)', 'app/(provider)', 'app/(partner)']
      .flatMap((tree) => walk(path.join(ROOT, tree)))
      .filter((f) => /\/page\.tsx$/.test(f))
      .map((f) => f.slice(ROOT.length))
      .sort();
    expect(SCREENS.map((s) => s.file).sort()).toEqual(onDisk);
  });

  it('found controls to examine, so the labelling rules are not walking an empty set', () => {
    const controls = [...documents.values()].flatMap((html) => realControls(html));
    expect(controls.length, 'no form control anywhere in three portals').toBeGreaterThan(20);
  });
});

describe('every portal screen has one title and an outline that does not skip', () => {
  for (const { route } of SCREENS) {
    it(route, () => {
      expect(headingProblems(route, documents.get(route)!)).toEqual([]);
    });
  }
});

describe('no control in a portal exists without a label a machine can find', () => {
  it('every input, select and textarea is named, on every screen', () => {
    const problems = [...documents].flatMap(([route, html]) => labelProblems(route, html));
    expect(problems).toEqual([]);
  });
});

describe('an aria attribute in a portal points at something that is there', () => {
  it('every id named by an aria attribute exists on the page', () => {
    const problems = [...documents].flatMap(([route, html]) => ariaIdProblems(route, html));
    expect(problems).toEqual([]);
  });
});

describe('the landmark and the skip link are one mechanism here too', () => {
  it('one main per screen, with somewhere for the skip link to land', () => {
    /*
     * `requireFooter: false`: the statutory footer is a marketing obligation under
     * § 1812.533(b)(2) — it belongs on an advertisement, and a signed-in console is not
     * one. The public walk asserts it is present there.
     */
    const problems = [...documents].flatMap(
      ([route, html]) => landmarkProblems(route, html, { requireFooter: false }));
    expect(problems).toEqual([]);
  });
});

describe('a portal link says where it goes, and nothing hidden can be tabbed to', () => {
  it('every link has a name that survives being read on its own', () => {
    const problems = [...documents].flatMap(([route, html]) => linkProblems(route, html));
    expect(problems).toEqual([]);
  });

  it('no aria-hidden subtree contains a tab stop', () => {
    const problems = [...documents].flatMap(
      ([route, html]) => hiddenFocusableProblems(route, html));
    expect(problems).toEqual([]);
  });
});
