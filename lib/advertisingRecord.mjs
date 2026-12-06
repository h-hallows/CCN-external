/**
 * The § 1812.533(c) register: what was advertised, where, and between which dates.
 *
 * WHY THIS FILE EXISTS, WHICH IS THE WHOLE POINT OF IT. The register was written by a
 * single statement inside `scripts/record-advertisement.mjs`, and that statement had been
 * impossible to execute since core migration 0025 — it named `published_on`, which 0025
 * renamed to `appeared_from` while adding three NOT NULL columns. A reviewer ran it
 * against a freshly migrated database and got `column "published_on" of relation
 * "advertising_log" does not exist`.
 *
 * The script catches and `exit(0)`s, so the CI job was green on every push to main for
 * weeks, and `LAUNCH.md` recorded the only blocker as a missing GitHub secret. The test
 * covering it read the script as TEXT and asserted it contained the strings
 * `advertising_log` and `exit(0)`, both of which survive deleting the INSERT entirely.
 *
 * So: the statement moves into a function that takes a `query`, and the test executes it
 * against a real migrated database. A statement that cannot run is a test failure now
 * rather than a log line nobody reads.
 *
 * WHAT A WEBSITE IS, IN THIS TABLE. A continuous medium (core `AD_MEDIA`): it advertises
 * on every day it is up, so its entry stays OPEN and `advertising_log_one_open_per_
 * publication` permits exactly one. A row per deploy is therefore the wrong shape twice
 * over — it would conflict from the second deploy onward, and it would claim a hundred
 * advertisements where there is one that has been running since launch.
 *
 * What the statute cares about is what the advertisement CARRIED: § 1812.533(b)(2) is the
 * correct name plus a street address or telephone number. So the open entry is left alone
 * while those are unchanged, and when they change the old entry is closed on today's date
 * and a new one opened. The commit SHA goes in `reference`, which is what identifies the
 * version that ran.
 */
/*
 * PLAIN JAVASCRIPT, with the types beside it in `advertisingRecord.d.mts`. The CI job
 * runs this from `node` with no loader and the workflow pins Node 22, which cannot import
 * a `.ts` file — and the whole reason this module exists is that the statement must be
 * executable by both the script and the test. Core's lint ruleset is the same shape for
 * the same reason.
 */
import {
  ADVERTISING_LOG_CLOSE, ADVERTISING_LOG_INSERT, contactLineProblem, isAdMedium,
  isContinuous,
} from '@h-hallows/core/domain';

/**
 * @param {<T>(sql: string, params?: unknown[]) => Promise<T[]>} query
 * @param {import('./advertisingRecord.d.mts').AdvertisementFacts} facts
 * @returns {Promise<import('./advertisingRecord.d.mts').RecordOutcome>}
 */
export async function recordAdvertisement(query, facts) {
  if (!isAdMedium(facts.medium)) {
    return { kind: 'refused', why: `“${facts.medium}” is not one of core's ad media.` };
  }
  const medium = facts.medium;

  /*
   * The contact line decides whether there is anything lawful to record, and core's
   * `contactLineProblem` is the one place that judgement lives — the same function the
   * console's own screen uses, and the friendlier half of the `advertising_log_contact_
   * line` CHECK. Without it this would hand the database a row it is certain to refuse
   * and report the refusal as a bug.
   *
   * It is NOT an error. A deployment whose trading name is unfiled is pre-launch; its
   * marketing pages are `noindex` for the same reason. An empty register is the honest
   * state, and the caller prints why.
   */
  const problem = contactLineProblem(facts.carriedName, facts.carriedContact);
  if (problem) return { kind: 'refused', why: problem };

  const name = facts.carriedName.trim();
  const contact = facts.carriedContact.trim();

  const [open] = await query(
    `SELECT id, appeared_from, carried_name, carried_contact
       FROM advertising_log
      WHERE medium = $1::ad_medium AND publication = $2
        AND appeared_to IS NULL AND corrects_id IS NULL
      -- Ordered, though the unique index permits exactly one open row per pair: a
      -- LIMIT 1 whose tiebreak is "whatever the plan produced" is how this codebase has
      -- been bitten nine times, and an index can be dropped.
      ORDER BY appeared_from DESC, id
      LIMIT 1`,
    [medium, facts.publication],
  );

  if (open && open.carried_name === name && open.carried_contact === contact) {
    return { kind: 'unchanged', id: open.id, since: String(open.appeared_from) };
  }

  let closed = null;
  if (open) {
    /*
     * What it carried changed, so the run that carried the old line ended. Closing it
     * first is also what makes the INSERT below legal: the unique index allows one open
     * entry per (medium, publication).
     */
    const [row] = await query(ADVERTISING_LOG_CLOSE, [open.id, facts.today]);
    if (!row) {
      return { kind: 'refused', why: 'the open entry could not be closed, so a second '
        + 'open entry for the same publication would be refused by the register' };
    }
    closed = row.id;
  }

  const [inserted] = await query(ADVERTISING_LOG_INSERT, [
    medium,
    facts.publication,
    facts.today,
    // A continuous medium's entry stays open; a dated one is over on the day it ran, and
    // core's CHECK insists the two agree.
    isContinuous(medium) ? null : facts.today,
    facts.reference,
    facts.snapshotUrl,
    name,
    contact,
    /*
     * `content_hash` is what the entry carried, not which deploy wrote it. The reference
     * already holds the commit. Hashing the contact line means two deploys that changed
     * nothing a reader of the advertisement could see produce the same hash — which is
     * what lets the `unchanged` case above be a decision rather than a guess.
     */
    contentHash(name, contact),
    facts.recordedBy,
    null,
  ]);
  if (!inserted) return { kind: 'refused', why: 'the register accepted no row' };
  return { kind: 'recorded', id: inserted.id, closed };
}

/**
 * Stable across deploys that changed nothing § 1812.533(b)(2) is about.
 * @param {string} name @param {string} contact @returns {string}
 */
export function contentHash(name, contact) {
  let h = 0x811c9dc5;
  for (const ch of `${name}\u0000${contact}`) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
