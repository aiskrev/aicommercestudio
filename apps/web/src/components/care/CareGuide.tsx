"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { AddToBrief } from "@/components/brief/AddToBrief";
import { PriceTag } from "@/components/sections/PriceTag";
import { ChoiceQuestion } from "@/components/tools/ToolUi";
import { Alert, Button, ButtonLink, Section, SectionHeading } from "@/components/ui/primitives";
import { careGuideTexts } from "@/i18n/care-guide";
import { type Locale, localizePath } from "@/i18n/config";
import { trackFunnelChoice } from "@/lib/analytics";
import { careFacts } from "@/lib/care-brief";
import {
  BEYOND_PLANS,
  type BeyondPlans,
  CARE_GUIDE_ANCHOR,
  CARE_QUESTIONS,
  type CareAnswers,
  type CareDraft,
  type CareQuestion,
  type CareResult,
  isAnswered,
  questionsFor,
  recommendCare,
  REQUIRED_QUESTIONS,
} from "@/lib/care-guide";
import { CARE_PLANS } from "@/lib/care-plans";
import type { CareScope, CareScopes } from "@/lib/care-scopes";
import { AI_MANAGED_PRICES, CARE_PLAN_PRICES, type PriceItem, SERVICE_PRICES } from "@/lib/prices";
import { contactWithService, routes } from "@/lib/routes";
import { TOTAL_COST_ANCHOR } from "@/lib/total-cost";
import { readCostSelection, setCostSelection } from "@/lib/total-cost-store";
import { useSiteFlags } from "@/lib/use-site-flags";

/**
 * Guide to the published support plans, next to the plans themselves. Draws nothing while CARE_GUIDE_ENABLED is off.
 * The rules are in lib/care-guide.ts and the scopes come from the published content (lib/care-scopes.ts).
 */
