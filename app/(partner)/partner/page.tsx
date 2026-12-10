import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getPortalSession } from '@/lib/session';
import { OUTCOME_NOTE, partnerReferrals, referralStanding } from '@/lib/partner';
import { contactLine, contactResolved, OPERATOR_NAME } from '@/lib/brand';
import { CARE_LABEL, AREA_LABEL } from '@/lib/opportunities';
import { Prose, Section, Stack } from '@/components/layout';
import { Claim } from '@/components/Claim';
import { sheetBlockers } from '@/lib/claimSheet';
import { reachUs } from '@/lib/reachUs';

export const dynamic = 'force-dynamic';

const URGENCY_LABEL: Record<string, string> = {
  discharge: 'Discharging', same_day: 'Same day',
  next_day: 'Next day', routine: 'Routine',
};

export default async function PartnerView() {
  const session = await getPortalSession();
  if (!session) redirect('/login');
  const referrals = await partnerReferrals(session);
  const line = contactResolved() ? contactLine() : '';

  return (
    <Stack gap="lg">
      <Section title="What you have sent us" as="h1">
        <Prose>
          {referrals.length === 0 ? (
            <p>
              Nothing yet. When you{' '}
              <Link href="/refer">send us a patient</Link> it will appear here with
              where it has got to.
            </p>
          ) : (
            /*
             * "Every referral you have sent" was counted by R21 as an unregistered
             * universal, and the ratchet is only honest if sentences come off it as well
             * as going on. This one is a caption for the list below it rather than a
             * claim about anything, and it says the same in words that are not.
             */
            <p style={{ color: 'var(--ink-2)' }}>
              Each one you have sent, and where it has got to.
            </p>
          )}
        </Prose>

        {referrals.length > 0 ? (
          <div style={{ marginTop: '1.5rem' }}>
            {referrals.map((r) => (
              <article
                key={r.inquiryId}
                style={{
                  borderTop: '1px solid var(--line)', paddingBlock: '1.1rem',
                  maxWidth: 'var(--measure)',
                }}
              >
                <div style={{
                  display: 'flex', flexWrap: 'wrap', gap: '.4rem 1rem', alignItems: 'baseline',
                }}>
                  <h2 style={{ fontSize: 'var(--step-0)', margin: 0 }}>
                    {/* Initials, never a name. That is all we asked for and all we keep. */}
                    {r.patientInitials ?? 'A patient'}
                    {r.careType ? <> &middot; {CARE_LABEL[r.careType] ?? r.careType}</> : null}
                  </h2>
                  <span className="label nums" style={{ marginLeft: 'auto' }}>
                    {r.receivedOn}
                  </span>
                </div>

                <p style={{ margin: '.3rem 0 0', fontSize: 'var(--step--1)', color: 'var(--ink-2)' }}>
                  {r.area ? <>{AREA_LABEL[r.area] ?? r.area}</> : null}
                  {r.urgency ? <> &middot; {URGENCY_LABEL[r.urgency] ?? r.urgency}</> : null}
                  {' '}&middot; we call {r.contactName}
                </p>

                <p style={{ margin: '.35rem 0 0', fontSize: 'var(--step--1)' }}>
                  <strong style={{ fontWeight: 600 }}>{referralStanding(r)}</strong>
                  {r.acknowledgedOn ? (
                    <span style={{ color: 'var(--ink-3)' }}>
                      {' '}&middot; <span className="nums">{r.acknowledgedOn}</span>
                    </span>
                  ) : null}
                </p>
              </article>
            ))}
          </div>
        ) : null}
      </Section>

      {/*
        * T59 — the thing a care manager can actually leave behind.
        *
        * A download rather than a page, because the artefact is the point: they are
        * sitting with a family who will not remember a URL. It is generated from the
        * claims register at the moment it is asked for, so a copy printed today and a
        * copy printed in March say what this business could support on those days
        * rather than what somebody wrote once.
        */}
      <Section title="Something to leave with a family" as="h2">
        <Prose>
          <p>
            One page, written for somebody who has never arranged care: what this
            business is, who the nurse or caregiver works for, what we check, and what
            happens if the match is not right. It is assembled from the same registered
            statements as the rest of the site, so it cannot quietly go out of date in
            your folder.
          </p>
          {/*
            * SAID WITHOUT THE FIRST PERSON, and R21 is the reason — it read "it does not
            * stand in for anything we owe the family", which the rule counted as an
            * unregistered statement of practice, correctly. The fix is not a pragma: the
            * sentence is ABOUT THE SHEET rather than about the service, and saying so
            * plainly is both shorter and true. A pragma here would have cleared the two
            * sentences already counted on this page as well, which is how a ratchet
            * quietly stops meaning anything.
            */}
          <p>
            Not a legal notice, and not a substitute for any of the four disclosures a
            referral attaches. Those are set out on{' '}
            <Link href="/partner/standing">where we stand</Link>.
          </p>
        </Prose>
        <p style={{ marginTop: '1.1rem' }}>
          {/* Said before it is pressed, not after. The primary action on this surface led to
            a 503, every time, for every care manager — `sheetBlockers()` fires while the
            registry's name is a stand-in and while there is no contact line, and both
            are true today. A button that cannot work should look like one. */}
          {sheetBlockers().length > 0 ? (
            <span
              className="btn"
              aria-disabled="true"
              style={{ opacity: .6, cursor: 'not-allowed' }}
            >
              The one-page sheet is not ready yet
            </span>
          ) : (
            <a href="/partner/sheet" className="btn btn-primary" download>
            Download the one-page sheet (PDF)
          </a>
          )}
        </p>
      </Section>

      <Section title="What we can and cannot tell you" as="h2">
        <Prose>
          <p>{OUTCOME_NOTE}</p>
          {/*
            * § 0.1 and § 1812.531, said again where somebody signed in will read it.
            * The partner programme is a convenience and a service and nothing else.
            */}
          {/* Said again where somebody signed in will read it, and now from the same
            * registered sentence as the two public pages rather than a third wording of
            * it. "Not later without a lawyer saying otherwise" is gone with the rest of
            * the future tense: the binding is over the schema as it stands. */}
          <p><Claim id="model.no-referral-payment" /></p>
          <p>
            Civil Code § 1812.531 forbids a nurses&rsquo; registry from sharing fees
            with a physician, hospital or their staff. There is no commission, no rebate
            and no rewards scheme here.
          </p>
          <p>
            {OPERATOR_NAME
              ? <>If you want to talk any of this through, {OPERATOR_NAME} is the person to ask.</>
              : <>If you want to talk any of this through, {reachUs()}.</>}
            {line ? <> The direct line is {line}.</> : null}
          </p>
        </Prose>
      </Section>
    </Stack>
  );
}
