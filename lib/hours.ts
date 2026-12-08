/**
 * When this business is open, as configured — work order 04 T64.
 *
 * WHY THE READS ARE HERE AND NOT IN `brand.ts`. Hours are a published claim with a
 * measurement behind them, which makes them a different kind of thing from the legal
 * name and the contact line: those are required in every advertisement by
 * § 1812.533(b)(2) and are withheld until counsel clears them, whereas hours are
 * optional, operational, and create an obligation the moment they appear. Keeping them
 * apart means the brand gate cannot be read as covering them.
 *
 * NEXT INLINES `process.env.NEXT_PUBLIC_*` WHERE IT APPEARS IN THE SOURCE, so these are
 * read at call time in a function rather than captured in a module constant — the same
 * decision `nameIsFiled()` documents in `brand.ts`, and for the same reason: both states
 * have to be assertable without reloading the module.
 */
import {
  afterHoursPosture, describeWeek, openingHoursSpecification, parseOpeningWeek,
  type AfterHoursPosture, type OpeningHoursSpecification, type OpeningWeek,
} from '@h-hallows/core/domain';

/** The configured week, or null while nobody has configured one. */
export function businessWeek(): OpeningWeek | null {
  return parseOpeningWeek(process.env.NEXT_PUBLIC_BUSINESS_HOURS);
}

/** The week as a sentence, or null. */
export function hoursLine(): string | null {
  return describeWeek(businessWeek());
}

/** The week as schema.org wants it, or an empty list. */
export function openingHours(): OpeningHoursSpecification[] {
  const week = businessWeek();
  return week ? openingHoursSpecification(week) : [];
}

/**
 * What happens outside those hours.
 *
 * Unfilled until the operator says, and the page prints a marked block rather than a
 * plausible sentence — the same posture as the privacy notice's five commitments. The
 * work order asks this as one of its open questions, and the thing it warns against is
 * publishing a better answer than the true one.
 */
export function afterHours(): AfterHoursPosture {
  return afterHoursPosture({ AFTER_HOURS: process.env.NEXT_PUBLIC_AFTER_HOURS });
}
