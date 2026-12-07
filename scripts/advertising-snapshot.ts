#!/usr/bin/env tsx
/**
 * § 1812.533(c) — capture what each advertised page said, on both properties.
 *
 * TWO JOBS ALREADY EXIST AND THIS IS THE THIRD THING. `scripts/record-advertisement.mjs`
 * keeps the REGISTER: one open entry per publication, with the name and contact line the
 * advertisement carried, which is what § 1812.533(b)(2) is about. This keeps the
 * EVIDENCE: the text of every page, hashed, with the registered claims it rendered.
 *
 * THE WORDPRESS TARGET IS THE URGENT ONE — T54. The statutory obligation attaches to the
 * advertising that is LIVE, and that is `centurycityconcierge.com`, not this platform.
 * Every week that passes is a week of advertising with no record, and the audit found
 * that the site has changed materially since 2024 with only WordPress revision history
 * as evidence. The work order's own summary: if only three things get done, this is one
 * of them.
 *
 * Expect the first WordPress capture to record copy that violates the statute. That is
 * the correct outcome rather than a problem with the job: the record exists to be
 * accurate, not flattering, and one that begins before remediation is more credible than
 * one that begins after.
 *
 * WHAT IT DOES NOT DO, deliberately:
 *
 *   It does not render JavaScript. A fetch and a tag strip is what a crawler mostly sees
 *   and what a regulator could reproduce from an archive; a headless browser in a monthly
 *   cron is a dependency that breaks silently and is the reason the job would stop
 *   running.
 *
 *   It does not fail the run when one URL fails. A sitemap with a dead entry is a
 *   content problem, and a job that aborts on the first 404 records nothing at all —
 *   which is the state this is fixing. Failures are counted, annotated and reported.
 *
 *   It does not prune anything younger than thirteen months, and it could not: the
 *   database refuses it. § 1812.533(c) wants a year and the floor is in migration 0056.
 */
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { getDb } from '@h-hallows/core/db';
import { claimsOn } from '@h-hallows/core/claims';
import { resolveDatabaseConfig } from '@h-hallows/core/env';
import { MARKETING_ROUTES, siteUrl } from '../lib/site';
import { crossedRoutes } from '../lib/crossed';

/** Thirteen months, matching the floor the database enforces. */
const RETAIN_DAYS = 396;

/** A page that takes longer than this to answer is a page that did not answer. */
const FETCH_TIMEOUT_MS = 20_000;

interface Target {
  source: 'platform' | 'wordpress';
  urls: string[];
}

/**
 * The platform's own pages, from the same list that generates the sitemap.
 *
 * Derived rather than listed: a page added to the sitemap and left out of the advertising
 * record is an advertisement with no evidence behind it, and the two lists drifting apart
 * is exactly how that happens.
 */
function platformTarget(): Target {
  const origin = siteUrl();
  const paths = [
    ...MARKETING_ROUTES.map((r) => r.path),
    ...crossedRoutes().map((r) => r.path),
  ];
  return {
    source: 'platform',
    urls: [...new Set(paths)].map((p) => new URL(p, origin).toString()),
  };
}

/**
 * The WordPress property, read from its sitemap.
 *
 * The audit's inventory came from sitemaps that are demonstrably broken on that site —
 * two plugins competing, one declared in `robots.txt` and a different index served — so
 * what this captures is what the sitemap admits to. The work order says the authoritative
 * inventory comes from the WordPress admin, and that is a person's job; this job records
 * what it can reach and says how many it found, so the number can be compared with the
 * admin's.
 */
async function wordpressTarget(sitemapUrl: string): Promise<Target> {
  const xml = await fetchText(sitemapUrl);
  if (!xml) return { source: 'wordpress', urls: [] };
  const urls = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)]
    .map((m) => m[1]!)
    .filter((u) => !/\.xml($|\?)/i.test(u));
  /*
   * A sitemap INDEX lists other sitemaps. One hop, not a crawl: this site has two
   * competing indexes and following them recursively is how a monthly job turns into an
   * unbounded one.
   */
  if (urls.length === 0) {
    const nested = [...xml.matchAll(/<loc>\s*([^<\s]+\.xml[^<\s]*)\s*<\/loc>/g)]
      .map((m) => m[1]!);
    const found: string[] = [];
    for (const child of nested.slice(0, 20)) {
      const childXml = await fetchText(child);
      if (!childXml) continue;
      found.push(
        ...[...childXml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)]
          .map((m) => m[1]!)
          .filter((u) => !/\.xml($|\?)/i.test(u)),
      );
    }
    return { source: 'wordpress', urls: [...new Set(found)] };
  }
  return { source: 'wordpress', urls: [...new Set(urls)] };
}

