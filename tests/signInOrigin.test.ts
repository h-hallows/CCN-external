/**
 * No sign-in link is ever built from the address the browser asked for.
 *
 * THE DEFECT. `app/login/page.tsx` built the link from the `Host` header:
 *
 *   const host = h.get('host') ?? 'localhost:3003';
 *   const proto = h.get('x-forwarded-proto') ?? 'http';
 *   const result = await requestMagicLink(email, `${proto}://${host}`);
 *
 * `Host` is supplied by whoever makes the request. So one POST to that form carrying
 * `Host: attacker.example` and a household's address made this platform mint a
 * REAL single-use invite, write it to `portal_invites`, and email the family a link to
 * the attacker's server. The family sees a link that works; following it hands over a
 * session as them, with their case, their provider's details and the door code on the
 * other side of it. It needs no XSS, no interception and no guessing — one header.
 *
 * WHY THE RULE IS A SWEEP AND NOT A TEST OF THAT ONE PAGE. The fix is that
 * `signInOrigin` takes no request argument, so there is no parameter to get wrong. What
 * can still go wrong is the next page that needs an absolute URL in an email and reaches
 * for the header because it is right there. So the assertion is over every source file:
 * nothing in this application reads the request's host, at all. A rule that names one
 * page is a rule the second page is exempt from.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const APP = join(import.meta.dirname, '..');

function sources(dir: string, out: string[] = []): string[] {
  let entries: string[];
  try { entries = readdirSync(dir); } catch { return out; }
  for (const entry of entries) {
    if (entry === 'node_modules' || entry === '.next' || entry.startsWith('.')) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) sources(path, out);
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(path);
  }
  return out;
}

/**
 * Comments stripped before the rule runs, because the login page quotes the defective
 * two lines in the note explaining why they are gone. A rule that cannot tell an example
 * from the thing it is about gets satisfied by deleting the explanation.
 */
function code(path: string): string {
  return readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*(\/\/|\*).*$/gm, '');
}

const FILES = sources(join(APP, 'app'))
  .concat(sources(join(APP, 'lib')))
  .concat(sources(join(APP, 'components')));

/** Any way of asking the request what host it used. */
const HOST_READS = [
  /\bget\(\s*['"`]host['"`]\s*\)/i,
  /\bget\(\s*['"`]x-forwarded-host['"`]\s*\)/i,
  /\bget\(\s*['"`]:authority['"`]\s*\)/i,
  /\bheaders\(\)\s*\.\s*host\b/i,
];

describe('the origin of a sign-in link', () => {
  it('has files to check, so a silent empty sweep cannot pass', () => {
    expect(FILES.length).toBeGreaterThan(40);
  });

  it('is read from the request by nothing in this platform', () => {
    const offenders: string[] = [];
    for (const path of FILES) {
      const text = code(path);
      for (const rule of HOST_READS) {
        const m = rule.exec(text);
        if (m) offenders.push(`${path.replace(APP, '')}: ${m[0]}`);
      }
    }
    expect(
      offenders,
      'a request-supplied host decides an address this application sends somebody to:\n'
      + `${offenders.join('\n')}`,
    ).toEqual([]);
  });

  it('is resolved by the login page through core, naming this application', () => {
    const login = code(join(APP, 'app/login/page.tsx'));
    expect(login).toMatch(/signInOrigin\(process\.env, 'portal'\)/);
    // And the result is what the link is built from, rather than being computed and
    // then ignored — which is the shape a half-applied fix takes.
    expect(login).toMatch(/\$\{origin\}\/invite\/\$\{token\}/);
  });

  it('resolves the origin before anything is written', () => {
    /*
     * A refusal that has already minted an invite has spent one of a family's
     * fifteen-minute windows on nothing, and left a `portal_invites` row for a link
     * nobody was sent. So the resolution sits above the INSERT, with the mail check.
     */
    const login = code(join(APP, 'app/login/page.tsx'));
    expect(login.indexOf('signInOrigin(process.env')).toBeGreaterThan(-1);
    expect(login.indexOf('signInOrigin(process.env'))
      .toBeLessThan(login.indexOf('INSERT INTO portal_invites'));
  });

  it('refuses rather than falling back, and the page says so', () => {
    /*
     * `signInOrigin` throws on a deployment with nothing set. The page must turn that
     * into a refusal, not into a link to localhost: a token issued for an address nobody
     * can reach is an entry in the record for a sign-in that could not have happened.
     */
    const login = code(join(APP, 'app/login/page.tsx'));
    expect(login).toMatch(/catch\s*\{\s*redirect\('\/login\?error=origin'\)/);
    const rendered = readFileSync(join(APP, 'app/login/page.tsx'), 'utf8');
    expect(rendered).toMatch(/no link has been sent/i);
  });

  it('names no variable to a family, which the console does name to its operator', () => {
    /*
     * The two pages diverge here on purpose. The console's login page is read by the
     * operator, so it names `CONSOLE_URL`. This one is read by households and providers,
     * to whom a variable name is useless — and a configuration fact a passer-by can make
     * a public site announce is the leak the console's mail banner was fixed for. The
     * deployment step lives in README.md instead.
     */
    const rendered = readFileSync(join(APP, 'app/login/page.tsx'), 'utf8');
    const banner = rendered.slice(rendered.indexOf("params.error === 'origin'"));
    expect(banner.slice(0, 600)).not.toMatch(/PORTAL_URL|NEXT_PUBLIC_SITE_URL/);
    expect(banner).toMatch(/call us/i);
  });
});
