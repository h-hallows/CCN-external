/**
 * Reading a rendered document, and the rules that hold for every page of this site.
 *
 * WHY THIS IS A MODULE AND NOT A SECOND COPY. `tests/accessibility.test.ts` walks the
 * twelve public routes and asserts all of this against them. It has never walked the
 * other half of the application: the client, provider and partner portals are fifteen
 * screens behind a session, and not one accessibility rule in this repository had ever
 * been applied to any of them. That file opens with an argument about mechanisms that
 * are present, correct, green and never reached — and it was itself reaching only the
 * pages that need a rule least, because they are the ones somebody looks at.
 *
 * The fix is one set of rules asked of both halves, not a second file that drifts. Each
 * function below answers with a list of problems rather than asserting, so each caller
 * keeps its own wording for what it is walking and the finding reads the same either
 * way. An empty list is a pass.
 */

export interface Element {
  tag: string;
  attrs: Record<string, string>;
  /** Index of the `<` that opens it, for working out what encloses it. */
  at: number;
}

/**
 * `<[^>]*>` is safe on rendered html and would not be safe on the JSX it came from —
 * an arrow function in a JSX attribute contains a `>`. React's server renderer escapes
 * `<`, `>`, `&`, `"` and `'` inside attribute values before they reach the output, so a
 * `>` in rendered html always closes a tag.
 */
export function elements(html: string): Element[] {
  const found: Element[] = [];
  for (const m of html.matchAll(/<([a-zA-Z][\w-]*)((?:\s[^>]*)?)\/?>/g)) {
    const attrs: Record<string, string> = {};
    for (const a of m[2]!.matchAll(/([a-zA-Z-]+)(?:="([^"]*)")?/g)) {
      attrs[a[1]!.toLowerCase()] = a[2] ?? '';
    }
    found.push({ tag: m[1]!.toLowerCase(), attrs, at: m.index });
  }
  return found;
}

/** The character ranges spanned by every `<tag …>…</tag>` of one kind. */
export function spansOf(html: string, tag: string): [number, number][] {
  const spans: [number, number][] = [];
  const open = new RegExp(`<${tag}(\\s[^>]*)?>`, 'g');
  for (const m of html.matchAll(open)) {
    const close = html.indexOf(`</${tag}>`, m.index);
    spans.push([m.index, close < 0 ? html.length : close]);
  }
  return spans;
}

export const within = (spans: [number, number][], at: number): boolean =>
  spans.some(([from, to]) => at > from && at < to);

export const CONTROL = new Set(['input', 'select', 'textarea']);
/** Focusable without anybody saying so. */
export const FOCUSABLE = new Set(['a', 'button', 'input', 'select', 'textarea', 'summary']);

/**
 * The controls a person can actually meet.
 *
 * A `type="hidden"` input is in none of those senses a control: it cannot be focused, it
 * renders nothing, it is not in the accessibility tree, and there is no moment at which
 * a reader could be told its name. WCAG's labelling requirement is about user interface
 * components and a hidden input is not one.
 *
 * THE HONEYPOT IS NOT EXEMPT, and must not become so. It is a real text input moved off
 * screen with a negative offset, so a screen reader walks straight into it; its label is
 * the only thing that makes it survivable for the reader it is not aimed at.
 */
export function realControls(html: string): Element[] {
  return elements(html)
    .filter((e) => CONTROL.has(e.tag))
    .filter((e) => e.attrs.type !== 'hidden');
}

/**
 * ONE h1, not "at least one". Two is what a layout and a page each contributing a title
 * produces, and it leaves a screen reader with two answers to "what is this page". None
 * is a document with no title and no outline at all.
 */
export function headingProblems(path: string, html: string): string[] {
  const out: string[] = [];
  const levels = elements(html)
    .filter((e) => /^h[1-6]$/.test(e.tag))
    .map((e) => Number(e.tag[1]));
  const h1s = levels.filter((l) => l === 1).length;
  if (h1s !== 1) {
    out.push(`${path} renders ${h1s} h1 elements; a page has exactly one title`);
  }
  if (levels.length === 0) {
    out.push(`${path} has no headings at all`);
  } else if (levels[0] !== 1) {
    out.push(`${path} opens with an h${levels[0]} rather than its h1`);
  }
  for (let i = 1; i < levels.length; i += 1) {
    if (levels[i]! - levels[i - 1]! > 1) {
      out.push(`${path} jumps from h${levels[i - 1]} to h${levels[i]}`);
    }
  }
  return out;
}

/**
 * A placeholder is not a label: it disappears the moment somebody types, several engines
 * do not announce it as a name, and it is grey-on-white by default — all three of which
 * matter most to the reader this site is for.
 */
