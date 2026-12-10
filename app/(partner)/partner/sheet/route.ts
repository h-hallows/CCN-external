import { NextResponse } from 'next/server';
import { getPortalSession } from '@/lib/session';
import { claimSheetPdf, sheetBlockers } from '@/lib/claimSheet';

export const dynamic = 'force-dynamic';

/**
 * The one-page handout, generated from the claims register — T59.
 *
 * NO DATABASE, which is why there is no `databaseAvailable()` check here and why that
 * absence is deliberate rather than forgotten. Every claim on this sheet is structural,
 * recorded or statutory, and the register is a module: the document can be produced on a
 * deployment whose database is unreachable. The session cannot be read without one, so a
 * signed-out visitor still gets a 401 — but the sheet itself never depends on a query,
 * and a care manager asking for it during an outage gets paper rather than an apology.
 *
 * A ROUTE RATHER THAN A PAGE, and inside the (partner) group rather than beside it, so
 * the URL a care manager bookmarks sits where the rest of their surface does. Route
 * handlers do not run the group's layout, so the role check is here rather than
 * inherited — the one thing a reader of `app/(partner)/layout.tsx` would reasonably
 * assume covers this file and does not.
 *
 * ATTACHMENT, not inline, for the reason `app/portal-file/[documentId]/route.ts` gives:
 * a PDF rendered inline runs in this origin, where a live portal session lives.
 */
export async function GET(): Promise<Response> {
  const session = await getPortalSession();
  if (!session) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });
  /*
   * A household or a provider gets nothing here, and the honest status is 404: this
   * surface is not theirs, and 403 would tell them it exists. Same posture as the
   * layout's redirect, in the form a file route can take.
   */
  if (session.role !== 'partner') {
    return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  }

  /*
   * § 1812.533(b)(2). This sheet is handed to a family by somebody recommending us,
   * which makes it an advertisement, which means it carries the registry's correct name
   * and a contact or it does not exist. The same gate the marketing layout puts on every
   * public page, in the form a file route can take — and 503 rather than a PDF saying
   * so, because a document explaining why it is blank is a document somebody hands over
   * anyway.
   */
  const blockers = sheetBlockers();
  if (blockers.length > 0) {
    /*
     * THE REFUSAL IS RIGHT AND WHAT REACHED THE READER WAS NOT.
     *
     * `sheetBlockers()` returns sentences written for whoever configures the
     * deployment — they name `NEXT_PUBLIC_LEGAL_NAME` and say the trading name is
     * blocked on counsel. This route returned them as JSON to a geriatric care manager
     * who had clicked the primary button on their own home page, so the one reader whose
     * entire decision is whether to put their professional standing behind this registry
     * was shown its environment variables and told its name was with lawyers.
     *
     * `app/login/page.tsx` reasons the same thing out for the console: a non-operator is
     * never shown a variable name. The same rule applies here and was not being kept.
     *
     * So the reasons go to the server log, where the person who can act on them reads
     * them, and the response says the one thing a peer can act on: it is not ready, and
     * ask. A 503 and no body, rather than a prose page, because the browser is following
     * a `download` link and a care manager pressing a download button should get a
     * failure their browser reports, not an HTML file in their downloads folder.
     */
    console.error('[partner/sheet] refused', { blockers });
    return NextResponse.json(
      {
        error: 'The one-page sheet is not ready yet. Ask us for it and we will send '
          + 'you what we have.',
      },
      { status: 503, headers: { 'cache-control': 'no-store' } },
    );
  }

  const sheet = claimSheetPdf(new Date());

  return new NextResponse(sheet.bytes, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': 'attachment; filename="what-we-are.pdf"',
      'content-length': String(sheet.bytes.length),
      'x-content-type-options': 'nosniff',
      // Dated on its face and generated per request, so a cached copy is a sheet with
      // the wrong date on it and, the day a withheld claim is released, the wrong
      // number of sections.
      'cache-control': 'no-store',
    },
  });
}
