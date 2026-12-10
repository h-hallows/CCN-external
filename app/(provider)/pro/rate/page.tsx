import { redirect } from 'next/navigation';
import { getPortalSession } from '@/lib/session';
import { RATE_NOTES_MAX, providerSelf } from '@/lib/pro';
import { NO_FEE_TO_YOU } from '@/lib/proState';
import { SaveForm, fieldStyle } from '@/components/SaveForm';
import { updateRate } from '../actions';
import { Labelled, Prose, Section, Stack } from '@/components/layout';
import { Claim } from '@/components/Claim';
import { ProviderRecordMissing } from '@/components/ProviderRecordMissing';

export const dynamic = 'force-dynamic';

export default async function ProRate() {
  const session = await getPortalSession();
  if (!session) redirect('/login');
  const me = await providerSelf(session);
  // Not 'signed out' — see ProviderRecordMissing for why this is a page.
  if (!me) return <ProviderRecordMissing />;

  return (
    <Stack gap="lg">
      <Section title="Your rate" as="h1">
        {/*
          * I5, § 1812.5095(b)(3) and § 687.2(c). There is no suggested figure here, no
          * range, no "providers near you charge", no cap and no floor — every one of
          * those is the registry setting a rate it has no business setting, and a
          * default would anchor it just as effectively as a rule.
          *
          * The only validation is that a number is a number above zero.
          */}
        <Prose>
          {/* The same registered sentence the household reads on /pricing, which is
            * the point of it being one claim: a nurse and a family are told the same
            * thing about the rate, from the same binding. */}
          <p><Claim id="model.rate-not-set-by-us" /></p>
          <p>{NO_FEE_TO_YOU}</p>
          <p style={{ fontSize: 'var(--step--1)', color: 'var(--ink-3)' }}>
            Leave it empty if you would rather talk about it. That is a normal answer
            and we will say so when we put you forward.
          </p>
        </Prose>

        <div style={{ marginTop: '1.5rem' }}>
          <SaveForm action={updateRate}>
            <label htmlFor="rateHourly" className="field-label" style={{ display: 'block', marginBottom: '.35rem' }}>
              Your hourly rate
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', maxWidth: '12rem' }}>
              <span aria-hidden style={{ color: 'var(--ink-3)' }}>$</span>
              <input
                id="rateHourly" name="rateHourly" type="text" inputMode="decimal"
                className="nums" defaultValue={me.rateHourly ?? ''} style={fieldStyle}
              />
              <span style={{ color: 'var(--ink-3)', fontSize: 'var(--step--1)' }}>an hour</span>
            </div>

            <Labelled
              id="rateNotes" label="Anything you want said alongside it"
              hint="For example: “Overnights are different — happy to discuss.” It is
                shown to a household beside your rate."
              style={{ marginTop: '1.1rem' }}
            >
              <textarea
                id="rateNotes" name="rateNotes" rows={4} maxLength={RATE_NOTES_MAX}
                defaultValue={me.rateNotes ?? ''} style={fieldStyle}
              />
            </Labelled>
          </SaveForm>
        </div>
      </Section>
    </Stack>
  );
}
