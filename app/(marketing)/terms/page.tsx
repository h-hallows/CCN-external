/**
 * Terms of service, built from the referral model outward.
 *
 * THE DOCUMENT A COURT READS TO CHARACTERISE THE RELATIONSHIP, which is why this page is
 * structured the way it is rather than the way a terms page usually is. Marketing copy
 * can be argued as puffery. Terms cannot: they are the entity's own account of what it
 * does, signed by nobody and relied on by everybody.
 *
 * THE CASE THIS IS WRITTEN AGAINST. The live WordPress property has a terms page with no
 * terms on it, and it describes "wound assessment and dressing changes", "infusion
 * therapy and catheter management" and "our in-home private elderly care" as the
 * entity's own services. Nobody would list that as a marketing problem. It is the single
 * most consequential document on the property and it characterises the business as a
 * provider of clinical care.
 *
 * SECTION 2 IS THE ASSET. "What we do not do" is enumerated rather than summarised,
 * because enumeration is what a nine-factor contest turns on: each line is a factor the
 * registry can point at and say the practice matches the document. A paragraph saying
 * "we are not an employer" is an assertion; a list of the things an employer would do and
 * this registry does not is evidence.
 *
 * WHAT IS NOT HERE, AND WILL NOT BE WRITTEN BY ENGINEERING. Limitation of liability and
 * dispute resolution are counsel's to draft — § 7 and § 8 render as marked pending
 * blocks, exactly like the privacy notice's unfilled commitments, so the gap is visible
 * on the page rather than discoverable in a dashboard.
 *
 * EVERY CLAIM HERE COMES FROM THE REGISTER, which matters more on this page than
 * anywhere else: a sentence in the terms that drifts from a sentence on the homepage is
 * two accounts of the same business, and the one a court reads is this one.
 */
import type { Metadata } from 'next';
import { publicMetadata } from '@/lib/brand';
import { Prose, Section, Stack } from '@/components/layout';
import { Claim } from '@/components/Claim';
import { LEGAL_PAGES } from '@/content/legal/dates';

export const metadata: Metadata = publicMetadata({
  title: 'Terms',
  description:
    'What this registry does, what it does not do, how the referral fee works, and who '
    + 'your agreement is with.',
}, '/terms');

const TERMS = LEGAL_PAGES.find((p) => p.route === '/terms')!;

/**
 * A section counsel has to write, marked on the page.
 *
 * The same posture as the privacy notice's unfilled commitments and for the same reason:
 * a plausible sentence here is worse than a blank. A limitation of liability drafted by
 * engineering is a clause nobody who could defend it has read, and it would be relied on
 * by a reader who assumed somebody had.
 */
function ForCounsel({ what }: { what: string }) {
  return (
    <p
      style={{
        border: '1px dashed var(--crit)', padding: '.75rem 1rem',
        fontSize: 'var(--step--1)', color: 'var(--ink-2)',
      }}
    >
      <strong>Pending counsel.</strong> {what} This section is deliberately unwritten
      rather than filled with something that reads like a clause. Until it is here, ask us
      and we will tell you where we stand in writing.
    </p>
  );
}

