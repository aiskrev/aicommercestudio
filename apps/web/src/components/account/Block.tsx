import type { ReactNode } from "react";

/** One titled section of the project page. The heading is a jump target, so it can take the focus. */
export function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="grid min-w-0 gap-2 [overflow-wrap:anywhere]" aria-labelledby={`p-${id}`} data-section={id}>
      <h3 id={`p-${id}`} tabIndex={-1} className="t-h3 scroll-mt-24">{title}</h3>
      {children}
    </section>
  );
}
