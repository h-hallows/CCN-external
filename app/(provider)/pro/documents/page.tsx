import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PROVIDER_NOTICE, isDeliverable } from '@/content/statutory';
import { getPortalSession } from '@/lib/session';
import { providerSelf } from '@/lib/pro';
import { feeSchedulesFor, hasFeeSchedule } from '@/lib/feeSchedule';
import { filedDocuments, filedLabel } from '@/lib/documents';
import { NO_FEE_TO_YOU } from '@/lib/proState';
import { Prose, Section, Stack } from '@/components/layout';
import { ProviderRecordMissing } from '@/components/ProviderRecordMissing';

export const dynamic = 'force-dynamic';

/**
 * § 4.2 /pro/documents — the signed referral agreement, the § 1812.5095(d) notice, and
 * for nurses the fee schedule as provided before the interview.
 *
 * `providers.agreement_signed_on` and `written_notice_ack_on` record that a thing
 * happened and when. Since core migration 0015 a document can sit behind them, and
 * anything the operator filed against this provider AND chose to share appears below —
 * a countersigned agreement, a letter. Sharing is off by default, so an empty list
 * means nothing has been shared rather than that nothing exists, and the screen says
 * which.
 *
 * The § 1812.5095(d) text itself IS available, because it lives in content/statutory
 * and is the same text that was handed over. A provider who wants to re-read what they
 * acknowledged should not have to ask for it.
 */
export default async function ProDocuments() {
  const session = await getPortalSession();
  if (!session) redirect('/login');
  const me = await providerSelf(session);
  // Not 'signed out' — see ProviderRecordMissing for why this is a page.
  if (!me) return <ProviderRecordMissing />;

  // Independent reads; they were serial.
  const [schedules, shared] = await Promise.all([
    hasFeeSchedule(me.type) ? feeSchedulesFor(session) : Promise.resolve([]),
    filedDocuments(session),
  ]);
  const beforeInterview = schedules.find((s) => s.deliveredBeforeInterview);

  const size = (bytes: number) => (bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1048576).toFixed(1)} MB`);

  return (
    <Stack gap="lg">
      <Section title="What we have given you" as="h1">
        <Prose>
          <p>
            The law sets out certain things we have to put in front of you, and by
            when. This is our record of that, so you can check it rather than take our
            word for it.
          </p>
        </Prose>
      </Section>

      <Section title="Your referral agreement" as="h2">
        <Prose>
          <p>
            {me.agreementSignedOn ? (
              <>
                You signed it on <span className="nums">{me.agreementSignedOn}</span>.
                It sets out that we refer work and do not employ you, that you set your
                own rate, and that you decide what you take.
              </>
            ) : (
              <>
                We have no record of a signed agreement. That should exist before you
                are referred anywhere, so tell us and we will sort it out.
              </>
            )}
          </p>
        </Prose>
      </Section>

      <Section title="The notice we gave you" as="h2">
        <Prose>
          <p>
            {me.writtenNoticeAckOn ? (
              <>
                You acknowledged it on{' '}
                <span className="nums">{me.writtenNoticeAckOn}</span>.
              </>
            ) : (
              <>We have no record of you acknowledging this one yet.</>
            )}
          </p>
          <p style={{ fontSize: 'var(--step--1)', color: 'var(--ink-2)' }}>
            {PROVIDER_NOTICE.citation} &middot; version {PROVIDER_NOTICE.VERSION}
          </p>
        </Prose>
        {/*
          * Only when counsel stands behind the wording. § 1812.5095(d) is currently
          * drafted but not approved, and showing a provider a draft as though it were
          * the notice they acknowledged is worse than showing nothing — they have no
          * way to tell which they are reading.
          */}
        {isDeliverable(PROVIDER_NOTICE) ? (
          <details style={{ marginTop: '.75rem', maxWidth: 'var(--measure)' }}>
            <summary style={{ cursor: 'pointer', fontSize: 'var(--step--1)' }}>Read it</summary>
            <div
              className="statutory"
              style={{
                marginTop: '.75rem', padding: '1rem', border: '1px solid var(--line)',
                background: 'var(--surface)', whiteSpace: 'pre-wrap',
                fontSize: 'var(--step--1)',
              }}
            >
              {PROVIDER_NOTICE.text}
            </div>
          </details>
        ) : (
          <p style={{
            marginTop: '.75rem', padding: '.8rem 1rem', maxWidth: 'var(--measure)',
            border: '1px solid var(--line-2)', fontSize: 'var(--step--1)',
            color: 'var(--ink-2)',
          }}>
            The wording is still with our lawyers, so we are not reprinting it here —
            you would have no way of telling a draft from the final version. Ask us for
            a copy of what you signed and we will send it.
          </p>
        )}
      </Section>

      {hasFeeSchedule(me.type) ? (
        <Section title="Your fee schedule" as="h2">
          <Prose>
            <p>
              {beforeInterview ? (
                <>
                  We gave you version {beforeInterview.version} on{' '}
                  <span className="nums">{beforeInterview.deliveredOn}</span>, before
                  your interview, which is when the law requires it.
                </>
              ) : (
                <>
                  We have not recorded giving you a fee schedule before an interview.
                  If you had one, tell us — that is our record failing, not yours.
                </>
              )}
            </p>
            <p>{NO_FEE_TO_YOU}</p>
            <p>
              <Link href="/pro/fee-schedule">See every version in full</Link>.
            </p>
          </Prose>
        </Section>
      ) : null}

      <Section title="Not here yet" as="h2">
        <Prose>
          <p style={{ fontSize: 'var(--step--1)', color: 'var(--ink-3)' }}>
            We do not yet store the signed agreement itself as a file you can download,
            only the fact and date of it. Ask us for a copy and we will send it while
            we build that part.
          </p>
        </Prose>
      </Section>

      {/*
        * Files, as opposed to the dates and texts above. Everything here is something
        * somebody chose to share — filing a document against a provider does not share
        * it, so an empty list means nothing has been shared rather than that nothing
        * exists. Each one downloads; nothing renders in the page, because a PDF opened
        * inline runs in this origin where a live session lives.
        */}
      <Section title="Files we have shared with you" as="h2">
        {shared.length === 0 ? (
          <Prose>
            <p style={{ color: 'var(--ink-2)' }}>
              Nothing yet. When we send you something in writing — a countersigned
              agreement, a letter — a copy appears here as well.
            </p>
          </Prose>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {shared.map((f) => (
              <li
                key={f.id}
                style={{
                  borderTop: '1px solid var(--line)',
                  paddingBlock: '.9rem',
                  maxWidth: 'var(--measure)',
                }}
              >
                <a href={`/portal-file/${f.id}`} style={{ fontWeight: 500 }}>
                  {f.filename}
                </a>
                <p style={{
                  margin: '.2rem 0 0', fontSize: 'var(--step--1)', color: 'var(--ink-2)',
                }}>
                  {filedLabel(f.kind)} &middot; {f.filedOn} &middot; {size(f.byteSize)}
                  {f.note ? <> &middot; {f.note}</> : null}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </Stack>
  );
}
