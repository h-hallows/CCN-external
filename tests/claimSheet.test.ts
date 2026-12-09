/**
 * T59 — the one-page sheet, and the fact that nobody wrote it.
 *
 * THE DOCUMENT IS THE RISK. A page can be corrected; a PDF in a care manager's folder
 * cannot, and there is no gate between it and a family. So the assertions here are about
 * provenance before they are about typography: every sentence on the sheet is a
 * registered claim, verbatim, and anything that is not a registered claim is a heading
 * or a statement about the sheet itself.
 *
 * The bytes are read back rather than trusted. `lib/pdf.ts` writes an uncompressed
 * content stream on purpose — the sentences are legible in the file, so a test can
 * compare the document against the register instead of against a snapshot of itself.
 */
import { describe, expect, it, vi } from 'vitest';
import { CLAIMS, claim } from '@h-hallows/core/claims';
import {
  SHEET_SECTIONS, SHEET_SURFACE, assembleSheet, claimSheetPdf,
} from '@/lib/claimSheet';
import { pdfDocument } from '@/lib/pdf';

const TODAY = new Date('2026-12-08T20:00:00Z');

/**
 * The file as BYTES, and `TextDecoder('latin1')` is not that.
 *
 * "latin1" is a label for windows-1252 in the Encoding standard, so a `TextDecoder`
 * turns the byte 0x92 back into U+2019 — a curly apostrophe — and a test looking for
 * what the writer actually put in the file finds a character that is not there.
 * `Buffer`'s latin1 is the true byte-for-codepoint mapping, which is what reading a
 * hand-written PDF needs.
 */
const decode = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');
const text = () => decode(claimSheetPdf(TODAY).bytes);

/**
 * Every run of text the document draws, reassembled into one string.
 *
 * The writer wraps, so a sentence is several `Tj` operators and never appears whole in
 * the file. Joining the runs back together with the spaces the wrap removed is what lets
 * a test compare the DOCUMENT against the REGISTER rather than against a snapshot of
 * itself — which would pass just as happily over a paraphrase.
 */
function drawn(file: string): string {
  return [...file.matchAll(/\((.*?)\) Tj/g)]
    .map((m) => m[1]!.replace(/\\([\\()])/g, '$1'))
    .join(' ');
}

/** WinAnsi, the way the writer encodes it, so a comparison is like for like. */
function asWritten(s: string): string {
  return s
    .replace(/[‘’]/g, (c) => String.fromCharCode(c === '‘' ? 0x91 : 0x92))
    .replace(/[“”]/g, (c) => String.fromCharCode(c === '“' ? 0x93 : 0x94))
    .replace(/—/g, String.fromCharCode(0x97))
    .replace(/–/g, String.fromCharCode(0x96));
}

