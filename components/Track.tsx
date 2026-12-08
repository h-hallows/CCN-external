'use client';

/**
 * The one mounted thing that watches the page — work order 04 T70.
 *
 * WHY A SINGLE OBSERVER DRIVEN BY DATA ATTRIBUTES, rather than a handler on each page.
 * Four of the eight events are "somebody saw this" or "somebody tapped the number", and
 * the alternative is turning four server-rendered marketing pages into client components
 * so they can carry an onClick. That is a real cost — those pages are prerendered, carry
 * no JavaScript of their own, and the CSP work in `middleware.ts` turns on which of them
 * render per request. Measurement must not be the reason a page becomes dynamic.
 *
 * So the pages mark their own elements — `data-phone`, `data-track-view="..."` — and this
 * component, mounted once in the marketing layout, does the watching. A page that wants
 * to be measured adds an attribute; a page that does not, is not.
 *
 * `data-track-view` is checked against core's list before anything is sent, so a typo in
 * an attribute cannot post an unknown event name and a page cannot invent one.
 */
import { useEffect } from 'react';
import { SITE_EVENT_NAMES } from '@h-hallows/core/domain';
import type { SiteEventName } from '@h-hallows/core/domain';
import { track, trackOnce } from '@/lib/track';

/**
 * How much of an element has to be on screen before it counts as seen.
 *
 * Half, and for a cost band that is the whole band rather than its top edge scrolling
 * past. A threshold of zero counts everything below the fold on a long page the moment
 * somebody flicks to the footer, which would make the cost-page figure a measure of
 * scrolling rather than of reading.
 */
const SEEN = 0.5;

export function Track() {
  useEffect(() => {
    /*
     * THE PHONE NUMBER IS PRINTED, SO THERE IS NOTHING TO REVEAL — and `phone_revealed`
     * still means something, which took a moment to settle.
     *
     * The work order names the event in a world where the number sits behind a "show
     * number" button, which is the pattern T65 deliberately rejected: a household at
     * four on a Friday should not have to press anything to find out how to telephone
     * us. So the honest translation is "this visitor had the number in front of them",
     * which is what the observer below records — once per visit, when a `data-phone`
     * element is actually on screen rather than merely present in the header.
     *
     * That makes `phone_revealed` minus `phone_tapped` readable, which is the pair worth
     * having, and PHONE_NOTE in core says why the difference is not a loss figure.
     */
    const views: [Element, SiteEventName][] = [];
    for (const el of document.querySelectorAll('[data-phone]')) {
      views.push([el, 'phone_revealed']);
    }
    for (const el of document.querySelectorAll('[data-track-view]')) {
      const name = el.getAttribute('data-track-view');
      /*
       * An attribute naming something that is not one of the eight is ignored in
       * silence. It cannot reach the route — core would refuse it — so the only thing
       * to decide is whether a typo in a page should throw, and on a marketing page
       * read by somebody arranging care, it should not.
       */
      if (name && (SITE_EVENT_NAMES as readonly string[]).includes(name)) {
        views.push([el, name as SiteEventName]);
      }
    }

    let observer: IntersectionObserver | undefined;
    if (views.length > 0 && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const match = views.find(([el]) => el === entry.target);
          if (match) trackOnce(match[1]);
          observer?.unobserve(entry.target);
        }
      }, { threshold: SEEN });
      for (const [el] of views) observer.observe(el);
    }

    /*
     * DELEGATED, because the header is the same markup on every page and a listener per
     * link would be rebound on every navigation. `closest` rather than checking the
     * target: the tap lands on the text node inside the anchor.
     */
    function onClick(event: MouseEvent) {
      const target = event.target as Element | null;
      if (target?.closest?.('a[href^="tel:"]')) track('phone_tapped');
    }
    document.addEventListener('click', onClick, { passive: true });

    return () => {
      observer?.disconnect();
      document.removeEventListener('click', onClick);
    };
  }, []);

  /*
   * Renders nothing. It is not a pixel, there is no image request, and there is no
   * third-party script — which is the whole of the T70 privacy posture and is asserted
   * statically in `tests/noThirdParty.test.ts`.
   */
  return null;
}
