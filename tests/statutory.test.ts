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
  COMPLAINT_CONTACTS_DOCUMENT, contactsComplete, complaintContactsFor,
  complaintContactsText, countyOf,
  isDeliverable, NURSES_REGISTRY_DISCLOSURE, ORAL_DISCLOSURE, PROVIDER_NOTICE,
  REFERRAL_AGENCY_LINE, WRITTEN_STATEMENT, WRITTEN_STATEMENT_MIN_POINT,
} from '@/content/statutory';
import { contactLine, LEGAL_NAME, legalNameResolved } from '@/lib/brand';
import {
  hasTextToDeliver, STATUTORY_STATUS, STATUTORY_VERSIONS,
} from '@h-hallows/core/domain';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

/*
/*
 * WHAT A TEST IN THIS REPOSITORY CAN AND CANNOT CHECK ABOUT A VERBATIM TEXT.
 *
 * It used to compare `ORAL_DISCLOSURE.text` and `WRITTEN_STATEMENT.text` against
 * `ORAL_VERBATIM` and `WRITTEN_VERBATIM` — second copies of the same strings, written in
 * this file by the same hand on the same afternoon. An edit to the module and to its copy
 * passed, so the comparison could not catch a wrong transcription, which is the only
 * failure that matters for a text the statute fixes. The file said exactly that in a
 * comment and kept comparing anyway, which is the shape of a note standing in for a fix.
 *
 * The statute is now held in ONE place: `content/statutory/sources/`, one file per
 * section, each carrying the Legislative Counsel URL it was transcribed from, the
 * retrieval date and the amendment note, in the statute's own form — typographic
 * quotation marks, and "(Name of agency)" where the module interpolates `LEGAL_NAME`.
 *
 * That is still a copy; nothing in a repository can be the statute. What changed is that
 * verifying it is reading one page and comparing two blocks of text, rather than reading
 * a TypeScript string concatenation and trusting your eye. And the comparison now has a
 * direction: the module is checked against the transcription, so an edit to the module
 * alone fails, and an edit to the transcription alone fails too.
 *
 * The two differences `asDelivered` accounts for are the agency-name placeholder and the
 * punctuation form. Everything else must match character for character.
 */
const SOURCES = new URL('../content/statutory/sources/', import.meta.url);

function statute(file: string, marker: string): string {
  const text = readFileSync(new URL(file, SOURCES), 'utf8');
  const fence = marker.replace(/[.()[\]]/g, (c) => `\\${c}`);
  const block = new RegExp(`---BEGIN ${fence}---([\\s\\S]*?)---END ${fence}---`).exec(text);
  if (!block) throw new Error(`no ${marker} block in content/statutory/sources/${file}`);
  return block[1]!.trim();
}

/** The statements a subdivision sets out in quotation marks, in the order it prints them. */
function quoted(block: string): string[] {
  return [...block.matchAll(/“([\s\S]*?)”/g)].map((m) => m[1]!);
}

/**
 * A statutory statement in the form a module may hold it.
 *
 * Two substitutions and no others. The statute prints the agency's name as a placeholder
 * and uses typographic punctuation; the modules interpolate `LEGAL_NAME` and use the
 * ASCII forms, which is the right call for a string a database stores and a browser
 * renders in whatever font it has. Anything beyond these two is a transcription
 * difference and must fail.
 */
function asDelivered(statement: string): string {
  return statement
    .replace('(Name of agency)', LEGAL_NAME)
    .replace(/’/g, "'")
    .replace(/[“”]/g, '"');
}

