import Link from 'next/link';
import { CLAIMS, claimsOn } from '@h-hallows/core/claims';
import { Claim } from '@/components/Claim';
import { Prose, Section, Stack } from '@/components/layout';
import { STATUTORY_DISCLOSURES } from '@/lib/standing';

export const dynamic = 'force-dynamic';

/**
 * Where we stand, written for a colleague — T59.
 *
 * THE CONVERSION EVENT FOR THIS READER IS NOT COPY. A geriatric care manager has been
 * pitched by every agency in West Los Angeles and can tell, in about a minute, whether a
 * registry understands its own statutory position. What persuades them is being shown
 * the position — including the parts that constrain us — rather than being told we are
 * careful.
 *
 * SO THE PAGE IS GENERATED FROM THE REGISTER. Every sentence this business publishes
 * about itself is registered with something that makes it true, and this screen prints
 * that register: the sentence, what makes it true, and the provisions it is exposed
 * under. It is not a list somebody maintains — a claim added in `CCN-core
 * src/claims/registry.mjs` appears here, and one withheld for want of a measurement
 * disappears, without this file changing.
 *
 * AND THIS PAGE IS A SURFACE LIKE ANY OTHER, which it previously was not. It iterated
 * `CLAIMS` directly, so it printed the TEXT of every claim in the register — including
 * `response.first-referral-24h`, which is withheld, under a heading saying we are not
 * saying it yet. The register's own note on that claim calls it "the clearest test of
 * whether the register is real: if this claim ships before its measurement, the register
 * is decoration." It had shipped, to the one reader who would check. It also printed
 * `review.request-asks-about-the-registry`, whose only surface is an email to a
 * household about its own caregiver, to a care manager who is neither.
 *
 * A PAGE THAT PRINTS THE REGISTER STILL HAS TO OBEY IT. So the sentences come from
 * `claimsOn('/partner/standing')`, the withheld section prints what a claim is waiting
 * on and never the claim, and anything the register holds for another surface is listed
 * by id — which keeps the page a complete account of the register without making it a
 * way around the register.
 *
 * WHY SHOW A PROFESSIONAL THE EXPOSURE COLUMN. Because they are assessing theirs. A care
 * manager who recommends a registry that gets a § 1812.533 complaint has a problem of
 * their own, and the honest thing to put in front of them is which provisions we are
 * answerable under for each sentence. Nobody else does this, which is the point.
 */

/** What makes a claim true, said in the words a reader outside this codebase has. */
const KIND_NOTE: Record<string, string> = {
  measured: 'A live figure. The sentence renders from the measurement, and stops if the '
    + 'measurement stops supporting it.',
  recorded: 'Bound to compliance records. If the records stop, the sentence stops.',
  structural: 'True by how the system is built, and bound to the test that keeps it '
    + 'that way.',
  statutory: 'A restatement of the statute, bound to the text it restates.',
};

/** This page's own route, which is what it is allowed to print. */
const SURFACE = '/partner/standing';

