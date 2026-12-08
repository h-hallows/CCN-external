/**
 * A PDF, written out by hand, because the alternative was worse — T59.
 *
 * WHY NOT A LIBRARY. This application has five runtime dependencies: core, drizzle,
 * next, react and zod. T59 asks for a one-page handout a care manager can give a
 * family, and the two usual answers are a renderer (`puppeteer`, a headless Chrome in
 * the deployment, tens of megabytes, a second browser's worth of attack surface for one
 * sheet of paper) or a document library (`pdfkit` and its font machinery). Both are
 * large additions to a repository whose dependency list is short on purpose and which
 * handles health-adjacent information about private individuals.
 *
 * What is actually needed is text in one font on one page. A PDF is a text format with
 * a byte-offset table at the end of it; the whole of this file is that table and a
 * content stream. It is about two hundred lines, it is deterministic, and
 * `tests/pdf.test.ts` reads the bytes back.
 *
 * WHAT IT DELIBERATELY DOES NOT DO: no images, no colour, no compression, no embedded
 * fonts, no outlines, no metadata beyond a title. Helvetica is one of the fourteen
 * standard faces every reader has had since 1993, so nothing has to be embedded.
 * Uncompressed is a feature here rather than laziness: the claim sentences are readable
 * in the bytes, so a test can assert that the document says what the register says, and
 * `strings` on the file is a complete audit of what was published.
 *
 * BYTES, NOT CHARACTERS. The xref table holds byte offsets, and every string in this
 * file is built as latin1 — one char, one byte — so the offsets are character counts.
 * Build any part of it as UTF-8 and a '§' becomes two bytes, every offset after it is
 * wrong, and the file opens in some readers and not others. That is the one bug in a
 * hand-written PDF worth warning about.
 */

/** US Letter, in points, which is what a Los Angeles office prints on. */
const PAGE = { width: 612, height: 792 };
const MARGIN = { top: 64, bottom: 56, left: 56, right: 56 };
const MEASURE = PAGE.width - MARGIN.left - MARGIN.right;

export type Block =
  | { kind: 'title'; text: string }
  | { kind: 'heading'; text: string }
  | { kind: 'body'; text: string }
  | { kind: 'note'; text: string }
  | { kind: 'rule' };

interface Placed {
  text: string;
  bold: boolean;
  size: number;
  x: number;
  y: number;
  rule?: boolean;
}

const STYLE = {
  title: { size: 19, bold: true, leading: 1.25, before: 0, after: 10 },
  heading: { size: 11, bold: true, leading: 1.3, before: 14, after: 3 },
  body: { size: 10.5, bold: false, leading: 1.42, before: 0, after: 7 },
  note: { size: 8.5, bold: false, leading: 1.4, before: 10, after: 4 },
} as const;

/**
 * Helvetica and Helvetica-Bold advance widths, in 1/1000 em, for ASCII 32–126.
 *
 * The standard metrics, which is what a reader applies to a non-embedded standard face —
 * so these are the real widths rather than an estimate, and wrapping agrees with what
 * the reader draws. Where a character is not in the table (a typographic quote, a
 * section sign) the fallback is the width of a digit, and the cost of that being wrong
 * is a line that wraps one word early. It is never a wrong sentence, which is the only
 * thing that would matter.
 */
const HELVETICA = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
  278, 278, 584, 584, 584, 556, 1015,
  667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667,
  778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
  278, 278, 278, 469, 556, 333,
  556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556,
  556, 333, 500, 278, 556, 500, 722, 500, 500, 500,
  334, 260, 334, 584,
];

const HELVETICA_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
  333, 333, 584, 584, 584, 611, 975,
  722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667,
  778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
  333, 278, 333, 584, 556, 333,
  556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611,
  611, 389, 556, 333, 611, 556, 778, 556, 556, 500,
  389, 280, 389, 584,
];

/**
 * Unicode to WinAnsiEncoding, for the characters this platform's copy actually uses.
 *
 * The register's sentences are typeset English — curly apostrophes in "nurses’
 * registry", em dashes, a section sign in every statutory citation. WinAnsi puts the
 * typographic punctuation in 0x80–0x9F, where Latin-1 has control codes, so those few
 * need mapping; everything from 0xA0 up, '§' included, is Latin-1 and passes through.
 *
 * Anything with no mapping becomes '?' rather than being dropped. A dropped character is
 * a sentence that reads correctly and is not the registered one.
 */
const WIN_ANSI: Record<string, number> = {
  '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94,
  '–': 0x96, '—': 0x97, '…': 0x85, '•': 0x95,
  '‹': 0x8b, '›': 0x9b, 'Š': 0x8a, 'ƒ': 0x83,
};

function toWinAnsi(text: string): string {
  let out = '';
  for (const ch of text) {
    const mapped = WIN_ANSI[ch];
    if (mapped !== undefined) { out += String.fromCharCode(mapped); continue; }
    const code = ch.codePointAt(0)!;
    out += code <= 0xff ? ch : '?';
  }
  return out;
}

function widthOf(text: string, size: number, bold: boolean): number {
  const table = bold ? HELVETICA_BOLD : HELVETICA;
  let units = 0;
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    units += code >= 32 && code <= 126 ? table[code - 32]! : 556;
  }
  return (units * size) / 1000;
}

