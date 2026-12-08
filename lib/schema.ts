/**
 * The structured data this site emits, which is two types and never a third.
 *
 * WHY THIS MATTERS MORE THAN STRUCTURED DATA USUALLY DOES. The live WordPress property
 * has none at all, and the review called that the one piece of luck on the property: an
 * SEO plugin in this category very commonly assigns `MedicalBusiness` or
 * `HomeHealthCareService` by default, and either is a machine-readable § 1812.533(b)(4)
 * violation — a declaration to every crawler that the entity is a medical provider,
 * emitted by a dropdown nobody remembers choosing. Core's R22 lint rule refuses those
 * types at the build, and this module is the thing it is guarding.
 *
 * `Organization` AND `LocalBusiness` TOGETHER, which is the honest pair: the business is
 * an organisation that serves a defined area from a place. Nothing else. No
 * `aggregateRating` — there are no public ratings, and I18 says a review attaches to the
 * registry rather than to a nurse, so a rating would have nothing lawful behind it. No
 * `priceRange`, which goes stale and is a price claim about rates the registry does not
 * set. No `award`, `hasCredential` or licence property: § 1812.5095(i)–(j) bars
 * advertising the bond or any licensure, and a machine-readable version of that claim is
 * still the claim.
 *
 * THE ADDRESS INTERLOCK, which is the subtle part. § 1812.533(b)(2) requires the correct
 * name plus a street address OR a business telephone number in every advertisement, and a
 * public web page is an advertisement. If the suite turns out to be unstaffed and the
 * Google listing is registered as a Service Area Business with the address hidden, the
 * schema must omit `streetAddress` to stay consistent with the listing — and the
 * published telephone then satisfies the statute on its own.
 *
 * So the two are tied together here rather than left to be remembered: omit the address
 * and the telephone becomes mandatory. Somebody later "fixing" the missing address, or
 * removing the phone to tidy up, breaks either the listing or the statute, and
 * `tests/schema.test.ts` fails on both.
 */
import type { OpeningHoursSpecification } from '@h-hallows/core/domain';
import { AREA_OPTIONS } from '@/lib/vocabulary';
import {
  contactResolved, indexable, LEGAL_NAME, PENDING_PHONE, PHONE, STREET,
} from '@/lib/brand';
import { siteUrl } from '@/lib/site';
import { openingHours } from '@/lib/hours';

/** The two types, in the order a reader of the markup would expect them. */
export const SCHEMA_TYPES = ['Organization', 'LocalBusiness'] as const;

export interface PostalAddress {
  '@type': 'PostalAddress';
  streetAddress?: string;
  addressLocality: string;
  addressRegion: string;
  addressCountry: string;
}

/**
 * A dialable number, or null.
 *
 * The same question `telHref` asks and for the same reason: there are two stand-ins for
 * the telephone number in this codebase and a check comparing against one of them is how
 * the site came to believe it had a number while serving "call us on Telephone pending".
 */
function publishedTelephone(): string | null {
  const line = PHONE.trim();
  if (!line || line === PENDING_PHONE) return null;
  if (!/^[\d\s()+.\-]+$/.test(line)) return null;
  return line;
}

function postalAddress(): PostalAddress {
  const address: PostalAddress = {
    '@type': 'PostalAddress',
    addressLocality: 'Los Angeles',
    addressRegion: 'CA',
    addressCountry: 'US',
  };
  /*
   * Only when there is one to publish. A `streetAddress` of "PENDING" or an empty string
   * is worse than its absence: a crawler records it, and a Service Area Business listing
   * with a hidden address and a schema block with a visible one is an inconsistency
   * somebody has to explain.
   */
  if (STREET && STREET.trim()) address.streetAddress = STREET.trim();
  return address;
}

export interface BusinessSchema {
  '@context': 'https://schema.org';
  '@type': readonly string[];
  name: string;
  description: string;
  url: string;
  address: PostalAddress;
  areaServed: string[];
  telephone?: string;
  /*
   * Present only when hours are configured — T64. An `openingHoursSpecification` of an
   * empty array tells a crawler the business is never open, which is worse than saying
   * nothing: a listing with no hours is incomplete, and one that declares none is shut.
   */
  openingHoursSpecification?: OpeningHoursSpecification[];
}

/**
 * The block injected into every marketing page's head.
 *
 * Returns null while the trading name is unfiled — the same gate the whole marketing
 * layer sits behind. Structured data for a business whose name is a stand-in would
 * publish the stand-in to every crawler that read it, and `brandBlockers()` exists so
 * that nothing else on the site does that either.
 */
export function businessSchema(): BusinessSchema | null {
  /*
   * NOTHING WHILE THE SITE IS NOT ADVERTISING, and getting this gate right took two
   * attempts and a test.
   *
   * The first version checked only the contact, while the comment above claimed a name
   * gate — caught immediately. The second used `brandBlockers()`, which is the gate the
   * marketing pages sit behind, and that one is wrong for a different reason worth
   * recording: `brandBlockers()` returns NOTHING before launch, deliberately. A
   * deployment nobody has been pointed at, which tells every crawler to stay away and
   * says on every page that its name is a stand-in, is not advertising — so the pages
   * are not withheld and the check attaches to the moment a filed name appears.
   *
   * Structured data is the one surface where that reasoning does not carry. Its whole
   * audience is crawlers, and a crawler that reads a stand-in trading name KEEPS it. So
   * the gate here is `indexable()`: the same signal that tells robots to stay away also
   * withholds the machine-readable claim about who this business is.
   */
  if (!indexable()) return null;
  if (!contactResolved()) return null;

  const telephone = publishedTelephone();
  const address = postalAddress();

  /*
   * THE INTERLOCK. § 1812.533(b)(2) wants the name plus a street address or a telephone
   * number. With no street address the telephone is not optional — it is the half of the
   * statute that is left — so emitting neither is refused rather than emitted quietly.
   */
  if (!address.streetAddress && !telephone) return null;

  const schema: BusinessSchema = {
    '@context': 'https://schema.org',
    '@type': SCHEMA_TYPES,
    name: LEGAL_NAME,
    description:
      'A private nursing and caregiver referral registry serving Century City and West '
      + 'Los Angeles.',
    url: siteUrl(),
    address,
    areaServed: AREA_OPTIONS.map((a) => a.label),
  };
  if (telephone) schema.telephone = telephone;

  const hours = openingHours();
  if (hours.length > 0) schema.openingHoursSpecification = hours;

  return schema;
}
