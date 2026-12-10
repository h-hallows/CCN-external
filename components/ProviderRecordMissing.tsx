/**
 * A signed-in provider whose provider record cannot be read.
 *
 * WHY THIS IS A PAGE AND NOT A REDIRECT. Nine screens under `app/(provider)` treated
 * "I cannot find your record" as "you are not signed in" and sent the caller to
 * `/login` — which sees a perfectly valid session, resolves `portalHome('provider')` and
 * sends them straight back to `/pro`. Round it goes until the browser gives up.
 *
 * `lib/session.ts` records having fixed exactly this for partners; it was re-created
 * here on a different trigger. The session is real — the row behind it is not reachable,
 * which happens when `provider_users` has no row for the account, or when the
 * `providers` row stops matching `providers_own_select`: soft-deleted, or re-keyed.
 *
 * Signing out is offered because it is the one control that helps if the account is
 * genuinely the wrong one — and because this is the shared-computer case too.
 */
import Link from 'next/link';
import { signOut } from '@/app/signOut';
import { Prose, Section, Stack } from '@/components/layout';

export function ProviderRecordMissing() {
  return (
    <Stack gap="lg">
      <Section title="We cannot find your record" as="h1">
        <Prose>
          <p>
            You are signed in, so there is nothing wrong with your link. What is missing
            is the roster record this account belongs to, which is why nothing on these
            pages can be shown yet.
          </p>
          <p>
            This is not yours to fix. Tell somebody and it will be put right &mdash; if
            you applied recently, the account may simply have been made before the
            record was.
          </p>
          <p>
            <Link href="/enquire">Send us a note</Link>, or sign out if you think you
            have signed in with the wrong address.
          </p>
          <form action={signOut}>
            <button type="submit" className="btn">Sign out</button>
          </form>
        </Prose>
      </Section>
    </Stack>
  );
}