describe('the sheet is the register, rendered', () => {
  it('carries every claim it renders, word for word', () => {
    const file = text();
    const sheet = assembleSheet(TODAY);
    expect(sheet.rendered.length, 'the sheet renders nothing').toBeGreaterThan(3);

    const page = drawn(file);
    for (const id of sheet.rendered) {
      const registered = claim(id)!;
      expect(page, `${id} is not on the sheet in the register's own words`)
        .toContain(asWritten(registered.text));
    }
  });

  it('says nothing a claim does not carry, except two paragraphs about itself', () => {
    /*
     * The other direction, and the one that catches copy being WRITTEN into the sheet.
     * Every paragraph is either a registered claim verbatim or one of the sentences
     * below, which are about the document rather than about the service — what it is
     * assembled from, and that it is not a statutory notice.
     *
     * The first version of this test compared a bag of words against itself and could
     * not fail. A paragraph added to the sheet now fails here until somebody decides
     * which of the two it is.
     */
    const ABOUT_THE_SHEET = [
      'What we are, what we do, and who the nurse or caregiver works for.',
      'This sheet is not a legal notice.',
    ];
    const registered = new Set(CLAIMS.map((c) => c.text));
    const prose = assembleSheet(TODAY).blocks
      .filter((b) => b.kind === 'body' || b.kind === 'note')
      .map((b) => (b as { text: string }).text);

    expect(prose.length).toBeGreaterThan(5);
    for (const paragraph of prose) {
      if (registered.has(paragraph)) continue;
      const own = ABOUT_THE_SHEET.some((start) => paragraph.startsWith(start))
        // The signature line: the registry's name, its contact, and the date.
        || /^Test Registry LLC|Generated \d/.test(paragraph);
      expect(own, `"${paragraph.slice(0, 60)}…" is on the sheet and is not a claim`).toBe(true);
    }
  });

  it('omits a withheld claim entirely rather than printing a heading over a blank', () => {
    const sheet = assembleSheet(TODAY);
    const withheld = SHEET_SECTIONS.filter((s) => claim(s.claimId)?.withheldUntil);
    expect(withheld.length, 'no section is withheld, so this asserts nothing').toBeGreaterThan(0);

    const file = text();
    for (const section of withheld) {
      expect(sheet.rendered).not.toContain(section.claimId);
      expect(sheet.omitted.map((o) => o.id)).toContain(section.claimId);
      // And the heading goes with it. A heading with nothing under it reads as an
      // omission by mistake, which is worse than the section not being there.
      const headingWords = section.heading.split(/\s+/).filter((w) => w.length > 6);
      const printedAll = headingWords.every((w) => file.includes(w));
      expect(printedAll, `${section.claimId} is withheld and its heading printed`).toBe(false);
    }
  });

  it('refuses an id no claim is registered under', () => {
    expect(() => assembleSheet(TODAY, [
      { heading: 'Something', claimId: 'service.does-not-exist' },
    ])).toThrow(/no claim is registered/);
  });

  it('refuses a claim the register has not placed on this surface', () => {
    /*
     * The gate that caught its own author. `consent.marketing-is-free` is a real,
     * published claim registered for /for-providers — exactly the kind of true sentence
     * somebody would reach for when assembling a handout, and exactly the decision the
     * register exists to make rather than the sheet.
     */
    const elsewhere = CLAIMS.find((c) => !c.withheldUntil
      && !c.surfaces.includes('*') && !c.surfaces.includes(SHEET_SURFACE));
    expect(elsewhere, 'every claim is permitted here, so this asserts nothing').toBeTruthy();
    expect(() => assembleSheet(TODAY, [
      { heading: 'Something', claimId: elsewhere!.id },
    ])).toThrow(new RegExp(`not registered for ${SHEET_SURFACE}`));
  });

  it('dates itself, in words rather than numbers', () => {
    // 08/12/2026 is two different days depending on which side of the Atlantic the
    // family is from, and this is read in a city with both in the waiting room.
    expect(text()).toContain('8 December 2026');
  });
});

describe('the document a reader actually gets', () => {
  it('is one page', () => {
    expect(claimSheetPdf(TODAY).pages).toBe(1);
  });

  it('is a PDF a reader will open', () => {
    const file = text();
    expect(file.startsWith('%PDF-1.4')).toBe(true);
    expect(file.trimEnd().endsWith('%%EOF')).toBe(true);

    /*
     * THE ONE THING A HAND-WRITTEN PDF GETS WRONG. `startxref` is a byte offset into
     * the file, and every reader uses it to find the table; a file whose offsets are a
     * few bytes out is repaired silently by some readers and refused by others, which
     * is the worst failure mode available — it works on the machine it was written on.
     */
    const startxref = Number(/startxref\n(\d+)/.exec(file)![1]);
    expect(file.slice(startxref, startxref + 4)).toBe('xref');

    // And each object's offset points at that object's own header.
    const rows = [...file.slice(startxref).matchAll(/^(\d{10}) 00000 n $/gm)];
    expect(rows.length).toBeGreaterThan(4);
    rows.forEach((row, i) => {
      const at = Number(row[1]);
      expect(file.slice(at, at + 10), `object ${i + 1} offset`).toMatch(/^\d+ 0 obj/);
    });
  });

  it('declares the length of every stream it writes', () => {
    const file = text();
    const streams = [...file.matchAll(/\/Length (\d+) >>\nstream\n([\s\S]*?)endstream/g)];
    expect(streams.length).toBeGreaterThan(0);
    for (const [, declared, body] of streams) {
      expect(body!.length, 'a stream disagrees with its own /Length').toBe(Number(declared));
    }
  });

  it('wraps inside the measure rather than running off the page', () => {
    // 500pt is the text measure: 612 wide less two 56pt margins.
    for (const line of claimSheetPdf(TODAY).lines) {
      expect(line.width, `"${line.text}" overruns the page`).toBeLessThanOrEqual(500);
    }
  });

  it('escapes the three characters a PDF string cannot carry raw', () => {
    const doc = pdfDocument(
      [{ kind: 'body', text: 'A (parenthesis), a backslash \\ and a close ) in one line.' }],
      'escaping',
    );
    const file = decode(doc.bytes);
    expect(file).toContain('\\(parenthesis\\)');
    expect(file).toContain('\\\\');
  });

  it('keeps the typography the register wrote, rather than dropping it', () => {
    /*
     * "nurses’ registry" carries a typographic apostrophe, which is 0x92 in WinAnsi and
     * nothing at all in Latin-1. The failure this guards is silent: a dropped character
     * leaves a sentence that still reads correctly and is no longer the registered one.
     */
    const doc = pdfDocument([{ kind: 'body', text: 'A nurses’ registry — and nothing else.' }], 't');
    const file = decode(doc.bytes);
    expect(file).toContain(`nurses${String.fromCharCode(0x92)} registry`);
    expect(file).toContain(String.fromCharCode(0x97));
    expect(file).toContain('/WinAnsiEncoding');
  });

  it('paginates rather than running text off the bottom of the sheet', () => {
    // Not a feature of the handout — a guard on the layout. Text that overflowed
    // silently would be a claim the register rendered and nobody read.
    const long = Array.from({ length: 40 }, (_, i) => ({
      kind: 'body' as const, text: `Paragraph ${i} ` + 'of some length to fill the page. '.repeat(6),
    }));
    expect(pdfDocument(long, 'long').pages).toBeGreaterThan(1);
  });
});

