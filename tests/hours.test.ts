/**
 * T64 — the hours this platform publishes, and the two ways it could publish a lie.
 *
 * The live site has no business hours anywhere while its FAQ implies weekend, holiday
 * and overnight availability. Publishing hours creates an obligation, so the structure
 * came first (core's `src/domain/hours.ts`) and the sentence comes only when somebody
 * configures a week.
 *
 * THE TWO FAILURE MODES THESE TESTS ARE ABOUT. A default week would be this software
 * deciding when the business is open. And an EMPTY `openingHoursSpecification` tells a
 * crawler the business is never open, which is worse than omitting the property: a
 * listing with no hours is incomplete, and one declaring none is shut.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const ORIGINAL = { ...process.env };

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL)) delete process.env[key];
  }
  Object.assign(process.env, ORIGINAL);
  vi.resetModules();
});

async function hours() {
  vi.resetModules();
  return import('@/lib/hours');
}

async function schema() {
  vi.resetModules();
  const mod = await import('@/lib/schema');
  return mod.businessSchema();
}

function filedBrand(): void {
  process.env.NEXT_PUBLIC_LEGAL_NAME = 'Example Registry LLC';
  process.env.NEXT_PUBLIC_NAME_IS_FILED = '1';
  process.env.NEXT_PUBLIC_PHONE = '(310) 555-0101';
}

describe('nothing is published until a week is configured', () => {
  it('says nothing with the variable unset', async () => {
    delete process.env.NEXT_PUBLIC_BUSINESS_HOURS;
    const { businessWeek, hoursLine, openingHours } = await hours();
    expect(businessWeek()).toBeNull();
    expect(hoursLine()).toBeNull();
    expect(openingHours()).toEqual([]);
  });

  it('says nothing with a malformed value, rather than guessing', async () => {
    /*
     * `Sat-Mon` is either a weekend plus Monday or a typo, and `9-5` is either nine to
     * five or nine minutes past something. Guessing publishes hours the operator finds
     * out about from a visitor who arrived at the wrong time.
     */
    for (const bad of ['Mon-Fri 9-5', 'Sat-Mon 09:00-17:00', 'Monday 09:00-17:00']) {
      process.env.NEXT_PUBLIC_BUSINESS_HOURS = bad;
      const { hoursLine } = await hours();
      expect(hoursLine(), bad).toBeNull();
    }
  });

  it('reads a week somebody typed', async () => {
    process.env.NEXT_PUBLIC_BUSINESS_HOURS = 'Mon-Fri 09:00-17:00; Sat 10:00-14:00';
    const { hoursLine, openingHours } = await hours();
    expect(hoursLine()).toBe('Mon to Fri, 09:00 to 17:00; Sat, 10:00 to 14:00');
    expect(openingHours()).toHaveLength(2);
  });
});

describe('the structured data', () => {
  it('omits the property entirely when there are no hours', async () => {
    /*
     * THE ASSERTION WORTH HAVING. An `openingHoursSpecification: []` declares that the
     * business is never open — a machine-readable claim nobody made, in the one place a
     * crawler acts on what it reads.
     */
    filedBrand();
    delete process.env.NEXT_PUBLIC_BUSINESS_HOURS;
    const ld = await schema() as unknown as Record<string, unknown>;
    expect(ld).toBeTruthy();
    expect(ld).not.toHaveProperty('openingHoursSpecification');
  });

  it('carries the specification when there are hours', async () => {
    filedBrand();
    process.env.NEXT_PUBLIC_BUSINESS_HOURS = 'Mon-Fri 09:00-17:00';
    const ld = await schema() as unknown as {
      openingHoursSpecification?: { dayOfWeek: string[]; opens: string }[];
    };
    expect(ld.openingHoursSpecification).toHaveLength(1);
    expect(ld.openingHoursSpecification![0]!.dayOfWeek).toHaveLength(5);
    expect(ld.openingHoursSpecification![0]!.opens).toBe('09:00');
  });
});

describe('the after-hours posture', () => {
  it('is unfilled, and says so without implying an answer', async () => {
    delete process.env.NEXT_PUBLIC_AFTER_HOURS;
    const { afterHours } = await hours();
    const posture = afterHours();
    expect(posture.description).toBeNull();
    expect(posture.owner).toBe('operator');
    expect(posture.pending, 'the pending text implies availability')
      .not.toMatch(/seven days|24|always|any hour|overnight/i);
  });

  it('carries what the operator configured', async () => {
    process.env.NEXT_PUBLIC_AFTER_HOURS = 'Calls divert to the operator until 9pm.';
    const { afterHours } = await hours();
    expect(afterHours().description).toBe('Calls divert to the operator until 9pm.');
  });
});

describe('where the hours appear', () => {
  it('sits beside the telephone number in the header', () => {
    /*
     * The adjacency is the point. A visitor deciding whether to telephone at nine at
     * night needs the hours where the number is, not in a footer — and the number is in
     * the header because that is where somebody with a discharge on Friday looks first.
     */
    const layout = readFileSync(join(ROOT, 'app/(marketing)/layout.tsx'), 'utf8')
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
    expect(layout).toMatch(/data-hours="true"/);
    expect(layout.indexOf('data-hours')).toBeLessThan(layout.indexOf('data-phone'));
  });

  it('is absent from the markup rather than empty', () => {
    // `{hours ? … : null}`, not a span with nothing in it: an empty element beside the
    // number reads as a layout bug on every page until somebody configures a week.
    const layout = readFileSync(join(ROOT, 'app/(marketing)/layout.tsx'), 'utf8');
    expect(layout).toMatch(/\{hours \? \(/);
  });
});
