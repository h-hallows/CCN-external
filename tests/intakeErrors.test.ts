/**
 * A REFUSED FORM HAS TO SAY WHICH PART OF IT, SOMEWHERE THE READER IS.
 *
 * THE FAILURE. A refusal left focus on the submit button and said "Some of that needs
 * another look — see the notes below". The notes were not below: each field prints its
 * own error in place, and measured on /enquire after a real refusal the first of them
 * rendered 293 pixels above the top of the viewport. A sighted reader was told to look
 * down at an empty space. A reader using a screen reader got one sentence from a polite
 * live region and was then left standing on a button with the whole form behind them.
 *
 * `Confirmation` had already been through this — a success used to be announced by a
 * live region that was created in the same commit as its own text, and the fix was to
 * move focus. The refusal was left as it was. So the application announced its successes
 * properly and its failures not at all, which is the wrong way round: somebody who has
 * just been refused is the one who needs telling.
 *
 * Both halves are stated here as rules over whatever forms exist, because the next form
 * will be written by somebody who has not read this. One: a form that posts to an intake
 * route renders the summary. Two: every key either the summary or a field error can
 * carry has something on the page with that id, or the links in it go nowhere — which is
 * the same defect one layer in, and the kind this repository keeps finding.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { announceRefusal, sentences } from '@/components/intakeForm';
import { many } from '@/lib/intakeResponse';
import {
  InquirySchema, PartnerReferralSchema, ProviderApplicationSchema,
} from '@/lib/schemas/intake';
import { ROOT, code, walk } from './importGraph';

const sourceFiles = [...walk(join(ROOT, 'app')), ...walk(join(ROOT, 'components'))];

/**
 * The files that post to an intake route, found rather than listed.
 *
 * Both halves of the test matter. `postIntake(` alone also matches the module that
 * DEFINES it, which has no form in it and nothing to put a summary above — a walk that
 * reported components/intakeForm.tsx as a form with no error summary would be a rule
 * failing on itself. `<form` alone matches the save forms in the portals, which post
 * through a server action and have their own error path.
 */
