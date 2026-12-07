/**
 * The structured data, and the interlock between the address and the telephone.
 *
 * WHY THIS MATTERS MORE THAN STRUCTURED DATA USUALLY DOES. The live WordPress property
 * emits none, which the review called the one piece of luck on it: an SEO plugin in this
 * category very commonly assigns `MedicalBusiness` or `HomeHealthCareService` by default,
 * and either is a machine-readable § 1812.533(b)(4) violation emitted by a dropdown
 * nobody remembers choosing. Core's R22 rule refuses those types at the build; this file
 * asserts what we DO emit.
 *
 * THE INTERLOCK IS THE SUBTLE PART, and it is the thing a later tidy-up would break.
 * § 1812.533(b)(2) wants the correct name plus a street address OR a business telephone
 * number in every advertisement, and a web page is an advertisement. If the suite is
 * unstaffed and the Google listing hides the address as a Service Area Business, the
 * schema must omit `streetAddress` — and then the telephone is not optional, it is the
 * half of the statute that is left.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { join } from 'node:path';
import { FORBIDDEN_SCHEMA_TYPES } from '@h-hallows/core/lint';

const ROOT = join(import.meta.dirname, '..');

/** Re-imported per test, because the module reads `process.env` at call time. */
async function schema() {
  vi.resetModules();
  const mod = await import('@/lib/schema');
  return mod.businessSchema();
}

const ORIGINAL = { ...process.env };

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL)) delete process.env[key];
  }
  Object.assign(process.env, ORIGINAL);
  vi.resetModules();
});

/** A deployment with a filed name and a telephone, and no street address. */
function serviceAreaBusiness(): void {
  process.env.NEXT_PUBLIC_LEGAL_NAME = 'Example Registry LLC';
  // `indexable()` is the gate: structured data's whole audience is crawlers, and a
  // crawler that reads a stand-in trading name keeps it.
  // `'1'`, not `'true'`: `nameIsFiled()` compares against the literal, and the first
  // version of this fixture used 'true' and silently left the site unindexable.
  process.env.NEXT_PUBLIC_NAME_IS_FILED = '1';
  process.env.NEXT_PUBLIC_PHONE = '(310) 555-0101';
  delete process.env.NEXT_PUBLIC_STREET;
}

describe('the types', () => {
  it('is exactly Organization and LocalBusiness', async () => {
    serviceAreaBusiness();
    const ld = await schema();
    expect(ld, 'no schema was emitted at all').toBeTruthy();
    expect(ld!['@type']).toEqual(['Organization', 'LocalBusiness']);
  });

  it('is none of the types a plugin would have chosen', async () => {
    serviceAreaBusiness();
    const ld = await schema();
    const serialised = JSON.stringify(ld);
    for (const forbidden of FORBIDDEN_SCHEMA_TYPES) {
      expect(serialised, `the schema declares ${forbidden}`).not.toContain(forbidden);
    }
  });

  it('carries no rating, price range, award or credential', async () => {
    /*
     * Each absence is a rule rather than an omission. A rating would have nothing
     * lawful behind it — I18 says a public review attaches to the registry and never to
     * a nurse. A `priceRange` is a price claim about rates the registry does not set. An
     * award or licence property is § 1812.5095(i)–(j) in machine-readable form.
     */
    serviceAreaBusiness();
    const ld = await schema() as unknown as Record<string, unknown>;
    for (const property of [
      'aggregateRating', 'ratingValue', 'reviewCount', 'priceRange', 'award',
      'hasCredential', 'accreditation', 'isAcceptingNewPatients', 'medicalSpecialty',
    ]) {
      expect(ld, `the schema carries ${property}`).not.toHaveProperty(property);
    }
  });
});

