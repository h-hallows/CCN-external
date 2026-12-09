/**
 * The founder page — work order 04 T63.
 *
 * WHY IT REFUSES TO RENDER IN PRODUCTION WITH A BLANK IN IT. A page about a named person
 * with gaps where the person should be is worse than no page: it tells a visitor the
 * business could not be bothered, on the one surface whose entire purpose is that
 * somebody stands behind each referral.
 *
 * So in a production build an unfilled fact means `notFound()` — the route is not served
 * at all, nothing links to it, and the sitemap leaves it out. In development it renders
 * with marked blocks, so the person filling them can see what the page will look like
 * and what is missing from it.
 *
 * NOTHING ON THIS PAGE IS INVENTED, AND THAT IS NOT A STYLE PREFERENCE. An earlier
 * session in this project seeded prototype data with a fabricated operator name
 * reverse-engineered from a pen name, and it sat in a document that was about to be
 * built from. The constraint is in `content/operator.ts` and the blocks below are what
 * enforces it: a plausible sentence here would be indistinguishable from a true one to
 * every reader, including the next person maintaining this.
 */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { publicMetadata } from '@/lib/brand';
import { Prose, Section, Stack } from '@/components/layout';
import { Claim } from '@/components/Claim';
import {
  operatorFacts, operatorPageIsReady, type OperatorFact,
} from '@/content/operator';

export const metadata: Metadata = publicMetadata({
  title: 'Who runs this',
  description:
    'The person whose name is on each referral, and what they did before this.',
}, '/about');

/** A fact nobody has supplied, marked on the page in development. */
function Pending({ of }: { of: OperatorFact }) {
  return (
    <p
      data-pending={of.id}
      style={{
        border: '1px dashed var(--crit)', padding: '.75rem 1rem',
        fontSize: 'var(--step--1)', color: 'var(--ink-2)',
      }}
    >
      <strong>{of.label} — not supplied.</strong> Needs {of.needs}. Only they can answer
      this, and nothing here will guess at it: a plausible sentence on this page would be
      indistinguishable from a true one to every reader.
    </p>
  );
}

export default function About() {
  const facts = operatorFacts();
  const fact = (id: string) => facts.find((f) => f.id === id)!;

  /*
   * THE GATE. `NODE_ENV` rather than the brand gate: this page is withheld for a
   * different reason from the rest of the marketing layer. The others wait on a trading
   * name counsel has to clear; this one waits on a person answering five questions about
   * themself, and it should be visible to them while they answer.
   */
  if (!operatorPageIsReady() && process.env.NODE_ENV === 'production') notFound();

  const name = fact('name');
  const photo = fact('photo');

  return (
    <Stack gap="lg">
      <Section title={name.value ?? 'Who runs this'} as="h1">
        <Prose>
          {name.value ? null : <Pending of={name} />}
          {photo.value ? (
            // eslint-disable-next-line @next/next/no-img-element
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={photo.value}
              alt={name.value ? `${name.value}, who runs the registry` : 'The operator'}
              /*
               * Dimensions given so the page does not jump when the photograph loads.
               * They are an aspect ratio rather than a measurement — the CSS below caps
               * the rendered width at 18rem and `height: auto` keeps the proportion —
               * so what they reserve is the right shape of space, which is all layout
               * shift needs.
               *
               * Not `next/image`: that would want a `remotePatterns` entry for whichever
               * host ends up serving the photograph, and nobody has supplied one yet.
               * Two attributes now, and the question again when there is a URL.
               */
              width={288}
              height={288}
              style={{ maxWidth: '18rem', height: 'auto', borderRadius: 'var(--radius)' }}
            />
          ) : <Pending of={photo} />}
        </Prose>
      </Section>

      <Section title="Before this" as="h2">
        <Prose>
          {fact('background').value
            ? <p>{fact('background').value}</p>
            : <Pending of={fact('background')} />}
          {fact('licence').value ? (
            <p>{fact('licence').value}</p>
          ) : (
            <Pending of={fact('licence')} />
          )}
        </Prose>
      </Section>

      <Section title="Why they started it" as="h2">
        <Prose>
          {fact('why').value
            ? <p>{fact('why').value}</p>
            : <Pending of={fact('why')} />}
        </Prose>
      </Section>

      <Section title="What that means for a referral" as="h2">
        <Prose>
          {/*
            * THE ONE CLAIM ON THIS PAGE, and it is the reason the page is worth having
            * at all: not a biography, but a statement about how the work is done that a
            * record can support. Registered and bound to the § 1812.528 inspection
            * record, so it goes dark the month the inspections stop rather than the
            * month somebody notices.
            *
            * A companion claim — that the operator personally screens everyone
            * referred — is NOT in the register, and this comment used to say it was
            * registered as withheld. It never was. The reason it is not registrable
            * today still holds: `credentials.inspected_by` is free text, and the name
            * that would have to appear in it is one of the five facts above. When those
            * are filled, the claim becomes bindable and can be registered then.
            */}
          <p>
            <Claim id="screening.board-verified" />
          </p>
          <p>
            <Claim id="model.no-direction" />
          </p>
        </Prose>
      </Section>
    </Stack>
  );
}