const intakeForms = sourceFiles
  .filter((f) => /\bpostIntake\(/.test(code(f)))
  .filter((f) => /<form\b/.test(code(f)));

describe('every intake form says what came back, where the reader is', () => {
  it('found the forms, so a clean pass is not an empty walk', () => {
    expect(intakeForms.length, 'no file in the application calls postIntake')
      .toBeGreaterThanOrEqual(3);
  });

  for (const file of intakeForms) {
    const rel = file.replace(ROOT, '');
    const src = code(file);

    it(`${rel} renders the summary`, () => {
      expect(
        src,
        `${rel} posts to an intake route and renders no <ErrorSummary>, so a refusal `
        + 'leaves focus on the button and the reader with no list of what was wrong',
      ).toMatch(/<ErrorSummary\b/);
    });

    it(`${rel} puts it before the first field`, () => {
      /*
       * Above everything, or it is a summary the reader has to scroll back from. The
       * first `<Group` is the first thing in every one of these forms.
       */
      const summary = src.indexOf('<ErrorSummary');
      const firstGroup = src.indexOf('<Group');
      expect(firstGroup, `${rel} has no <Group> to be above`).toBeGreaterThan(0);
      expect(
        summary > 0 && summary < firstGroup,
        `${rel} renders the summary below its first group of fields`,
      ).toBe(true);
    });
  }
});

describe('the summary takes focus, because a live region alone does not', () => {
  const shared = code(join(ROOT, 'components/intakeForm.tsx'));
  const block = /export function ErrorSummary[\s\S]*?\n}\n/.exec(shared)?.[0] ?? '';

  it('is one component, so a form cannot write its own worse version', () => {
    expect(block, 'components/intakeForm.tsx exports no ErrorSummary').not.toBe('');
    const others = sourceFiles
      .filter((f) => !f.endsWith('components/intakeForm.tsx'))
      .filter((f) => /function ErrorSummary/.test(code(f)));
    expect(others, 'a second ErrorSummary exists somewhere').toEqual([]);
  });

  it('the box is a focus target, or moving focus to it does nothing', () => {
    expect(block, 'the summary is not focusable').toMatch(/tabIndex=\{-1\}/);
  });

  /*
   * ASKED OF THE FUNCTION, NOT OF THE FILE. This rule began as a grep for `.focus()` in
   * the component source, and the sabotage pass walked straight through it: changing the
   * effect to `if (false && bad) box.focus()` left the call in the text and the test
   * stayed green while the behaviour was gone. Vitest runs with no DOM here, so the
   * decision and the call were pulled out into `announceRefusal`, which a test can hand
   * a stand-in and watch.
   */
  it('moves focus when a form comes back refused', () => {
    let focused = 0;
    const box = { current: { focus: () => { focused += 1; } } };
    announceRefusal(
      { state: 'error', message: 'No.', fieldErrors: { phone: ['Enter a phone number'] } },
      box,
    );
    expect(focused, 'a refusal leaves focus wherever it was, which is the submit button')
      .toBe(1);
  });

  it('moves focus again on a second refusal of the same form', () => {
    let focused = 0;
    const box = { current: { focus: () => { focused += 1; } } };
    const refusal = (message: string) => ({
      state: 'error' as const, message, fieldErrors: { phone: [message] },
    });
    announceRefusal(refusal('Enter a phone number'), box);
    announceRefusal(refusal('That number looks too short'), box);
    expect(focused, 'the second refusal of an already-refused form says nothing').toBe(2);
  });

  it('and moves it nowhere while the form is fine', () => {
    for (const result of [
      { state: 'idle' as const },
      { state: 'sending' as const },
      { state: 'sent' as const, message: 'Received.', reference: 'ABC123' },
    ]) {
      let focused = 0;
      announceRefusal(result, { current: { focus: () => { focused += 1; } } });
      expect(focused, `focus was stolen in the ${result.state} state`).toBe(0);
    }
  });

  it('survives a box that is not mounted', () => {
    // The ref is null on the first render and after the summary unmounts. A throw here
    // is an unhandled error inside an effect, which takes the whole form with it.
    expect(() => announceRefusal(
      { state: 'error', message: 'No.', fieldErrors: {} }, { current: null },
    )).not.toThrow();
  });

  it('the component hands it the result, so the effect re-runs on each refusal', () => {
    const effect = /useEffect\(\(\) => \{[\s\S]*?\}, \[([^\]]*)\]\);/.exec(block);
    expect(effect, 'the summary has no effect to focus from').toBeTruthy();
    expect(effect![0], 'the effect does not call announceRefusal')
      .toContain('announceRefusal(result, box)');
    /*
     * THE WHOLE RESULT, and the assertion is equality rather than `toContain('result')`,
     * which is what it said first. `[result.state]` contains the word and is the bug:
     * the state is `'error'` for a second refusal as well as a first, so React sees no
     * change, the effect does not re-run, and a reader who fixed one field and was
     * refused on another is left standing on the button with nothing said. A new result
     * object is produced on every submission, so the object is the dependency.
     */
    expect(
      effect![1]!.trim(),
      'the focus effect depends on something narrower than the result object, so a '
      + 'second refusal of the same form announces nothing',
    ).toBe('result');
  });

  it('each entry is a link into the form, not a sentence about it', () => {
    expect(block, 'the entries are not links, so there is no way through from the list')
      .toMatch(/<a href=\{`#\$\{key\}`\}/);
  });

  it('and the field it lands on arrives with its own label on screen', () => {
    /*
     * Measured by pressing one: focus moved to the right input and the browser put its
     * top edge at exactly 0, leaving the label 28px above the fold and the fieldset's
     * legend 96px above it. A link that lands somewhere useless is the defect the
     * summary exists to fix, one layer in.
     */
    const css = readFileSync(join(ROOT, 'app/globals.css'), 'utf8');
    const rule = /input\[id\][\s\S]{0,120}?\{([^}]*)\}/.exec(css);
    expect(rule, 'nothing leaves room above a control a fragment link lands on')
      .toBeTruthy();
    expect(rule![1]).toMatch(/scroll-margin-top:/);
    expect(css, 'the anchored fieldsets are not covered, and their legend is the only '
      + 'thing naming a grid of thirty checkboxes').toMatch(/fieldset\[id\]/);
  });
});

/**
 * Every key a schema can refuse, against every id the matching form renders.
 *
 * WHY THIS IS THE RULE AND NOT A LIST. The summary links to `#<key>` and the keys are
 * the schema's, so the links are trustworthy exactly as long as the form keeps rendering
 * an element with each key as its id. That holds today because `Field id=` is always the
 * key and the three checkbox grids were given a `name` on their `Group`. It stops
 * holding the first time somebody adds a field to a schema and names its control
 * something else — and the symptom is a link in a red box that does nothing, which is
 * exactly the kind of present-and-never-reached control this codebase keeps finding.
 */
