/**
 * § 1812.533(b)(4) complaint contacts.
 *
 * "...any complaints against licensed personnel providing a nursing service shall be
 * brought to the local district attorney and the Department of Consumer Affairs. The
 * address and telephone number of each agency and board to which complaints are required
 * to be submitted shall be provided to all patients prior to the time they are under the
 * care of any nursing services personnel." Transcribed in
 * `sources/civ-1812.524-533.txt`.
 *
 * STILL UNFILLED, AND THAT IS COUNSEL'S ITEM. These are public facts rather than drafted
 * wording, but a guessed address on a statutory complaint notice is worse than a blank
 * one: it sends a complaint nowhere while looking like it works. The README names counsel
 * as the owner and COUNSEL.md carries the candidate values with the pages they came from,
 * for someone with authority to confirm. Nothing here is filled in from a web search.
 *
 * THREE THINGS WERE WRONG WITH THE SHAPE, AND THEY ARE FIXED.
 *
 * 1. FILLING THESE WOULD HAVE CHANGED NOTHING A PATIENT SEES. `COMPLAINT_CONTACTS` was
 *    an array nothing rendered, and `COMPLAINT_CONTACTS_DOCUMENT.text` was the empty
 *    string written in by hand. The household's documents screen reads the document, not
 *    the array — so an operator could have filled in both addresses and the panel would
 *    still have shown nothing, with `contactsComplete()` returning true. The text is
 *    composed from the contacts now.
 *
 * 2. `status` WAS HARDCODED 'unfilled'. So the opposite failure was available too:
 *    filling the contacts and forgetting the status would have left the document
 *    undeliverable with no sign of why. It is derived.
 *
 * 3. THE DISTRICT ATTORNEY IS NOT A CONSTANT. The statute says "the LOCAL district
 *    attorney" — local to the patient's residence, which is where the care is given.
 *    This file named the County of Los Angeles for everybody. Every one of the nine
 *    areas in core's `AREAS` is in Los Angeles County, so that is right today and
 *    silently wrong for the first household outside it — and `households.cr_area` is
 *    free text precisely so an operator can record somebody two streets outside the
 *    patch, which core's own module gives "La Cañada" as the example of. So the
 *    contacts are keyed by county, `complaintContactsFor` refuses an area whose county
 *    it does not know, and a patient outside a known county gets no document rather
 *    than the wrong county's district attorney.
 */
import { isAreaSlug, type AreaSlug } from '@h-hallows/core/domain';
import type { StatutoryText } from './types';

export interface ComplaintContact {
  readonly body: string;
  readonly address: string;
  readonly telephone: string;
}

/** A California county, as the registry records them. */
export type County = 'los_angeles';

/**
 * Which county each of the registry's own areas is in.
 *
 * Only the slugs core generates. A free-text `cr_area` an operator typed is not resolved
 * by guesswork: "Malibu" is Los Angeles County and the ocean west of it is Ventura, and
 * a notice is the wrong place to find out which side of a line a household is on.
 */
const COUNTY_OF_AREA: Record<AreaSlug, County | null> = {
  century_city: 'los_angeles',
  beverly_hills: 'los_angeles',
  westwood: 'los_angeles',
  brentwood: 'los_angeles',
  bel_air: 'los_angeles',
  holmby_hills: 'los_angeles',
  santa_monica: 'los_angeles',
  pacific_palisades: 'los_angeles',
  malibu: 'los_angeles',
  // "Elsewhere in the area" is not a place. It is the operator saying they will write
  // one in, and until they do there is no county to name a district attorney for.
  other: null,
};

/**
 * The Department of Consumer Affairs is statewide and the same for every patient; the
 * district attorney is not. Both are blank, and `contactsComplete` is what notices it.
 */
const BY_COUNTY: Record<County, readonly ComplaintContact[]> = {
  los_angeles: [
    { body: 'Office of the District Attorney, County of Los Angeles', address: '', telephone: '' },
    { body: 'California Department of Consumer Affairs', address: '', telephone: '' },
  ],
};

/** Los Angeles County's, which is the only set that exists. */
export const COMPLAINT_CONTACTS: readonly ComplaintContact[] = BY_COUNTY.los_angeles;

export function countyOf(area: string | null | undefined): County | null {
  if (!area) return null;
  return isAreaSlug(area) ? COUNTY_OF_AREA[area] : null;
}

/** Null where there is no county, or no contacts for it. Never a fallback. */
export function complaintContactsFor(
  area: string | null | undefined,
): readonly ComplaintContact[] | null {
  const county = countyOf(area);
  if (!county) return null;
  const contacts = BY_COUNTY[county];
  return contacts && contacts.length > 0 ? contacts : null;
}

function filled(contacts: readonly ComplaintContact[]): boolean {
  return contacts.length > 0
    && contacts.every((c) => c.address.trim() !== '' && c.telephone.trim() !== '');
}

export function contactsComplete(area?: string | null): boolean {
  const contacts = area === undefined ? COMPLAINT_CONTACTS : complaintContactsFor(area);
  return contacts !== null && filled(contacts);
}

/** The notice, composed from the contacts rather than typed out beside them. */
export function complaintContactsText(contacts: readonly ComplaintContact[]): string {
  if (!filled(contacts)) return '';
  return [
    'Any complaint about the licensed nursing personnel providing your care may be '
    + 'brought to the following. Neither goes through this registry.',
    ...contacts.map((c) => `${c.body}\n${c.address}\n${c.telephone}`),
  ].join('\n\n');
}

export const COMPLAINT_CONTACTS_DOCUMENT: StatutoryText = {
  VERSION: '0',
  LAST_REVIEWED: '2026-12-02',
  /*
   * Derived, not declared. 'unfilled' is the status this file's own types define for
   * "the content is a business fact nobody has supplied yet", and whether anybody has
   * supplied it is a question the contacts answer.
   *
   * It goes straight to 'approved' with no separate sign-off step, which is right here
   * and would not be for a drafted text: these are addresses, the README names counsel
   * as the owner of them, and the act of filling them in IS the sign-off. A second gate
   * would be a status nobody would ever think to change, which is how the hardcoded
   * 'unfilled' came to sit under a `contactsComplete()` that could return true.
   */
  status: contactsComplete() ? 'approved' : 'unfilled',
  citation: "Cal. Civ. Code § 1812.533(b)(4)",
  purpose:
    'Accompanies the residence disclosure. Must reach the patient before they are under '
    + 'the care of any nursing personnel.',
  text: complaintContactsText(COMPLAINT_CONTACTS),
};
