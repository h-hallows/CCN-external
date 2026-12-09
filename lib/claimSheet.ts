/**
 * The one page a care manager can hand a family — T59.
 *
 * THE DOCUMENT IS NOT WRITTEN. It is assembled from registered claim ids, and that is
 * the whole design rather than a flourish. A handout is the surface most likely to
 * drift: it gets written once, attached to an email, printed in a stack of fifty, and is
 * still in somebody's folder two years after the page it was copied from changed. There
 * is no gate on a PDF in a drawer — so the only way to keep one true is to make it a
 * rendering of the register, generated when it is asked for, with nothing in it that a
 * claim does not carry.
 *
 * WHAT THIS MODULE REFUSES TO DO, and each refusal is a test:
 *
 *   an id no claim is registered under   — throws. A typo would otherwise produce a
 *                                          handout with a heading and no sentence.
 *   a claim the register does not permit  — throws. `surfaces` is the register's
 *     on this surface                      decision about where a sentence may appear,
 *                                          and a document that ignores it is a document
 *                                          that has left the register.
 *   a WITHHELD claim                      — omits the whole section, silently, and says
 *                                          so in `omitted`. The response-time claim is
 *                                          the live case: registered, unmeasured, and
 *                                          this is what a withheld claim looks like
 *                                          anywhere else — nothing, rather than a
 *                                          heading over a blank.
 *
 * THE HEADINGS ARE THIS REPOSITORY'S WORDS, and they are questions rather than labels,
 * because a family reads this cold. A heading is not an assertion — "Who the nurse or
 * caregiver works for" claims nothing — and the sentence under it comes from the
 * register. That line is where the boundary sits: anything on this sheet that asserts
 * something about the service is a claim id, and anything that is not an assertion may
 * be prose.
 *
 * WHAT THIS SHEET IS NOT, said on the sheet itself. It is not the § 1812.5095(f) written
 * statement and not the § 1812.533(b)(4) nurses' registry disclosure. Both of those are
 * owed by the registry to the household directly, recorded in `disclosures` with the
 * version of the text that was delivered, and a document handed over by a third party is
 * not delivery of either. A sheet that looked like one would be worse than no sheet.
 */
import { claim } from '@h-hallows/core/claims';
import { pdfDocument, type Block, type PdfDocument } from './pdf';
import {
  DISPLAY_NAME, brandBlockers, contactLine, contactResolved, usingPlaceholderName,
} from './brand';

/** The surface the register must permit a claim on before it may appear here. */
export const SHEET_SURFACE = '/partner/sheet';

export interface SheetSection {
  /** A question a family asks, in this repository's words. Not an assertion. */
  heading: string;
  claimId: string;
}

/**
 * In the order a family reads them: what this business is, who they are hiring, who
 * decides what, what was checked, and what happens when it goes wrong.
 */
export const SHEET_SECTIONS: readonly SheetSection[] = [
  { heading: 'What this business is', claimId: 'statutory.referral-agency' },
  { heading: 'Who you are hiring', claimId: 'model.direct-contracting' },
  { heading: 'What we do not do', claimId: 'model.no-direction' },
  { heading: 'What is checked before anyone is put forward', claimId: 'screening.board-verified' },
  { heading: 'What the nurse or caregiver pays us', claimId: 'model.no-registration-fee' },
  { heading: 'If the match is not right', claimId: 'service.rereferral-14d' },
  /*
   * WITHHELD TODAY, AND LISTED ANYWAY. `response.first-referral-24h` is registered and
   * withheld until the measured figure supports a sentence, so this section does not
   * render — which is the point of listing it. The sheet's shape is decided by the
   * register's state at the moment it is generated, and the day that claim is released
   * the handout gains a paragraph with nobody editing a document.
   */
  { heading: 'How quickly somebody is put forward', claimId: 'response.first-referral-24h' },
];

export interface AssembledSheet {
  blocks: Block[];
  /** Claim ids that produced a section. */
  rendered: string[];
  /** Claim ids that did not, and why — withheld, which is the only permitted reason. */
  omitted: { id: string; why: string }[];
}

/**
 * @param today the date the sheet is generated, for the line that dates it. Passed in
 *   rather than read, the same rule core's domain modules hold: a function that captures
 *   the clock cannot be tested, and this one is asserted byte for byte.
 * @param sections defaults to the real sheet. An argument only so the two refusals below
 *   can be driven: a sheet that throws on an unregistered id is worth nothing if no test
 *   can hand it one, and the alternative — registering a bad claim to see what happens —
 *   would mean the gate proving itself by breaking the register.
 */
