import type { Metadata } from 'next';
import { publicMetadata } from '@/lib/brand';
import { Prose, Section, Stack } from '@/components/layout';
import { Claim } from '@/components/Claim';
import { LEGAL_PAGES } from '@/content/legal/dates';
import {
  privacyCommitments, type PrivacyCommitment,
} from '@/lib/site';

/**
 * The gated dates for this route, from the one file the build checks.
 *
 * `scripts/assert-claims.ts` fails on a legal page whose date is missing or in the
 * future, and it reads `content/legal/dates.ts`. A second date defined anywhere else is
 * a date nothing checks — which is what `PRIVACY_LAST_REVIEWED` was, two weeks stale, on
 * the one page whose whole subject is what we do and when we changed it.
 */
function privacyDates(): { effectiveDate: string; lastReviewed: string } {
  const page = LEGAL_PAGES.find((p) => p.route === '/privacy');
  if (!page) throw new Error('/privacy has no entry in content/legal/dates.ts');
  return { effectiveDate: page.effectiveDate, lastReviewed: page.lastReviewed };
}

/**
 * What this site collects, where it goes, and who can see it.
 *
 * WHY IT EXISTS. `/refer` takes a third party's details: a discharge planner fills it
 * in about a patient who is not in the room and has never been to this site, and about
 * a family member we will telephone. Collecting somebody else's health-adjacent
 * information with no notice anywhere is an exposure, and — for the planner deciding
 * whether to send us a family at four on a Friday — a missing reason to.
 *
 * HOW IT WAS WRITTEN, which is the part to preserve. Every sentence below describes
 * something this codebase actually does, read off the code rather than off a template:
 * the fields come from lib/schemas/intake.ts, the write paths from lib/intake.ts and
 * app/api/*, the hashing and the one-day window from lib/rateLimit.ts, the content of
 * the operator email from lib/notify.ts, the cookie from lib/session.ts, and who can
 * read what from lib/portalDb.ts and the row-level policies it turns on.
 *
 * Nothing here promises a mechanism that does not exist. There is no routine in this
 * application that deletes an enquiry, so the notice says so rather than claiming a
 * right somebody would exercise into silence. The commitments only the operator or
 * counsel can make — a retention period, an address for requests, the processors, the
 * statement about sale — are read from configuration and printed as marked placeholders
 * until somebody fills them, which is the same posture lib/brand.ts takes towards the
 * business name: a plausible invention is worse than a visible blank, because a
 * deployment that reads like a decided figure is one somebody will eventually believe.
 */
export const metadata: Metadata = publicMetadata({
  title: 'Privacy',
  description:
    'What the forms on this site collect, where it goes, who can see it, and what you '
    + 'can ask us for.',
}, '/privacy');

/**
 * A commitment nobody has supplied yet, printed where the sentence would have gone.
 *
 * Marked twice over: visible to a reader, and `data-pending` for anything that goes
 * looking. A placeholder a visitor cannot see is a blank that ships.
 *
 * IT USED TO NAME THE VARIABLE, and the reasoning for that was written down and was
 * about the wrong audience. "Anybody looking at the deployment knows what to do" is
 * true of a deployer and this is a public page: the person reading it is a Californian
 * exercising a CCPA right, and what they got was `NEXT_PUBLIC_PRIVACY_REQUESTS`. The
 * name was never a secret — it is in this repository, which is public — so the harm is
 * not disclosure, it is that the one page where a visitor is being told about their own
 * rights was answering them in configuration keys.
 *
 * The deployer's half did not go away, it moved to where a deployer looks:
 * `/api/health` lists the unfilled variables by name, which is what that route is for.
 * `tests/configurationNames.test.ts` keeps the two halves on their own sides.
 */
function Pending({ of }: { of: PrivacyCommitment }) {
  return (
    <span
      data-pending={of.id}
      style={{
        display: 'inline-block', padding: '.15rem .45rem', borderRadius: '6px',
        border: '1px dashed var(--crit)', color: 'var(--crit)',
        fontSize: 'var(--step--1)', lineHeight: 1.5,
      }}
    >
      PENDING — {of.needs}. To be supplied by {of.who}.
    </span>
  );
}

