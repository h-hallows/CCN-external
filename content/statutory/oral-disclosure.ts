/**
 * § 1812.5095(f), first paragraph. VERBATIM STATUTORY TEXT — do not edit.
 *
 * Spoken by the operator to the person engaging care, BEFORE the referral. The console's
 * disclosure modal displays this and the operator reads it aloud; the modal's
 * confirmation is what records that it happened.
 *
 * CHECKED AGAINST THE OFFICIAL TEXT, 2 DECEMBER 2026. A remediation note said this was
 * "a condensation, not a quoted sentence" and that `status: 'statute'` was therefore
 * unearned, with the fix being to downgrade it to `draft` — which would have stopped
 * every referral, since `isDeliverable` refuses a draft and the console requires a
 * spoken disclosure.
 *
 * It is not a condensation. § 1812.5095(f)'s first paragraph requires the agency to
 * "orally communicate … the disclosure set forth below", and the disclosure set forth
 * below is two sentences long — both of them, exactly as they appear here, with
 * "(Name of agency)" where `LEGAL_NAME` is interpolated. The whole of the subdivision is
 * transcribed in `sources/civ-1812.5095.txt` with the URL and the amendment note it came
 * from, and `tests/statutory.test.ts` compares this string to that file rather than to a
 * second copy of itself. The status stays.
 */
import { LEGAL_NAME } from '@/lib/brand';
import type { StatutoryText } from './types';

export const ORAL_DISCLOSURE: StatutoryText = {
  VERSION: '1',
  LAST_REVIEWED: '2026-12-02',
  status: 'statute',
  citation: 'Cal. Civ. Code § 1812.5095(f)',
  purpose:
    'Read aloud to the person engaging care before a referral is made. Recorded as a '
    + 'disclosures row in the same transaction as the referral.',
  text:
    `${LEGAL_NAME} is not the employer of the domestic worker it `
    + 'referred to you. Depending on your arrangement with the domestic worker, you may '
    + 'have employer responsibilities.',
};
