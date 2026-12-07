/**
 * The operator-claim privilege in this application has two callers and no front door.
 *
 * WHAT THIS CLOSES. `lib/portalDb.ts` exported `forEligibilityCheck(fn)`: it dropped to
 * `ccn_app`, asserted `{ ccn_role: 'operator' }`, and then ran whatever callback it was
 * given. Inside it there was no row restriction on any table — every operator policy is
 * `FOR ALL USING (is_operator())` — and no table restriction beyond `ccn_app`'s GRANTs,
 * which include INSERT and UPDATE across most of the schema. So the most privileged
 * context in a PUBLIC, partly unauthenticated application was a one-line import away
 * from any new query anybody wrote.
 *
 * Its own doc comment said "use it for nothing else", and nothing request-reachable
 * abused it. That is the entire defence: a sentence, and the current state of four call
 * sites. Both are the kind of defence that stops being true without anything failing.
 *
 * So the privilege lost its generality rather than its callers. `credentialsForEligibility`
 * and `providersForEligibility` carry their own SQL, their own column lists and their own
 * WHERE clauses, and take ids. There is no function parameter to pass a statement
 * through.
 *
 * WHY THE RULE IS A SWEEP. The regression is not somebody editing these two functions —
 * it is the next module that needs a row the household cannot see and writes its own
 * `set_config('request.jwt.claims', …)` two files away, which is how the console's own
 * handle rule (`CCN-Registry: tests/consoleHandle.test.ts`) came to exist.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');

function sources(dir: string, out: string[] = []): string[] {
  let entries: string[];
  try { entries = readdirSync(dir); } catch { return out; }
  for (const entry of entries) {
    if (entry === 'node_modules' || entry === '.next' || entry.startsWith('.')) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) sources(path, out);
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(path);
  }
  return out;
}

function code(path: string): string {
  return readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*(\/\/|\*).*$/gm, '');
}

const FILES = sources(join(ROOT, 'app'))
  .concat(sources(join(ROOT, 'lib')))
  .concat(sources(join(ROOT, 'components')));

describe('the operator claim in the public platform', () => {
  it('has files to check, so a silent empty sweep cannot pass', () => {
    expect(FILES.length).toBeGreaterThan(40);
  });

  it('is asserted in exactly one file', () => {
    const asserting = FILES
      .filter((p) => /ccn_role['"\s:]+['"]operator/.test(code(p)))
      .map((p) => p.replace(ROOT, ''));
    expect(
      asserting,
      'operator claims are asserted outside lib/portalDb.ts. Every read a household '
      + 'owns goes through asPortalUser, where the policies decide; a read it does not '
      + 'own belongs beside the other two, with its own SQL.',
    ).toEqual(['/lib/portalDb.ts']);
  });

  it('is not reachable through a callback', () => {
    /*
     * The shape, not the name. `forEligibilityCheck(fn)` is gone; what must not come
     * back is any exported function in that module which takes a callback AND asserts
     * operator claims — whatever it ends up being called. `asPortalUser` takes a
     * callback and is fine: it asserts the SESSION's claims, so the policies constrain
     * whatever the callback does.
     */
    const src = code(join(ROOT, 'lib/portalDb.ts'));
    const exported = [...src.matchAll(/export (?:async )?function (\w+)([\s\S]*?)\n\}/g)];
    expect(exported.length).toBeGreaterThan(1);
    for (const [, name, body] of exported) {
      const takesCallback = /\bfn:\s*\(/.test(body!) || /=>\s*Promise<[^>]*>\s*,?\s*\n?\s*\)/.test(body!);
      const assertsOperator = /ccn_role['"\s:]+['"]operator/.test(body!);
      expect(
        takesCallback && assertsOperator,
        `${name} both takes a callback and asserts operator claims, which is the hatch `
        + 'this file exists to keep closed',
      ).toBe(false);
    }
  });

  it('reads two tables, by id, and writes nothing', () => {
    const src = code(join(ROOT, 'lib/portalDb.ts'));
    /*
     * Named rather than left to a general SQL parser: the privilege is justified by
     * exactly two tables, and a third appearing here is a change to what a household's
     * screen is allowed to be built from, which is a decision and not a refactor.
     */
    const tables = [...src.matchAll(/\bFROM\s+(\w+)/gi)].map((m) => m[1]!.toLowerCase());
    expect([...new Set(tables)].sort()).toEqual(['credentials', 'providers']);

    for (const verb of [/\bINSERT\s+INTO\b/i, /\bUPDATE\s+\w+\s+SET\b/i, /\bDELETE\s+FROM\b/i]) {
      expect(verb.test(src), `${verb} under operator claims`).toBe(false);
    }
    // Every statement scoped to ids the caller named, never a whole-table read.
    expect(src.match(/\$1::uuid\[\]/g)?.length).toBe(2);
  });

  it('refuses to touch the database at all when asked about nobody', () => {
    /*
     * `provider_id = ANY('{}')` is harmless; the reason this matters is the rewrite
     * after it. An empty list that reaches SQL is one careless edit away from an
     * unscoped read of every credential in the system, under operator claims, from a
     * public application. Returning early makes that edit impossible rather than
     * merely unlikely.
     */
    const src = code(join(ROOT, 'lib/portalDb.ts'));
    expect(src.match(/if \(wanted\.length === 0\) return \[\];/g)?.length).toBe(2);
  });
});