describe('the verbatim statutory texts, against the transcribed statute', () => {
  const f = statute('civ-1812.5095.txt', '(f)');
  const statements = quoted(f);

  it('transcribes both of the statements § 1812.5095(f) sets out', () => {
    // Two, in order: the one communicated orally before the referral, and the one
    // mailed within three business days. A transcription that lost one would otherwise
    // leave the next two assertions comparing against whichever survived.
    expect(statements).toHaveLength(2);
  });

  it('oral disclosure is the first of them, word for word', () => {
    expect(ORAL_DISCLOSURE.text).toBe(asDelivered(statements[0]!));
    expect(ORAL_DISCLOSURE.status).toBe('statute');
  });

  it('written statement is the second of them, word for word', () => {
    expect(WRITTEN_STATEMENT.text).toBe(asDelivered(statements[1]!));
    expect(WRITTEN_STATEMENT.status).toBe('statute');
  });

  it('keeps the statutory labels the statute uses, which our own copy may not', () => {
    // § 1812.5095(g) bars the registry from these labels; (f) requires this sentence.
    expect(WRITTEN_STATEMENT.text).toContain('independent contractor');
    expect(statements[1]).toContain('independent contractor');
  });

  it('keeps the provenance that makes the transcription checkable at all', () => {
    /*
     * Without a URL and a date this is two strings in one repository agreeing with each
     * other again, which is the arrangement it replaced. Asserted so that dropping the
     * header is a failing build rather than a tidier file.
     */
    for (const file of ['civ-1812.5095.txt', 'civ-1812.524-533.txt']) {
      const text = readFileSync(new URL(file, SOURCES), 'utf8');
      expect(text, `${file} names no source`).toContain('leginfo.legislature.ca.gov');
      expect(text, `${file} records no retrieval date`).toMatch(/Retrieved \d+ \w+ \d{4}/);
      expect(text, `${file} records no amendment note`).toMatch(/Amended by Stats\./);
    }
  });

  it('(f) and (g) share a trigger, which is what reconciles them', () => {
    /*
     * The reasoning `written-statement.ts` relies on, asserted instead of asserted in a
     * comment. (f) mandates a statement containing "independent contractor"; (g) forbids
     * specifying that a worker is an independent contractor. They are reconcilable
     * because both subdivisions open on the same condition — so either the referral is
     * one (f) governs and the wording is mandatory, or it is not and (g) does not reach
     * it either. If an amendment separates the triggers, this fails, and the superset
     * posture in README.md has to be argued again.
     */
    const TRIGGER = 'An employment agency referring a domestic worker to a job';
    expect(f.startsWith(TRIGGER), '§ 1812.5095(f) no longer opens on that condition')
      .toBe(true);
    expect(statute('civ-1812.5095.txt', '(g)').startsWith(TRIGGER),
      '§ 1812.5095(g) no longer opens on that condition').toBe(true);
  });
});

