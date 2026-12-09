import Link from 'next/link';
import type { Metadata } from 'next';
import { publicMetadata } from '@/lib/brand';
import { Prose, Section, Stack } from '@/components/layout';
import { Claim } from '@/components/Claim';

export const metadata: Metadata = publicMetadata({
  title: 'For discharge planners and advisers',
  description:
    'Hand us a referral in one step and get a same-day acknowledgement with a named '
    + 'person and a direct line.',
}, '/for-partners');

export default function ForPartners() {
  return (
    <Stack gap="lg">
      <Section>
        <h1>For discharge planners and advisers</h1>
        <Prose>
          <p className="lede">
            If you are placing somebody going home and you need to know a person will
            actually pick up, this is what we are for. One step to refer, no account, and
            a same-day acknowledgement from a named person with a direct line.
          </p>
        </Prose>
      </Section>

      <Section title="How to refer" as="h2">
        <Prose>
          <p>
            Give us the patient&rsquo;s initials, the kind of care, the area and how urgent
            it is, plus a family member we should call. <strong>Not a full name and not a
            diagnosis</strong> — you should not be sending those to a third party before
            the family has engaged anyone, and we do not need them to make the call.
          </p>
          {/*
            * "the same day" came out of this. A care manager is evaluated on whether
            * their recommendation works out, so a time promise to them is the one most
            * likely to be held against the business — and it was unmeasured.
            */}
          <p>
            We take the rest from the family directly, and you hear back from us with who
            we spoke to and what happened.
          </p>
        </Prose>
        {/*
          * The link this page spent four paragraphs describing and did not have.
          *
          * `/refer` was reachable from two places, `app/(partner)/layout.tsx` and the
          * partner dashboard — both inside the portal, which needs a session, which
          * needs an invite from an operator. A discharge planner had to already be a
          * customer to find the form that makes them one.
          */}
        <p style={{ marginTop: '1.5rem' }}>
          <Link href="/refer" className="btn btn-primary">Refer a patient</Link>
        </p>
      </Section>

      <Section title="What we do not offer" as="h2">
        <Prose>
          {/* The registered sentence, then the provision it answers to. A
            * professional reading this is assessing their own exposure, so the citation
            * is the part they came for and the claim is the part that is bound. */}
          <p><Claim id="model.no-referral-payment" /></p>
          <p>
            Civil Code § 1812.531 prohibits a nurses&rsquo; registry from dividing fees
            with a physician, surgeon, nurse, hospital or patient, or with their agents
            or the people who work for them. There is no commission, no rewards tier and
            nothing of value that flows back to an organisation for sending work here.
          </p>
          <p>
            What you get instead is a short list that fits, a callback that happens, and
            somebody who tells you when a placement has not worked rather than letting you
            find out from the family.
          </p>
        </Prose>
      </Section>

      <Section title="Who we work with" as="h2">
        <Prose>
          <ul>
            <li>Hospital and surgical-centre discharge planning</li>
            <li>Geriatric care managers</li>
            <li>Concierge and private-practice physicians</li>
            <li>Estate and elder law attorneys</li>
            <li>Family offices and private trustees</li>
          </ul>
        </Prose>
      </Section>
    </Stack>
  );
}
