/**
 * Spec § 11, statutory block.
 *
 * The two verbatim texts are asserted character for character against the statute as
 * quoted in the build spec. That is a deliberate second copy: these are the operative
 * legal artifacts of the business, and the whole point is that an edit — a tidied
 * comma, a softened phrase — fails the build rather than reaching a household.
 *
 * This file is outside content/statutory/, so the lint's exception does not cover it.
 * It can quote the statute because tests are not linted copy.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_STATUTORY_TEXTS, BUSINESS_CONTACT, COMPLAINT_CONTACTS,
  COMPLAINT_CONTACTS_DOCUMENT, contactsComplete,
  isDeliverable, NURSES_REGISTRY_DISCLOSURE, ORAL_DISCLOSURE, PROVIDER_NOTICE,
  REFERRAL_AGENCY_LINE, WRITTEN_STATEMENT, WRITTEN_STATEMENT_MIN_POINT,
} from '@/content/statutory';
import { contactLine, LEGAL_NAME, legalNameResolved } from '@/lib/brand';
import { STATUTORY_VERSIONS } from '@h-hallows/core/domain';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

/*
 * WHAT A TEST IN THIS REPOSITORY CAN AND CANNOT CHECK ABOUT A VERBATIM TEXT.
 *
 * `ORAL_VERBATIM` and `WRITTEN_VERBATIM` are second copies of the strings under test,
 * maintained in the same repository by the same hand. An edit to the content module and
 * to the copy passes, so the comparison cannot catch a wrong transcription — which is
 * the only failure that matters for a text the statute fixes. It catches an accidental
 * edit to one of the two, which is worth something and is not what the test's name
 * implied.
 *
 * The transcription itself is checked by counsel. COUNSEL.md question 8 blocks delivery
 * of the two drafts, and `isDeliverable` refuses to render them — that is the control,
 * and no assertion here substitutes for it.
 *
 * What these DO check, and what is worth checking: the phrases § 1812.5095(f) quotes
 * verbatim are present; the legal name is interpolated rather than written in, so a
 * trading name decision cannot leave a stale name in a statutory text; and the status
 * is `statute` rather than `draft`, which is what makes the text deliverable at all.
 */
const ORAL_VERBATIM =
  `${LEGAL_NAME} is not the employer of the domestic worker it `
  + 'referred to you. Depending on your arrangement with the domestic worker, you may '
  + 'have employer responsibilities.';

const WRITTEN_VERBATIM =
  `${LEGAL_NAME} is not the employer of the domestic worker it `
  + 'referred to you. The domestic worker may be your employee or an independent '
  + 'contractor depending on the relationship you have with him or her. If you direct '
  + 'and control the manner and means by which the domestic worker performs his or her '
  + "work you may have employer responsibilities, including employment taxes and "
  + "workers' compensation, under state and federal law. For additional information "
  + 'contact your local Employment Development Department and the Internal Revenue '
  + 'Service.';

describe('the verbatim statutory texts', () => {
  it('oral disclosure matches § 1812.5095(f) first paragraph exactly', () => {
    expect(ORAL_DISCLOSURE.text).toBe(ORAL_VERBATIM);
    expect(ORAL_DISCLOSURE.status).toBe('statute');
  });

  it('written statement matches § 1812.5095(f) second paragraph exactly', () => {
    expect(WRITTEN_STATEMENT.text).toBe(WRITTEN_VERBATIM);
    expect(WRITTEN_STATEMENT.status).toBe('statute');
  });

  it('keeps the statutory labels the statute uses, which CCN\'s own copy may not', () => {
    // § 1812.5095(g) bars CCN from these labels; § 1812.5095(f) requires this sentence.
    expect(WRITTEN_STATEMENT.text).toContain('independent contractor');
  });
});

describe('version discipline', () => {
  it('every statutory text carries a VERSION and a LAST_REVIEWED', () => {
    for (const t of ALL_STATUTORY_TEXTS) {
      expect(t.VERSION, t.citation).toMatch(/^\d+$/);
      expect(t.LAST_REVIEWED, t.citation).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(t.citation.length, t.citation).toBeGreaterThan(5);
    }
  });

  it('every file in the directory is exported, so none can be forgotten', () => {
    const dir = new URL('../content/statutory/', import.meta.url);
    const files = readdirSync(dir)
      .filter((f) => f.endsWith('.ts') && !['index.ts', 'types.ts'].includes(f));
    const index = read('../content/statutory/index.ts');
    for (const f of files) {
      expect(index, `${f} is not re-exported from index.ts`).toContain(f.replace('.ts', ''));
    }
  });
});