describe('the Chapter 7 words the residence disclosure borrows', () => {
  /*
   * A remediation note recorded that "self-employed" in `nurses-registry-disclosure.ts`
   * was ours rather than the statute's, and that it should be struck as a § 1812.5095(g)
   * exposure. § 1812.533(b)(4) does not contain the word — but it does not define the
   * service either; it incorporates § 1812.524(a), which contains it, and (c) again.
   * Striking it would have made the draft describe something other than the service
   * Chapter 7 governs.
   *
   * So the word's source is asserted here. If an amendment removes it from § 1812.524,
   * this fails and the disclosure has to be rewritten — which is the right way round.
   */
  it('§ 1812.524 defines the service as a self-employed one, twice', () => {
    expect(statute('civ-1812.524-533.txt', '1812.524(a)'))
      .toContain('private duty, self-employed');
    expect(statute('civ-1812.524-533.txt', '1812.524(c)'))
      .toContain('a self-employed nurse');
    expect(NURSES_REGISTRY_DISCLOSURE.text).toContain('self-employed private duty nurse');
  });

  it("reproduces § 1812.533(b)(4) required content in the statute's own phrases", () => {
    const b4 = statute('civ-1812.524-533.txt', '1812.533(b)(4)');
    for (const phrase of ['the services of a home health agency', 'registry only']) {
      expect(b4, 'the transcription lost a required phrase').toContain(phrase);
    }
    expect(NURSES_REGISTRY_DISCLOSURE.text)
      .toContain('does not perform the services of a home health agency');
    expect(NURSES_REGISTRY_DISCLOSURE.text).toContain("nurses' registry only");
  });

  it('§ 1812.524(b) is why which chapter governs is a real question', () => {
    /*
     * The textual basis for COUNSEL.md question 20, kept where the suite can see it. A
     * registry referring for nurses' employment OTHER than private duty nursing must
     * comply with Chapters 1 and 2 "with respect to those referrals" — which reads as
     * Chapter 7 governing alone where the referral IS private duty nursing, and so as
     * § 1812.5095 not reaching it. The build still delivers the superset;
     * core's `src/domain/disclosurePosture.ts` is where that decision now lives, with
     * the narrower posture declared beside it so the answer is a one-line change.
     */
    const b = statute('civ-1812.524-533.txt', '1812.524(b)');
    expect(b).toContain('other than private duty nursing');
    expect(b).toContain('with respect to those referrals');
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

  /*
   * THE STATUSES, held in step the same way and for a sharper reason.
   *
   * `STATUTORY_STATUS` in core is what lets the console refuse to record a delivery of
   * the complaint contacts, whose text is an empty string because nobody has supplied
   * the two addresses. The console has no copy of these files, so without the map it
   * could only ask whether a row existed.
   *
   * This is the assertion that makes filling the contacts in work. `COMPLAINT_CONTACTS_
   * DOCUMENT.status` is DERIVED — `contactsComplete() ? 'approved' : 'unfilled'` — so
   * the moment counsel supplies the addresses this test fails, naming core, and the map
   * has to be bumped before the console will record a delivery. Without it the contacts
   * could be filled in, the portal would start serving the document, and the console
   * would go on refusing to record that anybody had been given it.
   */
  it.each([
    ['oral', () => ORAL_DISCLOSURE],
    ['written', () => WRITTEN_STATEMENT],
    ['nurses_registry', () => NURSES_REGISTRY_DISCLOSURE],
    ['provider_notice', () => PROVIDER_NOTICE],
    ['complaints', () => COMPLAINT_CONTACTS_DOCUMENT],
    ['referral_agency_line', () => REFERRAL_AGENCY_LINE],
  ] as const)('%s status', (key, source) => {
    expect(
      STATUTORY_STATUS[key as keyof typeof STATUTORY_STATUS],
      `core's STATUTORY_STATUS.${key} and this text's own status have diverged. The `
      + 'console reads core to decide whether a delivery can be recorded at all, so '
      + 'these two disagreeing means it is refusing or allowing the wrong thing.',
    ).toBe(source().status);
  });

  it('agrees with isDeliverable about what the portal will serve', () => {
    /*
     * The two words mean different things on purpose: core's `hasTextToDeliver` asks
     * whether a human could have handed it over, and this repository's `isDeliverable`
     * asks whether the PORTAL will serve it, which a draft fails. So the implication
     * runs one way only — anything the portal serves must have text, and plenty with
     * text is not served. Asserting the stronger thing would be asserting that drafts
     * are undeliverable, which is the reading that stops every nursing referral.
     */
    for (const [key, text] of [
      ['oral', ORAL_DISCLOSURE], ['written', WRITTEN_STATEMENT],
      ['nurses_registry', NURSES_REGISTRY_DISCLOSURE], ['provider_notice', PROVIDER_NOTICE],
      ['complaints', COMPLAINT_CONTACTS_DOCUMENT],
    ] as const) {
      if (isDeliverable(text)) {
        expect(hasTextToDeliver(key as never), `${key} is served and has no text`)
          .toBe(true);
      }
    }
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

/**
 * The § 1812.533(b)(4) contacts, and the three ways filling them in would have failed.
 *
 * They are unfilled, which is counsel's item — a guessed address on a statutory
 * complaint notice sends a complaint nowhere while looking like it works. What was wrong
 * was the shape around them, and all three faults were of the same kind: the control
 * existed and the act of using it would not have reached anybody.
 */
describe('the complaint contacts', () => {
  it('composes the document from the contacts rather than beside them', () => {
    /*
     * `COMPLAINT_CONTACTS` was an array nothing rendered and the document's `text` was
     * an empty string typed in by hand. The household's screen reads the document. So
     * an operator could have filled in both addresses, watched `contactsComplete()`
     * return true, and shown a patient a blank panel.
     */
    const filled = [
      { body: 'A body', address: '1 Street, Town, CA 90000', telephone: '(000) 000-0000' },
      { body: 'Another body', address: '2 Street, Town, CA 90001', telephone: '(000) 000-0001' },
    ];
    const text = complaintContactsText(filled);
    for (const c of filled) {
      expect(text).toContain(c.body);
      expect(text).toContain(c.address);
      expect(text).toContain(c.telephone);
    }
  });

  it('composes nothing at all while any contact is incomplete', () => {
    // Half a notice is the failure this is about. A body with no address is a reader
    // told where to complain and not how.
    expect(complaintContactsText([
      { body: 'A body', address: '', telephone: '(000) 000-0000' },
    ])).toBe('');
    expect(complaintContactsText(COMPLAINT_CONTACTS)).toBe('');
  });

  it('derives both the text and the status in the source, not in the values', () => {
    /*
     * ASSERTED AT THE SOURCE BECAUSE THE DATA IS BLANK, AND THAT IS THE WHOLE PROBLEM.
     *
     * Two sabotages — putting `text: ''` and `status: 'unfilled'` back as literals —
     * both stayed GREEN. They had to: the contacts are empty, so the derived values and
     * the hardcoded ones are identical today. Every behavioural assertion about these
     * two fields is unreachable until somebody fills the addresses in, which is exactly
     * the state the faults were introduced in and survived.
     *
     * So the derivation itself is the assertion. It is a weaker kind of test and it is
     * the only kind available here: the composition is checked for real against filled
     * contacts above, and this stops the composed value being bypassed.
     */
    const src = readFileSync(
      new URL('../content/statutory/complaint-contacts.ts', import.meta.url), 'utf8',
    ).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

    expect(src, 'the document text is a literal again, not composed from the contacts')
      .toMatch(/text:\s*complaintContactsText\(/);
    expect(src, 'the status is a literal again, not derived from the contacts')
      .toMatch(/status:\s*contactsComplete\(\)\s*\?/);
  });

  it('derives the status from the contacts, so neither half can be forgotten', () => {
    expect(contactsComplete()).toBe(false);
    expect(COMPLAINT_CONTACTS_DOCUMENT.status).toBe('unfilled');
    expect(isDeliverable(COMPLAINT_CONTACTS_DOCUMENT)).toBe(false);
    // And the body is withheld regardless, which is the belt to that brace.
    expect(COMPLAINT_CONTACTS_DOCUMENT.text).toBe('');
  });

  it('names a district attorney by county, never one for everybody', () => {
    /*
     * § 1812.533(b)(4) says "the LOCAL district attorney" — local to the patient's
     * residence. This file named the County of Los Angeles for every patient. All nine
     * of core's areas are in that county, so it is right today and silently wrong for
     * the first household outside it, and `cr_area` is free text precisely so an
     * operator can record one.
     */
    expect(countyOf('brentwood')).toBe('los_angeles');
    expect(complaintContactsFor('malibu')).not.toBeNull();

    // "Elsewhere in the area" is the operator saying they will write one in.
    expect(countyOf('other')).toBeNull();
    expect(complaintContactsFor('other')).toBeNull();

    // And anything an operator typed. No fallback: a patient whose county is not known
    // gets no document, not another county's district attorney.
    for (const area of ['La Cañada', 'Ventura', '', null, undefined]) {
      expect(countyOf(area), `${String(area)} resolved to a county`).toBeNull();
      expect(complaintContactsFor(area)).toBeNull();
    }
  });

  it('has a contact for the statewide body and the local one, in that order of fixity', () => {
    // Two bodies, as the statute names two. The Department of Consumer Affairs is the
    // same for every patient in California; the district attorney is the one that moves.
    expect(COMPLAINT_CONTACTS).toHaveLength(2);
    expect(COMPLAINT_CONTACTS[0]!.body).toContain('District Attorney');
    expect(COMPLAINT_CONTACTS[1]!.body).toContain('Department of Consumer Affairs');
  });
});
