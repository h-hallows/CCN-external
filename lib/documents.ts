/**
 * What the household can see of its own statutory record. Web spec § 4.1 and § 2.
 *
 * The two disclosures are the point of this screen. § 1812.5095(f) requires a written
 * statement within three California business days of the referral; § 1812.533(b)(4)
 * requires the nurses' registry disclosure, with the complaint contacts, to reach the
 * patient BEFORE they are under the care of any nursing personnel. A household that can
 * see which of those it has had, and on what date, can hold the registry to them — and
 * a record the subject can check is a stronger record than one only the registry holds.
 *
 * Each `disclosures` row stores `statutory_version`, so what is shown here is the text
 * as it stood when it was delivered, not the current wording. That matters: a
 * compliance record that cannot prove WHICH text was delivered is a weaker record.
 *
 * Alongside those, anything the operator has filed against the family or one of their
 * cases AND deliberately shared. Core migration 0015 holds the bytes; `filedDocuments`
 * below reads the index, and the file itself comes through `/portal-file/[documentId]`
 * — this said `/portal/documents/[id]`, a route that has never existed, which is the
 * kind of reference a reader follows once and then stops trusting the comment.
 * Sharing is off by default — the registry's own file is not the family's to read — so
 * this screen shows what someone chose to show them, not everything that exists.
 *
 * STILL NOT HERE: invoices and the LTC claim packet. Both are § 4.1 items and both are
 * downstream of payments, which counsel question 3 blocks — § 687.2(h) is an account
 * structure decision. The screen names them rather than quietly omitting them, so the
 * absence reads as a gap and not as "you have no invoices".
 */
import {
  NURSES_REGISTRY_DISCLOSURE, ORAL_DISCLOSURE, WRITTEN_STATEMENT,
  WRITTEN_STATEMENT_MIN_POINT, COMPLAINT_CONTACTS_DOCUMENT,
  isDeliverable, type StatutoryText,
} from '@/content/statutory';
import { disclosuresFor, type StatutoryDocumentKey } from '@h-hallows/core/domain';
import { asPortalUser } from './portalDb';
import type { PortalSession } from './session';

export type DocumentState = 'delivered' | 'due' | 'not_applicable';

export interface PortalDocument {
  key: string;
  label: string;
  citation: string;
  /** What the household should understand it to be, in their words not the statute's. */
  plainly: string;
  state: DocumentState;
  /** Delivery date, or the date it is due. */
  on: string | null;
  version: string;
  text: string;
  /**
   * False while the wording is a draft counsel has not approved, or a business fact
   * nobody has supplied. `isDeliverable` is the single definition of that, and the
   * screen must not render the body when this is false — see the note on `doc` below.
   */
  deliverable: boolean;
  /**
   * The minimum type size the statute sets, in points, or null where it sets none.
   *
   * § 1812.5095(f) requires the written statement in type no smaller than 10 point.
   * `.statutory-written-statement` in globals.css declares 11pt for exactly that — and
   * was applied by no component, while the panel that renders this text used
   * `var(--step--1)`, a fluid relative size that can resolve to anything. The test
   * asserting the 10pt rule asserted a CSS declaration nothing used.
   *
   * So the requirement travels with the document rather than being remembered at the
   * render site, and the screen picks the class off this.
   */
  minPoint: number | null;
}

export interface CaseDocuments {
  caseId: string;
  care: string;
  documents: PortalDocument[];
}

interface DisclosureRow {
  id: string;
  case_id: string;
  care: string;
  disclosed_at: string;
  written_due_on: string;
  written_sent_on: string | null;
  nurse_disclosure_required: boolean;
  nurse_disclosure_sent_on: string | null;
  complaint_contacts_sent_on: string | null;
  statutory_version: string;
  /** Core 0038. Document key to the version in force when the disclosure was given. */
  statutory_versions: Record<string, string> | null;
}

/*
 * Keys are per DISCLOSURE, not per case.
 *
 * A case has one disclosure per referral — `referrals.disclosure_id` is NOT NULL — and
 * a bench puts two or three providers forward, so several disclosures on one case is
 * the normal state rather than an edge. Keying on case_id meant a household referred
 * two providers saw "What we told you on the phone" twice with the same React key and
 * two different dates: duplicate keys, and two identical labels carrying different
 * facts, on a screen whose whole purpose is a record the subject can check.
 */

/**
 * WHY `deliverable` IS CARRIED RATHER THAN ASSUMED.
 *
 * `content/statutory/types.ts` grades every text: 'statute' is reproduced verbatim,
 * 'approved' has counsel behind it, 'draft' does not, and 'unfilled' is a business
 * fact nobody has supplied. `isDeliverable` is the one definition of which may be put
 * in front of somebody, and until now only `StatutoryFooter` consulted it.
 *
 * These screens did not, and the result was worse than it sounds. The § 1812.533(b)(4)
 * complaint contacts are 'unfilled' with an empty body, so a household opening "Where
 * to complain about a nurse" was handed a blank panel — a required disclosure
 * presented as though it existed and said nothing. The nurses' registry disclosure and
 * the provider notice are 'draft' and were shown as settled text.
 *
 * Showing a draft is a worse failure than showing nothing, because the reader has no
 * way to tell. So the body only crosses when it is deliverable, and the screen says
 * plainly what the position is when it is not.
 */
