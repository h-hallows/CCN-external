/**
 * A page tells a visitor what is missing. It does not tell them what to type.
 *
 * WHAT HAPPENED. `/pricing` and `/privacy` both render marked placeholders where a fact
 * nobody has decided would go, which is deliberate and right — an invented percentage
 * or an invented retention period is a promise nobody made, and lib/feeSchedule.ts and
 * lib/site.ts both argue the case at length. Each placeholder also named the environment
 * variable that fills it, on the reasoning that "anybody looking at the deployment knows
 * what to do rather than only that something is absent".
 *
 * That reasoning was about a deployer. These are the two most public pages on the site.
 * A household looking for the price § 1812.527 requires us to post read
 * `NEXT_PUBLIC_FEE_PCT`, and a Californian exercising a right to see what is held about
 * them was given `NEXT_PUBLIC_PRIVACY_REQUESTS` as the address to send it to.
 *
 * It was never a secret — every one of these names is in this repository, which is
 * public, and `/api/health` lists the unfilled ones on purpose. The rule is about
 * audience, not confidentiality: the deployer's half belongs on the deployment's own
 * surfaces, and the visitor's half is "what is missing and who may decide it", which
 * both pages still say in full.
 *
 * So: no configuration variable may be named in anything that renders.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(import.meta.dirname, '..');

/** Everything that renders. `lib/` is excluded: it holds the names, by design. */
const RENDERING_DIRS = ['app', 'components'];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return walk(full);
    return /\.tsx?$/.test(full) ? [full] : [];
  });
}

/**
 * Comments removed, so that writing ABOUT a variable in an explanation is still allowed
 * — most of the files here have to explain why they no longer print one.
 *
 * Block comments go wholesale. A line comment is only recognised when `//` opens the
 * line, because a URL in JSX contains `//` and a stripper that treated that as a comment
 * would eat the rest of the line and quietly stop checking it. The cost is that a
 * TRAILING `// NEXT_PUBLIC_…` comment is reported as if it rendered; the fix is to put
 * the remark on its own line, and a test that is slightly too strict about where a
 * comment sits is the right side to err on here.
 */
function rendered(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !/^\s*\/\//.test(line))
    .join('\n');
}

/**
 * The one file under `app/` that may name a variable, and why.
 *
 * `/api/health` is a JSON diagnostic rather than a page: it has no reader who is not
 * looking at the deployment, and reporting which variables are unfilled is the job it
 * was given when those names were taken off /pricing and /privacy. It is listed here by
 * name so that the exemption is a decision rather than a hole in a regular expression,
 * and `tests/publicApi.test.ts` pins its whole key set independently.
 */
const MAY_NAME_A_VARIABLE: Record<string, string> = {
  [join('app', 'api', 'health', 'route.ts')]:
    'A deployment diagnostic, not copy. It reports the unfilled variables by name'
    + ' because that is where the names went when the pages stopped printing them.',
};

const files = RENDERING_DIRS
  .flatMap((d) => walk(join(ROOT, d)))
  .map((f) => relative(ROOT, f))
  .sort();

/** A variable named outright, anywhere other than an actual read of it. */
const NAMED_LITERAL = /(?<!process\.env\.)NEXT_PUBLIC_[A-Z0-9_]+/;

/**
 * A variable named through the data. This is how both leaks actually happened: the name
 * was a field on the commitment object, so no page contained the string at all and
 * grepping for `NEXT_PUBLIC_` found nothing on either page.
 */
const NAMED_VIA_FIELD = /(?<!process)\.env\b/;

describe('nothing that renders names a configuration variable', () => {
  it('found the files', () => {
    expect(files.length).toBeGreaterThan(20);
    expect(files).toContain(join('app', '(marketing)', 'pricing', 'page.tsx'));
    expect(files).toContain(join('app', '(marketing)', 'privacy', 'page.tsx'));
  });

  it('names none outright', () => {
    const offenders = files.filter(
      (f) => NAMED_LITERAL.test(rendered(readFileSync(join(ROOT, f), 'utf8'))),
    );
    expect(offenders, 'A rendered file names an environment variable. What is missing'
      + ' and who decides it belong on the page; which variable fills it belongs on'
      + ' /api/health, which reports it.').toEqual([]);
  });

  it('reaches none through a commitment object', () => {
    const offenders = files.filter(
      (f) => !(f in MAY_NAME_A_VARIABLE)
        && NAMED_VIA_FIELD.test(rendered(readFileSync(join(ROOT, f), 'utf8'))),
    );
    expect(offenders, 'A rendered file reads the `env` field of a commitment. That field'
      + ' exists for /api/health and the deployment docs, not for the page.').toEqual([]);
  });

  it('the exemption is one file, named, with a reason', () => {
    // An allow-list nobody has to justify is the thing that grows.
    expect(Object.keys(MAY_NAME_A_VARIABLE)).toEqual([
      join('app', 'api', 'health', 'route.ts'),
    ]);
    for (const [file, reason] of Object.entries(MAY_NAME_A_VARIABLE)) {
      expect(files, `${file} is exempt and does not exist`).toContain(file);
      expect(reason.length).toBeGreaterThan(40);
    }
  });

  it('detects both shapes', () => {
    // Planted. Two negative assertions, neither of which means anything until it has
    // been seen to fail — and the field one is the shape that got through before.
    expect(NAMED_LITERAL.test('set <code>NEXT_PUBLIC_FEE_PCT</code>')).toBe(true);
    expect(NAMED_LITERAL.test('process.env.NEXT_PUBLIC_FEE_PCT')).toBe(false);
    expect(NAMED_VIA_FIELD.test('<span>{commitment.env}</span>')).toBe(true);
    expect(NAMED_VIA_FIELD.test('process.env.SOMETHING')).toBe(false);
  });

  it('leaves the pages saying what is missing and who decides it', () => {
    // The point is not that the placeholders went quiet. Removing the variable name by
    // removing the whole placeholder would pass every assertion above and would be the
    // worse outcome of the two this file is about.
    const pricing = readFileSync(
      join(ROOT, 'app', '(marketing)', 'pricing', 'page.tsx'), 'utf8');
    expect(pricing).toContain('{commitment.needs}');
    expect(pricing).toContain('{commitment.who}');
    expect(pricing).toContain('data-unfilled');

    const privacy = readFileSync(
      join(ROOT, 'app', '(marketing)', 'privacy', 'page.tsx'), 'utf8');
    expect(privacy).toContain('{of.needs}');
    expect(privacy).toContain('{of.who}');
    expect(privacy).toContain('data-pending');
  });
});