/** Greedy wrap, which is what a paragraph of prose wants. */
function wrap(text: string, size: number, bold: boolean): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && widthOf(candidate, size, bold) > MEASURE) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines.length > 0 ? lines : [''];
}

/** `(` `)` and `\` are the three characters a PDF string literal cannot carry raw. */
function escape(text: string): string {
  return text.replace(/([\\()])/g, '\\$1');
}

export interface PdfDocument {
  /*
   * `Uint8Array<ArrayBuffer>` and not a bare `Uint8Array`, which TypeScript now widens
   * to `ArrayBufferLike` — and a view that might be over a SharedArrayBuffer is not a
   * `BodyInit`, so the route that returns this would not compile.
   */
  bytes: Uint8Array<ArrayBuffer>;
  /** Asserted to be 1 by `tests/claimSheet.test.ts`. A handout is one page or it is a letter. */
  pages: number;
  /** Every line as it was laid out, so a test can measure the wrap it cannot see. */
  lines: { text: string; width: number; size: number; bold: boolean }[];
}

export function pdfDocument(blocks: readonly Block[], title: string): PdfDocument {
  const placed: Placed[][] = [[]];
  let page = 0;
  let y = PAGE.height - MARGIN.top;

  const newPage = () => { placed.push([]); page += 1; y = PAGE.height - MARGIN.top; };

  for (const block of blocks) {
    if (block.kind === 'rule') {
      y -= 8;
      if (y < MARGIN.bottom) newPage();
      placed[page]!.push({ text: '', bold: false, size: 0, x: MARGIN.left, y, rule: true });
      y -= 8;
      continue;
    }
    const style = STYLE[block.kind];
    y -= style.before;
    for (const line of wrap(toWinAnsi(block.text), style.size, style.bold)) {
      y -= style.size * style.leading;
      if (y < MARGIN.bottom) newPage();
      placed[page]!.push({
        text: line, bold: style.bold, size: style.size, x: MARGIN.left, y,
      });
    }
    y -= style.after;
  }

  const content = placed.map((lines) => lines.map((l) => (l.rule
    ? `0.75 w 0.6 G ${l.x} ${l.y.toFixed(2)} m ${PAGE.width - MARGIN.right} ${l.y.toFixed(2)} l S\n`
    : `BT /${l.bold ? 'F2' : 'F1'} ${l.size} Tf ${l.x} ${l.y.toFixed(2)} Td `
      + `(${escape(l.text)}) Tj ET\n`)).join(''));

  return {
    bytes: assemble(content, title),
    pages: content.length,
    lines: placed.flat().filter((l) => !l.rule).map((l) => ({
      text: l.text, width: widthOf(l.text, l.size, l.bold), size: l.size, bold: l.bold,
    })),
  };
}

/**
 * The object graph and the cross-reference table.
 *
 * Objects are numbered from 1 and the xref gives each one's byte offset, which is why
 * this is assembled in one pass that measures as it goes rather than templated: a
 * nineteen-byte difference anywhere above an object makes its entry wrong, and a reader
 * will either repair the file silently or refuse it, depending on which reader it is.
 */
function assemble(contents: readonly string[], title: string): Uint8Array<ArrayBuffer> {
  const pageIds = contents.map((_, i) => 4 + i * 2);
  const contentIds = contents.map((_, i) => 5 + i * 2);
  const fontRegular = 4 + contents.length * 2;
  const fontBold = fontRegular + 1;
  const info = fontBold + 1;

  const objects: string[] = [];
  const push = (id: number, body: string) => { objects[id] = body; };

  push(1, `<< /Type /Catalog /Pages 2 0 R >>`);
  push(2, `<< /Type /Pages /Count ${contents.length} /Kids [`
    + `${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`);
  // Object 3 is unused by design: numbering the pages from 4 keeps the arithmetic above
  // readable, and a PDF may carry a free object. The xref marks it free.
  contents.forEach((stream, i) => {
    push(pageIds[i]!, `<< /Type /Page /Parent 2 0 R `
      + `/MediaBox [0 0 ${PAGE.width} ${PAGE.height}] `
      + `/Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> >> `
      + `/Contents ${contentIds[i]} 0 R >>`);
    push(contentIds[i]!, `<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
  });
  push(fontRegular, `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica `
    + `/Encoding /WinAnsiEncoding >>`);
  push(fontBold, `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold `
    + `/Encoding /WinAnsiEncoding >>`);
  push(info, `<< /Title (${escape(toWinAnsi(title))}) /Producer (ccn-external lib/pdf.ts) >>`);

  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let id = 1; id <= info; id += 1) {
    const body = objects[id];
    if (body === undefined) { offsets[id] = -1; continue; }
    offsets[id] = out.length;
    out += `${id} 0 obj\n${body}\nendobj\n`;
  }

  const xref = out.length;
  out += `xref\n0 ${info + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= info; id += 1) {
    const at = offsets[id]!;
    out += at === -1
      ? '0000000000 65535 f \n'
      : `${String(at).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${info + 1} /Root 1 0 R /Info ${info} 0 R >>\n`
    + `startxref\n${xref}\n%%EOF\n`;

  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i += 1) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}
