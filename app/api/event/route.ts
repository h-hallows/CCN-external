/**
 * The only endpoint that exists so that something can be counted — work order 04 T70.
 *
 * WHY 204 WHATEVER HAPPENS. Every other route in this application answers with the truth
 * about what it did, because a caller that posted an enquiry needs to know whether it
 * arrived. This one tells the caller nothing at all, on purpose, for three reasons.
 *
 *   A visitor cannot act on the answer. There is no retry worth making and no message
 *   worth showing: "we failed to record that you looked at our telephone number" is not
 *   information anybody wants while they are arranging care for a parent.
 *
 *   An error body is a probe surface. This route takes no credential and anyone can
 *   reach it; a 400 that says "unknown event name" or "not a field of the enquiry form"
 *   tells whoever is poking at it exactly what the table accepts, which is the same
 *   mistake the enquiry route's honeypot comment describes at length.
 *
 *   And the page must not change behaviour based on it. The client sends these with
 *   `navigator.sendBeacon`, which discards the response by design — so a route that
 *   reported failures would be reporting them to nothing.
 *
 * The validation still happens, and the rejection is still total: `readSiteEvent` in
 * core decides what a row may contain, and a body that fails it writes nothing. The 204
 * is about what the caller is TOLD, not about what is stored.
 *
 * NO HEALTH INFORMATION REACHES THIS ROUTE AT ALL, which is the T70 posture and is
 * enforced by what the payload can be rather than by a promise. Four fields: an event
 * name from a fixed list of eight, a bare route with no query string, a random hex
 * visit id, and — for one event only — a field name from the enquiry form's own list.
 * There is nowhere in that shape to put a diagnosis, a name or a search term, and
 * `tests/events.test.ts` in core proves each refusal.
 */
import type { NextRequest } from 'next/server';
import { readSiteEvent } from '@h-hallows/core/domain';
import { recordSiteEvent } from '@/lib/events';
import { rateLimit } from '@/lib/rateLimit';
import {
  BodyTooLarge, methodNotAllowed, noContent, readBody,
} from '@/lib/intakeResponse';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest): Promise<Response> {
  /*
   * A HIGHER CEILING THAN THE ENQUIRY ROUTE AND A SHORTER WINDOW, because the traffic
   * is a different shape. One visitor reading the cost page, revealing the phone number,
   * starting the form and abandoning it legitimately sends five or six of these inside a
   * minute; the enquiry route's five-per-ten-minutes would throw most of a real session
   * away. Sixty per minute is far above any honest page's rate and far below anything
   * worth doing to a database.
   *
   * AND IT FAILS CLOSED, which is the opposite of every other route here and is what
   * the limiter's own argument says to do. `lib/rateLimit.ts` fails open because a
   * database blip must not turn into a refused enquiry from somebody arranging care for
   * a parent being discharged on Monday — and its closing paragraph names the condition
   * that would change it: "a path where an unauthenticated write has a cost beyond an
   * operator's attention", which "should get its own limiter rather than this one's
   * failure direction being reversed underneath the enquiry form".
   *
   * This is that path. Nobody reads these rows as they arrive, so an unmetered write
   * path to them costs database capacity rather than an operator's glance, and the thing
   * lost by refusing is a gap in a chart. `onUnavailable: 'deny'` says so at the call
   * site, so the enquiry form's direction is untouched.
   *
   * Found by running it rather than by reading it: the first version of this comment
   * claimed the limiter failed closed here, and the dev server's log said
   * "could not check, allowing through".
   */
  if (await rateLimit(
    request, { key: 'event', max: 60, windowSec: 60, onUnavailable: 'deny' },
  )) {
    return noContent();
  }

  let body: Record<string, unknown>;
  try {
    body = await readBody(request);
  } catch (err) {
    /*
     * Named rather than collapsed, because the two cases differ in what they mean: over
     * the cap is somebody posting something this route has no business receiving, and
     * unparseable is a bug in the client. Both answer 204 and write nothing.
     */
    void (err instanceof BodyTooLarge);
    return noContent();
  }

  const event = readSiteEvent(body);
  if ('reason' in event) return noContent();

  await recordSiteEvent(event);
  return noContent();
}

/**
 * And nothing else answers here.
 *
 * A GET would be a way to write an event from an `<img src>` on somebody else's page,
 * which is how a third party would get to write into this table — and the table exists
 * precisely so that no third party is involved.
 */
export async function GET(): Promise<Response> {
  return methodNotAllowed('POST');
}
