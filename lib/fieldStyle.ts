/**
 * The shape of a form control, as a plain object.
 *
 * WHY IT IS NOT IN `components/SaveForm.tsx` ANY MORE. That module is `'use client'`,
 * and an import from a client module pulls the client boundary with it — so
 * `app/(marketing)/care/page.tsx`, which has no client component of its own and renders
 * a plain GET form, was shipping SaveForm's chunk to every visitor in order to borrow
 * six CSS declarations.
 *
 * A style object is neither a server thing nor a client thing. It lives here so either
 * may have it, and `SaveForm` re-exports it so nothing that already imports it from
 * there has to change.
 */
export const fieldStyle: React.CSSProperties = {
  width: '100%',
  padding: '.65rem .8rem',
  border: '1px solid var(--control-border)',
  background: 'var(--surface)',
  color: 'var(--ink)',
  lineHeight: 1.6,
};
