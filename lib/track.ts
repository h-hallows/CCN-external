/**
 * The client half of the funnel — work order 04 T70.
 *
 * `lib/` rather than `components/` because it is not a component: it is four functions
 * the form and one mounted observer both call, and keeping it out of the component tree
 * means nothing renders differently because of measurement.
 *
 * THE VISIT ID, AND WHY IT IS `sessionStorage` AND NOT A COOKIE.
 *
 * A cookie is sent on every request to this origin, which means it would arrive at the
 * enquiry route alongside the household's name and telephone number — and a value that
 * arrives beside identifying data is a value that can be joined to it, whatever anybody
 * intended. `sessionStorage` is read only by code that asks for it, is not attached to
 * requests, and is discarded when the tab closes. The server never sees it except in the
 * body of an event post.
 *
 * It also makes the consent question go away rather than answering it. A first-party
 * cookie for analytics is arguably exempt from a consent banner and arguably not,
 * depending on who is reading; a per-tab random value that is never sent automatically
 * and is forgotten when the tab closes is not the kind of thing the argument is about.
 * The privacy notice describes it in those terms.
 */
import type { AbandonField, SiteEventName } from '@h-hallows/core/domain';

const KEY = 'ccn.visit';

/**
 * A random hex value for this tab, made once.
 *
 * `crypto.randomUUID()` with the dashes removed, so it matches the hex-only shape core's
 * `isVisitId` enforces — the route refuses anything else, which means this is the only
 * thing that can produce a valid one and nothing can smuggle a value of its own in.
 *
 * Returns null when there is no storage to use. Private browsing, a hardened
 * configuration and an embedded webview all throw on `sessionStorage`, and a visitor
 * whose browser refuses storage gets no measurement rather than an exception in the
 * middle of a page about arranging care.
 */
export function visitId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const existing = window.sessionStorage.getItem(KEY);
    if (existing && /^[0-9a-f]{8,64}$/.test(existing)) return existing;
    const fresh = crypto.randomUUID().replace(/-/g, '');
    window.sessionStorage.setItem(KEY, fresh);
    return fresh;
  } catch {
    return null;
  }
}

/**
 * Send one event, and never let it matter.
 *
 * `sendBeacon` first, because the one event that is hardest to collect is the one that
 * fires as the page goes away — an abandonment, which is the most useful figure in the
 * set. A `fetch` issued during `pagehide` is cancelled by the browser as the document
 * unloads; a beacon is handed to the browser to deliver afterwards and survives the
 * navigation. `keepalive` on fetch is the fallback for the same reason.
 *
 * Nothing awaits this and nothing reads its result. The route answers 204 whatever
 * happens, and a beacon discards the response by design.
 */
export function track(name: SiteEventName, field?: AbandonField): void {
  const visit = visitId();
  if (!visit) return;
  const path = window.location.pathname.replace(/\/$/, '') || '/';
  const payload = JSON.stringify({
    name, path, visit, field: name === 'inquiry_abandoned' ? field ?? null : null,
  });
  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'application/json' });
      if (navigator.sendBeacon('/api/event', blob)) return;
    }
    void fetch('/api/event', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /*
     * Measurement never throws into a page. There is no state to repair and nothing to
     * tell the visitor; the figure is simply missing, which the console reports as a
     * count rather than as a rate for exactly this reason.
     */
  }
}

/**
 * Once per visit per event, so a figure counts visitors and not scroll events.
 *
 * In memory rather than in storage: a reload is a new page view and honestly a new
 * chance to see the thing, and a `sessionStorage` key per event name would be a growing
 * set of values in somebody's browser to save a duplicate row.
 */
const fired = new Set<string>();

export function trackOnce(name: SiteEventName): void {
  if (fired.has(name)) return;
  fired.add(name);
  track(name);
}

/** For tests, which must not inherit a previous test's firings. */
export function resetTrackOnce(): void {
  fired.clear();
}