describe('the address interlock', () => {
  it('publishes the telephone when there is no street address', async () => {
    /*
     * The Service Area Business case: the listing hides the address, so the schema does
     * too, and § 1812.533(b)(2) is satisfied by the telephone.
     */
    serviceAreaBusiness();
    const ld = await schema();
    expect(ld!.address).not.toHaveProperty('streetAddress');
    expect(ld!.telephone, 'no address and no telephone is the statute unsatisfied')
      .toBe('(310) 555-0101');
  });

  it('publishes the street address when there is one', async () => {
    serviceAreaBusiness();
    process.env.NEXT_PUBLIC_STREET = '1900 Avenue of the Stars, Suite 924';
    const ld = await schema();
    expect(ld!.address.streetAddress).toBe('1900 Avenue of the Stars, Suite 924');
  });

  it('emits nothing at all rather than neither half of the statute', async () => {
    /*
     * THE ASSERTION A LATER TIDY-UP WOULD BREAK. Somebody removing the telephone to
     * clean up, on a deployment with no street address, would leave a schema block that
     * names the business and gives no way to reach it — which is § 1812.533(b)(2)
     * unsatisfied in the one place a machine is reading. Refused rather than emitted
     * quietly.
     */
    process.env.NEXT_PUBLIC_LEGAL_NAME = 'Example Registry LLC';
    process.env.NEXT_PUBLIC_NAME_IS_FILED = '1';
    delete process.env.NEXT_PUBLIC_STREET;
    delete process.env.NEXT_PUBLIC_PHONE;
    expect(await schema()).toBeNull();
  });

  it('treats the telephone stand-in as no telephone', async () => {
    /*
     * There are two stand-ins for the number in this codebase, and a check comparing
     * against one of them is how the site came to believe it had a telephone while
     * serving "call us on Telephone pending" on four screens.
     */
    process.env.NEXT_PUBLIC_LEGAL_NAME = 'Example Registry LLC';
    process.env.NEXT_PUBLIC_NAME_IS_FILED = '1';
    process.env.NEXT_PUBLIC_PHONE = 'PENDING_PHONE';
    delete process.env.NEXT_PUBLIC_STREET;
    expect(await schema()).toBeNull();
  });
});

describe('the name gate', () => {
  it('emits nothing while the site tells crawlers to stay away', async () => {
    /*
     * NOT the gate the marketing pages use, and the difference is the finding.
     * `brandBlockers()` returns nothing before launch on purpose: a deployment nobody
     * has been pointed at, which is noindexed and says on every page that its name is a
     * stand-in, is not advertising. Structured data is the one surface where that
     * reasoning does not carry — its whole audience is crawlers, and a crawler that
     * reads a stand-in trading name KEEPS it.
     *
     * So the gate is `indexable()`, and the first two attempts at this check were both
     * wrong in ways only a test would have told anybody.
     */
    delete process.env.NEXT_PUBLIC_LEGAL_NAME;
    delete process.env.NEXT_PUBLIC_NAME_IS_FILED;
    process.env.NEXT_PUBLIC_PHONE = '(310) 555-0101';
    expect(await schema()).toBeNull();
  });
});

describe('the homepage renders it only when there is one', () => {
  it('asks the schema, not the brand gate beside it', async () => {
    /*
     * THE LIVE SITE SHOWED THIS WITHIN THE HOUR. The condition was
     * `brandBlockers().length === 0`, which returns true before launch by design — so
     * the branch was taken, `businessSchema()` correctly returned null, and the homepage
     * served `<script type="application/ld+json">null</script>`. Valid, harmless, and
     * exactly the kind of thing a reviewer finds and then wonders what else is nearly
     * right.
     */
    const { readFileSync } = await import('node:fs');
    const page = readFileSync(join(ROOT, 'app/(marketing)/page.tsx'), 'utf8')
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
    expect(page).toMatch(/\{schema \? \(/);
    expect(page, 'the brand gate is deciding whether to emit structured data')
      .not.toMatch(/brandBlockers\(\)\.length === 0 \? \(\s*<script/);
    expect(page, 'the schema is stringified without being checked')
      .not.toMatch(/JSON\.stringify\(businessSchema\(\)\)/);
  });
});