describe('what is not yet deliverable', () => {
  it('the drafted texts are marked draft, so they cannot be delivered', () => {
    expect(NURSES_REGISTRY_DISCLOSURE.status).toBe('draft');
    expect(PROVIDER_NOTICE.status).toBe('draft');
    expect(isDeliverable(NURSES_REGISTRY_DISCLOSURE)).toBe(false);
    expect(isDeliverable(PROVIDER_NOTICE)).toBe(false);
  });

  it('the complaint contacts are unfilled — a guessed address sends a complaint nowhere', () => {
    expect(contactsComplete()).toBe(false);
    expect(COMPLAINT_CONTACTS.length).toBe(2);
  });

  it('no statutory text advertises the bond or a licence — § 1812.5095(i)–(j)', () => {
    for (const t of ALL_STATUTORY_TEXTS) {
      const lowered = t.text.toLowerCase();
      for (const banned of ['surety', 'bonded', 'licensed and', 'accredit']) {
        expect(lowered, t.citation).not.toContain(banned);
      }
    }
  });
});

describe('the footer carries both required lines', () => {
  it('is rendered by the marketing layout, so no page can omit it', () => {
    expect(read('../app/(marketing)/layout.tsx')).toContain('StatutoryFooter');
  });

  it('is not rendered by individual pages, which is how it would drift', () => {
    expect(read('../app/(marketing)/page.tsx')).not.toContain('StatutoryFooter');
  });

  it('composes the name from lib/brand rather than hardcoding one', () => {
    for (const f of ['oral-disclosure', 'written-statement', 'nurses-registry-disclosure',
      'provider-notice', 'referral-agency-line']) {
      const src = read(`../content/statutory/${f}.ts`);
      expect(src, `${f} hardcodes a name`).toContain('LEGAL_NAME');
    }
  });

  it('imports its text rather than retyping it', () => {
    const footer = read('../components/StatutoryFooter.tsx');
    expect(footer).toContain("from '@/content/statutory'");
    // Comments quote the statute to explain the rule; only the code may not inline it.
    const code = footer.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toContain('is a referral agency.');
  });

  it('does not decide whether the site ships — the layout does', () => {
    // This used to throw during a production build, which was right about the rule and
    // wrong about the remedy: it took the portals, the intake routes and the health
    // check down with the marketing pages, over a name waiting on a lawyer. The
    // (marketing) layout withholds the page instead, so no incomplete advertisement is
    // served and everything else still deploys.
    const code = read('../components/StatutoryFooter.tsx')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toContain('throw new Error');
    expect(read('../app/(marketing)/layout.tsx')).toContain('brandBlockers()');
  });

  it('renders the correct name, not a marketing one — § 1812.533(b)(2)', () => {
    const footer = read('../components/StatutoryFooter.tsx');
    expect(footer).toContain('REFERRAL_AGENCY_LINE.text');
    expect(footer).toContain('contactLine()');
    // DISPLAY_NAME is for marketing headings; the statute asks for the correct name.
    // Comments may explain that; the code may not use it.
    const code = footer.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toContain('DISPLAY_NAME');
  });

  it('names what is missing rather than failing silently', () => {
    const footer = read('../components/StatutoryFooter.tsx');
    expect(footer).toContain('brandBlockers');
  });
});

