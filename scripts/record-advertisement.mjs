#!/usr/bin/env node
/**
 * Write the § 1812.533(c) register entry for this deploy.
 *
 * A record of every advertisement with its dates and publication, kept a year. A website
 * IS an advertisement and it is a CONTINUOUS medium, so there is one open entry per
 * publication rather than one row per deploy — `lib/advertisingRecord.ts` holds the rule
 * and the reasoning, and is where the statement lives so that a test can execute it.
 *
 * It lives in this repository rather than with the console because this is the thing
 * being advertised. The table belongs to @h-hallows/core, like every other.
 *
 *   node scripts/record-advertisement.mjs --publication website --reference <sha>
 *
 * EXIT CODES, WHICH ARE THE PART THAT CHANGED. This used to catch everything and
 * `exit(0)`, on the reasoning that bookkeeping must not block a release. That reasoning
 * survives for the case it was written for — a database that cannot be reached, a name
 * not yet filed — and it had also been hiding a statement that could not execute at all
 * since core 0025 renamed a column. So:
 *
 *   0  recorded, unchanged, or nothing lawful to record yet (and it says which)
 *   1  configured, lawful, and the register REFUSED it
 *
 * A register that cannot be written is not bookkeeping. It is the one § 1812.533(c)
 * obligation in the system, and a green run that recorded nothing is worse than a red
 * one, because it implies the rest of the register is reliable.
 */
import { argv, env, exit } from 'node:process';

function arg(name, fallback) {
  const i = argv.indexOf(`--${name}`);
  return i !== -1 && argv[i + 1] ? argv[i + 1] : fallback;
}

const medium = arg('medium', 'website');
const publication = arg('publication', 'website');
const reference = arg('reference', env.VERCEL_GIT_COMMIT_SHA ?? env.GITHUB_SHA ?? null);
const snapshotUrl = arg('snapshot-url', env.VERCEL_URL ? `https://${env.VERCEL_URL}` : null);
const recordedBy = arg('recorded-by', env.GITHUB_ACTOR ?? 'ci');

/*
 * The same two variables the footer renders, read straight from the environment because
 * this is a script and not a Next render. `lib/brand.ts` resolves them for pages with a
 * placeholder fallback; here the placeholder must survive as itself, so that core's
 * `contactLineProblem` can say which one is missing.
 */
const carriedName = env.NEXT_PUBLIC_LEGAL_NAME ?? null;
const carriedContact = env.NEXT_PUBLIC_PHONE ?? env.NEXT_PUBLIC_STREET ?? null;

const { getDb } = await import('@h-hallows/core/db');
const { recordAdvertisement } = await import('../lib/advertisingRecord.mjs');
const { isoLA } = await import('@h-hallows/core/domain');

let handle;
try {
  handle = await getDb();
} catch (err) {
  // Unreachable database. The original reasoning holds: this is not the deploy's problem.
  console.error(`[advertising-log] no database, nothing recorded: ${err?.message ?? err}`);
  exit(0);
}

try {
  const outcome = await recordAdvertisement(handle.query, {
    medium,
    publication,
    reference,
    snapshotUrl,
    recordedBy,
    carriedName,
    carriedContact,
    today: isoLA(new Date()),
  });

  if (outcome.kind === 'refused') {
    console.error(`[advertising-log] nothing recorded: ${outcome.why}`);
    console.error('  § 1812.533(c) wants a register of every advertisement. This '
      + 'deployment has nothing lawful to put in it yet, which is the same reason its '
      + 'marketing pages are noindex. Set NEXT_PUBLIC_LEGAL_NAME to the name as filed '
      + 'and NEXT_PUBLIC_PHONE or NEXT_PUBLIC_STREET to a contact the public can reach.');
    await handle.close();
    exit(0);
  }

  if (outcome.kind === 'unchanged') {
    console.log(`advertising_log: ${publication} unchanged since ${outcome.since} `
      + `(entry ${outcome.id})`);
  } else {
    console.log(`advertising_log: ${publication} recorded as ${outcome.id}`
      + (outcome.closed ? `, closing ${outcome.closed} — what it carried changed` : ''));
  }
  await handle.close();
  exit(0);
} catch (err) {
  /*
   * Configured, lawful, and refused. THIS is the case the old `exit(0)` was swallowing:
   * the statement had been impossible to execute since core 0025 and CI was green for it
   * on every push to main.
   */
  console.error(`[advertising-log] the register REFUSED a lawful entry: ${err?.message ?? err}`);
  console.error('  This is the § 1812.533(c) record. A green run that wrote nothing is '
    + 'worse than a red one, because it implies the rest of the register is reliable.');
  try { await handle.close(); } catch { /* already gone */ }
  exit(1);
}