/** The configured sentence, or the placeholder standing in its place. */
function Commitment({ id }: { id: string }) {
  const found = privacyCommitments().find((c) => c.id === id);
  // A commitment renamed in lib/site.ts and not here would otherwise leave a silent
  // gap in the notice, which is the one page where a missing sentence reads as a
  // deliberate one. Loud instead.
  if (!found) return <strong style={{ color: 'var(--crit)' }}>PENDING — {id}</strong>;
  return found.value ? <>{found.value}</> : <Pending of={found} />;
}

export default function Privacy() {
  return (
    <Stack gap="lg">
      <Section title="Privacy" as="h1">
        <Prose>
          <p className="lede">
            This is what the forms on this site collect, where it goes, and who can see
            it. It describes what the software does, field by field, rather than what a
            notice of this kind usually says.
          </p>
          <p>
            Some of it has not been decided yet. Those parts are marked in the text
            below instead of being filled in with something plausible — a figure nobody
            has chosen is a promise nobody has made, and you would have no way of
            telling the two apart.
          </p>
        </Prose>
      </Section>

      <Section title="What the three forms collect" as="h2">
        <Prose>
          <p>
            There are three forms on this site and they are the only way information
            reaches us from it.
          </p>
          <dl>
            <div style={{ marginBottom: '1.5rem' }}>
              <dt style={{ fontFamily: 'var(--display)', fontSize: 'var(--step-1)' }}>
                Arranging care
              </dt>
              <dd style={{ margin: '.35rem 0 0', color: 'var(--ink-2)' }}>
                Your name and a telephone number; an email address if you give one, and
                it is optional; your relationship to the person who needs care; the kind
                of care, the area, when it would start and how urgent it is; how it is
                being paid for; and anything you write in the message field. The page
                you came from is recorded alongside it, so we know which part of the
                site is doing any good.
              </dd>
            </div>
            <div style={{ marginBottom: '1.5rem' }}>
              <dt style={{ fontFamily: 'var(--display)', fontSize: 'var(--step-1)' }}>
                Applying to be referred
              </dt>
              <dd style={{ margin: '.35rem 0 0', color: 'var(--ink-2)' }}>
                Your name, telephone number and email address; which kind of provider
                you are; your licence number, which is required for a registered nurse
                or a licensed vocational nurse and optional otherwise; the areas you
                work in, the languages you speak and what you specialise in; and what
                you write about your experience.
              </dd>
            </div>
            <div>
              <dt style={{ fontFamily: 'var(--display)', fontSize: 'var(--step-1)' }}>
                Referring a patient
              </dt>
              <dd style={{ margin: '.35rem 0 0', color: 'var(--ink-2)' }}>
                Your name, where you work, your role, your telephone number and your
                email address — and then the patient, which is the section below.
              </dd>
            </div>
          </dl>
        </Prose>
      </Section>

      <Section title="The physician on the record" as="h2">
        <Prose>
          {/*
            * NAMED ON ITS OWN, because it is the one field on these forms that a reader
            * would reasonably assume is for marketing and is not. § 1812.524 permits a
            * nursing referral only where care is under the direction of a licensed
            * physician, and § 1812.528 requires the registry to hold that on the record.
            * So the field exists because a statute requires it before a nurse can be
            * referred at all, and a privacy notice that listed it among "contact
            * details" would be describing it wrongly.
            */}
          <p>
            Where the care involves a nurse, we ask who the physician of record is. That
            field is there for one reason: California permits a nursing referral only
            where the care is under a physician&rsquo;s direction, and the registry has to
            hold that on the record before anybody is referred. It is not used to market
            to them, it is not shared with them, and nothing on this site contacts them.
          </p>
          <p>
            If there is no physician, we cannot refer a nurse. That is the statute rather
            than our policy, and the console refuses the referral rather than recording
            one it should not.
          </p>
        </Prose>
      </Section>

      <Section title="The referral form is about somebody else" as="h2">
        <Prose>
          <p>
            It is filled in by a discharge planner, a care manager or a practice, about
            a patient who is not in the room and has never been to this site. That is
            the one place where this site collects a person&rsquo;s information from
            somebody other than them, so it collects as little as it can.
          </p>
          <ul>
            <li>
              <strong>The patient is initials.</strong> The form has a field for
              initials and no field for a name. There is no field for a diagnosis, a
              medication or anything else clinical, and nowhere in our records to put
              one at this stage.
            </li>
            <li>
              <strong>What is kept about them</strong> is those initials, the kind of
              care, the area and how urgent it is.
            </li>
            <li>
              <strong>The family member we will call</strong> is named, with a telephone
              number, because telephoning them is the whole point of the form. We call
              the family, not the person who sent it.
            </li>
            <li>
              <strong>Consent is confirmed before it will send.</strong> The form cannot
              be submitted until the person filling it confirms the family have agreed
              their details can be passed on, and that confirmation is stored with the
              referral and with the time it was given.
            </li>
            <li>
              <strong>The free-text note is stored as written.</strong> It is the one
              field where more can be put in than we asked for, and we would rather it
              were not.
            </li>
          </ul>
          <p>
            If you are the family member whose name and number were given to us: what we
            hold about the patient is initials, and what we hold about you is your name,
            your telephone number and what the referral said. We telephone you, and from
            that point what we keep is what you tell us yourself.
          </p>
        </Prose>
      </Section>

      <Section title="Where it goes" as="h2">
        <Prose>
          <p>
            Into one database, and nowhere else. An enquiry and a referral are written
            to the same record set; an application is written to its own. No form on
            this site creates anything further — the operator does that by hand,
            afterwards, from what you say on the telephone.
          </p>
          <p>
            Nothing you write is emailed. When something arrives, a notification is
            recorded and, if an address is configured for it, an email goes to the
            operator saying that something arrived and when it is urgent. It carries no
            name, no telephone number, no email address and nothing about the care. The
            detail stays in the record, and the operator reads it in a signed-in
            console. Email is not a confidential channel and this is not a business that
            should be treating it as one.
          </p>
          <p>
            <Claim id="privacy.no-third-party" /> No part of a form is sent to a third
            party either.
          </p>
          <p>
            The companies that hold or carry this on our behalf — the hosting, the
            database and the mail provider that sends the operator&rsquo;s notification
            — are: <Commitment id="processors" />
          </p>
        </Prose>
      </Section>

      {/*
        * claim:privacy.no-third-party
        *
        * THE PRAGMA, AND WHY THIS PAGE GETS ONE WHERE A MARKETING PAGE WOULD NOT. R21
        * reads a statement of practice and asks which registered claim carries it; a
        * privacy notice is nothing BUT statements of practice, so without a pragma every
        * sentence on the page is a violation and the only way to satisfy the rule would
        * be to delete the notice — which is precisely the failure mode INVARIANTS.md
        * warns about: a rule that cannot tell its own explanation from a violation gets
        * satisfied by deleting the explanation.
        *
        * The pragma names a real claim and not a token. `privacy.no-third-party` is the
        * central negative assertion of the section below, and it is bound to
        * `tests/noThirdParty.test.ts`, which sweeps this whole repository's source for a
        * third-party script, fetch, image or frame. So the page's strongest claim is
        * checkable, and the rest of the notice is held by `checkLegalFreshness` — which
        * fails the build if the review date is missing or in the future, and warns past a
        * year.
        */}
      <Section title="What the site records by itself" as="h2">
        <Prose>
          <ul>
            {/*
              * THIS BULLET SAID "Reading this site sets nothing", AND T70 MADE THAT
              * FALSE. The funnel needs a per-visit value to join a started enquiry to a
              * finished one, and the honest thing is to correct the notice in the same
              * change that introduces the value — not to decide the value is too small
              * to mention. `tests/noThirdParty.test.ts` asserts the pair, so neither can
              * move alone; the failure mode this prevents is the one that makes privacy
              * notices worthless, and it is always the implementation that moves first.
              */}
            <li>
              <strong>No cookie on these pages, and one value in your browser.</strong>{' '}
              Reading this site sets no cookie. It does put one random value in your
              browser&rsquo;s per-tab storage — not a cookie: it is not sent with
              requests, it is never joined to anything you type, and your browser throws
              it away when you close the tab. It exists so that if you start the enquiry
              form and do not finish it we can count that as one person rather than two.
              One cookie is set after you sign in to a portal with an invite link we
              sent you; the browser will not let a script read it, and it lasts fourteen
              days. Signing out deletes the session it refers to.
            </li>
            <li>
              {/*
                * FROM THE REGISTER, not retyped. `privacy.no-third-party` lists
                * `/privacy` as its surface and the register's comment on it says "the
                * claim's text is the only place that sentence lives in the codebase" —
                * while this page carried two hand-typed paraphrases of it and imported
                * no `Claim` at all. They had already drifted: the registered sentence
                * says "this site" and "these pages", and these said "here" and "this
                * page".
                *
                * The reasoning after it stays as prose, because it is a reason rather
                * than a claim: nothing in the schema makes "we are not prepared to" true
                * or false.
                */}
              <strong><Claim id="privacy.no-third-party" /></strong> That is a
              deliberate choice and not an oversight: the pages that matter most to
              measure are the ones about arranging care for somebody, and we are not
              prepared to hand a record of who read those to a third party in exchange
              for a chart.
            </li>
            <li>
              <strong>Eight things we count, in our own records.</strong> That the
              enquiry form was started, that it was abandoned and roughly where, that it
              was sent, that our telephone number was on your screen, that it was tapped,
              that the rate table was read, that the notice at the foot of the page was
              read, and that the paragraph about changing providers was read. Each one
              records the page, the time, and the per-visit value above. No address, no
              browser fingerprint, no referring page, and nothing from the web address
              after the page name — which means whatever you searched for to get here is
              not recorded. They are kept for ninety days.
            </li>
            <li>
              <strong>A hashed record that somebody submitted.</strong> So a form cannot
              be hammered, we record that a submission came from a given caller. The
              address it came from is hashed before it is written, with a different salt
              for each form, and the address itself is never stored. Those rows are
              cleared out once they are more than a day old — the clearing is
              opportunistic rather than scheduled, so one can sit a little longer than
              that.
            </li>
            <li>
              <strong>A hidden field you will never see.</strong> If it comes back
              filled in, the submission is discarded and nothing is recorded from it.
              There is no puzzle to solve and nothing is asked of you: somebody
              arranging care during a discharge should not have to prove they are a
              person.
            </li>
          </ul>
        </Prose>
      </Section>

      <Section title="Who can see it" as="h2">
        <Prose>
          <p>
            The operator, in a signed-in console. Everyone else sees only what is their
            own, and it is the database that decides that rather than the page: every
            signed-in screen runs its queries as a restricted role carrying that
            person&rsquo;s own identity, and a query run without one sees nothing.
          </p>
          <p>
            A partner who is signed in sees the referrals they sent us, and of each one:
            the initials, the kind of care, the area, the urgency, the name of the
            person we were asked to call, and when we picked it up. Whether the family
            went on to engage anybody is shown only where that household has said it may
            be. A referral sent without signing in is not attached to anybody by
            matching the email address typed into the form — a person attaches it, or it
            stays unattributed.
          </p>
        </Prose>
      </Section>

      <Section title="What we are not claiming" as="h2">
        <Prose>
          {/*
            * HIPAA, AND THE DELIBERATE SILENCE ON IT. A referral registry is very likely
            * not a covered entity and may not be a business associate, and an incorrect
            * claim in EITHER direction is its own problem: asserting coverage invites a
            * standard this business has not been assessed against, and disclaiming it
            * invites the reader to conclude that nothing applies. Counsel decides the
            * characterisation; this page describes the handling and stops.
            *
            * Worth noting what the live site does: its privacy policy does not mention
            * health information at all, which is the worse error of the two.
            */}
          <p>
            This notice describes what we collect and what we do with it. It does not
            make a claim about which federal health-information regime applies to a
            referral registry, because that is a question for our lawyer and not one a
            web page should answer. What is here is the practice; if you need the
            characterisation in writing, ask and we will get it answered properly.
          </p>
        </Prose>
      </Section>

      <Section title="How long it is kept" as="h2">
        <Prose>
          <p>
            The hashed submission records: a day, as above. A portal session: fourteen
            days, or until you sign out.
          </p>
          <p>
            Everything else — an enquiry, a referral, an application:{' '}
            <Commitment id="retention" />
          </p>
          <p>
            What is true in the meantime, and we would rather say it than print a figure
            nobody has chosen: there is no routine in this software that deletes an
            enquiry, a referral or an application. Those records stay until somebody
            removes one by hand.
          </p>
        </Prose>
      </Section>

      <Section title="What you can ask us for" as="h2">
        <Prose>
          {/*
            * California's consumer privacy law — Civ. Code § 1798.100 and following —
            * gives these rights whether or not a notice lists them, so saying they
            * exist promises nothing the law has not. What it would be wrong to imply is
            * a mechanism: nothing on this site performs any of them, and a request is
            * worked by a person against the console. Said plainly, because a right
            * exercised into silence is worse than one described honestly.
            */}
          <p>
            Under California law you can ask what personal information is held about
            you, ask for a copy of it, ask for it to be corrected, and ask for it to be
            deleted. The same applies if what is held about you arrived from somebody
            else, which on this site means a referral.
          </p>
          <p>
            None of that is self-service. No screen on this site deletes a record, and
            nothing about a request is automatic: a person reads it and works it against
            the console. Send one to: <Commitment id="requests" />
          </p>
          {/*
            * THE ONE PLACE A DELETION REQUEST CANNOT BE HONOURED IN FULL, said here
            * rather than discovered later by somebody who asked.
            *
            * § 1812.529 requires a nurses' registry to keep an assignment log of every
            * private duty nursing referral — who was referred, to whom, on what terms —
            * and it is a statutory retention obligation, not a business preference. A
            * deletion request cannot reach it, and the log is append-only in the
            * database precisely so that nobody can quietly make it reachable.
            *
            * A notice that promised unqualified deletion and then could not deliver it
            * would be worse than this paragraph: the person would find out at the moment
            * they were relying on the promise.
            */}
          <p>
            One limit, and we would rather state it than have you find it: California
            requires a nurses&rsquo; registry to keep a log of every private duty nursing
            referral it makes — who was referred, for whom, and on what terms. That log
            is a legal obligation rather than a choice, and a request to delete your
            information cannot remove it. It is kept separately, it is added to and never
            edited, and nothing on this site can alter it.
          </p>
          <p>
            Everything outside that log is in scope for a deletion request in the ordinary
            way.
          </p>
          <p>
            On selling or sharing personal information: <Commitment id="sale" />
          </p>
          <p>
            A question about this notice goes to: <Commitment id="contact" />
          </p>
        </Prose>
      </Section>

      <Section title="When this changes" as="h2">
        <Prose>
          {/*
            * TWO DATES, BOTH FROM THE GATED SOURCE. This printed one date and it was
            * the wrong one: `PRIVACY_LAST_REVIEWED` in `lib/site.ts` said 2026-11-23,
            * nothing gated it, and `content/legal/dates.ts` — which
            * `scripts/assert-claims.ts` fails the build over, for a missing or future
            * date — said 2026-12-07. The page imported neither it nor the effective
            * date, and Bus. & Prof. Code § 22575(b)(5) asks the notice to identify its
            * effective date. `/terms` does this correctly; this page did not, and
            * `tests/legalPages.test.ts` asserted it only against the terms source.
            */}
          <p>
            This notice is part of the site and changes with it. It took effect on{' '}
            <span className="nums">{privacyDates().effectiveDate}</span> and was last
            gone through on{' '}
            <span className="nums">{privacyDates().lastReviewed}</span>.
          </p>
          {/*
            * Do Not Track, which § 22575(b)(5) asks an operator to respond to. The
            * honest answer here is short, because there is nothing to respond to: no
            * script of anybody else's runs on these pages, so there is no tracking for a
            * signal to switch off.
            */}
          <p>
            Browsers can send a Do Not Track signal. Nothing on these pages tracks
            anybody across other sites in the first place, so there is nothing for that
            signal to switch off, and it changes nothing about how they behave.
          </p>
        </Prose>
      </Section>
    </Stack>
  );
}