describe('point sizes are absolute, not inherited', () => {
  const css = read('../app/globals.css');

  it('the written statement is at least 10 point — § 1812.5095(f)', () => {
    /*
     * EVERY block for the selector, not the first one found.
     *
     * There are two — the screen rule and the one inside the print media query — and a
     * single `exec` finds whichever comes first. A sabotage that removed `font-size`
     * from the screen rule left this green on the print rule, which is the statute
     * holding on paper and not on the screen a household reads it on.
     */
    expect(WRITTEN_STATEMENT_MIN_POINT).toBe(10);
    const blocks = [...css.matchAll(/\.statutory-written-statement\s*\{([^}]*)\}/g)]
      .map((m) => m[1]!);
    expect(blocks.length, 'no rule for .statutory-written-statement at all')
      .toBeGreaterThan(0);
    for (const block of blocks) {
      const size = /font-size:\s*(\d+)pt/.exec(block);
      expect(size, `a .statutory-written-statement block declares no pt size: ${block.trim()}`)
        .toBeTruthy();
      expect(Number(size![1])).toBeGreaterThanOrEqual(WRITTEN_STATEMENT_MIN_POINT);
    }
  });

  it('and something applies that class, which nothing did', () => {
    /*
     * THE RULE EXISTED AND WAS USED BY NOTHING.
     *
     * The assertion above is about a CSS declaration. `.statutory-written-statement`
     * appeared in globals.css, declared 11pt, and no component referenced it — while
     * the panel that actually renders the written statement to a household used
     * `var(--step--1)`, which is relative to a fluid root and can resolve below ten
     * points. So the test passed and the statute did not hold, which is the shape this
     * file exists to catch and did not.
     *
     * Stated as a search over the rendering surfaces rather than as a snapshot: the
     * question is whether anything applies it, and the answer must not depend on which
     * file it is applied in.
     */
    const SURFACES = [
      '../app/(client)/portal/documents/page.tsx',
      '../app/(provider)/pro/documents/page.tsx',
      '../components/StatutoryFooter.tsx',
    ];
    const applied = SURFACES.filter((f) =>
      read(f).replace(/\/\*[\s\S]*?\*\//g, '').includes('statutory-written-statement'));
    expect(
      applied,
      'globals.css declares .statutory-written-statement and no component applies it, '
      + 'so the § 1812.5095(f) point size is a rule nothing uses',
    ).not.toEqual([]);
  });



  it('the footer is at least 6 point — § 1812.5095(h)', () => {
    const match = /\.statutory\s*\{[^}]*font-size:\s*(\d+)pt/.exec(css);
    expect(match, 'no absolute pt size declared for the footer').toBeTruthy();
    expect(Number(match![1])).toBeGreaterThanOrEqual(6);
  });

  it('declares them in points, not rem — a rem can inherit smaller down a nesting chain', () => {
    expect(css).not.toMatch(/\.statutory\s*\{[^}]*font-size:\s*[\d.]+rem/);
  });
});

describe('the brand is a token, not a literal', () => {
  it('composes the statutory texts from the configured legal name', () => {
    expect(legalNameResolved()).toBe(true);
    expect(ORAL_DISCLOSURE.text.startsWith(LEGAL_NAME)).toBe(true);
    expect(WRITTEN_STATEMENT.text.startsWith(LEGAL_NAME)).toBe(true);
    expect(REFERRAL_AGENCY_LINE.text).toBe(`${LEGAL_NAME} is a referral agency.`);
  });

  it('gives the footer a contact line, satisfying § 1812.533(b)(2)', () => {
    expect(contactLine().length).toBeGreaterThan(0);
  });

  it('still records BUSINESS_CONTACT as superseded by lib/brand', () => {
    // Kept so an older import does not silently resolve to something shippable.
    expect(isDeliverable(BUSINESS_CONTACT)).toBe(false);
  });
});

/**
 * No screen may put a draft or unfilled statutory text in front of anybody.
 *
 * This is a regression test for something that shipped. `isDeliverable` grades every
 * text — 'statute' and 'approved' may be shown, 'draft' and 'unfilled' may not — and
 * only StatutoryFooter consulted it. The household and provider document screens did
 * not, so the § 1812.533(b)(4) complaint contacts, which are 'unfilled' with an empty
 * body, rendered as a "Read it" panel containing nothing: a required disclosure shown
 * as though it existed and said nothing at all. Two drafts rendered as settled text.
 *
 * Showing a draft is worse than showing nothing, because the reader cannot tell.
 */
describe('a draft never reaches a reader', () => {
  const root = new URL('..', import.meta.url).pathname;

  function read(file: string): string {
    return readFileSync(join(root, file), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
  }

  it('the gate still grades them the way this test assumes', () => {
    // If the statuses change, this file should fail rather than quietly assert nothing.
    expect(isDeliverable(COMPLAINT_CONTACTS_DOCUMENT)).toBe(false);
    expect(isDeliverable(NURSES_REGISTRY_DISCLOSURE)).toBe(false);
    expect(isDeliverable(PROVIDER_NOTICE)).toBe(false);
    expect(isDeliverable(ORAL_DISCLOSURE)).toBe(true);
    expect(isDeliverable(WRITTEN_STATEMENT)).toBe(true);
  });

  it('lib/documents.ts withholds the body of anything undeliverable', () => {
    const src = read('lib/documents.ts');
    expect(src).toContain('isDeliverable(source)');
    // The body is only ever copied across behind that check.
    expect(src).toMatch(/text:\s*deliverable\s*\?\s*source\.text\s*:\s*''/);
  });

  it('every screen that renders a statutory body checks first', () => {
    for (const file of [
      'app/(client)/portal/documents/page.tsx',
      'app/(provider)/pro/documents/page.tsx',
    ]) {
      const src = read(file);
      const rendersBody = /\{d\.text\}|\{PROVIDER_NOTICE\.text\}/.test(src);
      if (!rendersBody) continue;
      expect(
        /d\.deliverable|isDeliverable\(/.test(src),
        `${file} renders a statutory body without checking it may be shown`,
      ).toBe(true);
    }
  });
});

/**
 * The phrases the statute fixes, and the properties a repository CAN check.
 *
 * § 1812.5095(f) quotes two sentences verbatim. Those are the fragments a transcription
 * error would break, and unlike a whole-string comparison against a copy in this
 * repository they are fixed by the statute rather than by this file.
 */
describe('the statutory texts, by what is actually checkable', () => {
  it('contains the sentence § 1812.5095(f) quotes about employer responsibilities', () => {
    for (const text of [ORAL_DISCLOSURE.text, WRITTEN_STATEMENT.text]) {
      expect(text).toContain('is not the employer of the domestic worker it referred to you');
    }
  });

  it('interpolates the legal name rather than writing one in', () => {
    /*
     * The failure this prevents is specific and live: COUNSEL.md question 14 blocks the
     * trading name, so `LEGAL_NAME` will change. A name written into a statutory text
     * would go stale there and nowhere else, in the one place where being wrong about
     * who the registry is matters most — § 1812.533(b)(4) and HSC § 1726(b) are both
     * about the name.
     */
    const sources = [
      read('../content/statutory/oral-disclosure.ts'),
      read('../content/statutory/written-statement.ts'),
    ];
    for (const src of sources) {
      expect(src).toContain('LEGAL_NAME');
      expect(src, 'a statutory text starts with a literal name').not.toMatch(
        /^\s*'[A-Z][a-z]+ (Nursing|Concierge|Registry)/m);
    }
    for (const text of [ORAL_DISCLOSURE.text, WRITTEN_STATEMENT.text]) {
      expect(text.startsWith(LEGAL_NAME), 'the text does not open with the legal name')
        .toBe(true);
    }
  });

  it('marks the two reproduced texts as statute, which is what makes them deliverable', () => {
    // `status: 'statute'` means nobody may edit it. The drafts are a different status
    // and `isDeliverable` refuses them — the control for a wrong transcription is
    // counsel, question 8, not an assertion in this file.
    expect(ORAL_DISCLOSURE.status).toBe('statute');
    expect(WRITTEN_STATEMENT.status).toBe('statute');
    expect(isDeliverable(ORAL_DISCLOSURE)).toBe(true);
    expect(isDeliverable(WRITTEN_STATEMENT)).toBe(true);
  });

  it('keeps the drafts undeliverable, which is the control the comparison is not', () => {
    for (const draft of [NURSES_REGISTRY_DISCLOSURE, PROVIDER_NOTICE]) {
      expect(draft.status, `${draft.citation} is no longer a draft — has counsel signed it off?`)
        .toBe('draft');
      expect(isDeliverable(draft)).toBe(false);
    }
  });
});

/**
 * The version numbers in core and the texts here must agree.
 *
 * `STATUTORY_VERSIONS` lives in `@h-hallows/core/domain` because
 * `disclosures.statutory_versions` is written by the CONSOLE, inside the referral
 * transaction, and the console has no copy of these texts. The texts are content and
 * belong here; the numbers are a fact about the compliance record and belong where both
 * applications read it from.
 *
 * Two copies of a number is one number too many unless something compares them. Bumping
 * a text means bumping both, and this says so by name.
 */
describe('the statutory version map agrees with the texts', () => {
  it.each([
    ['oral', () => ORAL_DISCLOSURE],
    ['written', () => WRITTEN_STATEMENT],
    ['nurses_registry', () => NURSES_REGISTRY_DISCLOSURE],
    ['provider_notice', () => PROVIDER_NOTICE],
  ] as const)('%s', (key, source) => {
    expect(
      STATUTORY_VERSIONS[key as keyof typeof STATUTORY_VERSIONS],
      `core's STATUTORY_VERSIONS.${key} and this text's own VERSION have diverged — `
      + 'bumping a statutory text means bumping both',
    ).toBe(source().VERSION);
  });

  it('names every text the portal renders', () => {
    // A key missing from the map means `versionOf` silently falls through to the text's
    // own constant, which is the fallback for rows written before core 0038 and not a
    // thing to reach by omission.
    for (const key of ['oral', 'written', 'nurses_registry', 'complaints']) {
      expect(
        STATUTORY_VERSIONS[key as keyof typeof STATUTORY_VERSIONS],
        `no version in core for the ${key} document`,
      ).toBeTruthy();
    }
  });
});
