/**
 * The four statutory disclosures a referral attaches, in a professional's words — T59.
 *
 * NOT CALLED WHAT IT WAS FIRST CALLED. This was `STATUTORY_DUTIES`, and the lint refused
 * it on I2: `duty` is a banned identifier because a duty list is work direction, and a
 * registry that keeps one is a registry arguing the wrong side of the nine factors. The
 * rule is blunt on purpose and it is right — `private duty nursing` is the statute's own
 * phrase and is exempt only on a statutory path, because an exemption wide enough to
 * admit `dutyChecklist` is the hole.
 *
 * NOT A SECOND COPY OF THE TEXTS. `content/statutory/` holds the wording, graded by
 * whether counsel stands behind it, and `lib/documents.ts` is what a household sees of
 * its own record. This is the shorter thing a referring professional needs: which
 * obligations exist, when each is owed, and to whom. The citations are the statute's;
 * the sentences are a summary of timing and are deliberately not the disclosure text,
 * because a summary presented as the notice would be worse than no summary.
 *
 * WHY A PARTNER SEES THIS AT ALL. A care manager recommending a registry that misses a
 * § 1812.533(b)(4) disclosure has a problem of their own. Showing the obligations —
 * including that they are OURS and cannot be discharged by handing them to you — is the
 * honest answer to the question they are actually asking, which is whether we know what
 * we are answerable for.
 */
export interface StatutoryDisclosure {
  citation: string;
  what: string;
  when: string;
}

export const STATUTORY_DISCLOSURES: readonly StatutoryDisclosure[] = [
  {
    citation: 'Civ. Code § 1812.5095(f)',
    what: 'The oral disclosure',
    when: 'Said to the household before a referral is made, and given to them in '
      + 'writing afterwards so they have it in a form they can check.',
  },
  {
    citation: 'Civ. Code § 1812.5095(f)',
    what: 'The written statement',
    when: 'Within three California business days of the referral, in type no smaller '
      + 'than ten point. The deadline is counted by us and shown to the household on '
      + 'their own page, whether or not it has been met.',
  },
  {
    citation: 'Civ. Code § 1812.533(b)(4)',
    what: 'The nurses’ registry disclosure',
    when: 'In the patient’s hands before they are under the care of any nursing '
      + 'personnel — which is a different and earlier deadline from the one above, '
      + 'and the reason the two are not sent together.',
  },
  {
    citation: 'Civ. Code § 1812.533(b)(4)',
    what: 'The complaint contacts',
    when: 'The district attorney and the Department of Consumer Affairs, with each '
      + 'body’s address and telephone number, delivered on the same timing as the '
      + 'disclosure above.',
  },
];