/**
 * `version` is the document's OWN, not the row's.
 *
 * Every call passed `row.statutory_version` — one column, for four documents — and the
 * screen prints "{citation} · version {version}" under each. The four texts carry
 * independent versions and they differ today: the two reproduced statutes are at '1' and
 * the two counsel drafts at '0'. So three of four labels were wrong, on the screen whose
 * whole purpose is a compliance record the household can check.
 *
 * `versionOf` below reads the version actually recorded for that document in
 * `disclosures.statutory_versions` (core 0038), falling back to the text's own constant
 * for a row written before that column existed.
 */
function doc(
  key: string,
  label: string,
  plainly: string,
  source: StatutoryText,
  state: DocumentState,
  on: string | null,
  version: string,
): PortalDocument {
  const deliverable = isDeliverable(source);
  return {
    key, label, plainly, state, on, version, deliverable,
    citation: source.citation,
    text: deliverable ? source.text : '',
    /*
     * The one text with a statutory minimum, identified by the text itself.
     *
     * Keyed on the citation first, which was wrong: the oral disclosure is also
     * § 1812.5095(f), so both documents came back with a minimum and the test caught it.
     * The minimum is a property of the WRITTEN statement — the subsection requires the
     * statement be mailed in type no smaller than ten point, and says nothing about the
     * type size of something said aloud.
     */
    minPoint: source === WRITTEN_STATEMENT ? WRITTEN_STATEMENT_MIN_POINT : null,
  };
}

export async function caseDocuments(session: PortalSession): Promise<CaseDocuments[]> {
  if (!session.householdId) return [];

  const rows = await asPortalUser(session, (tx) => tx.query<DisclosureRow>(
    `SELECT d.id, d.case_id, c.care::text AS care, d.disclosed_at::text,
            d.written_due_on::text, d.written_sent_on::text,
            d.nurse_disclosure_required, d.nurse_disclosure_sent_on::text,
            d.complaint_contacts_sent_on::text, d.statutory_version,
            d.statutory_versions
       FROM disclosures d
       JOIN cases c ON c.id = d.case_id
      ORDER BY d.disclosed_at DESC`,
  ));

  /**
   * The version recorded for one document on one disclosure.
   *
   * Three sources, in order: what the row recorded at the time (core 0038), then the
   * text's own current version, then the row's single legacy `statutory_version`.
   *
   * The middle one matters for rows written before 0038 and is a deliberate choice over
   * going straight to the legacy column: the legacy column holds 'v1' from a DEFAULT
   * nobody set, so for an old row the text's own constant is the better of two guesses
   * and is at least a version that exists. Neither is a record, which is what 0038 is
   * for and why it does not backfill.
   */
  const versionOf = (
    row: DisclosureRow, key: StatutoryDocumentKey, source: StatutoryText,
  ): string => {
    const recorded = row.statutory_versions?.[key];
    if (typeof recorded === 'string' && recorded !== '') return recorded;
    return source.VERSION || row.statutory_version;
  };

  const byCase = new Map<string, CaseDocuments>();
  for (const row of rows) {
    const entry = byCase.get(row.case_id)
      ?? { caseId: row.case_id, care: row.care, documents: [] };

    /*
     * WHICH DOCUMENTS, FROM THE ONE PLACE THAT STATES THE POSTURE.
     *
     * This read "oral and written always, the Chapter 7 pair if the column says so" —
     * the superset posture, enacted here and nowhere declared, the same way the console
     * enacts the other half of it by recording a § 1812.5095(f) disclosure on every
     * referral. `disclosuresFor` in core is now where that decision lives, with
     * § 1812.524(b) and COUNSEL.md 20 written at it, so an answer changes one line
     * rather than being implemented by search.
     *
     * The flag is the row's, not the provider's current type: a referral made in March
     * owes the documents that were due in March.
     */
    const panels: Record<StatutoryDocumentKey, PortalDocument | null> = {
      oral: doc(
        `${row.id}-oral`,
        'What we told you on the phone',
        'The law requires us to say certain things out loud before we refer anyone. '
        + 'This is that text, so you have it in writing too.',
        ORAL_DISCLOSURE,
        'delivered',
        row.disclosed_at.slice(0, 10),
        versionOf(row, 'oral', ORAL_DISCLOSURE),
      ),
      written: doc(
        `${row.id}-written`,
        'Your written statement',
        'The same terms in writing. The law gives us three business days from the '
        + 'referral to get it to you.',
        WRITTEN_STATEMENT,
        row.written_sent_on ? 'delivered' : 'due',
        row.written_sent_on ?? row.written_due_on,
        versionOf(row, 'written', WRITTEN_STATEMENT),
      ),
      nurses_registry: doc(
        `${row.id}-nurses-registry`,
        'Nurses’ registry disclosure',
        'Because a nurse is involved, the law requires a separate notice — and it has '
        + 'to reach you before any nursing care starts, not afterwards.',
        NURSES_REGISTRY_DISCLOSURE,
        row.nurse_disclosure_sent_on ? 'delivered' : 'due',
        row.nurse_disclosure_sent_on,
        versionOf(row, 'nurses_registry', NURSES_REGISTRY_DISCLOSURE),
      ),
      complaints: doc(
        `${row.id}-complaints`,
        'Where to complain about a nurse',
        'Who to contact if you have a complaint about licensed nursing care, with '
        + 'their addresses and phone numbers. Nothing goes through us.',
        COMPLAINT_CONTACTS_DOCUMENT,
        row.complaint_contacts_sent_on ? 'delivered' : 'due',
        row.complaint_contacts_sent_on,
        versionOf(row, 'complaints', COMPLAINT_CONTACTS_DOCUMENT),
      ),
      /*
       * Given to the PROVIDER, never to the household, and the footer line is a page
       * element rather than a delivered document. Present as nulls so that adding a key
       * to `STATUTORY_VERSIONS` without deciding who receives it does not compile.
       */
      provider_notice: null,
      referral_agency_line: null,
    };

    for (const key of disclosuresFor(row.nurse_disclosure_required).deliver) {
      const panel = panels[key];
      if (panel) entry.documents.push(panel);
    }

    byCase.set(row.case_id, entry);
  }

  return [...byCase.values()];
}