describe('every refusal the summary can show lands somewhere', () => {
  /** `.refine` wraps the object, so the shape is one level in. */
  function shapeOf(schema: z.ZodTypeAny): Record<string, unknown> {
    const inner = schema instanceof z.ZodEffects ? schema.innerType() : schema;
    return (inner as z.ZodObject<z.ZodRawShape>).shape;
  }

  /*
   * `honeypot` is never shown and never refused to a person — it is `z.literal('')` and
   * a submission that fills it is a bot. `sourcePath` is the hidden field recording
   * which page an enquiry came from; a person cannot correct it and would not know what
   * it was. Both are exempt by name, and the exemption is two names rather than a
   * pattern so that a third hidden field has to be argued for here.
   */
  const NOT_A_FIELD_A_PERSON_FIXES = new Set(['honeypot', 'sourcePath']);

  const forms: { what: string; file: string; schema: z.ZodTypeAny }[] = [
    { what: 'the enquiry form', file: 'components/EnquiryForm.tsx', schema: InquirySchema },
    {
      what: 'the provider application',
      file: 'components/ProviderApplicationForm.tsx',
      schema: ProviderApplicationSchema,
    },
    {
      what: 'the partner referral',
      file: 'components/PartnerReferralForm.tsx',
      schema: PartnerReferralSchema,
    },
  ];

  for (const { what, file, schema } of forms) {
    it(`${what} renders an anchor for every key its schema can name`, () => {
      const src = code(join(ROOT, file));
      /*
       * Three ways a key becomes an anchor, and all three are read from the markup
       * rather than assumed: a `Field`, which renders `id` on its label and its control;
       * a `Group` with a `name`, which is the fieldset a grid's error belongs to; and an
       * `id=` written directly on a control that is not inside a `Field`.
       */
      const anchors = new Set<string>();
      for (const m of src.matchAll(/<Field\s[^>]*?id="([^"]+)"/g)) anchors.add(m[1]!);
      for (const m of src.matchAll(/<Group\s[^>]*?name="([^"]+)"/g)) anchors.add(m[1]!);
      for (const m of src.matchAll(/\bid="([^"]+)"/g)) anchors.add(m[1]!);

      const keys = Object.keys(shapeOf(schema))
        .filter((k) => !NOT_A_FIELD_A_PERSON_FIXES.has(k));
      expect(keys.length, `${what} has no keys to check`).toBeGreaterThan(5);

      for (const key of keys) {
        expect(
          anchors.has(key),
          `${what} can be refused on "${key}" and renders nothing with id="${key}". The `
          + 'error summary links to #' + key + ', so that entry is a link to nowhere.',
        ).toBe(true);
      }
    });
  }
});

/**
 * THE FIELD AN RN COULD NOT FILL IN.
 *
 * `/apply` rendered the licence number only when the select's `onChange` had fired, so
 * with JavaScript off it was never in the document at all — and the schema refines
 * `type` in RN or LVN to require it. A registered nurse filled in the form exactly as it
 * was served, pressed send, and got back a refusal naming a field she had never been
 * shown, with no way through it on any attempt. Verified by POSTing the form as served.
 *
 * The same conditional was the second defect with JavaScript ON: choosing "Registered
 * nurse" inserted a required field into a form somebody was part-way through, announced
 * to nobody (§ 3.2.2). Rendering it always fixes both, which is why this is one rule.
 */
describe('nothing a schema requires exists only once JavaScript has run', () => {
  const src = readFileSync(join(ROOT, 'components/ProviderApplicationForm.tsx'), 'utf8');
  const stripped = code(join(ROOT, 'components/ProviderApplicationForm.tsx'));

  it('the licence field is in the markup whatever the type is', () => {
    expect(
      stripped,
      'the licence field is behind a conditional again. With JavaScript off the state '
      + 'it depends on never changes, so an RN or an LVN is served a form they cannot '
      + 'complete and a refusal naming a field that was never on the page.',
    ).not.toMatch(/needsLicence \?[\s\S]{0,400}licenseNumber/);
    expect(stripped).toMatch(/<Field\s[^>]*id="licenseNumber"/);
  });

  it('the hint states the rule even when nothing is chosen yet', () => {
    /*
     * The field is unconditional and `required` is not — a browser cannot be told to
     * require a field only for two of five values of a select without JavaScript, and
     * the server's refinement is the real gate. So the sentence under the field has to
     * carry the rule, or somebody with no JavaScript is left to find it by being
     * refused.
     */
    const field = /id="licenseNumber"[\s\S]*?<\/Field>/.exec(src)?.[0] ?? '';
    expect(field, 'no licence field to read a hint from').not.toBe('');
    expect(field, 'the hint never names who it is required of').toMatch(/[Rr]equired if/);
  });

  it('and the requirement is still enforced where it counts', () => {
    const rn = ProviderApplicationSchema.safeParse({
      fullName: 'Jane Okafor',
      phone: '310-555-0188',
      email: 'jane@example.com',
      type: 'RN',
      licenseNumber: '',
      areas: ['Century City'],
      languages: ['English'],
      specialties: [],
    });
    expect(rn.success, 'an RN with an empty licence number is accepted').toBe(false);

    // And a companion, who has none, is not blocked by a field that is now always there.
    const companion = ProviderApplicationSchema.safeParse({
      fullName: 'Sam Reyes',
      phone: '310-555-0199',
      email: 'sam@example.com',
      type: 'companion',
      licenseNumber: '',
      areas: ['Malibu'],
      languages: ['English'],
      specialties: [],
    });
    expect(
      companion.success,
      'the always-rendered field now sends an empty string and the schema refuses it, '
      + 'so making the form work without JavaScript broke it for everybody else',
    ).toBe(true);
  });
});

