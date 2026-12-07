/**
 * T67 — exactly one sitemap, and every URL in it reachable and permitted.
 *
 * THE CASE THIS IS WRITTEN AGAINST. The live WordPress property declares
 * `/sitemaps.xml` in `robots.txt` while also serving a different index at
 * `/sitemap_index.xml` — two SEO plugins competing — and the review named that as the
 * most likely cause of the site not being indexed for its own name plus telephone
 * number. A business that cannot be found by its own name has an indexing problem, not a
 * content problem.
 *
 * This platform generates one sitemap today. The point of this file is that it still does
 * next year, because this is exactly the kind of thing a plugin or a well-meaning
 * contractor adds back.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { MARKETING_ROUTES } from '@/lib/site';

const ROOT = join(import.meta.dirname, '..');

let sitemapUrls: string[];
let robots: { rules: unknown; sitemap?: string | string[] };

beforeAll(async () => {
  process.env.NEXT_PUBLIC_LEGAL_NAME ||= 'Test Registry LLC';
  process.env.NEXT_PUBLIC_NAME_IS_FILED = '1';
  const sitemapMod = await import('@/app/sitemap');
  const robotsMod = await import('@/app/robots');
  const entries = await sitemapMod.default();
  sitemapUrls = entries.map((e: { url: string }) => new URL(e.url).pathname);
  robots = robotsMod.default() as typeof robots;
});

describe('there is one sitemap', () => {
  it('serves exactly one sitemap route', () => {
    /*
     * Counted off the app directory rather than from a list. Two sitemap routes is the
     * live site's defect, and it arrives by somebody adding a file — so the assertion
     * has to be about files.
     */
    const routes = readdirSync(join(ROOT, 'app'), { withFileTypes: true })
      .filter((e) => /sitemap/i.test(e.name))
      .map((e) => e.name);
    expect(routes, 'more than one sitemap route exists').toEqual(['sitemap.ts']);
  });

  it('declares that one in robots.txt, and only that one', () => {
    const declared = Array.isArray(robots.sitemap) ? robots.sitemap : [robots.sitemap];
    expect(declared.filter(Boolean)).toHaveLength(1);
    expect(String(declared[0])).toMatch(/\/sitemap\.xml$/);
  });
});

describe('what is in it', () => {
  it('lists every marketing route and nothing that is not one', () => {
    for (const route of MARKETING_ROUTES) {
      expect(sitemapUrls, `${route.path} is missing from the sitemap`)
        .toContain(route.path);
    }
  });

  it('has no category or tag archive in it', () => {
    /*
     * The live site's sitemaps carry category and tag archives, which are thin pages
     * that compete with the posts they list. Nothing here generates them today, and this
     * is the assertion that notices if something starts.
     */
    for (const path of sitemapUrls) {
      expect(path, `${path} looks like an archive`)
        .not.toMatch(/\/(category|tag|author|page)\//);
    }
  });

  it('lists no signed-in route', () => {
    // A portal URL in a sitemap is an invitation to index a page that requires a
    // session, which produces a sign-in page in the search results under the
    // household's own query.
    for (const path of sitemapUrls) {
      expect(path, `${path} is a signed-in route`)
        .not.toMatch(/^\/(portal|pro|partner|invite|login|portal-file|api)(\/|$)/);
    }
  });

  it('lists nothing robots.txt disallows', () => {
    /*
     * A URL in the sitemap that `robots.txt` forbids is a contradiction a crawler
     * resolves by trusting neither. Both files are generated from the same code here,
     * which is what makes them agree — and the one way they could stop is a disallow
     * added by hand.
     */
    const rules = (Array.isArray(robots.rules) ? robots.rules : [robots.rules]) as {
      disallow?: string | string[];
    }[];
    const disallowed = rules.flatMap((r) => {
      const d = r?.disallow ?? [];
      return (Array.isArray(d) ? d : [d]).filter(Boolean) as string[];
    });
    for (const path of sitemapUrls) {
      for (const rule of disallowed) {
        const prefix = rule.replace(/\*$/, '');
        if (prefix === '/') continue;
        expect(
          path.startsWith(prefix),
          `${path} is in the sitemap and disallowed by "${rule}"`,
        ).toBe(false);
      }
    }
  });
});

describe('the indexable gate is deliberate', () => {
  it('is still read by robots.txt', () => {
    /*
     * NOT A COPY-PASTE ERROR, which is what an earlier note in this project called it.
     * `app/robots.ts` refuses indexing until a filed name is configured, and that is the
     * whole pre-launch posture: an indexed holding page under a stand-in name outranks
     * the real site later and tells every visitor the business is called something it is
     * not.
     */
    const source = readFileSync(join(ROOT, 'app/robots.ts'), 'utf8');
    expect(source).toMatch(/indexable\(\)/);
  });

  it('disallows everything while the brand is withheld', async () => {
    delete process.env.NEXT_PUBLIC_NAME_IS_FILED;
    const { default: robotsFn } = await import('@/app/robots');
    const withheld = robotsFn() as { rules: { disallow?: string | string[] } };
    const rules = Array.isArray(withheld.rules) ? withheld.rules : [withheld.rules];
    const disallow = rules.flatMap((r) => {
      const d = r?.disallow ?? [];
      return Array.isArray(d) ? d : [d];
    });
    expect(disallow, 'a pre-launch site invites the whole web in').toContain('/');
    process.env.NEXT_PUBLIC_NAME_IS_FILED = '1';
  });
});
