/**
 * THE CONFIGURATION THIS DEPLOYMENT ACTUALLY RUNS IN.
 *
 * `tests/setup.ts` sets `NEXT_PUBLIC_PHONE = '(310) 555-0000'` and
 * `NEXT_PUBLIC_LEGAL_NAME = 'Test Registry LLC'`, so until now NO test in this
 * repository had ever run in the configuration the live site runs in — both unset. That
 * is not a small gap. It is why a whole class of failure was invisible to a green suite:
 * every screen that says "call us" rendered green against a telephone number that only
 * exists in the test harness.
 *
 * Three of those reached production. `/login` told all four audiences to telephone, on
 * every attempt, two paragraphs above its own line saying no number is published.
 * `/partner`'s primary button returned a 503 naming `NEXT_PUBLIC_LEGAL_NAME` to a
 * geriatric care manager. `/refer` told a discharge planner the phone was faster, on a
 * page whose footer printed "Telephone pending".
 *
 * These are source-level rules on purpose. What is being checked is that no sentence
 * ANYWHERE sends somebody to a telephone without first asking whether there is one —
 * a render test proves it for the screens somebody remembered to list, and the whole
 * failure was screens nobody listed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.join(__dirname, '..');

function sources(): { file: string; text: string }[] {
  const out: { file: string; text: string }[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name !== 'node_modules' && e.name !== '.next') walk(full);
      } else if (/\.tsx?$/.test(e.name)) {
        out.push({ file: path.relative(ROOT, full), text: fs.readFileSync(full, 'utf8') });
      }
    }
  };
  for (const d of ['app', 'components', 'lib']) walk(path.join(ROOT, d));
  return out;
}

/** Comments argue about the telephone; only shipped strings promise one. */
const stripped = (text: string) => text
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '');

describe('nothing sends somebody to a telephone that may not exist', () => {
  /*
   * `lib/reachUs.ts` is the one place allowed to spell these, because it is the place
   * that asks `contactResolved()` first. Everything else goes through it. Setting
   * NEXT_PUBLIC_PHONE then retires every branch at once, which is the point — no
   * sentence has to be rewritten a second time.
   */
  const ALLOWED = new Set(['lib/reachUs.ts']);

  /*
   * THE RULE IS "ASK FIRST", NOT "NEVER SAY IT".
   *
   * `app/error.tsx` and `components/Unavailable.tsx` say "call us on {phone}" and are
   * right to — they sit inside a `contactResolved()` conditional and print the number.
   * Banning the phrase would have deleted the correct uses along with the broken ones,
   * and a rule that cannot tell its own explanation from a violation gets satisfied by
   * deleting the explanation.
   *
   * So: a file may send somebody to the telephone only if that same file asks whether
   * there is one — directly, or by going through `lib/reachUs.ts`, which asks.
   */
  const ASKS = /contactResolved|telHref|contactLine|from '@\/lib\/reachUs'/;

  it('spells "call us" only in a file that asks whether there is a telephone', () => {
    const offenders = sources()
      .filter((s) => !ALLOWED.has(s.file))
      .filter((s) => /\bcall us\b/i.test(stripped(s.text)))
      .filter((s) => !ASKS.test(s.text))
      .map((s) => s.file);
    expect(offenders, 'use lib/reachUs.ts — these promise a telephone unconditionally')
      .toEqual([]);
  });

  it('does not tell anybody the phone is faster without asking either', () => {
    const offenders = sources()
      .filter((s) => !ALLOWED.has(s.file))
      .filter((s) => /phone is faster|telephone is faster/i.test(stripped(s.text)))
      .filter((s) => !ASKS.test(s.text))
      .map((s) => s.file);
    expect(offenders, '/refer said this under a footer printing "Telephone pending"')
      .toEqual([]);
  });

  it('asks contactResolved() in the helper, or the helper is a lie', () => {
    const helper = fs.readFileSync(path.join(ROOT, 'lib/reachUs.ts'), 'utf8');
    expect(helper).toContain('contactResolved()');
    // Sabotage check: every exported branch must differ between the two states.
    for (const fn of ['reachUs', 'weWillLetYouIn', 'weWillTakeItByHand',
      'weWillAnswer', 'fasterThanThisForm']) {
      expect(helper, `${fn} must have a no-telephone branch`).toMatch(
        new RegExp(`export function ${fn}[\\s\\S]{0,400}?contactResolved\\(\\)`),
      );
    }
  });
});

describe('a non-operator is never shown this deployment\'s configuration', () => {
  /*
   * `app/login/page.tsx` reasons this out for the console in as many words: the person
   * reading that page is the operator, the person reading a portal page is a household,
   * "and a configuration name is both useless to them and a thing a passer-by can make
   * this site announce." The partner sheet route was breaking that rule — it returned
   * `sheetBlockers()` verbatim, and those sentences name NEXT_PUBLIC_LEGAL_NAME and say
   * the trading name is blocked on counsel.
   */
  it('keeps sheetBlockers() out of the partner sheet response', () => {
    const route = stripped(
      fs.readFileSync(path.join(ROOT, 'app/(partner)/partner/sheet/route.ts'), 'utf8'),
    );
    expect(route, 'the blockers went back into the body').not.toMatch(
      /NextResponse\.json\(\s*\{[^}]*\bblockers\b/,
    );
    expect(route, 'the operator still needs to see why').toContain('console.error');
  });

  it('spells no NEXT_PUBLIC_ name in any string a portal visitor can read', () => {
    const offenders = sources()
      .filter((s) => s.file.startsWith('app/(client)/')
        || s.file.startsWith('app/(provider)/')
        || s.file.startsWith('app/(partner)/'))
      .filter((s) => /NEXT_PUBLIC_[A-Z_]+/.test(stripped(s.text)))
      .map((s) => s.file);
    expect(offenders).toEqual([]);
  });
});

describe('the portal screens a person lands on when nothing is filed', () => {
  it('gives /portal/documents an h1 even with no case', () => {
    /*
     * The h1 lived inside `cases.map`, so a family with a shared file and no case yet
     * got a page whose only heading was an h2. tests/portalAccessibility.test.ts could
     * not see it because its fixture always seeds a disclosure.
     */
    const page = stripped(fs.readFileSync(
      path.join(ROOT, 'app/(client)/portal/documents/page.tsx'), 'utf8',
    ));
    expect(page, 'the empty branch is gated on filed.length again')
      .not.toMatch(/cases\.length === 0 && filed\.length === 0[\s\S]{0,80}return \(\s*<Section title="Your documents" as="h1">[\s\S]*?\n  \}\n[\s\S]*?<Stack gap="lg">\s*\{cases\.map/);
    expect(page, 'no h1 outside the map').toMatch(/cases\.length === 0 \? <h1/);
  });

  it('does not bounce a provider with no record back to /login', () => {
    const offenders = sources()
      .filter((s) => s.file.startsWith('app/(provider)/'))
      .filter((s) => /if \(!(me|standing)\) redirect\('\/login'\)/.test(s.text))
      .map((s) => s.file);
    expect(offenders, 'proven infinite loop: /login sends them straight back to /pro')
      .toEqual([]);
  });

  it('says what happened when somebody signs out', () => {
    const login = fs.readFileSync(path.join(ROOT, 'app/login/page.tsx'), 'utf8');
    expect(login, "signOut redirects with ?signed-out=1 and this page must read it")
      .toContain("params['signed-out']");
  });
});
