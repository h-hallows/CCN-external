/**
 * This platform opts in to R21, and the claims it publishes resolve.
 *
 * R21 — core's rule that a sentence asserting something about the service comes from the
 * claims register — runs only when `ccn-lint` is passed `--claims-max`. That is
 * deliberate: pointed at the operator console the rule returns eighteen hits, and every
 * one is a screen describing its own check to the one operator who reads it. The console
 * has no public surface. This repository does, so it opts in.
 *
 * Which leaves one way to turn the rule off without touching a rule: drop the flag from
 * the script. These tests are that lock.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CLAIMS, claimsOn, withheldClaims } from '@h-hallows/core/claims';

const ROOT = join(import.meta.dirname, '..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  scripts: Record<string, string>;
};

describe('the lint opts in to R21', () => {
  it('passes --claims-max with a baseline', () => {
    const script = pkg.scripts['lint:copy'] ?? '';
    expect(script, 'lint:copy no longer runs ccn-lint').toContain('ccn-lint');
    expect(
      script,
      'the --claims-max flag is gone from lint:copy, which turns R21 off entirely '
      + 'without touching a rule. The baseline is a number that may only go down.',
    ).toMatch(/--claims-max \d+/);
  });

  it('keeps the baseline where the content pass left it, and no higher', () => {
    /*
     * A RATCHET. The number is the count of unregistered statements of practice in
     * `app/` and `components/`; a new one fails the build. Raising it is how the rule
     * would quietly stop meaning anything, so the ceiling is asserted here as well as
     * passed to the lint.
     *
     * IT WENT UP ONCE, FROM 43 TO 158, AND THAT WAS THE RULE GETTING BETTER. R21
     * scanned line by line, and almost no prose in this application is on one line — a
     * paragraph between its tags wraps across four or five. So the rule was reading
     * quoted strings and missing the copy, which was found by adding three paragraphs to
     * the privacy notice and watching the count not move. The ceiling may only move for
     * that reason: a rule that sees more, never a backlog that grew.
     *
     * The seven PROMISES found across both passes were removed rather than counted —
     * five on the first run, and two more that only the multi-line scan could see, in
     * the household portal and on the partner page. A promise is never ratcheted.
     */
    const max = Number(/--claims-max (\d+)/.exec(pkg.scripts['lint:copy'] ?? '')?.[1]);
    /*
     * THE CEILING FOLLOWS THE COUNT DOWN, which it was not doing. It sat at 158 — the
     * high-water mark from the jump described above — while the script had been walked
     * down to 144, so the test that exists to stop the baseline drifting up permitted a
     * climb of fourteen before it would have said anything.
     *
     * A ratchet whose pawl is fourteen teeth behind is a ratchet for the first fourteen
     * turns only. The ceiling is now the committed value, so lowering the script is a
     * two-line change and raising it is a visible one.
     */
    expect(max).toBeLessThanOrEqual(139);
  });

  it('runs the lint before the typecheck and the tests', () => {
    // A copy violation is cheaper to read than a type error, and the lint is the gate
    // that would otherwise be the last thing anybody looks at.
    const ci = pkg.scripts.ci ?? '';
    expect(ci.indexOf('lint:copy')).toBeLessThan(ci.indexOf('typecheck'));
  });
});

describe('no unmeasured response-time promise is published', () => {
  /*
   * The defect this whole mechanism was built for, asserted directly as well as through
   * the lint. The three pages that carried "usually within the hour" are the homepage
   * call to action, the enquiry page and the how-it-works FAQ — the three places a
   * family reads before telephoning.
   *
   * § 1812.533(b)(1) attaches to a published promise about service. The claim is
   * registered and withheld until `p50FirstReferralHours` returns a figure with at least
   * eight cases behind it that supports the sentence.
   */
  const sources = [
    'app/(marketing)/enquire/page.tsx',
    'app/(marketing)/how-it-works/page.tsx',
    'components/CallToAction.tsx',
    /*
     * These two were invisible until R21 learned to read JSX text across lines. The
     * portal one is the worst of the seven: it is the screen a family reads WHILE they
     * wait, and it promised "the same day if someone is being discharged".
     */
    'app/(client)/portal/page.tsx',
    'app/(marketing)/for-partners/page.tsx',
  ];

  it('names no interval on any of the three pages that did', () => {
    for (const rel of sources) {
      const text = readFileSync(join(ROOT, rel), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*(\/\/|\*).*$/gm, '');
      expect(text, `${rel} publishes a response-time interval again`)
        .not.toMatch(/within (the |a |an )?(hour|day|\d)/i);
      expect(text, `${rel} publishes a same-day promise again`)
        .not.toMatch(/same (day|working day|afternoon)/i);
    }
  });

  it('still says a call back happens, because that is true and is the service', () => {
    // Deleting the promise must not delete the offer. A concierge service whose whole
    // proposition is a person on the telephone has to say that somebody telephones.
    const cta = readFileSync(join(ROOT, 'components/CallToAction.tsx'), 'utf8');
    expect(cta).toMatch(/call you back/i);
  });

  it('keeps the claim registered and withheld rather than deleted', () => {
    /*
     * Registered, because the obligation to measure is the thing worth keeping; withheld,
     * because the measurement does not support a sentence yet. Deleting the claim would
     * lose the reason the copy changed.
     */
    const ids = withheldClaims().map((c) => c.id);
    expect(ids).toContain('response.first-referral-24h');
    expect(claimsOn('/').map((c) => c.id)).not.toContain('response.first-referral-24h');
  });
});

