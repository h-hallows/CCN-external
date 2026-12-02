/**
 * How to reach a person, on a signed-in surface.
 *
 * THE GAP THIS CLOSES. Neither `app/(client)/**` nor `app/(provider)/**` referenced
 * `contactLine`, `telHref`, `PHONE` or `contactResolved` — not once — while the copy on
 * those surfaces leans on them throughout: "Ask us for other options, or ask us to
 * call", "we will call you rather than leave you to find out on the day", "tell us and we
 * will start there". The marketing layout carries a phone action in its header; the three
 * signed-in surfaces carried none, so a household reading "ask us to call" had nothing on
 * the page to ask with.
 *
 * SAME TOKEN PATH AS MARKETING, deliberately. `contactResolved()` is false until the
 * operator supplies a telephone number or a street address, and this renders nothing
 * until it is true — rather than printing a stand-in. § 1812.533(b)(2) wants the real
 * line in an advertisement, and a portal is not an advertisement, but a household given a
 * number that does not ring is worse off than one given none: they will try it at the
 * moment they need it.
 *
 * So the line appears on all four surfaces the day the number exists, and until then the
 * copy promising a call is a promise with no affordance. That is recorded in NEXT.md as
 * an operator blocker rather than papered over here, because the fix is a phone number
 * and not a component.
 */
import { contactLine, contactResolved } from '@/lib/brand';
import { telHref } from '@/lib/site';

export function PortalContact() {
  if (!contactResolved()) return null;
  const line = contactLine();
  if (!line) return null;
  const tel = telHref();

  const style = {
    fontSize: 'var(--step--1)',
    color: 'var(--ink-2)',
  } as const;

  /*
   * Two calls, not one. `telHref()` is null for a street address and for the pre-launch
   * stand-in, and a `tel:` built from a street address is a dead link — the same
   * reasoning the marketing header records. The line goes on the page either way.
   */
  return tel
    ? <a href={tel} className="nums" style={style}>{line}</a>
    : <span className="nums" style={style}>{line}</span>;
}