export function CareGuide({ locale, scopes }: { locale: Locale; scopes: CareScopes }) {
  const flags = useSiteFlags();
  const enabled = flags.careGuide;
  const t = careGuideTexts[locale];
  const [draft, setDraft] = useState<CareDraft>({});
  const [missing, setMissing] = useState<CareQuestion[]>([]);
  const [result, setResult] = useState<CareResult | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  // The section appears after the page has loaded, so the browser could not find the anchor by itself.
  useEffect(() => {
    if (enabled && window.location.hash === `#${CARE_GUIDE_ANCHOR}`) document.getElementById(CARE_GUIDE_ANCHOR)?.scrollIntoView?.();
  }, [enabled]);

  useEffect(() => {
    if (result) heading.current?.focus();
  }, [result]);

  if (!enabled) return null;

  function answer(patch: CareDraft) {
    setDraft((previous) => ({ ...previous, ...patch }));
    setMissing((previous) => previous.filter((key) => !(key in patch)));
    setResult(null); // an old result must not stand next to new answers
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isAnswered(draft)) {
      const open = REQUIRED_QUESTIONS.filter((key) => draft[key] === undefined);
      setMissing([...open]);
      form.current?.querySelector<HTMLInputElement>(`input[name="care-${open[0]}"]`)?.focus();
      return;
    }
    const found = recommendCare(draft);
    trackFunnelChoice("care_guide_completed", locale, found.outcome);
    setResult(found);
  }

  const toggleBeyond = (key: BeyondPlans, on: boolean) => answer({ beyond: on ? [...(draft.beyond ?? []), key] : (draft.beyond ?? []).filter((item) => item !== key) });

  return (
    <Section labelledBy={`${CARE_GUIDE_ANCHOR}-title`} tone="raised" size="wide">
      <div id={CARE_GUIDE_ANCHOR} className="scroll-mt-24" data-testid="care-guide">
        <SectionHeading id={`${CARE_GUIDE_ANCHOR}-title`} title={t.title} lead={t.lead} />
        <form ref={form} onSubmit={submit} noValidate className="mt-stack grid gap-8">
          <p className="text-body-sm text-fg-muted">{t.hint}</p>
          {questionsFor(draft).map((key) => {
            const question = t.questions[key];
            const values = CARE_QUESTIONS[key] as readonly string[];
            const chosen = draft[key];
            return (
              <ChoiceQuestion
                key={key}
                id={`care-${key}`}
                label={question.label}
                options={values.map((value) => (question.options as Record<string, string>)[value])}
                value={chosen === undefined ? undefined : values.indexOf(chosen)}
                error={missing.includes(key) ? t.missing : undefined}
                onChange={(index) => answer({ [key]: values[index] } as CareDraft)}
              />
            );
          })}
          {draft.need !== "repair" && draft.need !== "new_work" && (
            <fieldset aria-describedby="care-beyond-hint">
              <legend className="field-label text-base">{t.beyond.label}</legend>
              <p id="care-beyond-hint" className="field-hint">
                {t.beyond.hint}
              </p>
              <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
                {BEYOND_PLANS.map((key) => (
                  <label key={key} className="flex min-h-11 cursor-pointer items-center gap-3 text-body-sm text-fg-secondary">
                    <input type="checkbox" className="checkbox" checked={draft.beyond?.includes(key) ?? false} onChange={(event) => toggleBeyond(key, event.target.checked)} />
                    <span>{t.beyond.options[key]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" icon="arrowRight">
              {t.submit}
            </Button>
            {Object.keys(draft).length > 0 && (
              <Button
                variant="ghost"
                onClick={() => {
                  setDraft({});
                  setMissing([]);
                  setResult(null);
                }}
              >
                {t.restart}
              </Button>
            )}
          </div>
        </form>
        {result && <Result locale={locale} result={result} scopes={scopes} answers={draft as CareAnswers} headingRef={heading} withTotalCost={flags.totalCost} />}
      </div>
    </Section>
  );
}

function Result({
  locale,
  result,
  scopes,
  answers,
  headingRef,
  withTotalCost,
}: {
  locale: Locale;
  result: CareResult;
  scopes: CareScopes;
  answers: CareAnswers;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  withTotalCost: boolean;
}) {
  const t = careGuideTexts[locale];
  const href = (path: string) => localizePath(locale, path);
  const scope: CareScope | null = result.plan ? scopes[result.plan] : result.outcome === "ai_managed" ? scopes[result.level ? (`ai_level_${result.level}` as const) : "ai_managed"] : null;
  const name = result.outcome === "ai_managed" ? scopes.ai_managed.name : (scope?.name ?? "");
  const price: PriceItem | null = result.plan ? CARE_PLAN_PRICES[result.plan] : result.outcome === "ai_managed" ? (result.level ? AI_MANAGED_PRICES[result.level] : SERVICE_PRICES.ai_managed) : null;
  const planService = CARE_PLANS.find((plan) => plan.key === (result.plan ?? result.alternative))?.contactService;
  const contactService = result.outcome === "ai_managed" || (!result.plan && result.alternative === "ai_managed") ? "ai_managed" : planService;
  const contact = href(contactService ? contactWithService(contactService) : routes.contact);

  /** The recommended support goes along to the calculator; what was already chosen there stays. */
  function bringAlong() {
    const selection = readCostSelection();
    if (result.plan) setCostSelection({ ...selection, carePlans: [...new Set([...selection.carePlans, result.plan])] });
    if (result.level) setCostSelection({ ...selection, aiLevel: result.level });
  }

  const list = (title: string, items: string[], testId: string) => (
    <div className="min-w-0" data-testid={testId}>
      <h4 className="font-semibold text-fg">{title}</h4>
      <ul className="mt-2 grid list-disc gap-1 pl-5 text-body-sm text-fg-secondary">
        {items.length > 0 ? items.map((item) => <li key={item}>{item}</li>) : <li>{t.scope.empty}</li>}
      </ul>
    </div>
  );

  return (
    <div className="tool-frame mt-10 grid gap-8 p-5 sm:p-8" data-testid="care-result" data-outcome={result.outcome} data-plan={result.plan ?? undefined} data-level={result.level ?? undefined}>
      <div className="grid gap-3">
        <h3 ref={headingRef} tabIndex={-1} className="t-h3-lg outline-none" data-testid="care-result-title">
          {t.outcomes[result.outcome].title.replace("{plan}", name)}
        </h3>
        {result.level && scope && <p className="font-semibold text-fg">{t.level.replace("{level}", scope.name)}</p>}
        <p className="max-w-3xl text-fg-secondary">{t.outcomes[result.outcome].text}</p>
        {price && <PriceTag locale={locale} price={price} testId="care-result-price" />}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {list(
          t.reasonsTitle,
          result.reasons.map((reason) => t.reasons[reason]),
          "care-reasons",
        )}
        {list(
          t.openTitle,
          result.openPoints.map((point) => t.openPoints[point]),
          "care-open-points",
        )}
      </div>

      {result.alternative && (
        <Alert tone="info" role="note">
          <span data-testid="care-alternative">{t.alternative[result.outcome].replace("{plan}", scopes[result.alternative].name)}</span>
        </Alert>
      )}

      {scope && (
        <section className="grid gap-4" data-testid="care-scope">
          <h3 className="t-h3">{t.scope.title.replace("{plan}", scope.name)}</h3>
          <p className="text-body-sm text-fg-muted">{scope.forWho}</p>
          <div className="grid gap-6 sm:grid-cols-2">
            {list(t.scope.included, scope.included, "care-included")}
            {list(t.scope.excluded, scope.excluded, "care-excluded")}
            {list(t.scope.separate, scope.separate, "care-separate")}
            {list(t.scope.clarify, scope.clarify, "care-clarify")}
          </div>
        </section>
      )}

      <section className="grid gap-3" data-testid="care-kinds">
        <h3 className="t-h3">{t.kinds.title}</h3>
        <dl className="grid gap-4 text-body-sm sm:grid-cols-3">
          {t.kinds.items.map((item) => (
            <div key={item.title}>
              <dt className="font-semibold text-fg">{item.title}</dt>
              <dd className="text-fg-secondary">{item.text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <ButtonLink href={contact} icon="arrowRight">
          {t.contact}
        </ButtonLink>
        {(result.outcome === "development" || answers.need === "unknown") && (
          <Link href={href(routes.projectPackages)} className="link inline-flex min-h-6 items-center">
            {t.projects}
          </Link>
        )}
        {withTotalCost && (result.plan || result.outcome === "ai_managed") && (
          <Link href={href(`${routes.pricing}#${TOTAL_COST_ANCHOR}`)} onClick={bringAlong} className="link inline-flex min-h-6 items-center">
            {t.totalCost}
          </Link>
        )}
      </div>
      <AddToBrief locale={locale} tool="care" facts={careFacts(result)} label={t.brief} />
    </div>
  );
}