export function assembleSheet(
  today: Date,
  sections: readonly SheetSection[] = SHEET_SECTIONS,
): AssembledSheet {
  const blocks: Block[] = [
    { kind: 'title', text: DISPLAY_NAME },
    {
      kind: 'body',
      text: 'What we are, what we do, and who the nurse or caregiver works for. '
        + 'Every statement below is one this business has registered and has to be able '
        + 'to support; nothing on this page was written for it.',
    },
    { kind: 'rule' },
  ];
  const rendered: string[] = [];
  const omitted: { id: string; why: string }[] = [];

  for (const section of sections) {
    const registered = claim(section.claimId);
    if (!registered) {
      throw new Error(
        `claimSheet: no claim is registered as "${section.claimId}". A handout cannot `
        + 'carry a heading with no sentence under it.',
      );
    }
    if (!registered.surfaces.includes('*') && !registered.surfaces.includes(SHEET_SURFACE)) {
      throw new Error(
        `claimSheet: "${section.claimId}" is not registered for ${SHEET_SURFACE}. Add `
        + 'the surface to the claim in CCN-core src/claims/registry.mjs, which is the '
        + 'decision about where that sentence may appear, or take it off the sheet.',
      );
    }
    if (registered.withheldUntil) {
      omitted.push({ id: section.claimId, why: registered.withheldUntil });
      continue;
    }
    blocks.push({ kind: 'heading', text: section.heading });
    blocks.push({ kind: 'body', text: registered.text });
    rendered.push(section.claimId);
  }

  blocks.push({ kind: 'rule' });
  blocks.push({
    kind: 'note',
    text: 'This sheet is not a legal notice. It is not the written statement the law '
      + 'requires a referral agency to give you, and it is not the registry disclosure '
      + 'that has to reach you before anyone begins work. You get both of those from us '
      + 'directly, in writing, and they are kept on your own page for you to read back.',
  });
  /*
   * § 1812.533(b)(2): THE NAME AND A CONTACT, BECAUSE THIS SHEET IS AN ADVERTISEMENT.
   *
   * It took a rendered copy to see it. A document handed to a family by somebody
   * recommending the registry is advertising by any reading of the provision, which
   * requires the registry's correct name plus a street address or a business telephone
   * number in every one — and the first draft of this footer printed the name alone
   * whenever the telephone was unset, which is the page footer's bug from 6964c80 in a
   * file that cannot be seen by looking at a page.
   *
   * So the same two functions the footer uses, and the same split between them:
   * `contactLine()` is the line to PRINT, `brandBlockers()` is whether this may be
   * published at all, and the route refuses to generate the document when it may not.
   */
  const line = contactLine();
  blocks.push({
    kind: 'note',
    text: `${DISPLAY_NAME}${line ? ` — ${line}` : ''}. Generated ${dateLine(today)}.`,
  });

  return { blocks, rendered, omitted };
}

/**
 * Dated, because a handout without a date is a handout nobody can place.
 *
 * Spelled out rather than numeric: 08/12/2026 is the eighth of December to the family
 * whose parent is from London and the twelfth of August to the one from Los Angeles, and
 * this sheet is read in a city where both are sitting in the same waiting room.
 */
function dateLine(today: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Los_Angeles',
  }).format(today);
}

/**
 * Why the sheet may not be published, if it may not. Empty means it may.
 *
 * Re-exported rather than inlined at the route so the reason travels with the document:
 * the next surface that wants this PDF — an email attachment, say — asks the same
 * question of the same function instead of remembering that there was one.
 *
 * AND IT IS NO LONGER `brandBlockers()` VERBATIM, because the reasoning that empties
 * that list before launch is about a WEB DEPLOYMENT and this is not one.
 *
 * `brandBlockers()` returns `[]` while `nameIsFiled()` is false, and says why: "a
 * deployment nobody has been pointed at, which tells every crawler to stay away and says
 * on every page that its name is a stand-in, is not advertising — it is somebody looking
 * at their own software." Every clause of that is true of a page and false of this
 * document. It is served `content-disposition: attachment`, so it leaves the deployment;
 * `claimSheet.ts` argues ten lines above that a care manager handing it to a family makes
 * it an advertisement; and `StatutoryFooter` prints "Pre-launch. The name above is a
 * stand-in and this site is not indexed" on every page while this printed no equivalent.
 *
 * So the sheet generated today, with `blockers: []` and `contact: false` on the live
 * deployment, carried a § 1812.533(b)(2) line reading "CCN — Telephone pending." into
 * somebody's hands.
 *
 * A document asks for the real name and a real contact regardless of launch state. The
 * route answers 503 until then, which is the right failure: a care manager who cannot
 * generate a handout asks why, and a family handed one with a placeholder on it does not.
 */
export function sheetBlockers(): string[] {
  const blockers = brandBlockers();
  if (blockers.length > 0) return blockers;

  const missing: string[] = [];
  if (usingPlaceholderName()) {
    missing.push(
      'The registry name is still a stand-in. This document is handed to a family and '
      + 'leaves this deployment, so § 1812.533(b)(2) wants the registry\'s correct name '
      + 'on it — NEXT_PUBLIC_LEGAL_NAME, which is blocked on counsel clearing the '
      + 'trading name.',
    );
  }
  if (!contactResolved()) {
    missing.push(
      'Neither NEXT_PUBLIC_PHONE nor NEXT_PUBLIC_STREET is set. A handout a family '
      + 'keeps is useless without a way to reach somebody, and § 1812.533(b)(2) '
      + 'requires the address or telephone number in an advertisement.',
    );
  }
  return missing;
}

export function claimSheetPdf(today: Date): PdfDocument & { rendered: string[] } {
  const sheet = assembleSheet(today);
  return { ...pdfDocument(sheet.blocks, `${DISPLAY_NAME} — what we are`), rendered: sheet.rendered };
}
