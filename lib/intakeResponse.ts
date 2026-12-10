/**
 * Shared responses for the three public intake routes.
 *
 * Every response is deliberately uninformative about anything already in the database.
 * A public form that says "we already have a case for this household" is a disclosure,
 * and anyone can reach these.
 */
import type { ZodError } from 'zod';
import { reachUs, weWillTakeItByHand } from '@/lib/reachUs';

/**
 * How much body an unauthenticated stranger may send to these three routes.
 *
 * WHAT WAS WRONG. `readBody` called `request.json()` or `request.formData()` with no
 * limit of any kind. A Next route handler has no default body cap — the 1 MB limit
 * people remember belongs to the old `pages/api` runtime — so these three routes, which
 * take no credential and are linked from the homepage, parsed whatever arrived into
 * memory. A single POST of a few hundred megabytes of JSON is enough to take a function
 * instance down, and `zod` 3.25 carries its own memory-exhaustion advisory for large
 * inputs, which lands after the parse rather than before it.
 *
 * 64 KB is two orders of magnitude more than the largest honest submission these forms
 * can make: /apply is the biggest, with three checkbox groups and two free-text fields,
 * and a filled one is a couple of kilobytes. The limit is here rather than per route
 * because all three share this function, and a per-route number is a number three
 * places can disagree about.
 *
 * WHY THE DECLARED LENGTH IS NOT ENOUGH. `content-length` is a claim, and a chunked
 * request does not carry one at all. So it is checked first — it refuses the cheap case
 * without reading a byte — and then the stream is counted as it arrives and cancelled
 * the moment it goes over. Neither check alone is the control.
 */
export const BODY_LIMIT_BYTES = 64 * 1024;

/** Thrown by `readBody`, and turned into a 413 by `tooLarge()`. */
export class BodyTooLarge extends Error {
  constructor() {
    super(`request body exceeds ${BODY_LIMIT_BYTES} bytes`);
    this.name = 'BodyTooLarge';
  }
}

/** The body as bytes, never more than the limit of them. */
async function readCapped(request: Request, limit: number): Promise<Uint8Array> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit) throw new BodyTooLarge();

  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();

  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > limit) {
      // Stop reading. Without this the sender keeps streaming into a buffer we have
      // already decided to refuse, which is the attack rather than a side effect of it.
      await reader.cancel().catch(() => undefined);
      throw new BodyTooLarge();
    }
    chunks.push(value);
  }

  const joined = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) { joined.set(chunk, at); at += chunk.byteLength; }
  return joined;
}

export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const type = request.headers.get('content-type') ?? '';
  const bytes = await readCapped(request, BODY_LIMIT_BYTES);

  if (type.includes('application/json')) {
    /*
     * `JSON.parse` rather than `request.json()`, because the body has already been read
     * and counted. A malformed body throws here exactly as it did before, and the route
     * turns it into the same 400.
     */
    const text = new TextDecoder().decode(bytes);
    const parsed: unknown = text.trim() === '' ? {} : JSON.parse(text);
    return (parsed ?? {}) as Record<string, unknown>;
  }

  /*
   * THE PARSE IS THE PLATFORM'S, OVER BYTES WE HAVE ALREADY COUNTED.
   *
   * The body is handed back to a fresh `Request` so that `formData()` does the parsing.
   * Writing a urlencoded parser here would have been shorter and would have dropped
   * `multipart/form-data` — which is what `FormData` sends, is what the suite's own
   * fixtures send, and is a shape a browser can be told to use by one attribute on a
   * form. A cap is not a reason to narrow what the three public forms accept; it is a
   * reason to stop reading at 64 KB, which has already happened by this line.
   */
  const buffered = new Request('http://intake.local/', {
    method: 'POST',
    headers: { 'content-type': type || 'application/x-www-form-urlencoded' },
    // `.buffer` because a Uint8Array view is not a `BodyInit` under this TypeScript lib
    // while its ArrayBuffer is. Same bytes, no copy.
    body: bytes.buffer as ArrayBuffer,
  });
  const form = await buffered.formData();
  const out: Record<string, unknown> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value !== 'string') continue;
    const existing = out[key];
    if (existing === undefined) out[key] = value;
    else if (Array.isArray(existing)) existing.push(value);
    else out[key] = [existing, value];
  }
  return out;
}

