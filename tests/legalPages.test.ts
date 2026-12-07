/**
 * The two documents a court reads, and the gate on their dates.
 *
 * THE CASE THIS IS WRITTEN AGAINST. The live WordPress property serves a terms page with
 * no terms on it, describing "wound assessment and dressing changes", "infusion therapy
 * and catheter management" and "our in-home private elderly care" as the entity's own
 * services. Nobody would list that as a marketing problem — and it is the most
 * consequential document on the property, because marketing copy can be argued as
 * puffery and terms cannot.
 *
 * So this platform's terms page exists, it is dated, it renders its claims from the
 * register rather than restating them, and § 2 enumerates what the registry does not do
 * — because enumeration is the asset in a nine-factor contest.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkLegalFreshness } from '@h-hallows/core/legalPages';
import { LEGAL_PAGES } from '@/content/legal/dates';

const ROOT = join(import.meta.dirname, '..');
const terms = readFileSync(join(ROOT, 'app/(marketing)/terms/page.tsx'), 'utf8');

/**
 * A page's source with comments gone, for asserting on the code.
 *
 * Comments have to go or these tests read the explanations: the privacy notice's note on
 * why it says nothing about HIPAA contains the word HIPAA, and the assertion is that the
 * PAGE does not.
 */
const strip = (src: string): string =>
  src.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

/**
 * …and with whitespace collapsed, for asserting on a SENTENCE.
 *
 * A paragraph in a JSX page wraps across four or five lines, so "log of every private
 * duty nursing referral" is never on one line in the source. This is the same lesson R21
 * learned the hard way: a check that reads source line by line is not reading the copy.
 */
const flatten = (src: string): string => strip(src).replace(/\s+/g, ' ');

const code = strip(terms);
const prose = flatten(terms);

describe('the dates', () => {
  it('pass the gate the build runs', () => {
    const { failures } = checkLegalFreshness(LEGAL_PAGES);
    expect(failures, 'the build would refuse to ship these pages').toEqual([]);
  });

  it('covers every page that is one', () => {
    /*
     * Derived from the route tree rather than from a list, because a third legal page
     * added next year and left out of `LEGAL_PAGES` is a page with no effective date and
     * nothing to say so.
     */
    const marketing = readdirSync(join(ROOT, 'app/(marketing)'), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => `/${e.name}`);
    const legalRoutes = marketing.filter((r) => ['/terms', '/privacy'].includes(r));
    const declared = LEGAL_PAGES.map((p) => p.route).sort();
    expect(declared).toEqual(legalRoutes.sort());
  });

  it('shows the effective date on the page itself', () => {
    // A date in a data file nobody renders is a date nobody can rely on.
    expect(code).toMatch(/TERMS\.effectiveDate/);
    expect(code).toMatch(/TERMS\.lastReviewed/);
  });
});

describe('the terms say what this business is', () => {
  it('renders its claims from the register rather than restating them', () => {
    /*
     * This page matters more than any other for that rule: a sentence in the terms that
     * has drifted from a sentence on the homepage is two accounts of the same business,
     * and the one a court reads is this one.
     */
    for (const id of [
      'statutory.referral-agency', 'model.direct-contracting', 'model.no-direction',
      'model.no-registration-fee', 'screening.board-verified', 'service.rereferral-14d',
    ]) {
      expect(code, `the terms do not render ${id}`).toContain(`id="${id}"`);
    }
  });

  it('enumerates what the registry does not do, at length', () => {
    /*
     * ENUMERATION IS THE ASSET. Each line maps to a factor a control analysis runs
     * through, and a paragraph saying "we are not an employer" is an assertion where a
     * list of the things an employer would do is evidence. Asserted as a COUNT because
     * the risk is somebody tidying nine lines into three.
     */
    const section = code.slice(code.indexOf('What we do not do'));
    const items = [...section.slice(0, 2600).matchAll(/<li>/g)].length;
    expect(items, 'the enumeration has been shortened').toBeGreaterThanOrEqual(9);
  });

  it('names the two sections counsel has to write, rather than inventing them', () => {
    /*
     * A limitation of liability drafted by engineering is a clause nobody who could
     * defend it has read, and it would be relied on by a reader who assumed somebody
     * had. The same posture as the privacy notice's unfilled commitments.
     */
    expect(code).toMatch(/Limitation of liability/);
    expect(code).toMatch(/ForCounsel/);
    expect(terms).toMatch(/Pending counsel/);
  });

  it('says the registry cannot end an engagement, which is I4', () => {
    const lower = code.toLowerCase();
    expect(lower).toMatch(/end your arrangement/);
    expect(lower, 'the page promises a replacement, which I4 forbids')
      .not.toMatch(/we will replace/);
  });

  it('describes no clinical service as its own', () => {
    /*
     * The live site's exact failure, asserted directly. Its terms page lists wound
     * assessment, infusion therapy and catheter management as the entity's services.
     */
    for (const clinical of [
      'wound', 'infusion', 'catheter', 'dressing change', 'medication administration',
      'assessment of',
    ]) {
      expect(code.toLowerCase(), `the terms describe ${clinical} as a service`)
        .not.toContain(clinical);
    }
  });
});

describe('the privacy notice covers what the forms collect', () => {
  const raw = readFileSync(join(ROOT, 'app/(marketing)/privacy/page.tsx'), 'utf8');
  const privacy = flatten(raw);

  it('explains the physician-of-record field as a statutory requirement', () => {
    /*
     * The one field on these forms a reader would reasonably assume is for marketing.
     * § 1812.524 permits a nursing referral only where the care is under a physician's
     * direction, so the field exists because a statute requires it before anybody can be
     * referred — and a notice listing it among contact details would describe it wrongly.
     */
    expect(privacy).toMatch(/physician of record is/i);
    expect(privacy).toMatch(/physician&rsquo;s direction|physician's direction/);
    expect(privacy, 'the notice does not say the field is not used to market')
      .toMatch(/not used to market/);
  });

  it('says plainly that the assignment log survives a deletion request', () => {
    /*
     * The one place "delete my data" cannot be honoured in full. § 1812.529 requires a
     * nurses' registry to keep a log of every private duty nursing referral, and it is a
     * statutory retention obligation rather than a preference. A notice promising
     * unqualified deletion would be found out at the moment somebody relied on it.
     */
    expect(privacy).toMatch(/log of every private duty nursing referral/i);
    expect(privacy).toMatch(/cannot remove it/i);
    expect(privacy, 'the notice does not say what IS in scope').toMatch(/outside that log/i);
  });

  it('asserts nothing either way about federal health-information law', () => {
    /*
     * A referral registry is very likely not a covered entity and may not be a business
     * associate, and an incorrect claim in either direction is its own problem. Counsel
     * decides the characterisation; the page describes the handling and stops. Note that
     * the live site's policy does not mention health information at all, which is worse.
     */
    expect(privacy).not.toMatch(/\bHIPAA\b/);
    expect(privacy).toMatch(/does not make a claim about which federal/);
  });
});