/**
 * The things § 4.1 lists that have nowhere to live yet. Named on the screen rather than
 * quietly omitted, so the absence reads as a gap rather than as "you have no invoices".
 *
 * The signed service agreement left this list when documents got a home: it is now
 * something the operator files and shares, and it appears below if they have.
 */
export const NOT_YET_IN_THE_PORTAL = [
  'invoices',
  'the long-term care claim packet',
] as const;

export interface FiledDocument {
  id: string;
  filename: string;
  kind: string;
  byteSize: number;
  filedOn: string;
  note: string | null;
  /** Null when it is filed against the family rather than one case. */
  caseId: string | null;
}

/** What the subject may read, in their words rather than the schema's. */
const FILED_LABEL: Record<string, string> = {
  registry_agreement: 'Signed agreement',
  written_notice: 'Written notice',
  written_statement: 'The written statement we sent you',
  nurse_disclosure: 'Nurses’ registry disclosure',
  correspondence: 'Letter',
  credential: 'Credential document',
  other: 'Document',
};

export function filedLabel(kind: string): string {
  return FILED_LABEL[kind] ?? 'Document';
}

/**
 * Documents the operator filed against this family and chose to share.
 *
 * `bytes` is deliberately not selected. The index is a list; the file comes through the
 * download route one at a time, so a screen listing twelve documents does not pull
 * twelve files out of the database to render their names.
 *
 * Row-level security does the rest: `documents_household_select` requires
 * `visible_to_subject`, an unredacted row, and either the family's own id or one of
 * their cases. There is no WHERE clause here doing that work, because a WHERE clause is
 * something a later edit can drop.
 */
export async function filedDocuments(session: PortalSession): Promise<FiledDocument[]> {
  /*
   * Serves a provider as readily as a household, because the WHERE below does not
   * mention either. `documents_household_select` and `documents_provider_select` each
   * decide what their own audience may see, and this query asks for "everything shared
   * with me, unredacted" — so a provider's countersigned agreement arrives through the
   * same four lines as a family's written statement.
   */
  if (!session.householdId && !session.providerId) return [];
  return asPortalUser(session, async (tx) => {
    const rows = await tx.query<{
      id: string; filename: string; kind: string; byte_size: number;
      uploaded_at: string; note: string | null; case_id: string | null;
    }>(
      /*
       * The WHERE narrows; it does not authorise. Both predicates are already required
       * by `documents_household_select`, so dropping them could not widen what comes
       * back — but having them here lets the planner use the partial-index-shaped
       * access path instead of evaluating `household_owns_case()`, a SECURITY DEFINER
       * function, once per row in the table. The ownership test stays in the policy,
       * where a later edit to this file cannot remove it.
       */
      `SELECT id, filename, kind::text AS kind, byte_size,
              uploaded_at::text AS uploaded_at, note, case_id
         FROM documents
        WHERE visible_to_subject AND redacted_at IS NULL
        ORDER BY uploaded_at DESC`,
    );
    return rows.map((r) => ({
      id: r.id,
      filename: r.filename,
      kind: r.kind,
      byteSize: Number(r.byte_size),
      filedOn: r.uploaded_at.slice(0, 10),
      note: r.note,
      caseId: r.case_id,
    }));
  });
}
