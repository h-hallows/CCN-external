'use client';

/**
 * The household enquiry form. Web build spec § 3.1 and § 3.2.
 *
 * WHY THIS DID NOT EXIST. `/api/inquiry` has been deployed since the front door went in:
 * validated against a strict schema, rate-limited, honeypotted, writing to `inquiries`
 * and notifying the operator. Nothing on the site called it. The whole application
 * contained exactly one `fetch(` and it went to `/api/refer` — so a family reading the
 * marketing pages had no way to reach us except a telephone number the site does not
 * have yet. A working pipeline with no door on the front of it.
 *
 * NO ACCOUNT, AND NOTHING REQUIRED THAT WE DO NOT NEED. A name, a number we can call,
 * and what they are after. Everything else is optional, because somebody arranging care
 * on the day of a discharge is not going to complete fourteen fields, and an enquiry
 * with four is worth more than a form nobody finishes.
 *
 * WHAT IS NOT ON IT. Nothing clinical — no diagnosis, no medication, no condition
 * field. We take enough to call back; the detail belongs in that conversation and not
 * in a public write path. And no price anywhere: the rate is the provider's and stays
 * negotiable with the household (I5).
 */
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { isAbandonField } from '@h-hallows/core/domain';
import type { AbandonField } from '@h-hallows/core/domain';
import { track } from '@/lib/track';
import {
  Confirmation, ErrorSummary, errorsOf, Field, Group, Honeypot, inputStyle, postIntake,
  Submit, twoUp, useIntake,
} from '@/components/intakeForm';
import {
  AREA_OPTIONS, CARE_OPTIONS, PAYMENT_OPTIONS, RELATIONSHIP_OPTIONS, requestLabel,
  URGENCY_OPTIONS,
} from '@/lib/vocabulary';

