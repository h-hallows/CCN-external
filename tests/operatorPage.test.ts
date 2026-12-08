/**
 * T63 — the founder page, and the one thing it must never do.
 *
 * WHY THE PAGE IS WORTH BUILDING EMPTY. Part IV.4 of the review: the operator appears on
 * the live site in exactly two places — a customer's testimonial and a blog byline. A
 * third party praises her before the business introduces her, while the site publishes a
 * film producer's name and a Kaiser neurosurgeon's name and withholds its own owner's.
 *
 * Competitors substitute institutional proxies: twenty-five years in business, five
 * hundred nurses, an AHCA number. This business has none of those and will not soon,
 * which leaves one trust currency — a named person whose reputation attaches to each
 * referral. For this buyer that is the stronger asset, and it is the only one of the two
 * that cannot be bought.
 *
 * AND THE CONSTRAINT, which the work order flags against something that already happened
 * here: an earlier session seeded prototype data with a FABRICATED operator name
 * reverse-engineered from a pen name, and it sat in a document that was about to be
 * built from. So every field is nullable, nothing is defaulted, and the page refuses to
 * render in production with a blank in it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const page = readFileSync(join(ROOT, 'app/(marketing)/about/page.tsx'), 'utf8');
const code = page.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const ORIGINAL = { ...process.env };

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL)) delete process.env[key];
  }
  Object.assign(process.env, ORIGINAL);
  vi.resetModules();
});

async function operator() {
  vi.resetModules();
  return import('@/content/operator');
}

const FILLED = {
  NEXT_PUBLIC_OPERATOR_NAME: 'A. Person',
  NEXT_PUBLIC_OPERATOR_BACKGROUND: 'Twelve years in discharge planning at two hospitals.',
  NEXT_PUBLIC_OPERATOR_LICENCE: 'RN, California, licence number on request.',
  NEXT_PUBLIC_OPERATOR_WHY: 'Because her own mother was discharged on a Friday.',
  NEXT_PUBLIC_OPERATOR_PHOTO: '/operator.jpg',
};

describe('nothing is defaulted', () => {
  it('reports every fact as unsupplied with nothing configured', async () => {
    for (const key of Object.keys(FILLED)) delete process.env[key];
    const { operatorFacts, unfilledOperatorFacts, operatorPageIsReady } = await operator();
    expect(operatorFacts()).toHaveLength(5);
    expect(unfilledOperatorFacts()).toHaveLength(5);
    expect(operatorPageIsReady()).toBe(false);
    for (const fact of operatorFacts()) {
      expect(fact.value, `${fact.id} has a default`).toBeNull();
      expect(fact.needs.length, `${fact.id} does not say what it needs`)
        .toBeGreaterThan(20);
    }
  });

  it('treats a blank value as unsupplied', async () => {
    // A dashboard field saved empty is the ordinary way one of these is mis-set, and
    // `??` would pass the empty string through as an answer.
    Object.assign(process.env, FILLED, { NEXT_PUBLIC_OPERATOR_WHY: '   ' });
    const { operatorPageIsReady, unfilledOperatorFacts } = await operator();
    expect(operatorPageIsReady()).toBe(false);
    expect(unfilledOperatorFacts().map((f) => f.id)).toEqual(['why']);
  });

  it('is ready only when all five are there', async () => {
    Object.assign(process.env, FILLED);
    const { operatorPageIsReady } = await operator();
    expect(operatorPageIsReady()).toBe(true);
  });
});

describe('the page', () => {
  it('refuses to render in production while anything is unsupplied', () => {
    /*
     * A page about a named person with gaps where the person should be is worse than no
     * page: it tells a visitor the business could not be bothered, on the one surface
     * whose entire purpose is that somebody stands behind each referral.
     */
    expect(code).toMatch(
      /if \(!operatorPageIsReady\(\) && process\.env\.NODE_ENV === 'production'\) notFound\(\)/,
    );
  });

  it('still renders in development, so she can see what she is filling in', () => {
    // The gate is NODE_ENV rather than the brand gate, because this page waits on a
    // person answering five questions about herself rather than on counsel clearing a
    // name — and it should be visible to her while she does.
    expect(code).not.toMatch(/brandBlockers/);
    expect(code).toMatch(/NODE_ENV === 'production'/);
  });

  it('marks each missing fact rather than omitting the section', () => {
    expect(code).toMatch(/data-pending=\{of\.id\}/);
    /*
     * Whitespace collapsed: the sentence wraps across two lines in the source, which is
     * the same thing R21 had to learn — a check that reads JSX line by line is not
     * reading the copy.
     */
    expect(page.replace(/\s+/g, ' '), 'the pending block does not say who can answer it')
      .toMatch(/Only she can answer this/);
  });

  it('invents nothing, asserted against the page text itself', () => {
    /*
     * The failure this file exists for, checked as a sweep rather than trusted. A
     * biography sentence hard-coded here would be indistinguishable from a true one to
     * every reader — including the next person maintaining this.
     */
    for (const invented of [
      'years of experience', 'years in business', 'dedicated to', 'passion for',
      'began her career', 'graduated', 'founded in', 'over a decade',
    ]) {
      expect(code.toLowerCase(), `the page asserts "${invented}" about her`)
        .not.toContain(invented);
    }
  });

  it('carries the one claim the page is actually for', () => {
    /*
     * Not a biography: a statement about how the work is done that a record supports.
     * `screening.board-verified` is bound to the § 1812.528 inspection record, so it
     * goes dark the month the inspections stop.
     */
    expect(code).toMatch(/id="screening\.board-verified"/);
  });

  it('is withheld from the sitemap while it 404s', () => {
    /*
     * A sitemap entry for a page that answers 404 tells a crawler the site is broken
     * rather than that the page is not ready. `tests/doors.test.ts` holds the exception
     * and checks that a withheld route genuinely refuses to render.
     */
    const site = readFileSync(join(ROOT, 'lib/site.ts'), 'utf8');
    expect(site).not.toMatch(/path: '\/about'/);
  });
});
