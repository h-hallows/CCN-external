#!/usr/bin/env tsx
/**
 * The build gate: every public claim's binding resolves, or this deployment does not ship.
 *
 * WHY IT RUNS AS `prebuild`. npm runs `prebuild` before `build`, including on Vercel, and
 * a non-zero exit there fails the deployment. That is the behaviour work order 04 § T42
 * asks for and it is the only place it means anything: a claim whose binding has stopped
 * resolving is a sentence that became false, and the moment it became false is the moment
 * the page must stop saying it. A check that runs in CI but not in the build would pass
 * on a green pull request and ship the false sentence anyway.
 *
 * WHY IT IS TypeScript RUN THROUGH `tsx`. The measurement registry is TypeScript inside
 * `node_modules`, which plain node refuses to type-strip — the same wall the lint hit,
 * and `src/claims/registry.mjs` exists because of it. The lint has to run from bare node;
 * this does not.
 *
 * WHAT IT DOES WITHOUT A DATABASE. Says so and exits 0. A preview build of the marketing
 * pages with no `DATABASE_URL` is a legitimate thing — the site is built to serve those
 * without one — and failing it would mean nobody could build the site at all. What is NOT
 * tolerated is a database that is present and answers wrongly: that is a failure.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { getDb } from '@h-hallows/core/db';
import {
  assertClaims, CLAIMS, describeResult, isInvariantTestId, type ClaimResolvers,
} from '@h-hallows/core/claims';
import { MEASURES } from '@h-hallows/core/domain';
import { resolveDatabaseConfig } from '@h-hallows/core/env';
import { checkLegalFreshness } from '@h-hallows/core/legalPages';
import { LEGAL_PAGES } from '../content/legal/dates';

const ROOT = join(import.meta.dirname, '..');

/**
 * The two resolvers that answer without a connection.
 *
 * Shared between both paths rather than duplicated, because a copy here and a copy
 * below is how the offline check quietly stops matching the real one — and the offline
 * check is the one that runs on every preview build.
 */
function resolversWithoutADatabase(): Pick<ClaimResolvers, 'testExists' | 'readText'> {
  return {
    async testExists(testId) {
      /*
       * EXISTENCE, NOT PASSING. A production build that ran every invariant test
       * against the deployment's own database would be a different and much worse idea.
       * Passing is enforced by CI, which runs both suites on every push; this asks
       * whether the test somebody bound a public sentence to is still there under that
       * name.
       *
       * Two places, and the first is a list rather than a directory: core's suite is not
       * installed, because its `files` field ships `src`, `migrations` and
       * `INVARIANTS.md`. It ships `INVARIANT_TEST_IDS` as data instead, with its own
       * test asserting the list matches its suite in both directions. This repository's
       * own suite is searched as a directory, because it is right here.
       */
      if (isInvariantTestId(testId)) return true;
      const { readdir } = await import('node:fs/promises');
      let entries: string[];
      try { entries = await readdir(join(ROOT, 'tests')); } catch { return false; }
      /*
       * THE ID AS A TEST NAME, NOT AS TEXT ANYWHERE IN THE FILE — and the weaker check
       * was here until a sabotage pass went looking for it.
       *
       * This asked `text.includes(testId)`, and the file that declares the test also
       * explains in its header which claim binds to it, quoting the id. So renaming the
       * describe block left the gate green: the sentence was un-bound and the build
       * resolved it against a comment. Core's own `tests/claims.test.ts` had the same
       * flaw and was fixed in v0.35.0; this is the second copy, found by trying it.
       *
       * Matched on the `it(` / `describe(` title, which is the only place an id names a
       * test rather than merely mentioning one.
       */
      const declares = new RegExp(
        String.raw`(?:it|describe)\(\s*['"\`]\s*` + testId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      );
      for (const entry of entries) {
        if (!/\.test\.tsx?$/.test(entry)) continue;
        const text = await readFile(join(ROOT, 'tests', entry), 'utf8');
        if (declares.test(text)) return true;
      }
      return false;
    },
    async readText(path) {
      try { return await readFile(join(ROOT, path), 'utf8'); } catch { return null; }
    },
  };
}