export function EnquiryForm({ careType, area }: { careType?: string; area?: string }) {
  const [result, setResult] = useIntake();
  /*
   * Which page they came from, recorded as the enquiry's source. It is the only thing
   * that can answer whether the crossed landing pages are worth keeping — `DEFERRED.md`
   * says that number decides what gets built next — and it is taken from the router
   * rather than from a hidden field a form could get wrong.
   */
  const path = usePathname();
  const errors = errorsOf(result);
  /*
   * WHAT THEY HAVE PICKED, so the button can say it — T66. Held in state rather than
   * read at submit time because the label has to change as they choose, which is the
   * whole point: the action named after the thing they came for is the one they press.
   *
   * Seeded from the prop, which is how a crossed landing page arrives with the care type
   * already chosen — somebody who followed "skilled nursing in Century City" has
   * answered this question before the form rendered.
   */
  const [chosenCare, setChosenCare] = useState<string | undefined>(careType);

  /*
   * THE THREE EVENTS THAT ARE THE POINT OF T70 — and the reason the measurement is
   * first-party rather than a vendor's, because this is the form that asks what kind of
   * care somebody's parent needs and when they are being discharged.
   *
   * `started` is the first real interaction and not the page load, which is the
   * distinction that makes the figure worth anything: a page view says somebody arrived,
   * and a focus in a field says somebody began. The gap between them is the headline the
   * site is or is not getting right, and conflating the two would hide it.
   *
   * Refs rather than state throughout, because none of this may cause a render. A form
   * that re-renders when somebody tabs between fields is a form that fights the person
   * filling it in, and measurement must be invisible to the thing it measures.
   */
  const started = useRef(false);
  const lastField = useRef<AbandonField | null>(null);
  const finished = useRef(false);

  function onInteract(event: React.FocusEvent<HTMLFormElement>) {
    if (!started.current) {
      started.current = true;
      track('inquiry_started');
    }
    /*
     * The last field REACHED, which is the figure the work order asks for by name. Taken
     * from the element's own `name` and checked against core's closed list, so a field
     * renamed here and not there reports as "we do not know where they stopped" rather
     * than writing a string this route has never seen.
     */
    const name = (event.target as { name?: string }).name;
    if (isAbandonField(name)) lastField.current = name;
  }

  /*
   * ABANDONMENT IS `pagehide`, NOT `beforeunload`.
   *
   * `beforeunload` does not fire reliably on mobile Safari — a phone that switches apps
   * or locks never gets it — and the visitor most likely to abandon this form halfway is
   * somebody doing it on a phone in a hospital corridor. `pagehide` fires on the mobile
   * path too, and `track` sends it with `sendBeacon` so the request survives the
   * document going away.
   *
   * `visibilitychange` would catch an app switch that never returns, and is deliberately
   * not used: somebody who tabs away to look up their mother's address and comes back has
   * not abandoned anything, and counting them as a loss would make the most useful figure
   * in the set the least trustworthy.
   */
  useEffect(() => {
    function onHide() {
      if (!started.current || finished.current) return;
      finished.current = true;
      track('inquiry_abandoned', lastField.current ?? undefined);
    }
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
    };
  }, []);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult({ state: 'sending' });
    const form = new FormData(event.currentTarget);
    const outcome = await postIntake('/api/inquiry', form);
    /*
     * Counted on the enquiry ARRIVING, not on the press. A press that came back 400
     * because the telephone number was malformed is somebody still trying, and counting
     * it as a submission would hide a validation problem behind a healthy conversion
     * rate — the exact failure that makes funnels untrustworthy.
     *
     * `finished` is set either way, so a failed press followed by the visitor giving up
     * is not also counted as an abandonment of a form they did submit.
     */
    if (outcome.state === 'sent') {
      finished.current = true;
      track('inquiry_submitted');
    }
    setResult(outcome);
  }

  if (result.state === 'sent') {
    return (
      <Confirmation message={result.message} reference={result.reference}>
        <p>
          We will ask what the days actually look like, who is around, and what has
          already been tried. Then we put forward the two or three people who fit.
        </p>
        <p>
          Nothing is agreed by sending this, and we do not pass your details to anyone
          until you have told us to.
        </p>
      </Confirmation>
    );
  }

  return (
    /*
     * A REAL `method` AND `action`, ALTHOUGH THE PRESS IS HANDLED IN JAVASCRIPT.
     *
     * This was `<form onSubmit={...}>` with neither, and a form with neither does a GET
     * to the current URL with every named field in the query string. So with JavaScript
     * off, with a bundle that failed, or inside the hydration window on a slow
     * connection, the press sent the household's name, telephone, email and free-text
     * "what is going on" into the URL bar, the browser history, the access log of every
     * proxy on the way, and the referrer of whatever was clicked next — and then showed
     * an empty form with no error, so nobody knew the enquiry had not arrived.
     *
     * Verified rather than reasoned about: submitting natively produced
     * `/enquire?...&name=Jane+Doe&phone=310-555-0123&email=jane%%40example.com&message=
     * Mum+is+discharging+Monday+after+a+hip+replacement`.
     *
     * With JavaScript the handler below calls `preventDefault()` first, so nothing about
     * the enhanced path changes. Without it the browser POSTs to the same endpoint the
     * fetch would have used; `readBody` in `lib/intakeResponse.ts` takes form encoding as
     * well as JSON, so the enquiry is recorded and the operator notified. The visitor
     * sees the route's JSON rather than the confirmation panel, which is plain but
     * truthful — and is the thing still owed here, recorded in NEXT.md.
     */
    <form
      method="post"
      action="/api/inquiry"
      onSubmit={onSubmit}
      /*
       * `onFocus` on the form rather than a handler per field: focus does not bubble,
       * but React's synthetic `onFocus` is delegated from `focusin`, which does — so one
       * attribute covers all eleven fields and a field added later is measured without
       * anybody remembering to wire it.
       */
      onFocus={onInteract}
      style={{ maxWidth: 'var(--measure)' }}
    >
      {/*
        * Before the first field, because it is a list of links into the fields and a
        * reader lands on it. It renders nothing until there is something to say.
        */}
      {/*
        * Before the first field, because it is a list of links into the fields and a
        * reader lands on it. It renders nothing until there is something to say.
        */}
      <ErrorSummary result={result} />

      <Group
        legend="What you need"
        hint="If you are not sure yet, say so — most people are not, and it is what the
          call is for."
      >
        <div style={twoUp}>
          <Field id="careType" label="What kind of care" errors={errors.careType}>
            <select
              id="careType" name="careType" required
              defaultValue={careType ?? ''} style={inputStyle(errors.careType)}
              onChange={(event) => setChosenCare(event.currentTarget.value)}
            >
              <option value="" disabled>Choose one</option>
              {CARE_OPTIONS.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </Field>
          <Field id="area" label="Where they are" errors={errors.area}>
            <select
              id="area" name="area" required
              defaultValue={area ?? ''} style={inputStyle(errors.area)}
            >
              <option value="" disabled>Choose one</option>
              {AREA_OPTIONS.map((a) => (
                <option key={a.value} value={a.value}>{a.label}</option>
              ))}
            </select>
          </Field>
          <Field id="urgency" label="When it is needed" errors={errors.urgency}>
            <select id="urgency" name="urgency" required defaultValue="" style={inputStyle(errors.urgency)}>
              <option value="" disabled>Choose one</option>
              {URGENCY_OPTIONS.map((u) => (
                <option key={u.value} value={u.value}>{u.label}</option>
              ))}
            </select>
          </Field>
          <Field
            id="patternNote" label="Roughly what hours (optional)"
            hint="“Weekday mornings”, “nights”, “three days a week” — a sketch is plenty."
            errors={errors.patternNote}
          >
            <input
              id="patternNote" name="patternNote" maxLength={400}
              style={inputStyle(errors.patternNote)} autoComplete="off"
            />
          </Field>
        </div>
        <div style={{ marginTop: '1rem' }}>
          <Field
            id="startNote" label="Anything fixed about the start (optional)"
            hint="“Discharging Monday”, “after the operation on the 14th”."
            errors={errors.startNote}
          >
            <input
              id="startNote" name="startNote" maxLength={200}
              style={inputStyle(errors.startNote)} autoComplete="off"
            />
          </Field>
        </div>
      </Group>

      <Group legend="How to reach you">
        <div style={twoUp}>
          <Field id="name" label="Your name" errors={errors.name}>
            <input
              id="name" name="name" required maxLength={120} autoComplete="name"
              style={inputStyle(errors.name)}
            />
          </Field>
          <Field id="relationship" label="Who it is for" errors={errors.relationship}>
            <select
              id="relationship" name="relationship" required defaultValue=""
              style={inputStyle(errors.relationship)}
            >
              <option value="" disabled>Choose one</option>
              {RELATIONSHIP_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
          </Field>
          <Field
            id="phone" label="Your phone" errors={errors.phone}
            hint="The quickest way to get this moving. We call; we do not text."
          >
            <input
              id="phone" name="phone" type="tel" required maxLength={32} autoComplete="tel"
              style={inputStyle(errors.phone)}
            />
          </Field>
          <Field id="email" label="Your email (optional)" errors={errors.email}>
            <input
              id="email" name="email" type="email" maxLength={200} autoComplete="email"
              style={inputStyle(errors.email)}
            />
          </Field>
        </div>
        <div style={{ marginTop: '1rem' }}>
          <Field
            id="paymentMethod" label="How it is likely to be paid for (optional)"
            hint="Only so we know whether a policy is involved. It changes nothing about
              who we would put forward, and you can leave it if you do not know yet."
            errors={errors.paymentMethod}
          >
            <select
              id="paymentMethod" name="paymentMethod" defaultValue=""
              style={inputStyle(errors.paymentMethod)}
            >
              <option value="" disabled>Choose one</option>
              {PAYMENT_OPTIONS.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </Field>
        </div>
      </Group>

      <Group
        legend="Anything else"
        hint="In your own words. Please leave out diagnoses and medication — we will go
          through all of that on the call, not on a web form."
      >
        <div style={{ marginTop: '1rem' }}>
          <Field id="message" label="What is going on (optional)" errors={errors.message}>
            <textarea
              id="message" name="message" rows={5} maxLength={2000}
              style={inputStyle(errors.message)}
            />
          </Field>
        </div>
      </Group>

      {/*
        * The source path as a hidden field rather than a line of JavaScript.
        *
        * `postIntake` used to add it to the body in its shape callback, which meant the
        * one field the schema marks `// hidden` was the one field that only existed when
        * JavaScript ran. The moment the form was given a real `action` that showed up as
        * the whole submission being refused — `{"ok":false,"fieldErrors":{"sourcePath":
        * ["Required"]}}` — because `sourcePath` is not optional and a browser posting the
        * form by itself had no way to know about it.
        *
        * In the markup it is simply part of the form, so both paths send the same thing
        * and there is one place it comes from. Still read from the router rather than
        * hard-coded per page, for the reason above.
        */}
      <input type="hidden" name="sourcePath" value={path} />

      <Honeypot />
      {/*
        * THE BUTTON SAYS WHAT THE VISITOR IS ASKING FOR — T66. The live WordPress site's
        * button says "Send my question", which is the lowest-intent action available and
        * invites the lowest-intent submission. Somebody arranging care for a parent being
        * discharged on Friday is not asking a question.
        *
        * AND THE COMPLIANCE BRANCH IS NOT SENT WITH THE FORM, which is a correction to
        * the first version of this. A hidden `disclosureBranch` field was added here, on
        * the reasoning that the CTA and the branch are one decision and the decision
        * should be carried. Two things were wrong with it.
        *
        * The schemas are `.strict()` on purpose — an unknown key is a rejection — so
        * posting the extra field would have refused every enquiry with "Unrecognized
        * key", which is the exact failure the `rejected()` helper's own comment
        * describes.
        *
        * And it should not be sent even if it were accepted. The branch decides which
        * statutory disclosure a referral owes, and a client-supplied value is one a
        * caller can set: a hand-rolled POST could claim `domestic_services` for a
        * skilled-nursing enquiry and the console would be reading the caller's
        * characterisation of a statutory question. The branch is a pure function of
        * `careType`, which IS in the payload — so the server derives it with the same
        * function this button uses, and the two cannot disagree because they are the
        * same code.
        */}
      <Submit
        label={requestLabel(chosenCare)}
        sendingLabel="Sending…"
        result={result}
      />

      <p style={{ marginTop: '1.25rem', fontSize: 'var(--step--1)', color: 'var(--ink-3)' }}>
        Sending this does not commit you to anything. We are a referral registry: we
        introduce you to a provider, and you engage them directly and agree the rate
        with them.
      </p>
    </form>
  );
}
