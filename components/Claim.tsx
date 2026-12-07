/**
 * A registered claim, rendered from the register and nowhere else.
 *
 * THE RULE THIS COMPONENT EXISTS TO MAKE POSSIBLE: a claim's text is the only place that
 * sentence lives in the codebase. A page says `<Claim id="model.no-direction" />`, never
 * the words — so there is exactly one thing to edit when the sentence changes, exactly
 * one thing to check when somebody asks what makes it true, and the R21 lint rule has
 * something to point writers at instead of just refusing their copy.
 *
 * WHAT IT DOES WHEN THE CLAIM IS NOT THERE. Nothing, silently, in two cases:
 *
 *   the id is not registered   — a typo, and the build has already failed on it: the
 *                                claims gate resolves every registered claim and
 *                                `tests/claims.test.ts` asserts every surface exists.
 *   the claim is WITHHELD      — registered, and deliberately not rendering yet. The
 *                                response-time promise is the case: the obligation to
 *                                measure is recorded, and the sentence waits for a
 *                                measurement that supports it.
 *
 * Silence is right for the second and tolerable for the first. A fallback sentence would
 * be the one thing this component must never do — invent copy — and an exception thrown
 * at render would take a marketing page down over a typo in an id.
 *
 * NO SURFACE CHECK AT RENDER TIME, deliberately. A claim lists the routes it may appear
 * on and this component does not know which route it is on; checking would mean reading
 * headers, which turns every page that states a fact into a dynamic render. The check
 * belongs in the test, where it is free, and `tests/claims.test.ts` does it.
 */
import { claim } from '@h-hallows/core/claims';

export function Claim({ id, as: Tag = 'span' }: {
  id: string;
  /** The element to render into. A claim is a sentence, so the default is inline. */
  as?: 'span' | 'p' | 'li' | 'strong';
}) {
  const registered = claim(id);
  if (!registered || registered.withheldUntil) return null;
  return <Tag data-claim={id}>{registered.text}</Tag>;
}
