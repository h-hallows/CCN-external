/**
 * The operator's own page — work order 04 T63, and the hard constraint comes first.
 *
 * EVERY FACT HERE COMES FROM THE OPERATOR THEMSELF. Not from a search, not from a pen
 * name, not from an inference about somebody with a similar name in the same city. The work order flags
 * this against something that already happened in this project: an earlier session
 * seeded prototype data with a FABRICATED operator name reverse-engineered from a pen
 * name, and it sat in a document that was about to be built from.
 *
 * So the fields are nullable and the page refuses to publish with any of them unfilled.
 * Not a placeholder that reads plausibly — a marked block naming who has to fill it, the
 * same posture as the privacy notice's five commitments, and a production build that
 * will not serve the route at all while one remains.
 *
 * WHY THE PAGE IS WORTH BUILDING EMPTY. Part IV.4 of the review: the operator appears on
 * the live site in exactly two places — a customer's testimonial and a blog byline. A
 * third party praises them before the business introduces them, while the site publishes a
 * film producer's name and a Kaiser neurosurgeon's name and withholds its own owner's.
 *
 * Competitors substitute institutional proxies — twenty-five years in business, five
 * hundred nurses, an AHCA number. This business has none of those and will not soon,
 * which leaves one trust currency: a named person whose reputation attaches to each
 * referral. For this buyer that is the stronger asset rather than the weaker one, and it
 * is the only one of the two that cannot be bought.
 */

export interface OperatorFact {
  /** Stable, and what the page marks the block with. */
  id: string;
  /** What the page calls it. */
  label: string;
  /** What has to be supplied, said as the page would ask for it. */
  needs: string;
  /** The configured value, or null while nobody has supplied one. */
  value: string | null;
}

/**
 * Read as literals rather than through a loop over names, because Next substitutes
 * `process.env.NEXT_PUBLIC_*` where it appears in the source and cannot follow an
 * indexed read. `lib/brand.ts` and `lib/site.ts` read their own the same way and say so.
 */
export function operatorFacts(): OperatorFact[] {
  const filled = (v: string | undefined) => (v && v.trim() ? v.trim() : null);
  return [
    {
      id: 'name',
      label: 'Their name',
      needs: 'the name they want on the page, which is not necessarily the name on the '
        + 'filing',
      value: filled(process.env.NEXT_PUBLIC_OPERATOR_NAME),
    },
    {
      id: 'background',
      label: 'Their background',
      needs: 'what they did before this, in their own words — the specifics are the '
        + 'point, and a summary of a summary is what every competitor page already has',
      value: filled(process.env.NEXT_PUBLIC_OPERATOR_BACKGROUND),
    },
    {
      id: 'licence',
      label: 'Their licence history, if any',
      needs: 'a licence or certification they hold, with the issuing body, ONLY if it '
        + 'is verifiable — and nothing at all if it is not. A licence claim that cannot '
        + 'be checked is worse than no claim, and § 1812.5095(j) bars advertising the '
        + 'registry’s own licensure in any case',
      value: filled(process.env.NEXT_PUBLIC_OPERATOR_LICENCE),
    },
    {
      id: 'why',
      label: 'Why they started this',
      needs: 'the actual reason, which on a page like this is the only sentence anybody '
        + 'remembers',
      value: filled(process.env.NEXT_PUBLIC_OPERATOR_WHY),
    },
    {
      id: 'photo',
      label: 'A photograph',
      needs: 'a real photograph of them, hosted here rather than hot-linked — a stock '
        + 'portrait on this page undoes the whole point of it',
      value: filled(process.env.NEXT_PUBLIC_OPERATOR_PHOTO),
    },
  ];
}

/** The ones nobody has supplied. The page prints each as a marked block. */
export function unfilledOperatorFacts(): OperatorFact[] {
  return operatorFacts().filter((f) => f.value === null);
}

/**
 * Whether this page may be served at all.
 *
 * A page about a named person with blanks where the person should be is worse than no
 * page: it tells a visitor the business could not be bothered, on the one surface whose
 * entire purpose is that somebody stands behind the referrals.
 */
export function operatorPageIsReady(): boolean {
  return unfilledOperatorFacts().length === 0;
}