export default function PartnerStanding() {
  const published = claimsOn(SURFACE);
  const withheld = CLAIMS.filter((c) => c.withheldUntil);
  /*
   * Registered, published somewhere, and not here. Listed by id and exposure so the
   * account stays complete: a reader can see that the register holds more than this page
   * shows them, and where. Printing the sentence instead would make this page the
   * loophole in the mechanism it exists to demonstrate.
   */
  const elsewhere = CLAIMS.filter(
    (c) => !c.withheldUntil && !published.some((p) => p.id === c.id),
  );

  return (
    <Stack gap="lg">
      <Section title="Where we stand" as="h1">
        <Prose>
          <p className="lede"><Claim id="statutory.referral-agency" /></p>
          <p>
            You are assessing your own exposure as much as ours, so this page is the
            register rather than a description of it. Every sentence we publish about
            this business is listed below with what makes it true and the provisions it
            is answerable under. A sentence we cannot support does not appear on the
            site, and it does not appear here either.
          </p>
        </Prose>
      </Section>

      <Section title="Every claim we publish" as="h2">
        <div style={{ marginTop: '.5rem' }}>
          {published.map((claim) => (
            <article
              key={claim.id}
              style={{
                borderTop: '1px solid var(--line)', paddingBlock: '1.1rem',
                maxWidth: 'var(--measure)',
              }}
            >
              <p style={{ margin: 0 }}>{claim.text}</p>
              <p style={{
                margin: '.4rem 0 0', fontSize: 'var(--step--1)', color: 'var(--ink-2)',
              }}>
                {KIND_NOTE[claim.kind] ?? claim.kind}
              </p>
              <p className="label" style={{ margin: '.35rem 0 0' }}>
                {claim.exposure.join(' · ')}
              </p>
            </article>
          ))}
        </div>
      </Section>

      {withheld.length > 0 ? (
        <Section title="And what we are not saying yet" as="h2">
          <Prose>
            {/*
              * THE MOST PERSUASIVE SECTION ON THIS SURFACE, and it is the one listing
              * what we will not claim. Everybody in this category publishes a response
              * time; this registry has one registered, bound to a measurement, and
              * withheld because the measurement does not support a sentence yet. A
              * colleague reading that learns more about how this business is run than
              * any paragraph of ours could tell them.
              *
              * WHICH IS EXACTLY WHY THE SENTENCE CANNOT BE HERE. The section's whole
              * force is that the claim is not being made, and printing it in order to
              * say we are not making it makes it. The id, the binding kind and what it
              * waits on carry the point and publish nothing.
              */}
            <p>
              Claims registered here and not published, because what would make them
              true is not there yet. The sentence itself is not printed — a withheld
              claim that appears in print, even beside a caveat, has been published.
              What it is waiting on is the part worth reading anyway.
            </p>
            <ul>
              {withheld.map((claim) => (
                <li key={claim.id} style={{ marginBottom: '.6rem' }}>
                  <code style={{ fontSize: 'var(--step--1)' }}>{claim.id}</code>
                  <br />
                  <span style={{ color: 'var(--ink-2)' }}>
                    {KIND_NOTE[claim.kind] ?? claim.kind}
                  </span>
                  <br />
                  <span className="label">Waiting on: {claim.withheldUntil}</span>
                </li>
              ))}
            </ul>
          </Prose>
        </Section>
      ) : null}

      {elsewhere.length > 0 ? (
        <Section title="Registered, and published somewhere other than here" as="h2">
          <Prose>
            <p>
              The register is the whole business, not this page. These are published
              elsewhere on surfaces named in the register, and what each one is
              answerable under is below. The sentence is not reprinted here, because a
              claim means what it says to the reader it was written for — one of these
              is addressed to a family about the person in their house, and reprinting
              it for a colleague would change what it says without changing a word.
            </p>
            <ul>
              {elsewhere.map((claim) => (
                <li key={claim.id} style={{ marginBottom: '.6rem' }}>
                  <code style={{ fontSize: 'var(--step--1)' }}>{claim.id}</code>
                  <br />
                  <span className="label">
                    {claim.exposure.join(' · ')} — on {claim.surfaces.join(', ')}
                  </span>
                </li>
              ))}
            </ul>
          </Prose>
        </Section>
      ) : null}

      <Section title="What the family is owed, and by us" as="h2">
        <Prose>
          {/*
            * NO FIRST PERSON IN THIS PARAGRAPH, and it is better for it. R21 flagged
            * "we do not ask you to carry them" as an unregistered statement of practice,
            * which it was — and the version without it says the same thing about the
            * obligation rather than about us, which is what a reader assessing their own
            * exposure came here for.
            */}
          <p>
            Four statutory disclosures attach to a referral. Each one is owed by this
            registry to the household directly &mdash; passing them through you would
            discharge none of them, and you are not asked to carry them.
          </p>
          <dl>
            {STATUTORY_DISCLOSURES.map((item) => (
              <div key={item.citation} style={{ marginBottom: '1.1rem' }}>
                <dt style={{ fontWeight: 600 }}>
                  {item.what} <span className="label">{item.citation}</span>
                </dt>
                <dd style={{ margin: '.2rem 0 0', color: 'var(--ink-2)' }}>{item.when}</dd>
              </div>
            ))}
          </dl>
          <p>
            The one-page sheet on <Link href="/partner">your own page</Link> is generated
            from the claims above and is not any of these four. It is something to leave
            with a family; it is not a notice, and nothing about it changes what the
            family is owed.
          </p>
        </Prose>
      </Section>
    </Stack>
  );
}
