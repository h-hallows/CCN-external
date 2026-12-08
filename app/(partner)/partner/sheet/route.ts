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
    return NextResponse.json(
      { error: 'This sheet is not available yet.', blockers },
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
