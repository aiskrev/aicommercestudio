"use client";

import { ButtonLink, Section } from "@/components/ui/primitives";
import { type Locale, localizePath } from "@/i18n/config";
import { demoFlowTexts } from "@/i18n/demo-flows";
import { DEMO_FLOW_KEYS } from "@/lib/demo-flow-keys";
import { routes } from "@/lib/routes";
import { useSiteFlags } from "@/lib/use-site-flags";

/** The demonstrations with branches in the demo centre. Nothing is drawn while they are switched off. */
export function FlowTeaser({ locale }: { locale: Locale }) {
  const t = demoFlowTexts[locale];
  if (!useSiteFlags().demoFlows) return null;
  const path = localizePath(locale, routes.demoFlows);
  return (
    <Section size="wide" labelledBy="flows-title">
      <section id="flows" aria-labelledby="flows-title" className="scroll-mt-28" data-testid="demo-section-flows">
        <h2 id="flows-title" className="t-h2">
          {t.teaser.title}
        </h2>
        <p className="mt-2 max-w-3xl text-fg-muted">{t.teaser.lead}</p>
        <ul className="mt-6 grid gap-5 md:grid-cols-3">
          {DEMO_FLOW_KEYS.map((key) => (
            <li key={key} className="card motion-card flex flex-col p-6">
              <span className="badge badge-warning self-start">{t.badge}</span>
              <h3 className="t-h3 mt-4">{t.flows[key].title}</h3>
              <p className="mt-2 flex-1 text-body-sm text-fg-muted">{t.flows[key].lead}</p>
              <ButtonLink href={`${path}#${key}`} variant="secondary" icon="arrowRight" className="mt-5">
                {t.teaser.open}
              </ButtonLink>
            </li>
          ))}
        </ul>
      </section>
    </Section>
  );
}
