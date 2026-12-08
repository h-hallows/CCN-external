/**
 * T65 and T66 — the two front-door mechanics the review ranked highest.
 *
 * T65 IS THE HIGHEST-VALUE CHANGE IT FOUND ON EITHER PROPERTY, and on the live
 * WordPress site the telephone number exists ONLY as a `tel:` link behind the words
 * "Let's Chat". A sixty-two-year-old researching on a laptop who intends to call from
 * her mobile cannot read the number off the screen. A concierge service whose defining
 * promise is speaking to a real person had hidden the way to speak to a real person
 * behind a euphemism.
 *
 * T66 is the other half of the same idea: the live site's form button says "Send my
 * question", which is the lowest-intent action available and invites the lowest-intent
 * submission. And the CTA and the compliance branch are the SAME decision — whether this
 * is a nursing referral decides which statutory disclosure attaches to it — so it is made
 * once, early, and carried.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { disclosureBranch, requestLabel } from '@/lib/vocabulary';

const ROOT = join(import.meta.dirname, '..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');
const strip = (src: string) =>
  src.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

describe('T65 — the number is printed, not only linked', () => {
  const layout = strip(read('app/(marketing)/layout.tsx'));

  it('renders the line as the element\'s own text, not only as an href', () => {
    /*
     * The distinction that matters and the one a snapshot would miss. `contactLine()`
     * inside the element is the number a reader can copy; `telHref()` in the attribute is
     * the number a phone can dial. Both, not either.
     */
    expect(layout).toMatch(/data-phone="true"/);
    const element = layout.slice(layout.indexOf('data-phone'));
    expect(element.slice(0, 400)).toMatch(/\{contactLine\(\)\}/);
    expect(layout).toMatch(/href=\{tel\}/);
  });

  it('is at body size rather than the small size the rest of the header uses', () => {
    /*
     * `--step-0`, not `--step--1`. The number is the one thing in that bar somebody
     * squints at, and it was rendered a step down from body text.
     */
    const css = read('app/globals.css');
    const rule = css.slice(css.indexOf('.site-head .head-phone'));
    expect(rule.slice(0, 300)).toMatch(/font-size: var\(--step-0\)/);
  });

  it('survives a 200% zoom, because nothing about it is a fixed size', () => {
    /*
     * The review's own test. A pixel font-size or a pixel max-width would clip or
     * overflow at 200%; the fluid step scale grows with the root size. Asserted as the
     * ABSENCE of a px font-size in that rule, which is what a later "tidy-up" would add.
     */
    const css = read('app/globals.css');
    const rule = css.slice(
      css.indexOf('.site-head .head-phone'),
      css.indexOf('.site-head-sticky'),
    );
    expect(rule).not.toMatch(/font-size:\s*\d+px/);
    expect(rule, 'the number may wrap mid-digits').toMatch(/white-space: nowrap/);
  });

  it('travels with the reader', () => {
    /*
     * Sticky, and the whole header rather than a floating pill: a pill covers content on
     * a phone in landscape, which is the orientation somebody uses one-handed in a
     * corridor. `sticky` and not `fixed`, so the first heading on every page is not
     * underneath it and anchor links land in the right place.
     */
    expect(layout).toMatch(/className="site-head-sticky"/);
    const css = read('app/globals.css');
    const rule = css.slice(css.indexOf('.site-head-sticky'));
    expect(rule.slice(0, 300)).toMatch(/position: sticky/);
    expect(rule.slice(0, 300)).not.toMatch(/position: fixed/);
  });

  it('is left alone on a short viewport', () => {
    // A sticky header on a 400px-tall window is a third of the screen.
    const css = read('app/globals.css');
    expect(css).toMatch(/@media \(min-height: 30rem\) \{\s*\n\s*\.site-head-sticky/);
  });
});

