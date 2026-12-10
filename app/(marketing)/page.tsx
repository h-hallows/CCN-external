import Link from 'next/link';
import type { Metadata } from 'next';
import { Prose, Section, Stack } from '@/components/layout';
import { DISPLAY_NAME, LEGAL_NAME, publicMetadata, brandBlockers } from '@/lib/brand';
import { AREA_OPTIONS, CARE_OPTIONS } from '@/lib/vocabulary';
import { businessSchema } from '@/lib/schema';
import { Claim } from '@/components/Claim';

export const metadata: Metadata = publicMetadata({
  // `absolute`, or the root template appends the name to itself.
  title: { absolute: DISPLAY_NAME },
  description:
    'A private nursing and caregiver referral registry serving Century City and West '
    + 'Los Angeles. We refer; you engage directly.',
}, '/');

/** The care types, minus `not_sure` — that is an answer on a form, not a service. */
const SERVICES = CARE_OPTIONS.filter((c) => c.value !== 'not_sure');

export default function Home() {
  const schema = businessSchema();
  return (
    <>
      {/*
        * Structured data is the strongest advertisement on the page — a search engine
        * reads LocalBusiness as the identity of the business, not as decoration. While
        * the name is unresolved this was emitting `"name": "PENDING_LEGAL_NAME"` with
        * the full description, beneath a body saying the site is not published. Nothing
        * is claimed until there is a correct name to claim it under, which is what
        * § 1812.533(b)(2) asks for.
        */}
      {/*
        * THE CONDITION IS THE SCHEMA ITSELF, not the brand gate beside it, and the live
        * site showed why within the hour of deploying: `brandBlockers()` returns nothing
        * before launch, so this branch was taken, and `businessSchema()` correctly
        * returned null — leaving `<script type="application/ld+json">null</script>` on
        * the homepage. Valid, harmless, and exactly the kind of thing a reviewer finds
        * and then wonders what else is nearly right.
        *
        * One question, asked once: is there a schema to publish? The module owns the
        * answer — it withholds on an unfiled name, and refuses to emit a block naming a
        * business with neither a street address nor a telephone, which is
        * § 1812.533(b)(2) with nothing left of it.
        */}
      {schema ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
        />
      ) : null}

      <Stack gap="lg">
        <Section>
          <p className="eyebrow">Century City and West Los Angeles</p>
          <h1>Care at home, arranged by someone who answers the phone.</h1>
          <p className="lede">
            We are a referral registry. We keep a small roster of experienced nurses and
            caregivers, we check their credentials against the issuing source, and when
            you call we put forward the two or three who actually fit — not a directory
            to search.
          </p>
          {/*
            * The first thing on the site that a reader can do. Until now the homepage's
            * only action was a link to a page explaining the business, and the enquiry
            * route it should have pointed at had no form attached to it at all.
            */}
          <p style={{ display: 'flex', flexWrap: 'wrap', gap: '.75rem', marginTop: '1.75rem' }}>
            <Link href="/enquire" className="btn btn-primary btn-lg">Arrange care</Link>
            <Link href="/how-it-works" className="btn">How it works</Link>
          </p>
          {/*
            * THE TWO QUESTIONS A FRIGHTENED READER ACTUALLY HAS, answered above the fold.
            *
            * This paragraph used to open with "You engage the provider directly and
            * agree the rate with them" — a legal-shape disclaimer, correct, and said
            * three more times further down this same page. It was the first thing after
            * the call to action, and it buried the warmest line on the site behind it.
            *
            * The reader here is usually an adult child, often at night, often after a
            * hospital has given her a discharge date. She is asking "can you help me
            * tonight" and "what happens if this goes wrong". Neither was answered until
            * she had scrolled past four sections.
            *
            * The second sentence is `service.rereferral-14d` from the register, not a
            * retyped version of it — it is bound to the fourteen-day trigger in the
            * database, and the whole point of the register is that a sentence this
            * load-bearing cannot drift from what the schema enforces.
            */}
          <p style={{ marginTop: '1.25rem', color: 'var(--ink-2)' }}>
            If someone is being discharged tomorrow, say so &mdash; we work that day.{' '}
            <Claim id="service.rereferral-14d" />
          </p>
          <p style={{ marginTop: '.75rem', color: 'var(--ink-2)' }}>
            You engage the provider directly and agree the rate with them. We make the
            introduction, hold the paperwork, and stay reachable when something changes
            at eight on a Sunday morning.
          </p>
        </Section>

        <Section title="What we are asked for" as="h2">
          <p className="lede" style={{ marginBottom: '1.5rem' }}>
            Most people arrive with one of these and are not sure which. That is what the
            call is for.
          </p>
          <div className="grid">
            {SERVICES.map((s) => (
              <Link
                key={s.value}
                href={`/enquire?care=${s.value}`}
                className="card"
                style={{ textDecoration: 'none', color: 'var(--ink)', display: 'block' }}
              >
                <h3 style={{ color: 'var(--accent)' }}>{s.label}</h3>
                <p style={{ fontSize: 'var(--step--1)', color: 'var(--ink-2)', margin: 0 }}>
                  {s.note}
                </p>
              </Link>
            ))}
          </div>
        </Section>

        <Section title="How an introduction actually goes" as="h2">
          <ol className="steps">
            <li>
              <strong>You call, or you send the form.</strong> If somebody is discharging
              today we move today.
            </li>
            <li>
              <strong>We ask what the days look like.</strong> Who is around, what has
              been tried, what the hard part is. Nobody is matched off a dropdown.
            </li>
            <li>
              <strong>We put forward two or three people.</strong> With their rate, what
              they have actually done, and what they have said they will and will not
              take. Everyone on that list has had their credentials checked against the
              body that issued them.
            </li>
            <li>
              <strong>You meet them, and you choose.</strong> You engage whoever you
              choose, directly, and agree the rate with them.
            </li>
            <li>
              <strong>We stay reachable.</strong> When somebody is ill, or the hours
              change, or it is not working — that is the call we are actually here for.
            </li>
          </ol>
          <p style={{ marginTop: '1.5rem' }}>
            <Link href="/how-it-works" className="btn">The longer version</Link>
          </p>
        </Section>

        <Section title="What we are not" as="h2">
          <Prose>
            <p>
              We are a referral registry, not an agency that sends staff. The provider is
              not ours; they are referred to you, and the working relationship is between
              you and them. That distinction is the whole legal shape of this business and
              we would rather be plain about it than have it surface later.
            </p>
            <p>
              We do not provide home care agency services, and we do not direct or
              supervise how a referred provider does their work.
            </p>
            <p className="aside-note">
              It also means we charge you and never them. Our fee is a fixed percentage
              of the engagement, agreed before any introduction is made, and a provider
              is never charged anything of any kind.{' '}
              <Link href="/pricing">What care costs here</Link>.
            </p>
          </Prose>
        </Section>

        <Section title="Where we work" as="h2">
          <Prose>
            <p>
              Close enough that somebody can get to you, and that we know who is good in
              your particular building or canyon.
            </p>
          </Prose>
          {/*
            * NINE PLACE NAMES THAT WENT NOWHERE, UNDER A HEADING ABOUT WHERE WE WORK.
            *
            * These were `span`s. Meanwhile ten hand-written pages about these exact
            * places had shipped under `/care/<service>/<area>` and nothing in the
            * application linked to a single one of them — the most specific words on the
            * site sitting inches from the pages written about them.
            *
            * Each one now goes to `/care?area=`, which lists what we have written about
            * that place and asks the second question. Not straight to a curated page:
            * four of the nine have one page, two have two, and three have none at all,
            * so a chip that sometimes landed on a page about a service nobody asked for
            * and sometimes on a 404 would be worse than a span. `.chip` carries the 44px
            * target the inline version did not have at 33.7px.
            */}
          <p className="chips">
            {AREA_OPTIONS.filter((a) => a.value !== 'other').map((a) => (
              <Link key={a.value} href={`/care?area=${a.value}`} className="chip">
                {a.label}
              </Link>
            ))}
          </p>
          <p style={{ marginTop: '1rem', fontSize: 'var(--step--1)', color: 'var(--ink-3)' }}>
            Somewhere else nearby? Ask anyway — we will tell you honestly whether we have
            anyone who can get to you.
          </p>
          <p style={{ marginTop: '1.25rem' }}>
            <Link href="/care" className="btn">Care by service and area</Link>
          </p>
        </Section>
      </Stack>
    </>
  );
}
