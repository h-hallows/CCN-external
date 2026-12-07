import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getPortalSession } from '@/lib/session';
import { currentBenches } from '@/lib/portal';
import { Prose, Section, Stack } from '@/components/layout';

export const dynamic = 'force-dynamic';

const CARE_LABEL: Record<string, string> = {
  companion: 'Companionship',
  personal_care: 'Personal care',
  skilled_nursing: 'Skilled nursing',
  post_surgical: 'Post-surgical recovery',
  overnight_newborn: 'Overnight newborn care',
  respite: 'Respite',
  hospice_support: 'Hospice support',
};

export default async function Portal() {
  const session = await getPortalSession();
  if (!session) redirect('/login');
  const benches = await currentBenches(session);

  if (benches.length === 0) {
    return (
      <Section>
        <h1>Your short list</h1>
        <Prose>
          {/*
            * NO INTERVAL. This said "usually within a day or two, and the same day if
            * someone is being discharged" — a response-time promise on the one screen a
            * family who has already engaged us reads while they wait, which is the worst
            * place to make one we do not measure. § 1812.533(b)(1) attaches to it.
            *
            * Found by R21 only after the rule learned to read JSX text across lines: the
            * line-based version saw quoted strings and missed every paragraph in the
            * application, which is where the copy actually is.
            */}
          <p>
            We are putting a short list together, and we will call you when it is ready.
            If somebody is being discharged, say so and we will treat it that way.
          </p>
        </Prose>
      </Section>
    );
  }

  return (
    <Stack gap="lg">
      {/*
        * THE PAGE'S TITLE, WHICH THE SCREEN WITH SOMETHING ON IT DID NOT HAVE.
        *
        * The empty branch above renders `<h1>Your short list</h1>`. This one rendered
        * `<Section title="Your short list">` per bench, and `Section` defaults to `h2`
        * — so a household WITH a short list, which is every household the portal is
        * for, was served the one screen on the site with no h1 at all, while a
        * household still waiting got one. Exactly inverted, and nothing noticed because
        * no accessibility rule in this repository had ever walked a signed-in page.
        *
        * One h1 for the page and an h2 per short list, headed by the kind of care it is
        * about. That also retires the eyebrow: "Personal care" said twice, once as a
        * label and once as a heading, is one of them too many — and a household with
        * two cases open now gets two headings that differ, where before it got "Your
        * short list" twice.
        */}
      <Section>
        <h1>Your short list</h1>
      </Section>
      {benches.map((bench) => (
        <Section key={bench.shortlistId} title={CARE_LABEL[bench.care] ?? bench.care}>
          {bench.note ? (
            <Prose><p style={{ color: 'var(--ink-2)' }}>{bench.note}</p></Prose>
          ) : null}

          <div style={{
            display: 'grid', gap: '1rem', marginTop: '1.5rem',
            gridTemplateColumns: 'repeat(auto-fit, minmax(16rem, 1fr))',
          }}>
            {bench.providers.map((p) => (
              <article key={p.providerId} className="bench-card" style={{ padding: '1.25rem' }}>
                <h3 style={{ marginBottom: '.25rem' }}>{p.fullName}</h3>
                <p className="label" style={{ margin: '0 0 .75rem' }}>{p.type}</p>

                {p.available ? (
                  <>
                    {p.rateHourly ? (
                      <p className="nums" style={{ margin: '0 0 .5rem' }}>
                        ${Number(p.rateHourly).toFixed(0)} an hour
                        <span style={{ display: 'block', fontSize: 'var(--step--1)', color: 'var(--ink-3)' }}>
                          negotiated directly with the provider
                        </span>
                      </p>
                    ) : null}
                    {p.specialties.length > 0 ? (
                      <p style={{ fontSize: 'var(--step--1)', color: 'var(--ink-2)', margin: '0 0 .5rem' }}>
                        {p.specialties.map((s) => s.replace(/_/g, ' ')).join(' · ')}
                      </p>
                    ) : null}
                    {/*
                      * The NAME, not "Read more". Three cards meant three links reading
                      * "Read more", and a screen reader's list of links on the screen
                      * where a family chooses between two or three people said "Read
                      * more, Read more, Read more". A link has to say where it goes with
                      * its surroundings taken away, because that is how it is read.
                      */}
                    <Link href={`/portal/provider/${p.providerId}`} className="btn" style={{ marginTop: '.5rem' }}>
                      More about {p.fullName.split(' ')[0] ?? p.fullName}
                    </Link>
                  </>
                ) : (
                  /*
                   * Never the reason. A household has no business seeing a provider's
                   * credential problem, and the provider has every interest in it not
                   * being broadcast to the people they might work for.
                   */
                  <p style={{ fontSize: 'var(--step--1)', color: 'var(--ink-3)', margin: 0 }}>
                    Temporarily unavailable — we&rsquo;re confirming a credential.
                  </p>
                )}
              </article>
            ))}
          </div>

          <Prose>
            <p style={{ marginTop: '1.5rem', fontSize: 'var(--step--1)', color: 'var(--ink-2)' }}>
              Not quite right? Ask us for other options, or ask us to call — either is
              normal and neither is a problem.
            </p>
          </Prose>
        </Section>
      ))}
    </Stack>
  );
}