describe('T66 — the button says what the visitor came for', () => {
  it('names a nurse for nursing care and a caregiver otherwise', () => {
    expect(requestLabel('skilled_nursing')).toBe('Request a nurse');
    expect(requestLabel('post_surgical')).toBe('Request a nurse');
    expect(requestLabel('hospice_support')).toBe('Request a nurse');
    expect(requestLabel('companion')).toBe('Request a caregiver');
    expect(requestLabel('personal_care')).toBe('Request a caregiver');
  });

  it('stays neutral when they have not chosen', () => {
    /*
     * The case that matters most. A visitor who does not know what they need must not be
     * handed a button implying they have chosen a nurse, because the disclosure branch
     * would then be wrong from the first click — and "most people are not sure" is what
     * the form's own hint says.
     */
    expect(requestLabel(undefined)).toBe('Request care');
    expect(requestLabel('not_sure')).toBe('Request care');
  });

  it('says nothing like the live site\'s button', () => {
    const form = strip(read('components/EnquiryForm.tsx'));
    expect(form).not.toMatch(/Send my question/i);
    expect(form, 'the label is hard-coded again').toMatch(/label=\{requestLabel\(/);
  });

  it('does NOT send the compliance branch from the browser', () => {
    /*
     * A CORRECTION TO THE FIRST VERSION OF THIS WORK, and the reasoning is the valuable
     * part. A hidden `disclosureBranch` field was added to the form, on the premise that
     * the CTA and the branch are one decision and the decision should be carried.
     *
     * Two things were wrong. The intake schemas are `.strict()` — an unknown key is a
     * rejection — so posting the field would have refused every enquiry with
     * "Unrecognized key", which is the exact failure the `rejected()` helper's own
     * comment describes. `postIntake` copies every string field into the body, so there
     * was no chance of it being dropped quietly.
     *
     * And it should not be sent even if it were accepted: the branch decides which
     * statutory disclosure a referral owes, and a client-supplied value is one a caller
     * can set. A hand-rolled POST could claim `domestic_services` for a skilled-nursing
     * enquiry, and the console would be reading the caller's characterisation of a
     * statutory question.
     *
     * The branch is a pure function of `careType`, which is in the payload. Server and
     * button derive it with the same function, so they cannot disagree.
     */
    const form = read('components/EnquiryForm.tsx');
    expect(form, 'the branch is posted from the browser again')
      .not.toMatch(/name="disclosureBranch"/);
  });

  it('derives the branch from a field that IS in the payload', () => {
    /*
     * The other half: the function has to work from `careType` alone, because that is
     * all the server will have. Asserted on the behaviour rather than on the signature,
     * because a second argument added later is what would break it.
     */
    expect(disclosureBranch.length).toBe(1);
    expect(disclosureBranch('skilled_nursing')).toBe('chapter_7_nursing');
  });

  it('puts a nursing care type on the Chapter 7 branch', () => {
    expect(disclosureBranch('skilled_nursing')).toBe('chapter_7_nursing');
    expect(disclosureBranch('hospice_support')).toBe('chapter_7_nursing');
    expect(disclosureBranch('companion')).toBe('domestic_services');
    expect(disclosureBranch('respite')).toBe('domestic_services');
  });

  it('refuses to decide the branch before the visitor has', () => {
    /*
     * `undecided` rather than a default. Defaulting to the domestic branch would mean a
     * household who did not answer gets the wrong disclosure, and defaulting to the
     * nursing branch would mean every companion enquiry carries a physician requirement.
     * The operator decides at conversion, where they have spoken to the family.
     */
    expect(disclosureBranch(undefined)).toBe('undecided');
    expect(disclosureBranch('not_sure')).toBe('undecided');
  });

  it('updates as they choose, rather than at submit', () => {
    // The label changing is the whole mechanism: the action named after the thing they
    // came for is the one they press.
    const form = strip(read('components/EnquiryForm.tsx'));
    expect(form).toMatch(/setChosenCare\(event\.currentTarget\.value\)/);
  });
});
