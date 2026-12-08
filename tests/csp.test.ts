/**
 * This deployment sends a content security policy, and the right one per route.
 *
 * WHAT WAS MISSING. Nothing in either repository said what may execute on a page.
 * `next.config.ts` set `Referrer-Policy`, `X-Content-Type-Options` and
 * `X-Frame-Options` — the three headers that do not constrain script — and HSTS came
 * from Vercel. This application takes unauthenticated input on three public forms and
 * hands households a session that reads their case, their provider's details and the
 * door code of a house.
 *
 * WHY THERE ARE TWO POLICY SHAPES, AND IT WAS MEASURED. A nonce in `script-src` makes
 * `'unsafe-inline'` inert, and Next injects the nonce only into HTML it renders per
 * request. Served from a production build on this machine: `/` came back
 * `x-nextjs-prerender: 1` with fifteen inline scripts and no `nonce=` attribute, and
 * forcing a nonce onto it produced twenty-seven CSP violations in the browser console
 * and `self.__next_f` undefined — a page that rendered perfectly and did nothing. So the
 * nonce goes to the route groups Next renders per request, and the prerendered marketing
 * pages keep `'unsafe-inline'` on HTML that holds no request data.
 *
 * The rule below is the one that keeps that correct as routes are added: every signed-in
 * route group in `app/` must be in core's per-request list, read off the directory
 * rather than from a list somebody maintains.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  contentSecurityPolicy, cspNonce, PER_REQUEST_PREFIXES, rendersPerRequest,
} from '@h-hallows/core/csp';

const ROOT = join(import.meta.dirname, '..');

describe('the middleware', () => {
  const src = readFileSync(join(ROOT, 'middleware.ts'), 'utf8');
  /*
   * Comments out, for the check below: the file's own note on what it deliberately does
   * NOT do names `getPortalSession`, and a rule that reads prose punishes the
   * explanation rather than the code.
   */
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*(\/\/|\*).*$/gm, '');

  it('sends the policy on the response and on the request', () => {
    /*
     * Both, or the page gets a policy it cannot satisfy: the response header is what the
     * browser enforces, and the REQUEST header is where Next looks to find the nonce it
     * should put on its own scripts.
     */
    expect(src).toMatch(/headers\.set\('content-security-policy', policy\)/);
    expect(src).toMatch(/response\.headers\.set\('content-security-policy', policy\)/);
  });

  it('asks core whether this route is rendered per request', () => {
    expect(src).toMatch(/rendersPerRequest\(request\.nextUrl\.pathname\) \? cspNonce\(\) : null/);
  });

  it('decides nothing about access', () => {
    /*
     * One job. The portal's authorisation is `getPortalSession` at the top of each page
     * and `asPortalUser` around each query; a middleware that also decided access would
     * be a second answer to the same question, on a different runtime, for a set of
     * routes defined by a matcher one typo away from exempting a screen.
     */
    for (const forbidden of ['getPortalSession', 'redirect(', 'cookies(']) {
      expect(code, `middleware.ts does ${forbidden}`).not.toContain(forbidden);
    }
  });

  it('leaves immutable assets alone', () => {
    // A nonce on an immutable asset response is a cache key that changes every request.
    expect(src).toContain('_next/static');
  });
});

describe('every signed-in route group gets the strict policy', () => {
  /**
   * The route groups under `app/`, as Next sees them: a parenthesised directory is a
   * grouping and contributes no path segment, so its children are the routes.
   */
  function routeSegments(): string[] {
    const out: string[] = [];
    const walk = (dir: string, prefix: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
        if (entry.name.startsWith('(')) {
          walk(join(dir, entry.name), prefix);
          continue;
        }
        if (entry.name.startsWith('[')) continue;
        out.push(`${prefix}/${entry.name}`);
      }
    };
    walk(join(ROOT, 'app'), '');
    return [...new Set(out)].sort();
  }

  /**
   * The marketing pages, which are prerendered and must NOT be nonced. Named here
   * because the consequence of getting one wrong is a page that renders and does
   * nothing, and that is worth stating rather than deriving.
   */
  const PRERENDERED = [
    '/about', '/apply', '/care', '/enquire', '/for-partners', '/for-providers',
    '/how-it-works', '/pricing', '/privacy', '/refer', '/terms', '/vetting',
  ];

  it('finds the route segments, so an empty walk cannot pass', () => {
    expect(routeSegments().length).toBeGreaterThan(8);
  });

  it('has every segment either strict or named as prerendered', () => {
    const unclassified = routeSegments()
      .filter((seg) => !rendersPerRequest(seg) && !PRERENDERED.includes(seg));
    expect(
      unclassified,
      'a route group in app/ is neither in core\'s per-request list nor named as '
      + 'prerendered here. If it reads a cookie or a row it belongs in the first; if it '
      + 'is a marketing page it belongs in the second, and nothing may be in neither.',
    ).toEqual([]);
  });

  it('puts every signed-in surface in the strict list', () => {
    for (const group of ['/portal', '/portal-file', '/pro', '/partner', '/invite', '/login', '/api']) {
      expect(rendersPerRequest(group), `${group} is not nonced`).toBe(true);
      expect(rendersPerRequest(`${group}/anything/deeper`), group).toBe(true);
    }
  });

  it('keeps /care out of the strict list, and this is the trap', () => {
    /*
     * `/care` is dynamic and `/care/[service]/[area]` is PRERENDERED — ten pages
     * generated by `generateStaticParams`. A prefix match on `/care` would therefore
     * nonce ten pages whose HTML carries no nonce, which is exactly the inert-page
     * failure above. A prefix is safe only where every route under it renders the same
     * way, and this is the one place in this application where that is not true.
     */
    expect(rendersPerRequest('/care')).toBe(false);
    expect(rendersPerRequest('/care/skilled-nursing/century-city')).toBe(false);
    expect(PER_REQUEST_PREFIXES).not.toContain('/care');
  });
});

describe('the policy itself', () => {
  it('names a nonce for a signed-in route and not for a marketing one', () => {
    const nonce = cspNonce();
    expect(contentSecurityPolicy({ nonce })).toContain(`'nonce-${nonce}'`);
    expect(contentSecurityPolicy({ nonce: null })).not.toContain('nonce-');
  });

  it('refuses a form that posts anywhere else, on both shapes', () => {
    // The three public forms and the sign-in page. An injected form action on any of
    // them is a household's details, or a working token, going somewhere else.
    for (const nonce of [cspNonce(), null]) {
      expect(contentSecurityPolicy({ nonce })).toContain(`form-action 'self'`);
      expect(contentSecurityPolicy({ nonce })).toContain(`base-uri 'self'`);
      expect(contentSecurityPolicy({ nonce })).not.toContain('unsafe-eval');
    }
  });
});
