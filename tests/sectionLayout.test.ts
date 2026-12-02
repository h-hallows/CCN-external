/**
 * THE PAGE GRID, AND THE ONE CLASS EVERYTHING ABOUT IT HANGS ON.
 *
 * Two measurements, both taken at 1440px, both on pages that had shipped and been
 * reviewed twice:
 *
 *   - 144px between every two sections, unchanged from a 1440px desktop to a 375px
 *     phone. `Section` set `paddingBlock: '2.5rem'` inline and `Stack gap="lg"` added
 *     4rem between the same two edges; neither knew about the other, and an inline style
 *     cannot express a responsive decision or be measured by anything.
 *   - 46% of every text page blank on the right, under headings twice the width of the
 *     text they head: the wrap is 1152px, `--measure` is 66ch and a paragraph is 622px.
 *
 * Both now live on `.section` in app/globals.css, which makes the class the load-bearing
 * part: if `Section` ever stops emitting it, the padding and the two-column layout both
 * disappear and every page still renders perfectly well, just worse. That is the failure
 * this file exists for, and it is the one a screenshot does not catch because nothing
 * is broken — it is only back to how it was.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Section } from '@/components/layout';
import { ROOT } from './importGraph';

/* The components' JSX compiles to `React.createElement` here and nothing in the
 * application imports React, because Next provides it. Same single line, same reason, as
 * tests/accessibility.test.ts, which says it at length. */
(globalThis as unknown as { React: typeof React }).React = React;

/*
 * THE STYLESHEET WITH ITS COMMENTS REMOVED, and this is the fifth time a scan in this
 * repository has read a comment as code. The paragraph in app/globals.css explaining
 * why a `[data-surface='portal'] .section` opt-out was deleted contains that selector
 * and the words `.section:has(> h2)` — so the first version of the rules below found
 * the explanation, decided the opt-out was back, and separately reported the media
 * query missing because the nearest `@media` above the comment is the reduced-motion
 * block.
 *
 * The pattern is always the same: the comment that explains a rule is written in the
 * vocabulary the rule forbids, and it is the passage most worth keeping. Strip first.
 */
const css = readFileSync(join(ROOT, 'app/globals.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, ' ');

/** The body of the two-column rule, or null. */
function twoColumn(): string | null {
  const at = css.indexOf(".section:has(> h2)");
  if (at < 0) return null;
  const open = css.indexOf('{', at);
  return css.slice(at, css.indexOf('}', open) + 1);
}

describe('a section is marked as one, or nothing in the stylesheet reaches it', () => {
  it('renders the class rather than an inline padding', () => {
    const html = renderToStaticMarkup(
      React.createElement(Section, { title: 'What we check', children: 'body' }),
    );
    expect(html, 'Section no longer renders class="section", so every rule below is '
      + 'present, correct and never reached — the pages still render, with the spacing '
      + 'and the layout silently gone')
      .toContain('class="section"');
    expect(html, 'the padding is back inline, where it cannot respond to the viewport '
      + 'and nothing can measure it').not.toMatch(/padding-block|paddingBlock/);
  });

  it('the stylesheet gives that class its rhythm, and it responds to the viewport', () => {
    const rule = /\.section\s*\{([^}]*)\}/.exec(css);
    expect(rule, 'app/globals.css declares no .section').toBeTruthy();
    expect(rule![1], '.section carries no block padding').toMatch(/padding-block:/);
    expect(
      rule![1],
      'the rhythm is a fixed length again: 144px between two sections is a third of a '
      + 'block of content on a desktop and most of a screen on a phone',
    ).toMatch(/clamp\(/);
  });
});

describe('a prose section uses the width it has, above the width where that helps', () => {
  const rule = twoColumn();

  it('exists at all', () => {
    expect(rule, 'no two-column rule in app/globals.css, so a 622px column of text sits '
      + 'in a 1152px page with 46% of it blank').toBeTruthy();
    expect(rule!).toMatch(/display:\s*grid/);
  });

  it('is off below the width where two columns fit', () => {
    const at = css.indexOf('.section:has(> h2)');
    const query = css.lastIndexOf('@media', at);
    expect(query, 'the two-column rule is not inside a media query at all').toBeGreaterThan(0);
    const header = css.slice(query, css.indexOf('{', query));
    expect(
      header,
      'the rule has no minimum width, so a 15rem heading rail and a column of text are '
      + 'asked to share a phone',
    ).toMatch(/min-width:/);
  });

  it('leaves the page title across the top', () => {
    // `:has(> h2)`, not `:has(h2)` and not every section: a section whose own heading is
    // an h1 is the page's title and belongs full width. Rendering one is how we know the
    // selector cannot match it.
    const hero = renderToStaticMarkup(
      React.createElement(Section, { title: 'What we check', as: 'h1', children: 'body' }),
    );
    expect(hero).toContain('<h1>');
    expect(hero).not.toContain('<h2>');
    expect(css).toContain('.section:has(> h2)');
  });

  it('leaves the card grids and the place names alone', () => {
    for (const held of ['.grid', '.chips']) {
      expect(
        css.slice(css.indexOf('.section:has(> h2)'), css.indexOf('.section:has(> h2)') + 200),
        `a section holding ${held} is squeezed into a right-hand column, which costs a `
        + 'column of cards to move a heading nobody needed moved',
      ).toContain(`:not(:has(${held}))`);
    }
  });

  it('carries no opt-out that the cascade would throw away', () => {
    /*
     * There was one, for the portals, and it never applied: `[data-surface='portal']
     * .section` is two classes against the three-classes-and-a-type of the rule above
     * it, so it lost every cascade it was in and the console had the two-column layout
     * from the day the opt-out was written. Nobody could see that, because no rule and
     * no pair of eyes had ever reached a signed-in screen — which is the gap
     * tests/portalAccessibility.test.ts now closes.
     *
     * A CSS declaration that reads as a guarantee and is silently outranked is this
     * repository's own failure mode in a stylesheet. The exclusions that remain are
     * all written into the one selector, where the cascade cannot drop them.
     */
    expect(
      css,
      "a surface-level opt-out is back. It will lose to .section:has(> h2), which is "
      + 'more specific; put the exclusion in that selector instead.',
    ).not.toMatch(/\[data-surface='portal'\] \.section/);
  });
});