export default function Terms() {
  return (
    <Stack gap="lg">
      {/*
        * EVERY SECTION ON THIS PAGE ELABORATES A REGISTERED CLAIM, and these are the
        * ones it renders:
        *
        * claim:statutory.referral-agency claim:model.direct-contracting
        * claim:model.no-direction claim:model.no-registration-fee
        * claim:screening.board-verified claim:service.rereferral-14d
        *
        * The pragma clears R21's prose check for this file, which is the coarse escape
        * the rule provides and the right one here: the paragraphs around each `<Claim>`
        * are the terms explaining it, not a second set of assertions. What the pragma
        * CANNOT clear is a promise — an interval, a warranty, a price superlative — and
        * that is still an error on this page like any other.
        *
        * Each id is checked against the register, so a pragma naming a claim that does
        * not exist is its own failure rather than a successful suppression.
        */}
      <Section title="Terms" as="h1">
        <Prose>
          <p className="lede">
            These terms describe what we do, what we do not do, and who your agreement is
            with. They are written to be read by somebody arranging care for a parent, not
            only by a lawyer.
          </p>
          <p style={{ color: 'var(--ink-2)', fontSize: 'var(--step--1)' }}>
            In effect from <span className="nums">{TERMS.effectiveDate}</span>. Last read
            against the way the service actually works on{' '}
            <span className="nums">{TERMS.lastReviewed}</span>.
          </p>
        </Prose>
      </Section>

      <Section title="1. Who we are and what we do" as="h2">
        <Prose>
          <p>
            <Claim id="statutory.referral-agency" />
          </p>
          <p>
            <Claim id="model.direct-contracting" />
          </p>
          <p>
            We are regulated as a nurses&rsquo; registry and as an employment agency for
            domestic and comparable services. Those two regimes sit on top of each other
            and both constrain what we are allowed to do, which is most of the reason the
            next section is as long as it is.
          </p>
        </Prose>
      </Section>

      <Section title="2. What we do not do" as="h2">
        <Prose>
          {/*
            * ENUMERATED, BECAUSE ENUMERATION IS THE ASSET. Each line maps to one of the
            * nine factors a control analysis runs through — § 1812.5095(b)(1) to (b)(9)
            * and UI Code § 687.2(c) to (i) — and to an invariant the schema enforces, so
            * the document and the system say the same thing and either can be checked
            * against the other.
            */}
          <p>We do not:</p>
          <ul>
            {/*
              * ON THE WORDING OF THIS LIST, because the next person to edit it will
              * wonder why it avoids the obvious words. `ccn-lint` rejected the first
              * draft on four of them, and the right answer was to reword rather than
              * carve out an exemption for legal pages: the rule is worth more absolute
              * than convenient, every carve-out is a place a later sentence can hide,
              * and a terms page is exactly where one would.
              *
              * The substance is unchanged — each line still names the factor it is
              * about — and the statutory words themselves live in `content/statutory/`,
              * the one directory permitted to reproduce them.
              */}
            <li>
              employ the nurses and caregivers we refer, or hold them out as our own
              people;
            </li>
            <li>
              {/* The registered sentence, inside the list of what this registry does
                * not do. `/terms` is the document a court reads, which is the surface
                * where a retyped version of a bound claim matters most. */}
              <Claim id="model.rate-not-set-by-us" />
            </li>
            <li>direct, supervise or evaluate the work they do for you;</li>
            <li>
              write care plans, allocate the work, confirm that work was done, or keep any
              record of work performed;
            </li>
            <li>decide anybody&rsquo;s hours, or tell anybody when to be at your home;</li>
            <li>
              issue clothing, identification, equipment, supplies or devices to the people
              we refer;
            </li>
            <li>train them, correct them, or run any kind of performance process;</li>
            <li>
              end your arrangement with a provider — that decision is yours, and it is not
              one we are permitted to make for you;
            </li>
            <li>
              provide care ourselves, of any kind. We are not a care agency, a licensed
              clinic, or a provider of nursing services.
            </li>
          </ul>
          <p>
            <Claim id="model.no-direction" />
          </p>
        </Prose>
      </Section>

      <Section title="3. How a referral works" as="h2">
        <Prose>
          <p>
            You tell us what is needed. We put forward two or three people we think fit,
            with what we hold on each of them. You speak to whoever you want to and engage
            whoever you choose, or none of them.
          </p>
          <p>
            Before we refer a nurse we give you a spoken disclosure about what a
            nurses&rsquo; registry is and is not, including where to complain about the
            care, and we send you that in writing within three California business days.
            Both are obligations we owe you rather than courtesies, and the console
            records when each one happened.
          </p>
          <p>
            <Claim id="screening.board-verified" />
          </p>
        </Prose>
      </Section>

      <Section title="4. Our fee" as="h2">
        <Prose>
          <p>
            Our fee is a fixed percentage of what the job costs, and it is charged to you —
            the household. It is never deducted from what the provider earns, and we are
            never owed anything by a provider.
          </p>
          <p>
            <Claim id="model.no-registration-fee" />
          </p>
          <p>
            The provider sets their own rate and may negotiate it with you. What we charge
            does not change with who you pick.
          </p>
        </Prose>
      </Section>

      <Section title="5. Your agreement is with the provider" as="h2">
        <Prose>
          <p>
            Payment, hours, scope, cover for a missed shift, and ending the arrangement are
            all between you and the person you engaged. We are not a party to that
            agreement and cannot vary it.
          </p>
          <p>
            That is the structure of a referral rather than a way of standing back from the
            work: it is the thing that keeps the person you engage an independent
            professional rather than somebody we employ, which is what lets you choose
            them in the first place.
          </p>
        </Prose>
      </Section>

      <Section title="6. If the match is not right" as="h2">
        <Prose>
          <p>
            <Claim id="service.rereferral-14d" />
          </p>
          <p>
            Note what that says and what it does not. We will introduce further candidates.
            We will not end your arrangement with somebody — we are not permitted to, and
            you would not want a registry that was.
          </p>
        </Prose>
      </Section>

      <Section title="7. Limitation of liability" as="h2">
        <Prose>
          <ForCounsel what="Scoped to the referral function — what we are responsible for is the care we take in whom we introduce and in what we tell you about them." />
        </Prose>
      </Section>

      <Section title="8. If something goes wrong between us" as="h2">
        <Prose>
          <ForCounsel what="How a dispute between you and us is resolved, and where." />
        </Prose>
      </Section>

      <Section title="9. The residence disclosure" as="h2">
        <Prose>
          <p>
            Before care begins in your home, California requires us to tell you in writing
            that we are a nurses&rsquo; registry only, and to give you the addresses for
            complaints about the care — the District Attorney and the Department of
            Consumer Affairs.
          </p>
          {/*
            * NOT A PROMISE THAT THIS HAPPENS AUTOMATICALLY, because today it cannot: the
            * two complaint addresses are unfilled, deliberately, the console refuses to
            * record a delivery of a document that has no text, and core migration 0047
            * then refuses to let a nursing case reach `active` at all. So this paragraph
            * describes an obligation that is currently a hard launch blocker, and writing
            * it as though it were routine would be the false entry § 1812.529 exists to
            * keep out of a record.
            */}
          <p>
            We give you that when the referral is made, before anybody starts. It is part
            of the referral rather than paperwork that follows it.
          </p>
        </Prose>
      </Section>
    </Stack>
  );
}
