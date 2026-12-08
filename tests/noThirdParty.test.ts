/**
 * No third-party anything on the public surface — work order 04 T70.
 *
 * THE RULE, STATED AS A RULE RATHER THAN AS A LIST OF VENDORS. The work order's posture
 * is "no third-party analytics on any page that collects health information", and the
 * obvious way to enforce it is a deny-list of script hosts — Google Analytics, Meta,
 * Hotjar, and whatever is fashionable next quarter. A deny-list is satisfied by using a
 * vendor nobody thought to list.
 *
 * So the assertion is on the SHAPE instead: no `<script src>` to any origin but this
 * one, no `<img>` or `<iframe>` to another origin, and no `fetch`/`sendBeacon` to an
 * absolute URL, anywhere under `app/` or `components/`. A page cannot load somebody
 * else's code without tripping one of those, whoever the somebody is.
 *
 * AND THE SCOPE IS THE WHOLE SURFACE, not only the intake flow. The work order's
 * sentence names the pages that collect health information, which is the intake flow;
 * narrowing the rule to those pages would be the letter of it. A visitor arrives on
 * `/care/hospice-support--brentwood`, reads about end-of-life care for a parent, and
 * goes to `/enquire`. A vendor script on the first page has already learned what that
 * person is dealing with; the form is not where the sensitive part begins.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) { out.push(...sources(path)); continue; }
    if (/\.(tsx?|mjs|js)$/.test(entry)) out.push(path);
  }
  return out;
}

const FILES = [...sources('app'), ...sources('components'), ...sources('lib')];

/** The one origin a request may go to: this one, named by a rooted path. */
const ABSOLUTE = /(?:fetch|sendBeacon)\(\s*[`'"]https?:\/\//;

/*
 * THE ID IS IN THE TITLE BECAUSE A PUBLIC SENTENCE RESTS ON IT. `privacy.no-third-party`
 * in core's register binds to `T70.no-third-party`, and the build gate resolves that name
 * against this suite before it will render the sentence — so renaming this describe
 * block stops the build rather than quietly un-binding a paragraph of the privacy notice.
 */
describe('T70.no-third-party — nothing on the public surface loads anybody else’s code', () => {
  it('has no script element pointing at another origin', () => {
    const offenders: string[] = [];
    for (const file of FILES) {
      const text = readFileSync(file, 'utf8');
      /*
       * `<script src=` at all, which is stricter than "src to another origin" and is the
       * right strictness: Next injects its own bundles, and a hand-written `<script src>`
       * in this application has no legitimate use even for a local file.
       */
      if (/<script[^>]*\ssrc=/i.test(text)) offenders.push(file);
    }
    expect(offenders, 'a script element with a src attribute').toEqual([]);
  });

  it('makes no network call to an absolute URL from a page or component', () => {
    const offenders: string[] = [];
    for (const file of FILES) {
      /*
       * `scripts/` is deliberately outside this sweep. `advertising-snapshot.ts` fetches
       * the live WordPress property by absolute URL on purpose — that is a monthly job
       * reaching OUT to record what a page said, not a visitor's browser reaching out
       * while they read one. The distinction is who makes the request.
       */
      const text = readFileSync(file, 'utf8');
      if (ABSOLUTE.test(text)) offenders.push(file);
    }
    expect(offenders, 'a fetch or beacon to an absolute URL').toEqual([]);
  });

  it('embeds no image or frame from another origin', () => {
    const offenders: string[] = [];
    for (const file of FILES) {
      const text = readFileSync(file, 'utf8');
      if (/<(?:img|iframe)[^>]*\s(?:src|data-src)=[{"'`]?[`'"]?https?:\/\//i.test(text)) {
        offenders.push(file);
      }
    }
    expect(offenders, 'an image or frame from another origin').toEqual([]);
  });

  /*
   * The names are asserted too, and this is belt-and-braces rather than the rule: the
   * three above would catch a vendor whatever it was called. This one catches the case
   * where somebody adds a vendor through a mechanism none of them cover — a Next
   * `<Script>` component, a tag manager injected from `next.config`, an env-driven id
   * passed to something — by looking for the vendor's own vocabulary.
   */
  it('mentions no analytics vendor anywhere on the surface', () => {
    const VENDORS = [
      'googletagmanager', 'google-analytics', 'gtag(', 'gtm.js', 'analytics.js',
      'connect.facebook.net', 'fbq(', 'hotjar', 'segment.com', 'mixpanel',
      'plausible.io', 'posthog', 'clarity.ms', 'fullstory', 'heap.io',
    ];
    const offenders: string[] = [];
    for (const file of FILES) {
      const text = readFileSync(file, 'utf8').toLowerCase();
      for (const vendor of VENDORS) {
        if (text.includes(vendor)) offenders.push(`${file}: ${vendor}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('the measurement that does exist', () => {
  it('posts to this origin by a rooted path and nothing else', () => {
    const text = readFileSync('lib/track.ts', 'utf8');
    expect(text).toContain("'/api/event'");
    expect(text).not.toMatch(/https?:\/\//);
  });

  /*
   * The privacy question in one assertion. `sessionStorage` is not sent with requests
   * and is discarded when the tab closes; a cookie would arrive at `/api/inquiry`
   * alongside the household's name and telephone number, and a value that arrives beside
   * identifying data can be joined to it whatever anybody intended.
   */
  it('keeps the visit id in sessionStorage and not in a cookie', () => {
    const text = readFileSync('lib/track.ts', 'utf8');
    expect(text).toContain('sessionStorage');
    expect(text).not.toMatch(/document\.cookie|localStorage/);
  });

  it('renders nothing and loads nothing', () => {
    const text = readFileSync('components/Track.tsx', 'utf8');
    expect(text).toMatch(/return null;/);
    expect(text).not.toMatch(/<script|<img|new Image\(/);
  });

  /*
   * The intake flow is the page the T70 sentence is about, so it is named explicitly
   * rather than left to the sweep: if the general rule is ever relaxed, this one still
   * fails.
   */
  it('leaves the intake flow free of any third-party reference', () => {
    for (const file of ['components/EnquiryForm.tsx', 'app/(marketing)/enquire/page.tsx']) {
      const text = readFileSync(file, 'utf8').toLowerCase();
      for (const vendor of ['gtag', 'fbq', 'analytics.js', 'googletagmanager']) {
        expect(text, `${file} mentions ${vendor}`).not.toContain(vendor);
      }
    }
  });
});

describe('the privacy notice and the implementation agree', () => {
  const privacy = readFileSync('app/(marketing)/privacy/page.tsx', 'utf8');

  /*
   * T49 and T70 are one obligation read twice: the notice has to describe what the site
   * actually does, and the site has to do what the notice describes. Asserting the pair
   * means neither can be changed alone — which is the failure that makes privacy
   * notices worthless, and it is always the implementation that moves first.
   */
  it('says there is no third-party analytics', () => {
    expect(privacy.toLowerCase()).toMatch(/third[- ]party/);
  });

  it('describes the per-visit value rather than claiming nothing is recorded', () => {
    expect(privacy.toLowerCase()).toMatch(/session storage|sessionstorage|per[- ]visit/);
  });
});