/*
 * THE TWO SHAPES A BROWSER'S OWN POST HAS THAT A JSON POST DOES NOT.
 *
 * `readBody` above is deliberately content-type agnostic, and now that the three public
 * forms carry a real `method` and `action` these routes genuinely receive both
 * encodings: JSON from the fetch the client makes when it has JavaScript, and
 * `application/x-www-form-urlencoded` from the browser's own submit when it does not.
 *
 * The client bridged the difference in `postIntake`'s `shape` callback and documented
 * why. Nothing bridged it on the server, so the moment the no-JavaScript path started
 * working it would have reached a `.strict()` schema with the wrong types and been
 * refused — a form that posts correctly and is then thrown away is no better to the
 * person who filled it in than one that does not post at all.
 *
 * Both are idempotent, so the JSON path passes through unchanged and no route has to
 * know which encoding it was handed.
 */

/** A checkbox posts the string "on" when ticked and nothing whatever when it is not. */
export function checkbox(value: unknown): boolean {
  return value === true || value === 'on';
}

/**
 * A repeated field as an array, in all three of the shapes a browser can send it.
 *
 * TICKING ONE BOX, TICKING TWO, AND TICKING NONE ARE NOT THREE KINDS OF THING. Two keys
 * arrive as an array. One key carrying one value is indistinguishable from a text input,
 * so a single ticked box arrives as a string and `z.array(z.string())` refuses it. And
 * nothing ticked sends no key at all — which this used to pass through as `undefined`,
 * and that was the third defect of the same shape on /apply.
 *
 * What it looked like: an applicant with no JavaScript who ticked nothing was told
 * `{"areas":["Required"],"languages":["Required"],"specialties":["Required"]}` —
 * "Required" being Zod's own word for an absent key, naming three things the form does
 * not call anything. With JavaScript the same press sent `[]`, because `postIntake`'s
 * callback uses `FormData.getAll`, and the person got the sentences that were written
 * for them: "Tick at least one area you would genuinely travel to." Two paths through
 * one form disagreeing about what an untouched group of checkboxes means, and the worse
 * answer going to the person with the worse connection.
 *
 * An absent group is an empty set. There is no third state to confuse it with: a form
 * cannot say "this group was not rendered", every group on /apply always is, and the
 * schema is where it is decided whether an empty set is allowed — `areas` and
 * `languages` carry `.min(1)` and refuse it in words, `specialties` accepts it, which
 * is the business rule and belongs there rather than here.
 */
