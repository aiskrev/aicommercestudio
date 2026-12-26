import Link from "next/link";

import { getContent } from "@/content";
import { type Locale, localizePath } from "@/i18n/config";
import { demoTexts } from "@/i18n/demos";
import { DEMO_SLUGS } from "@/lib/demo-slugs";
import { scenarioLinks } from "@/lib/reference-links";
import { routes } from "@/lib/routes";
import type { Examples } from "@/lib/service-examples";

const texts = {
  bg: { title: "Вижте пример", lead: "Данните в примерите са измислени. Те показват подхода и не са клиентски проекти.", demo: "Симулация", scenario: "Примерен сценарий" },
  en: { title: "See an example", lead: "The data in the examples is invented. They show the approach and are not client projects.", demo: "Simulation", scenario: "Example scenario" },
};

/** Demonstrations and reference scenarios of a service or a domain, as links with their kind. */
export function SeeExamples({ locale, examples, id }: { locale: Locale; examples: Examples; id: string }) {
  const t = texts[locale];
  const demos = examples.demos.map((key) => ({ href: localizePath(locale, routes.demoScenario(DEMO_SLUGS[key].bg)), label: demoTexts[locale].scenarios[key].title, kind: t.demo }));
  const scenarios = scenarioLinks(locale, [...examples.scenarios]).map((link) => ({ ...link, kind: t.scenario }));
  const items = [...demos, ...scenarios];
  if (items.length === 0) return null;
  return (
    <div className="mt-12 border-t border-line-subtle pt-8" data-testid="see-examples">
      <h3 id={id} className="t-h3">
        {t.title}
      </h3>
      <p className="mt-2 max-w-3xl text-sm text-fg-muted">{t.lead}</p>
      <ul aria-labelledby={id} className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => (
          <li key={item.href} className="min-w-0">
            <span className="block text-xs text-fg-subtle">{item.kind}</span>
            <Link href={item.href} className="link inline-flex min-h-6 items-center font-medium">
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