describe('the claims this platform may render', () => {
  it('has a surface for every claim that is not withheld', () => {
    for (const claim of CLAIMS.filter((c) => !c.withheldUntil)) {
      expect(claim.surfaces.length, `${claim.id} renders nowhere`).toBeGreaterThan(0);
    }
  });

  /*
   * And a channel claim must not render on a page of this application either — the
   * mirror of the check core keeps over `claimsOn`. The `<Claim>` component renders
   * whatever id it is given, so this is what stops somebody putting the review request's
   * wording on a marketing page because it reads well.
   */
  it('renders no channel-only claim in any page or component', () => {
    const channelOnly = CLAIMS
      .filter((c) => c.surfaces.length > 0 && c.surfaces.every((s) => s.startsWith('email:')))
      .map((c) => c.id);
    expect(channelOnly.length, 'nothing is channel-only, so this asserts nothing')
      .toBeGreaterThan(0);

    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        const next = join(dir, entry.name);
        if (entry.isDirectory()) { walk(next); continue; }
        if (/\.tsx?$/.test(entry.name)) files.push(next);
      }
    };
    walk('app');
    walk('components');
    walk('content');

    /*
     * A CALL SITE, NOT A MENTION, and the difference is the whole value of this check.
     *
     * It used to assert the id string appeared nowhere in any source file, which is both
     * too strong and too weak. Too strong: `/partner/standing` prints the register to a
     * care manager and legitimately NAMES this id as data, under a heading saying the
     * sentence is published elsewhere and why it is not reprinted here — naming a claim
     * is not making it. Too weak: that page used to iterate `CLAIMS` and print
     * `claim.text` without naming a single id, so it rendered this claim's wording in
     * full while this assertion passed. That is the same mistake
     * `scripts/assert-claims.ts` records finding in itself, where `text.includes(testId)`
     * became a match on the test title.
     *
     * So this now matches the two ways a claim's WORDING can reach a page — the
     * component and the helper — and `tests/claimSurfaces.test.ts` asserts the rendered
     * output, which is the version that cannot be defeated by indirection.
     */
    for (const file of files) {
      const text = readFileSync(join(ROOT, file), 'utf8');
      for (const id of channelOnly) {
        const callSite = new RegExp(
          `<Claim\\s[^>]*id=["'\`]${id}["'\`]|claimText\\(\\s*["'\`]${id}["'\`]`);
        expect(text, `${file} renders the wording of ${id}, which only goes out by email`)
          .not.toMatch(callSite);
      }
    }
  });

  it('names routes that exist in this application', () => {
    /*
     * A claim registered against `/faq` when no such route exists is a claim nobody will
     * ever see fail. Checked against the route tree rather than a list, and `'*'` and
     * routes that are planned rather than built are named explicitly below.
     */
    const PLANNED = new Set(['/terms', '/about', '/faq', '/contact']);
    const routes = new Set<string>(['/']);
    const walk = (dir: string, prefix: string) => {
      for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
        if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
        if (entry.name.startsWith('(')) { walk(join(dir, entry.name), prefix); continue; }
        if (entry.name.startsWith('[')) continue;
        routes.add(`${prefix}/${entry.name}`);
        walk(join(dir, entry.name), `${prefix}/${entry.name}`);
      }
    };
    walk('app', '');

    const missing: string[] = [];
    for (const claim of CLAIMS) {
      for (const surface of claim.surfaces) {
        /*
         * A CHANNEL IS NOT A ROUTE AND NOT THIS APPLICATION'S CONCERN. `email:<name>`
         * arrived with T58 — the review request template is a public sentence that goes
         * out in an email from the console and never renders on a page here. A check
         * that demanded a route for it would be asking this repository to account for a
         * surface it does not own.
         *
         * Skipped rather than listed in PLANNED, which is for routes that will exist.
         * This one never will, and putting it there would be a promise to build a page.
         */
        if (surface.startsWith('email:')) continue;
        if (surface === '*' || routes.has(surface) || PLANNED.has(surface)) continue;
        missing.push(`${claim.id} -> ${surface}`);
      }
    }
    expect(
      missing,
      'a claim names a surface this application does not serve. Either the route is '
      + 'planned — add it to PLANNED with the work order task — or the surface is wrong.',
    ).toEqual([]);
  });
});
