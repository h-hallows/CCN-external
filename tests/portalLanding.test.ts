/**
 * EVERY ROLE HAS SOMEWHERE TO LAND, AND NO TWO PLACES DISAGREE ABOUT WHERE.
 *
 * THE BUG. Three files branched on the session role by hand and each handled two of the
 * three roles:
 *
 *   app/login/page.tsx         role === 'provider' ? '/pro' : '/portal'
 *   app/(client)/layout.tsx    role === 'provider' ? '/pro' : '/login'
 *   app/(provider)/layout.tsx  role === 'household' ? '/portal' : '/login'
 *
 * A partner signing in went to `/portal`. The client layout saw a role that was not
 * `household`, read it as "not a provider either", and sent them to `/login`. `/login`
 * saw a session and sent them back to `/portal`. Round it went until Next gave up, so
 * every discharge planner was locked out of a partner portal that worked perfectly.
 *
 * Nothing caught it because every test of a redirect asked about one role at a time,
 * and each branch is correct for the two roles it names. The defect only exists in the
 * gap between three files — which is why the rules below are about the set of roles
 * rather than about any one redirect.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { portalHome, type PortalRole } from '@/lib/session';
import { ROOT, code } from './importGraph';

const ROLES: PortalRole[] = ['household', 'provider', 'partner'];

/** Every file that decides where a signed-in person goes. */
const DECIDERS = [
  'app/login/page.tsx',
  'app/(client)/layout.tsx',
  'app/(provider)/layout.tsx',
  'app/(partner)/layout.tsx',
];

describe('every role lands somewhere, and never back where it came from', () => {
  it('each of the three has a home', () => {
    for (const role of ROLES) {
      expect(portalHome(role), `${role} has no home`).toMatch(/^\/[a-z-]+$/);
    }
  });

  it('no two roles share one', () => {
    const homes = ROLES.map(portalHome);
    expect(new Set(homes).size, `two roles land on the same screen: ${homes.join(', ')}`)
      .toBe(ROLES.length);
  });

  it('no role is sent to the sign-in page it has already passed', () => {
    /*
     * This is the loop, stated directly. A signed-in person sent to `/login` meets a
     * page that sees their session and sends them onward again; if "onward" is a screen
     * their own role cannot enter, the two bounce off each other for ever.
     */
    for (const role of ROLES) {
      expect(portalHome(role), `a signed-in ${role} is sent back to /login`).not.toBe('/login');
    }
  });

  it('every landing is a route that exists', () => {
    const routes = new Set(
      DECIDERS.filter((f) => f.endsWith('layout.tsx'))
        .map((f) => '/' + f.replace(/^app\/\([a-z]+\)\//, '').replace(/\/layout\.tsx$/, '')),
    );
    // The layouts are named for their group, not their path, so check the pages instead.
    for (const role of ROLES) {
      const home = portalHome(role);
      const candidates = [
        `app/(client)${home}/page.tsx`,
        `app/(provider)${home}/page.tsx`,
        `app/(partner)${home}/page.tsx`,
      ];
      const found = candidates.some((rel) => {
        try { readFileSync(join(ROOT, rel)); return true; } catch { return false; }
      });
      expect(found, `${role} lands on ${home}, and no page is served there`).toBe(true);
      expect(routes.size).toBeGreaterThan(0);
    }
  });
});

describe('nothing decides a landing by hand any more', () => {
  for (const file of DECIDERS) {
    it(`${file} routes through portalHome`, () => {
      const src = code(join(ROOT, file));
      /*
       * A ternary on `role` is how all three got it wrong: it answers for two roles and
       * guesses at the rest. `portalHome` is a Record over the union, so the compiler
       * refuses the next role that is added and not handled.
       */
      expect(
        /role\s*===\s*'(household|provider|partner)'\s*\?/.test(src),
        `${file} picks a destination with a ternary on the role. That answers for two `
        + 'roles and guesses the third — which is the bug that locked every partner out.',
      ).toBe(false);
      expect(src, `${file} does not use portalHome`).toMatch(/portalHome\(/);
    });
  }
});
