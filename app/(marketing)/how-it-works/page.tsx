import type { Metadata } from 'next';
import { publicMetadata } from '@/lib/brand';
import { Prose, Section, Stack } from '@/components/layout';
import { claim } from '@h-hallows/core/claims';

/**
 * A registered claim's sentence, or an empty string.
 *
 * Empty rather than a fallback, for the same reason `components/Claim.tsx` renders
 * nothing: the one thing this must never do is invent copy. A missing id has already
 * failed the build — the claims gate resolves every registered claim and
 * `tests/claims.test.ts` asserts every surface exists — so an empty string here is a
 * withheld claim, which is a deliberate silence.
 */
function claimText(id: string): string {
  const registered = claim(id);
  return !registered || registered.withheldUntil ? '' : registered.text;
}

export const metadata: Metadata = publicMetadata({
  title: 'How it works',
  description:
    'A call, a short list of two or three people, and an introduction. What we do, what '
    + 'you do, and who the provider works for.',
}, '/how-it-works');

const QUESTIONS = [
  {
    q: 'Who does the provider work for?',
    a: 'You. We make the referral; the working relationship is between you and the '
      + 'provider. Depending on how the arrangement runs, you may have responsibilities '
      + 'that come with that, and we give you the written statement the law requires so '
      + 'you can take advice on it.',
  },
  {
    q: 'How quickly can someone start?',
    /*
     * THE INTERVAL CAME OUT, AND THE REASON IS WORTH MORE THAN THE SENTENCE WAS. This
     * said "we aim to call back within the hour and put names forward the same day" —
     * which nothing measured, which § 1812.533(b)(1) attaches to, and which is the exact
     * shape of the live WordPress site's "total safety, compliance, and clinical
     * competence". It was found by the R21 lint rule on its first run, not by a reader.
     *
     * What replaces it says what is true and says why there is no number, which for this
     * buyer is a better answer than a number would be: everybody in the category quotes
     * one and nobody measures it. The claim is registered and withheld; when the measured
     * p50 supports a sentence, the sentence renders from the register.
     */
    a: 'Say on the form if somebody is being discharged and we treat it as urgent. For '
      + 'anything less urgent the constraint is finding people who genuinely fit, not '
      + 'finding people. We would rather tell you what is realistic for your week than '
      + 'quote you a time we have not measured.',
  },
  {
    q: 'How many people will you put forward?',
    a: 'Two or three. A list of twenty is a directory, and sorting it is the work you '
      + 'came to us to avoid. If none of them is right, we say so and keep looking.',
  },
  {
    q: 'Who sets the rate?',
    a: 'The provider does, and it stays negotiable between you and them. We publish the '
      + 'ranges we see so you are not negotiating blind, but we neither set nor cap what '
      + 'anyone charges.',
  },
  {
    q: 'What do you charge?',
    a: 'A fixed percentage of the cost of the engagement, charged to the household. It '
      + 'is never taken out of what the provider earns.',
  },
  {
    q: 'What happens if it is not working?',
    /*
     * THE SENTENCE COMES FROM THE REGISTER, which is the whole point of having one: it
     * is bound to the trigger in core migration 0053 that refuses a fee inside the
     * window, so the promise and the system cannot drift apart. Interpolated rather than
     * rendered through `<Claim>` because these answers are also serialised into the
     * page's JSON-LD and have to be strings.
     *
     * Note the phrasing the register carries: "we will introduce further candidates",
     * never "we will replace them". I4 — the registry cannot end a household–provider
     * relationship, and that is one of the nine factors. The second sentence here is the
     * other half of the same rule, said to the person it protects.
     */
    a: `${claimText('service.rereferral-14d')} You can end the arrangement with a `
      + 'provider at any time — that is yours to decide, not ours.',
    /*
     * MEASURED — T70, and this is the one answer on the page worth measuring. The
     * fourteen-day re-referral is the single strongest thing this registry offers a
     * household and it is buried eighth in an FAQ; whether anybody reaches it decides
     * whether it belongs further up the page. The event is bound to the same claim id
     * the sentence is rendered from, so a claim that goes dark takes its measurement
     * with it rather than leaving a figure counting an absent paragraph.
     */
    view: 'rereferral_copy_viewed' as const,
  },
  {
    q: 'Do you check credentials?',
    /*
     * The one claim on the live WordPress site that is true, creditable and the best
     * thing the business does — and which sat in a paragraph with three that are false,
     * where a reader had no way to tell them apart. Here it is bound to the § 1812.528
     * inspection record, so it goes dark in the month the inspections stop rather than
     * in the month somebody notices.
     */
    a: `Yes. ${claimText('screening.board-verified')} Anyone whose required credential `
      + 'has lapsed is not put forward until it is current.',
  },
];

const FAQ_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: QUESTIONS.map(({ q, a }) => ({
    '@type': 'Question',
    name: q,
    acceptedAnswer: { '@type': 'Answer', text: a },
  })),
};

export default function HowItWorks() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(FAQ_JSON_LD) }}
      />
      <Stack gap="lg">
        <Section>
          <h1>How it works</h1>
          {/*
            * Eleven of the twelve marketing pages open with a lede; this one went from a
            * 54px heading straight into "1.", which assumes the reader has already
            * decided. The lede is where she is told this is going to be manageable.
            *
            * AND IT CARRIES NO INTERVAL, which the first draft of it did — "usually a
            * few days, and the same day when a hospital has set a date". R21 refused it,
            * correctly: that is a response-time promise, § 1812.533(b)(1) attaches to it
            * the moment it is published, and `response.first-referral-24h` is registered
            * and WITHHELD for exactly that reason until `p50FirstReferralHours` supports
            * a sentence. Orienting the reader does not require promising her a date.
            */}
          <p className="lede">
            Each step from the first call to somebody being in the house, and what is
            needed from you at each one.
          </p>
          <Prose>
            <ol>
              <li>
                <strong>You call.</strong> We ask what the days actually look like, who is
                involved, and what has already been tried. Fifteen minutes, usually.
              </li>
              <li>
                <strong>We put forward two or three people.</strong> Chosen against what
                you described — the pattern, the area, the languages spoken at home, what
                the person will and will not accept help with.
              </li>
              <li>
                <strong>You meet them.</strong> We arrange it. You decide.
              </li>
              <li>
                <strong>We make the referral.</strong> Before we do, we go through the
                disclosure the law requires and confirm it in writing afterwards.
              </li>
              <li>
                <strong>We stay reachable.</strong> Cover for a missed shift, a second
                person when the hours grow, a different fit if the first one is not right.
              </li>
            </ol>
          </Prose>
        </Section>

        <Section title="Questions we are asked" as="h2">
          <Prose>
            <dl>
              {QUESTIONS.map(({ q, a, view }) => (
                <div key={q} data-track-view={view} style={{ marginBottom: '1.75rem' }}>
                  <dt style={{ fontFamily: 'var(--display)', fontSize: 'var(--step-1)', marginBottom: '.35rem' }}>
                    {q}
                  </dt>
                  <dd style={{ margin: 0, color: 'var(--ink-2)', maxWidth: 'var(--measure)' }}>{a}</dd>
                </div>
              ))}
            </dl>
          </Prose>
        </Section>
      </Stack>
    </>
  );
}
