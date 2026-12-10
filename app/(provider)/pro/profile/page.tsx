import { redirect } from 'next/navigation';
import { getPortalSession } from '@/lib/session';
import { BIO_MAX, providerSelf } from '@/lib/pro';
import { SaveForm, fieldStyle } from '@/components/SaveForm';
import { updatePhoto, updateProfile } from '../actions';
import { Labelled, Prose, Section, Stack } from '@/components/layout';
import { ProviderRecordMissing } from '@/components/ProviderRecordMissing';

export const dynamic = 'force-dynamic';

export default async function ProProfile() {
  const session = await getPortalSession();
  if (!session) redirect('/login');
  const me = await providerSelf(session);
  // Not 'signed out' — see ProviderRecordMissing for why this is a page.
  if (!me) return <ProviderRecordMissing />;

  return (
    <Stack gap="lg">
      <Section title="About you" as="h1">
        <Prose>
          <p>
            What households read before they meet you. Your words, shown as you write
            them — we do not edit, shorten or rewrite any of it.
          </p>
          <p style={{ fontSize: 'var(--step--1)', color: 'var(--ink-3)' }}>
            Your legal name, your type and your licence are on your record and only we
            can change those. If any of them is wrong, tell us and we will correct it.
          </p>
        </Prose>

        <div style={{ marginTop: '1.5rem' }}>
          <SaveForm action={updateProfile}>
            {/*
              * The hint says what an empty box MEANS. It was `placeholder={me.fullName}`,
              * which is the one placeholder worse than losing its text: a field that
              * looks like it already holds your name, in grey, until you touch it.
              */}
            <Labelled
              id="preferredName" label="What you would like to be called"
              hint={`Leave this empty and we use ${me.fullName}.`}
            >
              <input
                id="preferredName" name="preferredName" type="text" maxLength={120}
                defaultValue={me.preferredName ?? ''} style={fieldStyle}
              />
            </Labelled>

            <Labelled
              id="bio" label="About your work"
              hint="For example: “Twelve years on post-surgical recovery, mostly
                orthopaedic. I am used to working alongside a physiotherapist and I am
                comfortable with a hoist.”"
              style={{ marginTop: '1.1rem' }}
            >
              <textarea
                id="bio" name="bio" rows={8} maxLength={BIO_MAX}
                defaultValue={me.bio ?? ''} style={fieldStyle}
              />
            </Labelled>

            <div style={{
              display: 'grid', gap: '1rem', marginTop: '1.1rem',
              gridTemplateColumns: 'repeat(auto-fit, minmax(14rem, 1fr))',
            }}>
              <div>
                <label htmlFor="phone" className="field-label" style={{ display: 'block', marginBottom: '.35rem' }}>
                  Phone
                </label>
                <input id="phone" name="phone" type="tel" maxLength={32}
                  defaultValue={me.phone ?? ''} style={fieldStyle} />
              </div>
              <div>
                <label htmlFor="email" className="field-label" style={{ display: 'block', marginBottom: '.35rem' }}>
                  Email
                </label>
                <input id="email" name="email" type="email" maxLength={200}
                  defaultValue={me.email ?? ''} style={fieldStyle} />
              </div>
            </div>
          </SaveForm>
        </div>
      </Section>

      <Section title="Your photograph" as="h2">
        <Prose>
          <p>
            Optional, and it stays optional. We will not show a photograph of you
            unless you have told us we may, and we record the date you did.
          </p>
          {me.photoConsentOn ? (
            <p style={{ fontSize: 'var(--step--1)', color: 'var(--ink-3)' }}>
              You agreed on <span className="nums">{me.photoConsentOn}</span>. Clearing
              the link below removes both the photograph and that record.
            </p>
          ) : null}
        </Prose>

        <div style={{ marginTop: '1.25rem' }}>
          <SaveForm
            action={updatePhoto}
            label="Save photograph"
            footnote="Stored with your agreement in the same step, or not at all — the database will not keep a photograph of you without it."
          >
            <label htmlFor="photoUrl" className="field-label" style={{ display: 'block', marginBottom: '.35rem' }}>
              Link to your photograph (leave empty to remove it)
            </label>
            <input id="photoUrl" name="photoUrl" type="url" maxLength={500}
              defaultValue={me.photoUrl ?? ''} style={fieldStyle} />

            <label className="tick" style={{
              alignItems: 'flex-start', marginTop: '.85rem',
              fontSize: 'var(--step--1)',
            }}>
              <input type="checkbox" name="consent" value="yes"
                defaultChecked={Boolean(me.photoConsentOn)} style={{ marginTop: '.2rem' }} />
              <span>
                I am happy for this photograph to be shown to households considering
                working with me.
              </span>
            </label>
          </SaveForm>
        </div>
      </Section>
    </Stack>
  );
}