describe('two refusals of one field read as two sentences', () => {
  /*
   * Zod returns every rule a value broke, so two messages for one box is ordinary. Every
   * message in lib/schemas/intake.ts ends in a full stop and three places joined them
   * with `'. '`, which printed "…we could call.. Enter a phone number we can call" under
   * the field, in red, to somebody who has just been told their form did not go.
   */
  it('does not stammer when the messages already end in a stop', () => {
    expect(sentences([
      'That looks too short for a number we could call.',
      'Enter a phone number we can call',
    ])).toBe('That looks too short for a number we could call. Enter a phone number we can call.');
  });

  it('finishes a message that does not end in one', () => {
    expect(sentences(['Enter a phone number we can call'])).toBe('Enter a phone number we can call.');
    expect(sentences(['Is that right?'])).toBe('Is that right?');
  });

  it('is empty for nothing, rather than a lone full stop', () => {
    expect(sentences([])).toBe('');
    expect(sentences(['', '  '])).toBe('');
  });

  it('is the only thing that joins them, so the four sites cannot drift', () => {
    const shared = code(join(ROOT, 'components/intakeForm.tsx'));
    expect(
      shared,
      "a refusal is still being joined with '. ' somewhere, which doubles the stop",
    ).not.toMatch(/join\('\. '\)/);
  });
});

describe('the two paths through one form agree about an untouched checkbox group', () => {
  /*
   * THE THIRD DEFECT OF THE SAME SHAPE ON /apply, after the licence field above.
   *
   * With JavaScript, `postIntake` shapes the three repeated fields with
   * `FormData.getAll`, which answers `[]` when nothing is ticked. Without it, the
   * browser sends no key at all and `many` passed that through as `undefined` — so Zod
   * reported `{"areas":["Required"],"languages":["Required"],"specialties":["Required"]}`
   * using its own word for a missing key, naming three things the form does not call
   * anything, where the enhanced path produced "Tick at least one area you would
   * genuinely travel to."
   *
   * The rule is the agreement, not the fix: whatever the browser sends for a group of
   * checkboxes, the schema sees an array, and whether an empty one is allowed is the
   * schema's business.
   */
  it('reads none, one and several as the same kind of thing', () => {
    expect(many(undefined), 'nothing ticked is an absent field rather than an empty set')
      .toEqual([]);
    expect(many('Malibu'), 'one ticked box arrives as a string and must still be a list')
      .toEqual(['Malibu']);
    expect(many(['Malibu', 'Brentwood'])).toEqual(['Malibu', 'Brentwood']);
  });

  it('an applicant who ticks nothing is told what to tick, in words', () => {
    const body = {
      fullName: 'Sam Reyes',
      phone: '310-555-0199',
      email: 'sam@example.com',
      type: 'companion' as const,
      licenseNumber: '',
      areas: many(undefined),
      languages: many(undefined),
      specialties: many(undefined),
    };
    const parsed = ProviderApplicationSchema.safeParse(body);
    expect(parsed.success).toBe(false);
    const errors = parsed.error!.flatten().fieldErrors;
    expect(errors.areas?.join(' '), 'the refusal names the key rather than the thing')
      .toMatch(/Tick at least one area/);
    expect(errors.languages?.join(' ')).toMatch(/Tick at least one language/);
    // Having done no speciality is a real answer, and the only one some applicants have.
    expect(errors.specialties, 'ticking no speciality is refused').toBeUndefined();
  });
});
