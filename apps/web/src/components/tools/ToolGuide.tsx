"use client";

import Link from "next/link";
import { type FormEvent, useRef, useState } from "react";

import { PillGroup, fill } from "@/components/tools/team/TeamControls";
import { Alert, Button, ButtonLink, Section, SectionHeading } from "@/components/ui/primitives";
import { type Locale, localizePath } from "@/i18n/config";
import { toolGuideTexts } from "@/i18n/tool-guide";
import { trackFunnelChoice } from "@/lib/analytics";
import { routes } from "@/lib/routes";
import { GUIDE_GOALS, GUIDE_KNOWN, GUIDE_RESULTS, type GuideAnswers, countTools, recommendTool } from "@/lib/tool-guide";
import type { GuideTool } from "@/lib/tool-guide-data";

const SKIP = "skip";

/**
 * "Which tool should I start with?" as a page section. `tools` comes from guideTools(locale) on the server, so a
 * switched-off tool is never recommended. The answers stay in this component.
 */
export function ToolGuide({ locale, tools, id = "koi-instrument", catalogueHref }: { locale: Locale; tools: GuideTool[]; id?: string; catalogueHref?: string }) {
  const t = toolGuideTexts[locale];
  const [answers, setAnswers] = useState<GuideAnswers>({});
  const [shown, setShown] = useState(false);
  const [changed, setChanged] = useState(false);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const byKey = new Map(tools.map((tool) => [tool.key, tool]));
  const recommendation = recommendTool(answers, byKey.keys());

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (recommendation) trackFunnelChoice("guide_completed", locale, recommendation.primary);
    setShown(true);
    setChanged(false);
    requestAnimationFrame(() => resultRef.current?.focus());
  }

  const question = <K extends keyof GuideAnswers>(key: K, keys: readonly NonNullable<GuideAnswers[K]>[]) => (
    <PillGroup
      id={`${id}-${key}`}
      legend={t[key].legend}
      options={[...keys.map((value) => ({ value: value as string, label: (t[key].options as Record<string, string>)[value] })), { value: SKIP, label: t.skip }]}
      value={answers[key] ?? SKIP}
      onChange={(value) => {
        setAnswers((current) => ({ ...current, [key]: value === SKIP ? undefined : value }));
        setChanged(shown);
      }}
    />
  );

  const chosen = [answers.goal && t.goal.options[answers.goal], answers.known && t.known.options[answers.known], answers.result && t.result.options[answers.result]].filter(Boolean);
  const primary = recommendation && byKey.get(recommendation.primary);

  return (
    <Section id={id} labelledBy={`${id}-title`}>
      <SectionHeading id={`${id}-title`} size="sm" title={t.title} lead={primary ? t.lead : undefined} />
      {!recommendation || !primary ? (
        <div className="panel mt-8 flex flex-col items-start gap-4 p-6" data-testid="tool-guide-empty">
          <p className="text-fg-muted">{t.empty}</p>
          <ButtonLink href={localizePath(locale, routes.contact)}>{t.contact}</ButtonLink>
        </div>
      ) : (
        <div className="mt-8 grid gap-8" data-testid="tool-guide">
          <form onSubmit={onSubmit} className="tool-frame grid gap-8 p-6 sm:p-8 [&>*]:min-w-0">
            {question("goal", GUIDE_GOALS)}
            {question("known", GUIDE_KNOWN)}
            {question("result", GUIDE_RESULTS)}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <Button type="submit">{t.submit}</Button>
              <Link href={catalogueHref ?? localizePath(locale, routes.tools)} className="link inline-flex min-h-6 items-center text-sm">
                {fill(t.all, { count: countTools(byKey.keys()) })}
              </Link>
            </div>
          </form>
          {/* The heading gets the focus after the button; later changes of the answers are announced here. */}
          <p role="status" className="sr-only">
            {changed ? fill(t.announce, { tool: primary.title }) : ""}
          </p>
          {shown && (
            <div className="card grid gap-6 p-6 sm:p-8 [&>*]:min-w-0" data-testid="tool-guide-result" data-tool={primary.key}>
              <h3 ref={resultRef} tabIndex={-1} className="t-h3-lg outline-none">
                {fill(t.recommendation, { tool: primary.title })}
              </h3>
              {recommendation.general && <Alert tone="info">{t.general}</Alert>}
              {!recommendation.general && !recommendation.givesResult && answers.result && (
                <Alert tone="info">{fill(t.otherResult, { result: t.result.options[answers.result] })}</Alert>
              )}
              <div>
                <p className="t-label">{t.why}</p>
                <p className="mt-1.5 max-w-3xl leading-relaxed text-fg-secondary">{t.tools[primary.key].why}</p>
                <p className="mt-1.5 text-sm text-fg-muted">{chosen.length > 0 ? fill(t.basis, { answers: chosen.join("; ") }) : t.noAnswers}</p>
              </div>
              <ToolFacts tool={primary} locale={locale} />
              <div>
                <ButtonLink href={primary.href} icon="arrowRight">
                  {t.open}
                </ButtonLink>
              </div>
              {recommendation.alternatives.length > 0 && (
                <div className="border-t border-line-subtle pt-6">
                  <h4 className="t-label">{t.alternatives}</h4>
                  <ul className="mt-4 grid gap-6 md:grid-cols-2" data-testid="tool-guide-alternatives">
                    {recommendation.alternatives.map((key) => {
                      const tool = byKey.get(key)!;
                      return (
                        <li key={key} className="grid min-w-0 content-start gap-3">
                          <div>
                            <Link href={tool.href} className="link font-semibold">
                              {tool.title}
                            </Link>
                            <p className="mt-1 text-sm leading-relaxed text-fg-muted">{t.tools[key].why}</p>
                          </div>
                          <ToolFacts tool={tool} locale={locale} />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Section>
  );
}

function ToolFacts({ tool, locale }: { tool: GuideTool; locale: Locale }) {
  const t = toolGuideTexts[locale];
  const rows = [
    ...(tool.minutes === undefined ? [] : [[t.time, fill(t.minutes, { n: tool.minutes })]]),
    [t.needs, t.tools[tool.key].needs],
    [t.output, tool.output],
  ];
  return (
    <dl className="grid gap-2 text-sm leading-relaxed">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="inline text-fg-subtle">{label}: </dt>
          <dd className="inline text-fg-secondary">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