export function labelProblems(path: string, html: string): string[] {
  const out: string[] = [];
  const labelSpans = spansOf(html, 'label');
  const labelled = new Set(
    elements(html).filter((e) => e.tag === 'label' && e.attrs.for).map((e) => e.attrs.for!),
  );
  for (const control of realControls(html)) {
    const named = Boolean(control.attrs['aria-label'])
      || Boolean(control.attrs['aria-labelledby'])
      || (control.attrs.id ? labelled.has(control.attrs.id) : false)
      || within(labelSpans, control.at);
    if (!named) {
      out.push(`${path}: <${control.tag} name="${control.attrs.name ?? '?'}"> has no label`);
    }
    if (control.attrs.placeholder !== undefined) {
      out.push(
        `${path}: <${control.tag} name="${control.attrs.name ?? '?'}"> leans on a `
        + 'placeholder, which is gone the moment somebody types',
      );
    }
  }
  return out;
}

/**
 * An aria attribute pointing at an id that is not in the document is announced as
 * nothing by some engines and skipped silently by others. Aria that is wrong is worse
 * than aria that is absent.
 */
export function ariaIdProblems(path: string, html: string): string[] {
  const out: string[] = [];
  const ids = new Set(elements(html).map((e) => e.attrs.id).filter(Boolean));
  for (const element of elements(html)) {
    for (const attribute of ['aria-describedby', 'aria-labelledby', 'aria-controls']) {
      const value = element.attrs[attribute];
      if (!value) continue;
      for (const named of value.split(/\s+/).filter(Boolean)) {
        if (!ids.has(named)) {
          out.push(`${path}: <${element.tag} ${attribute}="${named}"> names no element here`);
        }
      }
    }
  }
  return out;
}

/**
 * The main landmark, and the skip link's target.
 *
 * `tabIndex=-1` is not decoration: WebKit scrolls to a fragment without moving focus
 * unless the target can take it, so without it the skip link appears to work and the
 * next Tab walks straight back into the navigation the reader asked to skip.
 */
export function landmarkProblems(
  path: string, html: string, { requireFooter = true } = {},
): string[] {
  const out: string[] = [];
  const found = elements(html);
  const mains = found.filter((e) => e.tag === 'main');
  if (mains.length !== 1) out.push(`${path} has ${mains.length} main landmarks, not one`);
  const main = mains[0];
  if (main) {
    if (!main.attrs.id) out.push(`${path}: the main landmark has nothing to aim at`);
    if (main.attrs.tabindex !== '-1') {
      out.push(`${path}: the main landmark cannot take focus, so a skip link to it `
        + 'scrolls the page and leaves the next Tab back in the navigation');
    }
    const skip = found.find((e) => e.attrs.class === 'skip-link');
    if (skip && skip.attrs.href !== `#${main.attrs.id}`) {
      out.push(`${path}: the skip link aims at ${skip.attrs.href}, not the main landmark`);
    }
  }
  /*
   * A `<footer>` that descends from `<main>` is NOT a contentinfo landmark — the mapping
   * only applies to a footer scoped to the document. Wrapping a whole page in `Main`
   * therefore takes the footer out of the landmark list while appearing to add one.
   */
  const mainSpan = spansOf(html, 'main');
  for (const footer of found.filter((e) => e.tag === 'footer')) {
    if (within(mainSpan, footer.at)) out.push(`${path}: the footer is inside the main`);
  }
  if (requireFooter && !found.some((e) => e.tag === 'footer')) {
    out.push(`${path} has no footer`);
  }
  return out;
}

/** A link read out of its surroundings still has to say where it goes. */
export function linkProblems(path: string, html: string): string[] {
  const out: string[] = [];
  const USELESS = ['click here', 'read more', 'here', 'more', 'link'];
  for (const [from, to] of spansOf(html, 'a')) {
    const inner = html.slice(html.indexOf('>', from) + 1, to);
    const words = inner.replace(/<[^>]*>/g, ' ').replace(/&[a-z]+;/g, ' ').trim();
    const anchor = elements(html).find((e) => e.at === from)!;
    const name = anchor.attrs['aria-label'] ?? words;
    if (name.length === 0) {
      out.push(`${path}: a link with href="${anchor.attrs.href}" has no text`);
    } else if (USELESS.includes(name.toLowerCase())) {
      out.push(`${path}: a link reads "${name}", which says nothing out of context`);
    }
  }
  return out;
}

/**
 * `aria-hidden` takes a subtree out of the accessibility tree and leaves it in the tab
 * order, so anything focusable inside one is a stop that announces nothing.
 */
export function hiddenFocusableProblems(path: string, html: string): string[] {
  const out: string[] = [];
  const hidden = elements(html)
    .filter((e) => e.attrs['aria-hidden'] === 'true' || e.attrs['aria-hidden'] === '')
    .map((e): [number, number] => {
      const close = html.indexOf(`</${e.tag}>`, e.at);
      return [e.at, close < 0 ? html.length : close];
    });
  if (hidden.length === 0) return out;
  for (const element of elements(html)) {
    if (!FOCUSABLE.has(element.tag) && element.attrs.tabindex === undefined) continue;
    if (element.attrs.tabindex === '-1') continue;
    if (element.tag === 'a' && !element.attrs.href) continue;
    if (within(hidden, element.at)) {
      out.push(`${path}: a <${element.tag}> inside an aria-hidden subtree can be tabbed to`);
    }
  }
  return out;
}