describe('the sheet is an advertisement, so it is gated like one', () => {
  it('carries the registry name and a contact line', () => {
    const file = text();
    expect(file).toContain('Generated');
    // § 1812.533(b)(2): the name in every advertisement, and a contact beside it. The
    // suite sets both, so this is the configured state rather than the stand-in.
    const page = drawn(file);
    expect(page).toContain('Test Registry LLC');
    expect(page).toContain('(310) 555-0000');
  });

  /**
   * Run `sheetBlockers()` under a chosen environment, restoring whatever was there.
   *
   * The suite sets a filed name and a telephone number globally, which is the configured
   * state — so every assertion about the UNconfigured state has to unset them, and
   * leaking that to the next test would turn the file green for the wrong reason.
   */
  async function blockersWith(env: Record<string, string | undefined>): Promise<string[]> {
    const keys = ['NEXT_PUBLIC_LEGAL_NAME', 'NEXT_PUBLIC_PHONE', 'NEXT_PUBLIC_STREET',
      'NEXT_PUBLIC_NAME_IS_FILED'];
    const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    try {
      for (const k of keys) delete process.env[k];
      for (const [k, v] of Object.entries(env)) {
        if (v !== undefined) process.env[k] = v;
      }
      vi.resetModules();
      const { sheetBlockers } = await import('@/lib/claimSheet');
      return sheetBlockers();
    } finally {
      for (const k of keys) {
        if (saved[k] === undefined) delete process.env[k];
        else process.env[k] = saved[k]!;
      }
      vi.resetModules();
    }
  }

  describe('the handout is a document, so it does not wait for launch to need a name', () => {
    /*
     * `sheetBlockers()` WAS `brandBlockers()` VERBATIM, and that is the bug.
     *
     * `brandBlockers()` returns `[]` before launch, and its reasoning is explicit about
     * what it is reasoning about: "a deployment nobody has been pointed at, which tells
     * every crawler to stay away and says on every page that its name is a stand-in, is
     * not advertising — it is somebody looking at their own software."
     *
     * Every clause of that is true of a page and false of this PDF. It is served
     * `content-disposition: attachment`; `claimSheet.ts` itself argues that a care
     * manager handing it to a family makes it an advertisement; and `StatutoryFooter`
     * prints a pre-launch marker on every page while the document printed none. On the
     * live deployment — `blockers: []`, `contact: false`, `nameIsFiled: false` — the
     * route generated a sheet whose § 1812.533(b)(2) line read "CCN — Telephone
     * pending."
     */
    it('refuses while the name is a stand-in, launched or not', async () => {
      const blockers = await blockersWith({});
      expect(blockers.length, 'the sheet generates under a placeholder name')
        .toBeGreaterThan(0);
      expect(blockers.join(' ')).toMatch(/stand-in|NEXT_PUBLIC_LEGAL_NAME/);
    });

    it('refuses while there is no way to reach anybody', async () => {
      const blockers = await blockersWith({ NEXT_PUBLIC_LEGAL_NAME: 'Test Registry LLC' });
      expect(blockers.length, 'a family would be handed a sheet with no contact on it')
        .toBeGreaterThan(0);
      expect(blockers.join(' ')).toMatch(/NEXT_PUBLIC_PHONE|NEXT_PUBLIC_STREET/);
    });

    it('refuses with a name and a contact configured but the name not filed', async () => {
      /*
       * THE EXACT LIVE STATE, and the one the old code generated under. `nameIsFiled()`
       * is the separate switch, so with it unset the site renders the STAND-IN name
       * whatever `NEXT_PUBLIC_LEGAL_NAME` holds — and the handout would print the
       * stand-in on the § 1812.533(b)(2) line.
       *
       * `brandBlockers()` returns `[]` here by design, and correctly so for a page
       * nobody has been pointed at. This is where the document has to part company with
       * it, and this assertion is the only one in the file that fails under the old
       * `sheetBlockers = brandBlockers`.
       */
      const blockers = await blockersWith({
        NEXT_PUBLIC_LEGAL_NAME: 'Test Registry LLC',
        NEXT_PUBLIC_PHONE: '(310) 555-0000',
      });
      expect(blockers.length, 'the handout generates under the stand-in name')
        .toBeGreaterThan(0);
      expect(blockers.join(' ')).toMatch(/stand-in/);
    });

    it('generates once the name is filed and a contact exists', async () => {
      // The positive control. Without it every assertion above is satisfied by a
      // function that always refuses, which is a different defect with the same results.
      expect(await blockersWith({
        NEXT_PUBLIC_NAME_IS_FILED: '1',
        NEXT_PUBLIC_LEGAL_NAME: 'Test Registry LLC',
        NEXT_PUBLIC_PHONE: '(310) 555-0000',
      })).toEqual([]);
    });

    it('a street address is enough, because § 1812.533(b)(2) asks for either', async () => {
      expect(await blockersWith({
        NEXT_PUBLIC_NAME_IS_FILED: '1',
        NEXT_PUBLIC_LEGAL_NAME: 'Test Registry LLC',
        NEXT_PUBLIC_STREET: '1 Example Ave, Los Angeles CA 90067',
      })).toEqual([]);
    });
  });

  it('refuses to generate when a filed name is claimed and not supplied', async () => {
    const name = process.env.NEXT_PUBLIC_LEGAL_NAME;
    const phone = process.env.NEXT_PUBLIC_PHONE;
    const filed = process.env.NEXT_PUBLIC_NAME_IS_FILED;
    delete process.env.NEXT_PUBLIC_LEGAL_NAME;
    delete process.env.NEXT_PUBLIC_PHONE;
    process.env.NEXT_PUBLIC_NAME_IS_FILED = '1';
    vi.resetModules();
    try {
      const { sheetBlockers } = await import('@/lib/claimSheet');
      expect(sheetBlockers().length, 'the sheet would publish under a stand-in name')
        .toBeGreaterThan(0);
    } finally {
      if (name === undefined) delete process.env.NEXT_PUBLIC_LEGAL_NAME;
      else process.env.NEXT_PUBLIC_LEGAL_NAME = name;
      if (phone === undefined) delete process.env.NEXT_PUBLIC_PHONE;
      else process.env.NEXT_PUBLIC_PHONE = phone;
      if (filed === undefined) delete process.env.NEXT_PUBLIC_NAME_IS_FILED;
      else process.env.NEXT_PUBLIC_NAME_IS_FILED = filed;
      vi.resetModules();
    }
  });

  it('says on its face that it is not a statutory notice', () => {
    /*
     * The failure worth guarding. A document handed to a family by a professional, in a
     * folder with the registry's name on it, is a document a family could reasonably
     * take for the disclosure they were owed — and it is not one. § 1812.5095(f) and
     * § 1812.533(b)(4) are delivered by the registry, recorded with the version of the
     * text delivered, and nothing a third party carries discharges either.
     */
    const file = text();
    expect(file).toContain('not a legal notice');
    expect(file).toMatch(/written statement/);
  });
});
