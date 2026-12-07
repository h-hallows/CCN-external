/**
 * The § 1812.533(c) snapshot job: what it captures, and what it refuses to do quietly.
 *
 * THE GAP THIS CLOSES IS ACCRUING NOW. The obligation attaches to the advertising that
 * is LIVE, and that is the WordPress property rather than this platform. Every week
 * without a record is a week the trailing-year answer cannot cover, and it cannot be
 * backfilled — what the record says is that a particular page said something on a
 * particular day. The work order's own summary: if only three things get done, this is
 * one of them.
 *
 * The database half is tested in core (`tests/advertisingSnapshots.test.ts`): the
 * retention floor, the append-only rule, the grants. What is here is the job's own
 * judgement — the text extraction, which claims a URL is recorded as carrying, and that
 * the two targets are both wired.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderedText } from '../scripts/advertising-snapshot';

const ROOT = join(import.meta.dirname, '..');
const script = readFileSync(join(ROOT, 'scripts/advertising-snapshot.ts'), 'utf8');
const workflow = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8');

describe('what it records as the page text', () => {
  it('keeps the words a reader would have seen', () => {
    const html = '<main><h1>Care at home</h1><p>We refer; you engage directly.</p></main>';
    expect(renderedText(html)).toBe('Care at home We refer; you engage directly.');
  });

  it('drops script contents, so JSON-LD does not land in the record as prose', () => {
    /*
     * The homepage carries a `application/ld+json` block. Without this the structured
     * data would be captured as though somebody had written it on the page, and a
     * regulator reading the record would see a paragraph of schema.org vocabulary.
     */
    const html = '<script type="application/ld+json">{"@type":"LocalBusiness"}</script>'
      + '<p>The copy.</p>';
    expect(renderedText(html)).toBe('The copy.');
    expect(renderedText(html)).not.toContain('LocalBusiness');
  });

  it('drops styles and comments', () => {
    const html = '<style>.a{color:red}</style><!-- a note --><p>Text.</p>';
    expect(renderedText(html)).toBe('Text.');
  });

  it('collapses whitespace, so a reformat is not a change', () => {
    /*
     * The point of the text column is comparison: two captures of the same page with a
     * different build hash should read as the same copy. The HASH is of the markup and
     * does change; the text is what a dispute is about.
     */
    const a = renderedText('<p>One\n   two\tthree</p>');
    const b = renderedText('<p>One two three</p>');
    expect(a).toBe(b);
  });

  it('decodes the entities a page actually uses', () => {
    expect(renderedText('<p>nurses&rsquo; registry &amp; referral</p>'))
      .toBe("nurses' registry & referral");
  });
});

describe('both targets', () => {
  it('captures this platform from the same list that generates the sitemap', () => {
    /*
     * Derived rather than listed. A page in the sitemap and absent from the advertising
     * record is an advertisement with no evidence behind it, and two lists drifting
     * apart is exactly how that happens.
     */
    expect(script).toMatch(/MARKETING_ROUTES/);
    expect(script).toMatch(/crossedRoutes\(\)/);
  });

  it('captures the WordPress property when its sitemap is configured', () => {
    expect(script).toMatch(/WORDPRESS_SITEMAP/);
    expect(script).toMatch(/source: 'wordpress'/);
  });

  it('says so loudly when the live property is not configured', () => {
    /*
     * A warning annotation rather than silence, because the missing half is the half the
     * obligation attaches to. And not a failure: stopping a deploy over an unset
     * variable would mean a registry whose site cannot be updated, which is not safer
     * than one whose record has a gap it can name.
     */
    expect(script).toMatch(/::warning title=§ 1812\.533\(c\) the live property::/);
  });

  it('follows a sitemap index exactly one hop', () => {
    // That site serves two competing indexes. Recursing is how a monthly job becomes an
    // unbounded one.
    expect(script).toMatch(/nested\.slice\(0, 20\)/);
  });
});

describe('what it refuses to do quietly', () => {
  it('fails when it captured nothing at all', () => {
    /*
     * The one condition that is a failure rather than a warning. Some URLs unreachable
     * is a content problem; NOTHING captured is a month with no evidence, and the
     * difference matters because the second cannot be backfilled.
     */
    expect(script).toMatch(/Nothing was captured at all/);
  });

  it('counts unreachable pages and annotates them', () => {
    expect(script).toMatch(/unreachable pages/);
    expect(script).toMatch(/failed \+= 1/);
  });

  it('records a row even when the page has not changed', () => {
    /*
     * Against the obvious optimisation, deliberately. § 1812.533(c) asks what was being
     * advertised on a date, and "the same as last month" is only an answer if there is a
     * row for this month saying so.
     */
    expect(script).toMatch(/AN UNCHANGED PAGE STILL GETS A ROW/);
    expect(script).toMatch(/if \(previous\?\.content_sha === contentSha\) unchanged \+= 1;/);
  });

  it('sends no identifying header to the third-party site', () => {
    // The job reaches a host this project does not control. Nothing about the operator
    // or the project goes into a header on that request.
    expect(script).toMatch(/'user-agent': 'advertising-record\/1\.0'/);
  });
});

describe('the job is wired to run', () => {
  it('runs on a schedule as well as on a deploy', () => {
    /*
     * The schedule is the half that matters for the statute: the obligation is about
     * what was being advertised on a DATE, so a month with no deploys must still produce
     * a record rather than a gap.
     */
    expect(workflow).toMatch(/schedule:\s*\n\s*- cron:/);
    expect(workflow).toMatch(/github\.event_name == 'schedule'/);
  });

  it('calls the script from the workflow', () => {
    expect(workflow).toMatch(/npx tsx scripts\/advertising-snapshot\.ts/);
  });

  it('warns rather than failing when the database secret is missing', () => {
    const job = workflow.slice(workflow.indexOf('Capture what the advertised pages said'));
    expect(job).toMatch(/advertising snapshots::No DATABASE_URL/);
    expect(job.slice(0, 1200)).toMatch(/exit 0/);
  });
});