async function fetchText(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      /*
       * A generic client name. Nothing about the operator or the project goes into a
       * header on a request to a third-party host, and this job reaches one by design.
       */
      headers: { 'user-agent': 'advertising-record/1.0' },
      redirect: 'follow',
    });
    if (!response.ok) {
      console.warn(`  ${url} → ${response.status}`);
      return null;
    }
    return await response.text();
  } catch (err) {
    console.warn(`  ${url} → ${err instanceof Error ? err.message : String(err)}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The text a reader would have seen.
 *
 * Scripts and styles go first, because their contents are not copy and a page's inline
 * JSON-LD would otherwise land in the record as prose. Everything else is tag-stripped
 * and collapsed, which is lossy and is the point: two captures of the same page with a
 * different build hash should compare equal on the text.
 */
export function renderedText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Which registered claims rendered on this URL, for a platform page. */
function claimsFor(source: string, url: string): string[] {
  if (source !== 'platform') return [];
  const path = new URL(url).pathname.replace(/\/$/, '') || '/';
  return claimsOn(path).map((c) => c.id);
}

async function main(): Promise<void> {
  if (resolveDatabaseConfig(process.env).driver !== 'postgres') {
    /*
     * A warning annotation rather than a failure, for the same reason the register's job
     * does it: failing would stop a deploy over a missing secret, and a registry whose
     * site cannot be updated is not safer than one whose record has a gap it can name.
     */
    console.log(
      '::warning title=§ 1812.533(c) advertising snapshots::No DATABASE_URL, so nothing '
      + 'was captured. This month has no evidence behind the advertising register, and '
      + 'it cannot be backfilled — what it records is that a page said something on a '
      + 'particular day.',
    );
    return;
  }

  const targets: Target[] = [platformTarget()];
  const wordpressSitemap = process.env.WORDPRESS_SITEMAP?.trim();
  if (wordpressSitemap) {
    targets.push(await wordpressTarget(wordpressSitemap));
  } else {
    console.log(
      '::warning title=§ 1812.533(c) the live property::WORDPRESS_SITEMAP is unset, so '
      + 'only this platform was captured. The obligation attaches to the advertising '
      + 'that is live, which is the WordPress site until migration completes.',
    );
  }

  const handle = await getDb();
  const release = process.env.GITHUB_SHA ?? null;
  let captured = 0;
  let unchanged = 0;
  let failed = 0;

  try {
    for (const target of targets) {
      console.log(`${target.source}: ${target.urls.length} URLs`);
      for (const url of target.urls) {
        const html = await fetchText(url);
        if (html === null) { failed += 1; continue; }

        const contentSha = createHash('sha256').update(html).digest('hex');
        const [previous] = await handle.query<{ content_sha: string }>(
          `SELECT content_sha FROM advertising_snapshots
            WHERE source = $1 AND url = $2
            ORDER BY captured_at DESC, id LIMIT 1`,
          [target.source, url],
        );
        /*
         * AN UNCHANGED PAGE STILL GETS A ROW, and this is a deliberate choice against
         * the obvious optimisation. § 1812.533(c) asks what was being advertised on a
         * date, and "the same as last month" is only an answer if there is a row for
         * this month saying so. Storing the hash and not the text would halve the table
         * and lose the ability to answer the question without reconstructing a chain.
         */
        if (previous?.content_sha === contentSha) unchanged += 1;

        await handle.query(
          `INSERT INTO advertising_snapshots
             (source, url, content_sha, text, claim_ids, release_sha, recorded_by)
           VALUES ($1, $2, $3, $4, $5, $6, 'advertising-snapshot')`,
          [
            target.source, url, contentSha, renderedText(html),
            claimsFor(target.source, url), release,
          ],
        );
        captured += 1;
      }
    }

    /*
     * The prune, which the database polices. Anything younger than thirteen months is
     * refused by the trigger in migration 0056 — § 1812.533(c) requires a year, and the
     * extra month means a January query can answer for the previous January.
     */
    const pruned = await handle.query<{ id: string }>(
      `DELETE FROM advertising_snapshots
        WHERE captured_at < now() - ($1 || ' days')::interval
        RETURNING id`,
      [String(RETAIN_DAYS)],
    );

    console.log(
      `captured ${captured} (${unchanged} unchanged), ${failed} unreachable, `
      + `${pruned.length} pruned past thirteen months.`,
    );
    if (failed > 0) {
      console.log(
        `::warning title=§ 1812.533(c) unreachable pages::${failed} URL`
        + `${failed === 1 ? '' : 's'} in a sitemap could not be fetched, so this month's `
        + 'record does not cover them.',
      );
    }
    if (captured === 0) {
      throw new Error(
        'Nothing was captured at all. A month with no evidence is a month the trailing-'
        + 'year record cannot answer for, and it cannot be backfilled.',
      );
    }
  } finally {
    await handle.close();
  }
}

/*
 * ONLY WHEN RUN, NOT WHEN IMPORTED. `tests/advertisingSnapshot.test.ts` imports
 * `renderedText` from this file to assert what it records as the page text — and
 * without this guard that import ran the whole job, which printed a § 1812.533(c)
 * warning annotation into the test output and would have captured pages if a
 * `DATABASE_URL` had been set in the test environment.
 *
 * `fileURLToPath` rather than string-comparing the URL: the argument is a path on
 * Windows and a URL here, and the comparison has to be between the same kind of thing.
 */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
