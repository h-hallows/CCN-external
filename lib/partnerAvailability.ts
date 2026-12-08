/**
 * How much depth there is, by area and licence level — T59.
 *
 * THE QUESTION A CARE MANAGER ACTUALLY HAS, and the one nothing on this site answered.
 * A geriatric care manager is evaluated on whether their recommendation works out. Before
 * they put their own standing behind a registry for a Tuesday-morning case in Pacific
 * Palisades, they want to know whether there is anybody — not a brochure, and not a
 * promise.
 *
 * WHAT COMES BACK IS COUNTS, and the reasoning is in migration 0059: a roster handed to
 * a professional outside the referral is the registry's working record going to somebody
 * who has no agreement with us, and nobody on it consented to being shown to anyone but
 * a household. A count answers the question and leaks nobody.
 *
 * AND NO RATES, in any form, not even an average. I5 is that the rate is the provider's
 * and is negotiated with the household; an average in a professional's hand is an
 * expectation set by the registry, which is the thing I5 exists to prevent. The SQL
 * function returns no such column — `CCN-core tests/continuity.test.ts` asserts that
 * against its declared return type — so there is nothing here to leave out by accident.
 */
import { asPortalUser } from './portalDb';
import { areaLabel } from '@h-hallows/core/domain';
import type { PortalSession } from './session';

export interface AreaDepth {
  area: string;
  label: string;
  /** Head counts by provider type, in the order `LEVELS` gives. */
  byLevel: Record<string, number>;
  total: number;
}

/**
 * Licence levels, in the order a professional reads them: most clinical first.
 *
 * The wording is for somebody who places patients for a living, so the abbreviations
 * stay — a care manager says "LVN", and spelling it out for them is the same mistake as
 * writing "Companion" on a household's form.
 */
export const LEVELS: { value: string; label: string }[] = [
  { value: 'RN', label: 'RN' },
  { value: 'LVN', label: 'LVN' },
  { value: 'CNA', label: 'CNA' },
  { value: 'HCA', label: 'HCA' },
  { value: 'companion', label: 'Companion' },
];

export async function rosterDepth(session: PortalSession): Promise<AreaDepth[]> {
  if (!session.partnerId) return [];
  const rows = await asPortalUser(session, (tx) => tx.query<{
    area: string; provider_type: string; people: number;
  }>(`SELECT area, provider_type, people FROM partner_availability()`));

  const byArea = new Map<string, AreaDepth>();
  for (const row of rows) {
    const entry = byArea.get(row.area) ?? {
      area: row.area, label: areaLabel(row.area), byLevel: {}, total: 0,
    };
    // `count(*)::integer` comes back as a number from this driver and as a string from
    // some others; neither this module nor the screen should be the place that is
    // discovered, so it is coerced once, here.
    const people = Number(row.people);
    entry.byLevel[row.provider_type] = people;
    entry.total += people;
    byArea.set(row.area, entry);
  }
  return [...byArea.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
}

/**
 * What the number is and is not, said beside it rather than in a footnote nobody reads.
 *
 * The misreading this exists to prevent is "four RNs in Brentwood" meaning four people
 * free on Tuesday. Nobody's calendar is in this schema. The figure is who is on the
 * roster and referable today, which is a real answer to a real question and a different
 * one from availability this week.
 */
export const DEPTH_NOTE =
  'Who is on our roster for that area today, with every required credential current. '
  + 'It is not a statement that any of them is free this week — we do not hold anyone’s '
  + 'calendar, and the only way to know is to ask us.';

/**
 * Said once, where a colleague is looking at the only numbers on their surface.
 *
 * SHORT, AND THE SECOND HALF IS A CLAIM. The first draft carried "each person sets
 * their own and negotiates it with the family directly", which is `model.direct-contracting`
 * retyped — and a sentence that duplicates a registered claim is the drift the register
 * exists to stop, whether or not the lint can see this file. The page renders the claim
 * instead; this is the part that is about the page.
 */
export const NO_RATES_NOTE = 'There are no rates here: the rate is not ours to quote.';
