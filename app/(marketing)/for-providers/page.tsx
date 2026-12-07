import Link from 'next/link';
import type { Metadata } from 'next';
import { publicMetadata } from '@/lib/brand';
import { Prose, Section, Stack } from '@/components/layout';
import { Claim } from '@/components/Claim';

export const metadata: Metadata = publicMetadata({
  title: 'For nurses and caregivers',
  description:
    'How referrals work here: you set your rate, you choose what you take, and we never '
    + 'charge you anything.',
}, '/for-providers');

export default function ForProviders() {
  return (
    <Stack gap="lg">
      <Section>
        <h1>For nurses and caregivers</h1>
        <p className="lede">
          We refer work to experienced people in West Los Angeles.{' '}
          {/*
            * RENDERED FROM THE REGISTER, not typed here. Both sentences are claims with
            * bindings: the first to the construction that no column anywhere defaults,
            * computes or caps a rate (I5, § 1812.5095(b)(3)), the second to
            * § 1812.530's bar on charging a nurse anything at all.
            *
            * The third one is the interesting one. "Declining has no effect on the
            * referrals they receive" would ordinarily be a policy promise, and a policy
            * promise about that is unprovable — conditioning referrals on agreeing to
            * appear in the registry's advertising is a control indicium under
            * § 1812.5095(b), and anybody can say they do not do it. It is bound instead
            * to a role boundary: the shortlist computation runs as `ccn_match`, which
            * has no SELECT on `consents`. A reader who wants to check can read the
            * catalogue.
            */}
          <Claim id="model.direct-contracting" />{' '}
          <Claim id="model.no-registration-fee" />
        </p>
        <p>
          <Claim id="consent.marketing-is-free" />
        </p>
        {/* The page made the whole argument and then stopped, with `/api/apply`
            deployed and nothing on the site calling it. */}
        <p style={{ marginTop: '1.75rem' }}>
          <Link href="/apply" className="btn btn-primary">Apply to be referred</Link>
        </p>
      </Section>

      <Section title="What you can expect" as="h2">
        <Prose>
          <ul>
            <li>
              <strong>You set your rate.</strong> We do not suggest one, cap one or tell
              you what others charge. It stays negotiable with the household.
            </li>
            <li>
              <strong>You say when you are available</strong>, and change it whenever you
              like. We record what you tell us; we do not build you a roster.
            </li>
            <li>
              <strong>Declining costs you nothing.</strong> There is no acceptance rate,
              no response-time target, no ranking and no record anywhere of how often you
              said no. We did not build the field.
            </li>
            <li>
              <strong>No fee, ever.</strong> No registration fee, no joining fee, nothing
              deducted from what you earn. Our fee is charged to the household.
            </li>
            <li>
              <strong>We tell you what the work actually is</strong> before you decide —
              the pattern, the household, what they have asked for in their own words.
            </li>
          </ul>
        </Prose>
      </Section>

      <Section title="What we ask of you" as="h2">
        <Prose>
          <p>
            Current credentials, verified by us against the body that issued them. A
            background check through the California Department of Justice. Experience we
            can confirm in writing.
          </p>
          <p>
            You send us a document; we do the verifying and record the expiry. You cannot
            set your own expiry date or verification in our system, and that is
            deliberate — it is what makes the record worth anything to the households who
            rely on it.
          </p>
        </Prose>
      </Section>

      <Section title="What we are not asking of you" as="h2">
        <Prose>
          <p>
            No coursework to complete, no continuing-education tracking, no skills tests,
            nothing to wear, no equipment to buy, no app to clock into, and no list of
            jobs to tick off. The household directs the work; we introduce you and then
            get out of the way.
          </p>
        </Prose>
      </Section>
    </Stack>
  );
}
