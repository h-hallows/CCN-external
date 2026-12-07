/**
 * When each legal page took effect, and when somebody last read it.
 *
 * WHY THESE ARE DATA AND NOT A LINE IN A PAGE. Terms of service and a privacy notice are
 * the two documents a court reads to characterise a relationship — marketing copy can be
 * argued as puffery, terms cannot — and a terms page with no effective date cannot be
 * shown to have applied on the day anything happened, which is the only question it will
 * ever be asked.
 *
 * So the dates are checked by the build, not by a reviewer's eye:
 * `scripts/assert-claims.ts` runs `checkLegalFreshness` from core, a missing or future
 * date fails the deployment, and a review older than a year warns. T50.
 *
 * `lastReviewed` means somebody read the page AGAINST THE SYSTEM as it then stood. It is
 * not the last time the file was edited — a typo fix is not a review, and a notice that
 * described the system two rewrites ago is the failure this date exists to surface.
 */
import type { LegalPage } from '@h-hallows/core/legalPages';

export const LEGAL_PAGES: readonly LegalPage[] = [
  {
    route: '/privacy',
    /*
     * The notice has been served since the front door was built; this is the date it
     * acquired the three things work order 04 T49 asked for — the physician-of-record
     * field explained as a statutory requirement rather than a contact detail, the
     * § 1812.529 assignment log named as a retention obligation a deletion request
     * cannot reach, and a deliberate silence on which federal health-information regime
     * applies.
     */
    effectiveDate: '2026-12-07',
    lastReviewed: '2026-12-07',
  },
  {
    route: '/terms',
    effectiveDate: '2026-12-07',
    lastReviewed: '2026-12-07',
  },
];
