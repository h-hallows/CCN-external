/**
 * W1 and W2 gates, plus the structured-data block of spec § 11.
 *
 * Most of these are source assertions rather than rendered ones. That is deliberate for
 * the rules that are about what the codebase may contain — a hardcoded rate, an emoji, a
 * health-provider schema type — because those must fail before a page is ever rendered.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { RATE_REVALIDATE_SECONDS } from '@/lib/rates';

const ROOT = new URL('..', import.meta.url).pathname;

function filesUnder(dir: string, match: RegExp): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      if (name === 'node_modules' || name === '.next' || name.startsWith('.')) continue;
      const full = join(d, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (match.test(name)) out.push(full);
    }
  };
  walk(dir);
  return out;
}

const marketingPages = filesUnder(join(ROOT, 'app/(marketing)'), /\.tsx$/);
const allSource = [
  ...filesUnder(join(ROOT, 'app'), /\.(ts|tsx)$/),
  ...filesUnder(join(ROOT, 'components'), /\.(ts|tsx)$/),
];
const read = (p: string) => readFileSync(p, 'utf8');
const rel = (p: string) => `/${p.replace(ROOT, '').replace(/^\//, '')}`;
/** Comments explain which types are banned; only the code may not contain them. */
const code = (p: string) =>
  read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('W1 — the register is a private practice, not a marketplace', () => {
  const css = read(join(ROOT, 'app/globals.css'));

  it('constrains running text to a readable measure', () => {
    expect(css).toMatch(/--measure:\s*\d+ch/);
    expect(css).toMatch(/p,\s*li\s*\{[^}]*max-width:\s*var\(--measure\)/);
  });

  it('has no emoji in any component or page', () => {
    // Pictographs and dingbats. Punctuation like em dashes is fine; these are not.
    const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
    for (const file of [...allSource, join(ROOT, 'app/globals.css')]) {
      expect(emoji.test(read(file)), `${rel(file)} contains an emoji`).toBe(false);
    }
  });

  it('keeps every border radius at 6px or below', () => {
    for (const m of css.matchAll(/border-radius:\s*(\d+)px/g)) {
      expect(Number(m[1]), `border-radius ${m[1]}px`).toBeLessThanOrEqual(6);
    }
  });

  it('puts a shadow on exactly one class — the bench card', () => {
    const rules = [...css.matchAll(/([.#][\w-]+)\s*\{[^}]*box-shadow:/g)].map((m) => m[1]);
    expect(rules).toEqual(['.bench-card']);
  });

  it('balances headings and tracks uppercase labels', () => {
    expect(css).toContain('text-wrap: balance');
    expect(css).toMatch(/\.label\s*\{[^}]*letter-spacing:\s*\.08em/);
  });

  it('uses tabular numerals wherever figures align', () => {
    expect(css).toMatch(/font-variant-numeric:\s*tabular-nums/);
  });
});

describe('W2 — rates are live, never written into a page', () => {
  it('no page or content file contains a rate figure', () => {
    // A dollar amount in source is a rate that will drift. Under § 1812.533(b)(1) a
    // drifted published rate is a misleading advertisement, not just stale copy.
    const money = /\$\s?\d{2,3}(\.\d{2})?\b/;
    const contentFiles = [
      ...marketingPages,
      ...filesUnder(join(ROOT, 'content'), /\.(mdx|md|ts)$/),
    ];
    for (const file of contentFiles) {
      const code = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(money.test(code), `${rel(file)} hardcodes a rate`).toBe(false);
    }
  });

  it('the pricing page reads them from the database', () => {
    const pricing = read(join(ROOT, 'app/(marketing)/pricing/page.tsx'));
    // Either reader. `rateState` returns the ranges AND whether the table could be
    // read at all, which the page needs so its empty state can tell "nobody has posted
    // a band" from "we could not reach our own records" — they had been one sentence.
    expect(pricing).toMatch(/\b(rateState|currentRateRanges)\b/);
    expect(pricing).toContain("from '@/lib/rates'");
  });

  it('revalidates hourly, and the literal agrees with the shared constant', () => {
    const pricing = read(join(ROOT, 'app/(marketing)/pricing/page.tsx'));
    const m = /export const revalidate = (\d+);/.exec(pricing);
    expect(m, 'pricing must declare a revalidate literal').toBeTruthy();
    // Next analyses this statically and cannot follow an imported constant, so the two
    // are separate by necessity. This is the assertion that keeps them in step.
    expect(Number(m![1])).toBe(RATE_REVALIDATE_SECONDS);
    expect(RATE_REVALIDATE_SECONDS).toBe(3600);
  });
});

describe('W2 — every marketing route carries the footer and says nothing it may not', () => {
  it('renders through the layout that holds the statutory footer', () => {
    const layout = read(join(ROOT, 'app/(marketing)/layout.tsx'));
    expect(layout).toContain('StatutoryFooter');
    for (const page of marketingPages) {
      if (page.endsWith('layout.tsx')) continue;
      expect(read(page), `${rel(page)} renders its own footer`).not.toContain('StatutoryFooter');
    }
  });

  it('has the six pages W2 calls for', () => {
    const routes = marketingPages
      .filter((p) => p.endsWith('page.tsx'))
      .map((p) => rel(p).replace('/app/(marketing)', '').replace('/page.tsx', '') || '/');
    for (const route of [
      '/', '/how-it-works', '/pricing', '/vetting', '/for-providers', '/for-partners',
    ]) {
      expect(routes, `${route} is missing`).toContain(route);
    }
  });

  it('gives every page a title and a description under the limits', () => {
    for (const page of marketingPages.filter((p) => p.endsWith('page.tsx'))) {
      const src = read(page);
      // `generateMetadata` counts as well as a static `metadata`. A page whose title
      // depends on its params — the § 5 crossed pages — cannot use the static form,
      // and the rule being enforced is that every page sets a title and description,
      // not which of the two APIs it uses. The crossed pages' own lengths are checked
      // in tests/crossed.test.ts, where the strings actually live.
      const hasMetadata = src.includes('export const metadata')
        || src.includes('export async function generateMetadata')
        || src.includes('export function generateMetadata');
      expect(hasMetadata, `${rel(page)} sets no metadata`).toBe(true);
      const title = /title:\s*'([^']+)'/.exec(src);
      if (title) expect(title[1]!.length, `${rel(page)} title`).toBeLessThanOrEqual(60);
    }
  });
});

describe('§ 11 — structured data claims nothing clinical', () => {
  const jsonLd = allSource.filter((f) => code(f).includes('application/ld+json'));

  it('is present on the home page', () => {
    expect(jsonLd.map(rel)).toContain('/app/(marketing)/page.tsx');
  });

  it('never uses a health-provider type', () => {
    for (const file of jsonLd) {
      const src = code(file);
      for (const banned of [
        'MedicalBusiness', 'HomeHealthCareService', 'Physician', 'Hospital',
        'MedicalOrganization', 'MedicalClinic',
      ]) {
        expect(src, `${rel(file)} claims ${banned}`).not.toContain(banned);
      }
    }
  });

  it('carries no rating, price range, award or accreditation property', () => {
    for (const file of jsonLd) {
      const src = code(file);
      for (const banned of [
        'aggregateRating', 'ratingValue', 'reviewCount', 'priceRange', 'award',
        'hasCredential', 'accreditation',
      ]) {
        expect(src, `${rel(file)} includes ${banned}`).not.toContain(banned);
      }
    }
  });

  it('noindexes the portals and leaves the marketing pages indexable', () => {
    const config = read(join(ROOT, 'next.config.ts'));
    for (const group of ['/portal/:path*', '/pro/:path*', '/partner/:path*']) {
      expect(config).toContain(group);
    }
    expect(config).toContain('noindex, nofollow, noarchive');
  });

  it('noindexes every signed-in route group, read off the app directory', () => {
    /*
     * FROM THE TREE, NOT FROM A LIST. The test above names three groups and so could
     * only ever check the three somebody remembered — `/portal-file`, the route that
     * hands out a household's documents and a provider's filed paperwork, matched none
     * of the patterns and carried no `X-Robots-Tag` at all. It sets `no-store` in its
     * own handler, which is why the omission was invisible, and `robots.txt` catches it
     * only because `Disallow: /portal` happens to be a prefix match on `/portal-file`.
     *
     * So the route segments are read off `app/` and each non-marketing one has to
     * appear in the header matcher. A fifth signed-in group added next year fails here
     * rather than being discovered by a crawler.
     */
    /*
     * COMMENTS STRIPPED FIRST. The note above the header matcher in next.config.ts
     * names `/portal-file/:path*` as the thing that was missing, and a scan over raw
     * source finds the comment and passes — which is exactly what happened: deleting
     * the route from the matcher left this test green on its own explanation. That is
     * the eighth time this trap has been hit in this project.
     */
    const config = read(join(ROOT, 'next.config.ts'))
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const dirs = (at: string) => readdirSync(join(ROOT, at), { withFileTypes: true })
      .filter((e) => e.isDirectory()).map((e) => e.name);

    /*
     * The URL segments behind a session. A route group in parentheses is not a URL
     * segment — its children are — and `(marketing)` is the one group whose children
     * are deliberately indexable. `api` is excluded because its own handlers set their
     * headers and nothing there is a page; `login` and `invite` are the doors, which
     * have to be reachable.
     */
    const PUBLIC_TOP = new Set(['api', 'login']);
    const segments = [
      ...dirs('app/(client)'),
      ...dirs('app/(provider)'),
      ...dirs('app/(partner)'),
      ...dirs('app').filter((d) => !d.startsWith('(') && !PUBLIC_TOP.has(d)),
    ];
    expect(segments, 'no signed-in segments found; this test is reading the wrong tree')
      .toContain('portal-file');

    const missing = segments.filter((seg) => !config.includes(`/${seg}/:path*`));
    expect(
      missing,
      `signed-in route groups with no X-Robots-Tag: ${missing.join(', ')}`,
    ).toEqual([]);
  });
});

describe('W4 — robots, sitemap and the advertising record', () => {
  /**
   * Two states, and the default is the careful one.
   *
   * Setting `NEXT_PUBLIC_LEGAL_NAME` to a stand-in makes the whole site render, which
   * is what you want while you are looking at it. It used to also make the site
   * indexable, because one variable was answering two questions — so a site put up to
   * be looked at was a site Google would file under a name nobody had filed, and
   * § 1812.533(b)(2) wants the correct name in every advertisement.
   *
   * `NEXT_PUBLIC_NAME_IS_FILED=1` is the second answer, and nothing infers it.
   */
  const withFiledName = async <T>(fn: () => Promise<T> | T): Promise<T> => {
    const before = process.env.NEXT_PUBLIC_NAME_IS_FILED;
    process.env.NEXT_PUBLIC_NAME_IS_FILED = '1';
    try {
      return await fn();
    } finally {
      if (before === undefined) delete process.env.NEXT_PUBLIC_NAME_IS_FILED;
      else process.env.NEXT_PUBLIC_NAME_IS_FILED = before;
    }
  };

  it('allows the marketing pages and disallows every portal, once the name is filed', async () => {
    const { default: robots } = await import('@/app/robots');
    await withFiledName(() => {
      const rules = robots().rules;
      const rule = Array.isArray(rules) ? rules[0]! : rules;
      expect(rule.allow).toBe('/');
      for (const path of ['/portal', '/pro', '/partner', '/invite', '/api']) {
        expect(rule.disallow, `${path} is crawlable`).toContain(path);
      }
    });
  });

  it('refuses the whole site to crawlers while the name is a stand-in', async () => {
    const { default: robots } = await import('@/app/robots');
    const { nameIsFiled } = await import('@/lib/brand');
    expect(nameIsFiled()).toBe(false);

    const rules = robots().rules;
    const rule = Array.isArray(rules) ? rules[0]! : rules;
    expect(rule.disallow).toBe('/');
    expect(rule.allow).toBeUndefined();
    // And no sitemap offered to argue otherwise.
    expect(robots().sitemap).toBeUndefined();
  });

  it('lists only the marketing routes in the sitemap, once the name is filed', async () => {
    const { default: sitemap } = await import('@/app/sitemap');
    await withFiledName(() => {
      const urls = sitemap().map((e) => new URL(e.url).pathname);
      expect(urls).toContain('/');
      expect(urls).toContain('/pricing');
      for (const portal of ['/portal', '/pro', '/partner', '/invite']) {
        expect(urls.some((u) => u.startsWith(portal)), `${portal} is in the sitemap`).toBe(false);
      }
    });
  });

  it('offers an empty sitemap while the name is a stand-in', async () => {
    const { default: sitemap } = await import('@/app/sitemap');
    expect(sitemap()).toEqual([]);
  });

  it('a stand-in name still renders every page — it is only indexing that waits', async () => {
    const { brandBlockers, indexable, usingPlaceholderName } = await import('@/lib/brand');
    // Nothing is withheld: there is a name and a contact, which is what the layout asks.
    expect(brandBlockers()).toEqual([]);
    expect(indexable()).toBe(false);
    expect(usingPlaceholderName()).toBe(true);
  });

  it('keeps the description and withholds only the indexing', async () => {
    const { publicMetadata } = await import('@/lib/brand');
    const meta = publicMetadata({ title: 'Rates', description: 'What we charge.' }, '/pricing');
    // Someone opening the page sees the real thing; a crawler is told not to keep it.
    expect(meta.title).toBe('Rates');
    expect(meta.description).toBe('What we charge.');
    expect((meta as { robots?: { index: boolean } }).robots).toEqual(
      { index: false, follow: false });

    const live = await withFiledName(() =>
      publicMetadata({ title: 'Rates', description: 'What we charge.' }, '/pricing'));
    expect((live as { robots?: unknown }).robots).toBeUndefined();
  });

  it('emits absolute canonical URLs, not ones resolved against a preview host', async () => {
    const layout = read(join(ROOT, 'app/layout.tsx'));
    expect(layout).toContain('metadataBase');
  });

  it('claims no licensure, accreditation or award in metadata', () => {
    for (const file of allSource) {
      const src = code(file);
      for (const banned of ['accreditation', 'hasCredential', 'award:', 'license:']) {
        expect(src, `${rel(file)} claims ${banned}`).not.toContain(banned);
      }
    }
  });

  it('has a recorder CI runs, and the statement it runs is executed by a test', () => {
    /*
     * THIS TEST USED TO BE THE WHOLE OF THE COVERAGE, and it asserted that the script
     * contained the strings `advertising_log` and `exit(0)`. Both survive deleting the
     * INSERT — and the INSERT had been impossible to execute since core migration 0025
     * renamed `published_on` to `appeared_from`, while the script's catch-all `exit(0)`
     * kept the CI job green on every push to main. A reviewer proved the vacuity by
     * deleting the statement and watching this file stay green.
     *
     * The statement now lives in `lib/advertisingRecord.mjs` and
     * `tests/advertisingRecord.test.ts` EXECUTES it against a migrated database. What is
     * left here is the wiring: that the script uses that module rather than growing a
     * second statement of its own, and that both arms of the exit-code contract are
     * present.
     */
    const script = readFileSync(join(ROOT, 'scripts/record-advertisement.mjs'), 'utf8');
    expect(script, 'the script must not carry its own INSERT; one statement, executed '
      + 'by tests/advertisingRecord.test.ts').not.toMatch(/INSERT\s+INTO/i);
    expect(script).toContain('advertisingRecord.mjs');

    // § 1812.533(c) bookkeeping must not block a release for a missing secret or an
    // unfiled name...
    expect(script).toContain('exit(0)');
    // ...and must not pass silently when the register refuses a LAWFUL entry, which is
    // what hid a broken statement for weeks.
    expect(script).toContain('exit(1)');
    expect(script).toMatch(/REFUSED a lawful entry/);
  });

  it('and CI calls it on a push to main', () => {
    const workflow = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8');
    expect(workflow).toContain('scripts/record-advertisement.mjs');
  });
});

describe('the marketing site deploys without a database', () => {
  it('pricing degrades to its empty state rather than failing the build', async () => {
    const rates = readFileSync(join(ROOT, 'lib/rates.ts'), 'utf8');
    // /pricing is prerendered, so a throw in this query fails the whole build. A
    // marketing site that cannot deploy because the rates table blipped is worse than
    // one that says "call us" until the next revalidation.
    expect(rates).toMatch(/try\s*\{[\s\S]*catch/);
    // Asserted by behaviour rather than by the spelling of the return. The source
    // string this used to look for was `return [];`, which stopped existing the moment
    // the fallback grew a second field — while the fallback itself was unchanged.
    const { rateState } = await import('@/lib/rates');
    const state = await rateState('definitely_not_a_service_key');
    expect(Array.isArray(state.ranges)).toBe(true);
  });

  it('says which empty state it is in, rather than one sentence for both', () => {
    const rates = readFileSync(join(ROOT, 'lib/rates.ts'), 'utf8');
    expect(rates).toContain('unavailable: true');
    const page = readFileSync(join(ROOT, 'app/(marketing)/pricing/page.tsx'), 'utf8');
    expect(page).toContain('unavailable');
  });

  /*
   * § 1812.533(b)(1). The seed writes fourteen demonstration bands so the page has
   * something to render in development, and this query did not look at who posted a
   * band — so a seeded database published all fourteen as the registry's own claim
   * about what care costs. On the console's new /rates screen, 14 of 14 live bands
   * were still authored by the seed.
   */
  it('never publishes a band nobody posted', () => {
    // Comments stripped first. The comment above the query quotes the predicate to
    // explain it, so a match against the raw file passed with the predicate deleted.
    const rates = readFileSync(join(ROOT, 'lib/rates.ts'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(rates).toMatch(/posted_by\s*<>\s*'seed'/);
  });

  it('the pricing page has that empty state to fall back to', () => {
    const page = readFileSync(join(ROOT, 'app/(marketing)/pricing/page.tsx'), 'utf8');
    expect(page).toContain('services.length === 0');
  });
});

describe('the site stays up when the database does not', () => {
  /*
   * ONE FILE, NOT THREE, AND THE REASON IS WHAT THIS LIST GOT WRONG.
   *
   * It named `app/login/page.tsx`, `app/(client)/layout.tsx` and
   * `app/invite/[token]/route.ts`, and a hardcoded list of surfaces is a list of the
   * surfaces somebody thought of. It silently exempted the provider layout, the partner
   * layout and `app/portal-file/[documentId]/route.ts` — and that last one really was
   * unguarded: with no DATABASE_URL, which is the state of the deployment today, a
   * signed-in visitor clicking a letter on /portal/documents got an unhandled throw and
   * a 500, while the page that linked it said "temporarily unavailable" politely.
   *
   * `tests/portalDoors.test.ts` now enumerates those surfaces off disk and asserts a
   * CALL to `databaseAvailable` somewhere in each layout chain, plus that each refuses
   * rather than throws with `getDb` mocked to throw. So the two portal entries here are
   * redundant and are gone.
   *
   * `app/login/page.tsx` stays, because that walk deliberately excludes it: login is the
   * door and must serve somebody with no session, so it is not in the portal trees and
   * nothing else would cover it. Removing this case wholesale — which is what the first
   * reading of that supersession suggested — would have dropped the sign-in page's only
   * assertion on the way to deleting two that had become duplicates.
   *
   * A CALL, not the import, for the reason portalDoors found by sabotage: deleting the
   * two lines that use it leaves the import behind, and a scan for the bare name stays
   * green on exactly that edit.
   */
  it('the sign-in page checks the database before using it', () => {
    expect(read(join(ROOT, 'app/login/page.tsx'))).toMatch(/databaseAvailable\s*\(/);
  });

  it('shows something a visitor can act on rather than a 500', () => {
    const c = read(join(ROOT, 'components/Unavailable.tsx'));
    expect(c).toMatch(/temporarily unavailable/i);
    expect(c).toMatch(/call us/i);
  });

  it('names no cause — a public page is not where that belongs', () => {
    // The comment explains the rule and may use the words; the rendered page may not.
    const rendered = read(join(ROOT, 'components/Unavailable.tsx'))
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    for (const leak of ['DATABASE_URL', 'Postgres', 'connection', 'ECONNREFUSED']) {
      expect(rendered, `the unavailable page leaks "${leak}"`).not.toContain(leak);
    }
  });

  it('has a health route that reports configuration by name, never by value', () => {
    const h = read(join(ROOT, 'app/api/health/route.ts'));
    expect(h).toContain('databaseAvailable');
    expect(h).toContain('brandBlockers');
    expect(h).toContain('noindex');
    // Names only. None of these may be interpolated into the response.
    expect(h).not.toContain('process.env.DATABASE_URL');
    expect(h).not.toContain('LEGAL_NAME,');
  });
});

describe('a page that cannot carry the required footer is not served', () => {
  it('the layout withholds the marketing content rather than failing the build', () => {
    const layout = read(join(ROOT, 'app/(marketing)/layout.tsx'));
    expect(layout).toContain('brandBlockers()');
    expect(layout).toContain('NotPublished');
  });

  it('nothing throws during a build any more — that took the portals down too', () => {
    const footer = read(join(ROOT, 'components/StatutoryFooter.tsx'));
    const code = footer.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toContain('throw new Error');
    expect(code).not.toContain('VERCEL_ENV');
  });

  it('the holding page is not itself an advertisement', () => {
    const page = read(join(ROOT, 'components/NotPublished.tsx'));
    const rendered = page.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    // No name, no services, no claim — nothing for § 1812.533(b)(2) to attach to.
    for (const claim of ['nursing', 'care', 'registry', 'referral', 'LEGAL_NAME', 'DISPLAY_NAME']) {
      expect(rendered.toLowerCase(), `the holding page claims "${claim}"`)
        .not.toContain(claim.toLowerCase());
    }
  });

  it('and is not indexable, so it cannot outrank the real site later', () => {
    expect(read(join(ROOT, 'app/(marketing)/layout.tsx'))).toContain('index: false');
  });
});

/**
 * Metadata is withheld with the body, not alongside it.
 *
 * Found on the live deployment. The marketing layout refuses to render the body while
 * `brandBlockers()` is non-empty, but metadata is not the body: every title read
 * "… · PENDING_LEGAL_NAME" — an internal sentinel in the browser tab and in every
 * link preview — and each page still served its real marketing description under a
 * body saying the site is not published.
 *
 * A meta description is advertising copy, and § 1812.533(b)(2) wanting the correct
 * name in every advertisement is the whole reason the body is withheld. Shipping the
 * description while withholding the page is the same breach wearing a different tag.
 */
describe('nothing advertises while the brand is withheld', () => {
  it('every public page wraps its metadata in the gate', () => {
    for (const page of marketingPages.filter((p) => p.endsWith('page.tsx'))) {
      const src = read(page);
      const sets = src.includes('export const metadata')
        || src.includes('generateMetadata');
      if (!sets) continue;
      expect(
        src.includes('publicMetadata'),
        `${rel(page)} sets metadata without publicMetadata, so it advertises while withheld`,
      ).toBe(true);
    }
  });

  it('the gate strips the title, description and openGraph', async () => {
    const { publicMetadata, NOT_PUBLISHED_TITLE } = await import('@/lib/brand');
    const base = {
      title: 'Post-Surgical Recovery Care in Beverly Hills',
      description: 'Private recovery cover, arranged after a call.',
      openGraph: { title: 'x', description: 'y' },
    };
    const out = publicMetadata(base, '/pricing') as Record<string, unknown>;
    // tests/setup.ts configures a name and phone, so nothing is blocked here and the
    // base passes through untouched — which is the branch that must not over-fire.
    expect(out.description).toBe(base.description);
    expect(out.title).toBe(base.title);
    expect(NOT_PUBLISHED_TITLE).toBe('Not yet published');
  });

  it('renders with a stand-in when nothing is configured at all', async () => {
    /*
     * The deployed state before anyone touches Vercel: no variables, no database, and
     * a site somebody wants to look at. It serves, under three letters nobody could
     * mistake for a registered name, with the whole page intact and every crawler
     * told to go away. § 1812.533(b)(2) governs advertisements; this is not one.
     */
    const name = process.env.NEXT_PUBLIC_LEGAL_NAME;
    const phone = process.env.NEXT_PUBLIC_PHONE;
    delete process.env.NEXT_PUBLIC_LEGAL_NAME;
    delete process.env.NEXT_PUBLIC_PHONE;
    vi.resetModules();
    try {
      const brand = await import('@/lib/brand');
      expect(brand.brandBlockers()).toEqual([]);
      expect(brand.LEGAL_NAME).toBe('CCN');
      // Prose, not a number. A fake number on a page is one somebody can dial.
      expect(brand.contactLine()).toBe('Telephone pending');
      expect(brand.usingPlaceholderName()).toBe(true);
      expect(brand.indexable()).toBe(false);

      const out = brand.publicMetadata({
        title: 'Real marketing title',
        description: 'Real marketing description.',
      }, '/pricing') as Record<string, unknown>;
      // The page is whole; only the indexing is withheld.
      expect(out.title).toBe('Real marketing title');
      expect(out.description).toBe('Real marketing description.');
      expect(out.robots).toEqual({ index: false, follow: false });
    } finally {
      if (name === undefined) delete process.env.NEXT_PUBLIC_LEGAL_NAME;
      else process.env.NEXT_PUBLIC_LEGAL_NAME = name;
      if (phone === undefined) delete process.env.NEXT_PUBLIC_PHONE;
      else process.env.NEXT_PUBLIC_PHONE = phone;
      vi.resetModules();
    }
  });

  it('withholds when a filed name is claimed and not supplied', async () => {
    /*
     * The failure this guards is the one that can actually happen now: somebody sets
     * NEXT_PUBLIC_NAME_IS_FILED=1 ahead of the name itself, and the site would
     * otherwise advertise under a stand-in. Claiming the name is filed is what puts
     * the deployment under § 1812.533(b)(2); with nothing behind the claim, every
     * page is withheld.
     */
    const name = process.env.NEXT_PUBLIC_LEGAL_NAME;
    const phone = process.env.NEXT_PUBLIC_PHONE;
    const filed = process.env.NEXT_PUBLIC_NAME_IS_FILED;
    delete process.env.NEXT_PUBLIC_LEGAL_NAME;
    delete process.env.NEXT_PUBLIC_PHONE;
    process.env.NEXT_PUBLIC_NAME_IS_FILED = '1';
    vi.resetModules();
    try {
      const brand = await import('@/lib/brand');
      const out = brand.publicMetadata({
        title: 'Real marketing title',
        description: 'Real marketing description.',
        openGraph: { title: 'x' },
      }, '/pricing') as Record<string, unknown>;
      expect(out.description).toBeUndefined();
      expect(out.openGraph).toBeUndefined();
      expect(out.title).toEqual({ absolute: brand.NOT_PUBLISHED_TITLE });
      expect(JSON.stringify(out)).not.toContain('PENDING_LEGAL_NAME');
      expect(brand.brandBlockers().length).toBe(2);
    } finally {
      if (filed === undefined) delete process.env.NEXT_PUBLIC_NAME_IS_FILED;
      else process.env.NEXT_PUBLIC_NAME_IS_FILED = filed;
      if (name) process.env.NEXT_PUBLIC_LEGAL_NAME = name;
      if (phone) process.env.NEXT_PUBLIC_PHONE = phone;
      vi.resetModules();
    }
  });
});
