import { redirect } from 'next/navigation';
import { getPortalSession } from '@/lib/session';
import {
  DEPTH_NOTE, LEVELS, NO_RATES_NOTE, rosterDepth,
} from '@/lib/partnerAvailability';
import { Claim } from '@/components/Claim';
import { Prose, Section, Stack } from '@/components/layout';
import { weWillAnswer } from '@/lib/reachUs';

export const dynamic = 'force-dynamic';

/**
 * Who is on the roster, by area and licence level — T59.
 *
 * THE ONE SCREEN ON THIS SITE WRITTEN FOR A PEER. A care manager reading this has
 * placed more people than we have, knows what an HCA registry number is, and is
 * deciding whether to put their own standing behind us. What persuades that reader is
 * not copy; it is a number that is plainly bounded, with its limits stated before they
 * have to ask.
 *
 * SO THE NOTES COME FIRST, above the table rather than under it. Both of them say what
 * the figures are NOT: not a calendar, and not a price list. A professional who reads
 * "four RNs in Brentwood" as four people free on Tuesday has been misled by us even
 * though every number is true, and a caveat underneath a table is a caveat read second.
 */
export default async function PartnerAvailability() {
  const session = await getPortalSession();
  if (!session) redirect('/login');
  const areas = await rosterDepth(session);

  return (
    <Stack gap="lg">
      <Section title="Who we have, and where" as="h1">
        <Prose>
          <p>{DEPTH_NOTE}</p>
          {/*
            * The rate sentence is the register's, not this page's. `model.direct-contracting`
            * is the structural claim — bound to I5, which is that the rate is set by the
            * person doing the work — and writing a second version of it here is exactly
            * the drift the register exists to catch.
            */}
          <p>
            {NO_RATES_NOTE} <Claim id="model.direct-contracting" />
          </p>
        </Prose>

        {areas.length === 0 ? (
          <Prose>
            {/*
              * Empty is a real state and gets a real sentence. A professional who sees a
              * blank table assumes the feature is broken; what this means is that we
              * have nobody referable today, which they should know before they send us
              * a case rather than afterwards.
              */}
            <p style={{ marginTop: '1.5rem' }}>
              Nothing to show here at the moment. {weWillAnswer()} before you send anybody and
              ask &mdash; the answer will be a straight one.
            </p>
          </Prose>
        ) : (
          <div style={{ marginTop: '1.75rem', overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', minWidth: '32rem' }}>
              <caption className="label" style={{ textAlign: 'left', paddingBottom: '.6rem' }}>
                People on the roster, by area and licence level
              </caption>
              <thead>
                <tr>
                  <th scope="col" style={th}>Area</th>
                  {LEVELS.map((level) => (
                    <th key={level.value} scope="col" style={{ ...th, textAlign: 'right' }}>
                      {level.label}
                    </th>
                  ))}
                  <th scope="col" style={{ ...th, textAlign: 'right' }}>All</th>
                </tr>
              </thead>
              <tbody>
                {areas.map((area) => (
                  <tr key={area.area}>
                    <th scope="row" style={{ ...td, fontWeight: 500, textAlign: 'left' }}>
                      {area.label}
                    </th>
                    {LEVELS.map((level) => (
                      <td key={level.value} className="nums" style={{ ...td, textAlign: 'right' }}>
                        {/*
                          * An em dash for a level with nobody in it, rather than a nought.
                          * A column of noughts reads as a system with no data in it; a
                          * dash reads as what it is, which is nobody at that level there.
                          */}
                        {area.byLevel[level.value] ?? <span style={{ color: 'var(--ink-3)' }}>&mdash;</span>}
                      </td>
                    ))}
                    <td className="nums" style={{ ...td, textAlign: 'right', fontWeight: 600 }}>
                      {area.total}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </Stack>
  );
}

const th: React.CSSProperties = {
  textAlign: 'left', padding: '.45rem .9rem .45rem 0',
  borderBottom: '1px solid var(--line)', fontSize: 'var(--step--1)',
  fontWeight: 600, whiteSpace: 'nowrap',
};

const td: React.CSSProperties = {
  padding: '.5rem .9rem .5rem 0', borderBottom: '1px solid var(--line)',
  fontSize: 'var(--step--1)', whiteSpace: 'nowrap',
};