async function main(): Promise<void> {
  /*
   * THE LEGAL PAGES FIRST, BECAUSE THEY NEED NO DATABASE. T50: a terms page with no
   * effective date cannot be shown to have applied on the day anything happened, which
   * is the only question it will ever be asked — and that check should not be skipped on
   * a preview build just because the claims half cannot run without a connection.
   */
  const legal = checkLegalFreshness(LEGAL_PAGES);
  for (const warning of legal.warnings) console.warn(`  legal: ${warning}`);
  if (legal.failures.length > 0) {
    throw new Error(
      `${legal.failures.length} legal page${legal.failures.length === 1 ? '' : 's'} `
      + `cannot ship:\n${legal.failures.map((f) => `  ${f}`).join('\n')}\n`,
    );
  }
  console.log(`legal: ${LEGAL_PAGES.length} pages, dates present and in the past.`);

  const config = resolveDatabaseConfig(process.env);
  if (config.driver !== 'postgres') {
    /*
     * THE BINDINGS THAT NEED NO DATABASE ARE STILL RESOLVED, which this used to skip
     * along with the rest — and the skip was the whole gate, not half of it.
     *
     * A `test` binding asks whether a named test still exists, and a `citation` binding
     * asks whether a file of statutory text is still there. Neither needs a connection.
     * Both are exactly the kind of thing that breaks silently: a renamed describe block
     * un-binds a public sentence, and nothing anywhere notices until somebody reads the
     * register. Skipping them on a preview build meant the only environment that checked
     * them was the one that already had a database — so the check ran in production and
     * nowhere a change could be caught before it got there.
     *
     * The record and measurement bindings genuinely cannot run here, and the message
     * says which half ran.
     */
    const offline: ClaimResolvers = {
      ...resolversWithoutADatabase(),
      async countRecords() {
        throw new Error('no database');
      },
      async measure() {
        throw new Error('no database');
      },
    };
    const needsNothing = CLAIMS.filter(
      (c) => c.binding.via === 'test' || c.binding.via === 'citation',
    );
    const report = await assertClaims(needsNothing, offline);
    const byId = new Map(needsNothing.map((c) => [c.id, c] as const));
    for (const result of report.results) {
      console.log(`  ${describeResult(byId.get(result.id)!, result)}`);
    }
    console.log(
      `claims: ${report.results.length} structural and statutory bindings resolve. No `
      + 'DATABASE_URL, so the record and measurement bindings were not checked — a '
      + 'marketing build without a database is legitimate, and the deployment that '
      + 'serves those claims has one.',
    );
    return;
  }

  const handle = await getDb();
  const query = <T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]> =>
    handle.query<T>(sql, params);

  const resolvers: ClaimResolvers = {
    ...resolversWithoutADatabase(),
    async countRecords(table, predicate) {
      try {
        /*
         * The table name comes from the register, which is code in this repository's own
         * dependency — not from a request, a column or a file anybody else writes. There
         * is no parameterised form for an identifier, and a register that could not name
         * a table would not be a register.
         */
        const rows = await query<{ n: string }>(
          `SELECT count(*)::text AS n FROM ${table} WHERE ${predicate}`);
        return Number(rows[0]?.n ?? 0);
      } catch (err) {
        console.error(`claims: reading ${table} failed —`,
          err instanceof Error ? err.message : err);
        return null;
      }
    },
    async measure(fn) {
      const measurement = MEASURES[fn];
      if (!measurement) {
        // An unknown name is a typo in the register, and it must not read as "no data".
        throw new Error(
          `no measurement named ${fn}. The register names it; core's MEASURES does not `
          + 'carry it.',
        );
      }
      return measurement(query);
    },
  };

  try {
    const report = await assertClaims(CLAIMS, resolvers);
    const byId = new Map(CLAIMS.map((c) => [c.id, c] as const));
    for (const result of report.results) {
      console.log(`  ${describeResult(byId.get(result.id)!, result)}`);
    }
    const withheld = report.results.filter((r) => r.withheld).length;
    console.log(
      `claims: ${report.results.length - withheld} resolve, ${withheld} withheld.`,
    );
  } finally {
    await handle.close();
  }
}

await main();
