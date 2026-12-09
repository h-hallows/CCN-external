/**
 * A PAGE THAT PRINTS THE REGISTER STILL HAS TO OBEY THE REGISTER.
 *
 * `/partner/standing` is the register shown to a referring professional: every sentence
 * this business publishes, what makes it true, and the provisions it is answerable
 * under. It was built by iterating `CLAIMS` and printing `claim.text`, which made it the
 * one surface in the application that published whatever the register held — including
 * the two things the register holds precisely so they are NOT published:
 *
 *  - `response.first-referral-24h`, withheld until `p50FirstReferralHours` returns a
 *    supported figure. The register's own note calls it "the clearest test of whether
 *    the register is real: if this claim ships before its measurement, the register is
 *    decoration." It shipped, under a heading saying we were not saying it yet, to the
 *    one reader in the audience who would check.
 *  - `review.request-asks-about-the-registry`, whose only surface is `email:review-request`
 *    — a sentence addressed to a household about the person in their house ("they work
 *    for you, not for us"), printed for a care manager who is neither.
 *
 * WHY THE EXISTING GUARD MISSED BOTH. `tests/claims.test.ts` checks channel-only claims
 * by searching every source file for the claim's ID. This page never named an id: it
 * read the register at runtime. So the guard passed on a page that rendered the claim.
 * That is the same shape of mistake `scripts/assert-claims.ts` records finding in
 * itself, where `text.includes(testId)` was replaced by a match on the test title.
 *
 * SO THESE ASSERTIONS RENDER THE PAGE AND READ WHAT CAME OUT. A sweep over the source
 * can be defeated by indirection; a sweep over the markup cannot, because the markup is
 * what the reader gets.
 */

import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CLAIMS, claimsOn } from '@h-hallows/core/claims';
import PartnerStanding from '@/app/(partner)/partner/standing/page';

/* The page's JSX compiles to `React.createElement` here; nothing in the application
 * imports React because Next provides it. Same single line, same reason, as
 * tests/accessibility.test.ts. */
(globalThis as unknown as { React: typeof React }).React = React;

const SURFACE = '/partner/standing';

/**
 * Claim text and rendered markup reduced to the same shape, so a comparison is about the
 * words. Both sides go through this: normalising one and not the other made a claim
 * whose text holds a typographic apostrophe look absent from a page that was printing it.
 */
function flat(text: string): string {
  return text
    .replace(/&#x27;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#x2F;/g, '/')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The rendered page as plain text, in that same shape. */
function rendered(): string {
  return flat(renderToStaticMarkup(PartnerStanding()).replace(/<[^>]+>/g, ' '));
}

describe('the partner register prints only what it is a surface for', () => {
  it('prints the text of every claim the register places here', () => {
    /*
     * The positive control, and it has to come first: every assertion below is a
     * `not.toContain`, and a page that rendered nothing at all would satisfy all of
     * them. This is what makes the rest of the file mean something.
     */
    const here = claimsOn(SURFACE);
    expect(here.length, 'no claim is surfaced here, so the negatives prove nothing')
      .toBeGreaterThan(4);
    const html = rendered();
    for (const claim of here) {
      expect(html, `${claim.id} is surfaced on ${SURFACE} and is not on the page`)
        .toContain(flat(claim.text));
    }
  });

  it('prints no withheld claim, not even beside the caveat that it is withheld', () => {
    const withheld = CLAIMS.filter((c) => c.withheldUntil);
    expect(withheld.length, 'nothing is withheld, so this asserts nothing')
      .toBeGreaterThan(0);
    const html = rendered();
    for (const claim of withheld) {
      expect(html, `${claim.id} is withheld and its sentence is in print`)
        .not.toContain(flat(claim.text));
    }
  });

  it('names each withheld claim and what it waits on, which is the honest half', () => {
    // Removing the sentence must not remove the disclosure. The section's whole force
    // for this reader is that a measurable claim is registered and not being made.
    const html = rendered();
    for (const claim of CLAIMS.filter((c) => c.withheldUntil)) {
      expect(html, `${claim.id} is not disclosed at all`).toContain(claim.id);
      expect(html).toContain(flat(claim.withheldUntil as string));
    }
  });

  it('prints no claim whose only surface is a channel', () => {
    const channelOnly = CLAIMS.filter(
      (c) => c.surfaces.length > 0 && c.surfaces.every((s) => s.startsWith('email:')),
    );
    expect(channelOnly.length, 'nothing is channel-only, so this asserts nothing')
      .toBeGreaterThan(0);
    const html = rendered();
    for (const claim of channelOnly) {
      expect(html, `${claim.id} goes out by email only and is on this page`)
        .not.toContain(flat(claim.text));
    }
  });

  it('prints no claim the register has placed on another surface only', () => {
    /*
     * The general rule, of which the two above are instances. A claim published on
     * `/for-providers` and nowhere else is not wrong, and it is not this page's to
     * print: `surfaces` is not only a question of whether a sentence is substantiated
     * but of whether it means what it says where it lands.
     */
    const html = rendered();
    const here = new Set(claimsOn(SURFACE).map((c) => c.id));
    const elsewhere = CLAIMS.filter((c) => !here.has(c.id));
    expect(elsewhere.length, 'every claim is surfaced here, so this asserts nothing')
      .toBeGreaterThan(0);
    for (const claim of elsewhere) {
      expect(html, `${claim.id} is not surfaced on ${SURFACE} and its text is printed`)
        .not.toContain(flat(claim.text));
    }
  });

  it('still accounts for them, by id and by where they are published', () => {
    // A register that silently omits part of itself is worse for this reader than one
    // that says "there is more, here is where it is".
    const html = rendered();
    const here = new Set(claimsOn(SURFACE).map((c) => c.id));
    for (const claim of CLAIMS.filter((c) => !here.has(c.id) && !c.withheldUntil)) {
      expect(html, `${claim.id} is not accounted for anywhere on the page`)
        .toContain(claim.id);
    }
  });
});
