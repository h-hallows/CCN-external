/**
 * How to reach a person, said only in a way this deployment can keep.
 *
 * THE PROBLEM THIS EXISTS FOR. Thirty-two sentences across twenty files ended in some
 * form of "call us" — every refusal in `lib/intakeResponse.ts`, every blocked state on
 * `/login`, the closing line of the partner surface, `/refer`'s "the phone is faster and
 * we would rather you used it". `PortalContact` and `StatutoryFooter` already refuse to
 * print a telephone number while `contactResolved()` is false, and they are right to:
 * a number that does not ring is worse than no number, because somebody tries it at the
 * moment they need it most.
 *
 * So the pages said "call us" and the same pages, often within 400px, said no telephone
 * number is published. `/login` did it to all four audiences on every attempt, because
 * with no mail provider configured `sendLink` redirects every attempt to `?error=mail`.
 *
 * The rule, rather than the instances: a sentence may only send somebody to the
 * telephone when there is a telephone. When there is not, it sends them to the one
 * thing that works, which is the form that makes us ring them.
 *
 * `contactResolved()` reads `NEXT_PUBLIC_*`, so this is callable from a client component
 * and from a route handler alike. Setting the variable retires every one of these
 * branches at once, which is the point — no sentence has to be rewritten again.
 */
import { contactResolved } from '@/lib/brand';

/** "call us" / "use the enquiry form" — a clause, lower case, no full stop. */
export function reachUs(): string {
  return contactResolved()
    ? 'call us'
    : 'use the enquiry form';
}

/** The whole offer, as a sentence. */
export function weWillLetYouIn(): string {
  return contactResolved()
    ? 'Please call us and we will let you in by hand.'
    : 'Use the enquiry form and we will let you in by hand.';
}

/** The whole offer, for somebody whose request we could not take. */
export function weWillTakeItByHand(): string {
  return contactResolved()
    ? 'Please call us and we will take the details directly.'
    : 'Use the enquiry form and we will take the details directly.';
}

/** An imperative for the start of a sentence: "Call us" / "Ask us". */
export function weWillAnswer(): string {
  return contactResolved() ? 'Call us' : 'Ask us';
}

/**
 * `/refer` told a discharge planner "the phone is faster and we would rather you used
 * it" on a page whose own statutory footer printed "Telephone pending". When there is
 * no telephone this form IS the fast way, and saying otherwise sends somebody looking
 * for a number that is not there at the moment a patient is being discharged.
 */
export function fasterThanThisForm(): string {
  return contactResolved()
    ? 'the phone is faster and we would rather you used it.'
    : 'say so in the note below — an urgent referral is looked at first.';
}