export function many(value: unknown): unknown {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

/**
 * Accepted, and nothing said about it — work order 04 T70.
 *
 * THE ONE PUBLIC RESPONSE THAT TELLS THE CALLER NOTHING, and it is here rather than in
 * the route because this module is the whole public vocabulary: `tests/intakeResponse
 * .test.ts` fails a route under `app/api` that builds a response of its own, and the
 * right answer to that gate was to give the module the shape rather than to exempt the
 * route from the rule.
 *
 * Every other helper here says what happened, because a form that fails silently is a
 * family that thinks it asked for help. `/api/event` is the opposite case: there is no
 * person waiting on the answer, a visitor cannot act on it, the client sends it with
 * `sendBeacon` which discards the response by design — and an error body would tell
 * whoever is probing the endpoint exactly what the table accepts.
 *
 * A 204 carries no body. `Response.json(null, { status: 204 })` is malformed and one
 * framework helper or another will happily produce it.
 */
export function noContent(): Response {
  return new Response(null, { status: 204 });
}

/**
 * The method is the complaint, not the path.
 *
 * Only `/api/event` refuses a method today, and a one-caller helper in a shared module
 * is ordinarily how that module stops being a vocabulary and becomes a drawer. It is
 * here anyway, because the alternative was letting `tests/intakeResponse.test.ts` skip
 * the part of a route file where a `GET` lives — and a gate with a region it does not
 * look at is worth less than a module with a helper it barely uses.
 *
 * A GET on that route would be a way to write a funnel event from an `<img src>` on
 * somebody else's page, which is how a third party would get to write into the one
 * table that exists so that no third party is involved.
 */
export function methodNotAllowed(allow: string): Response {
  return Response.json({ ok: false }, { status: 405, headers: { allow } });
}

/** A short, quotable reference. Enough for the operator to find it, not an id to guess. */
export function accepted(message: string, id: string): Response {
  return Response.json(
    { ok: true, message, reference: id.slice(0, 8) },
    { status: 202 },
  );
}

/**
 * A filled honeypot gets the same 200 a real submission does. Telling a bot it was
 * detected teaches whoever wrote it to stop filling the field.
 */
export function silentlyDropped(): Response {
  return Response.json({ ok: true }, { status: 202 });
}

/**
 * A refusal the caller can act on.
 *
 * `flatten()` splits a ZodError in two and this returned one half of it. Anything the
 * schema refuses at the OBJECT level rather than against a named field lands in
 * `formErrors`: an unrecognized key, which `.strict()` makes a rejection, or any future
 * `.refine()` written without a `path`. Those were dropped on the floor, so the response
 * was `{ ok: false, fieldErrors: {} }` — a 400 carrying no message and no field to hang
 * one on. The client then had nothing to render but its own fallback, and `{}` is truthy,
 * so it chose the wrong one and told the visitor to read notes that were not there.
 *
 * The object-level TEXT is deliberately not forwarded. "Unrecognized key(s) in object:
 * 'patternNode'" is true, is this end's fault rather than the visitor's, and names an
 * internal field to anybody who can reach a public form. So the caller gets one sentence
 * they can act on, and the detail goes where a developer will see it.
 */
export function rejected(error: ZodError): Response {
  const { fieldErrors, formErrors } = error.flatten();
  const body: { ok: false; fieldErrors: typeof fieldErrors; message?: string } = {
    ok: false, fieldErrors,
  };

  if (formErrors.length > 0) {
    /*
     * Key names only — a ZodError's OBJECT-level text never quotes a submitted value,
     * which is why this one is safe to log and the sentence below carries none of it.
     *
     * That is true of `formErrors` and not of `fieldErrors`, which does go to the
     * caller: zod's enum message is `Invalid enum value. Expected 'a' | 'b', received
     * 'what-they-typed'`, so a refused `careType`, `area`, `urgency`, `relationship`,
     * `partnerRole` or `type` comes back carrying the submitted string. Left as it is on
     * purpose — it is the caller's own input returned to the caller, React escapes it at
     * the render, and the valid values it also names are the options the form's own
     * select already shows. Said here so that nobody reads this line as a promise about
     * the whole response and builds on it.
     */
    console.warn('[intake] refused against the whole form:', formErrors.join('; '));
    body.message = 'We could not accept that form, and it is our end at fault rather '
      + `than anything you typed. ${weWillTakeItByHand()}`;
  }

  return Response.json(body, { status: 400 });
}

export function limited(): Response {
  return Response.json(
    {
      ok: false,
      message: `Too many submissions from here just now. Please ${reachUs()} instead.`,
    },
    { status: 429 },
  );
}

/**
 * A body that is not what it said it was.
 *
 * 400 rather than 503: `{"name":` and nothing else is the caller's mistake, and the
 * sentence is the one `rejected()` uses for an object-level refusal, because to the
 * person on the other end the two are the same event — the form did not go through and
 * it was not something they typed into a field.
 */
export function rejectedBody(): Response {
  return Response.json(
    {
      ok: false,
      message: `We could not read that form. Please try again, or ${reachUs()} and we will `
        + 'take the details directly.',
    },
    { status: 400 },
  );
}

/**
 * 413, and it says what to do instead.
 *
 * Not `failed()`: a refusal that says "we could not record that just now" to somebody
 * who sent two megabytes of pasted text invites them to press the button again. And not
 * silence either — a person who overran a limit is usually a person with a lot to say
 * about their mother's care, not an attacker.
 */
export function tooLarge(): Response {
  return Response.json(
    {
      ok: false,
      message: 'That form is larger than we can accept. If you pasted a long note, '
        + `please shorten it or ${reachUs()} and we will take the details directly.`,
    },
    { status: 413 },
  );
}

export function failed(): Response {
  return Response.json(
    { ok: false, message: `We could not record that just now. Please ${reachUs()}.` },
    { status: 503 },
  );
}
