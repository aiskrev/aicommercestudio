"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { useConfiguratorEnabled } from "@/components/configurator/ConfiguratorEntry";
import { Icon } from "@/components/ui/Icon";
import type { Locale } from "@/i18n/config";
import type { GoalTexts } from "@/i18n/goals";
import { trackFunnelChoice } from "@/lib/analytics";
import type { GoalLink, GoalLinks } from "@/lib/goal-links";
import { GOAL_KEYS, type GoalKey, goalAnswer } from "@/lib/goals";

/** The choice is still there when the visitor comes back from the page it led to. Never stored and never sent. */
let remembered: GoalKey | null = null;

const remember = (goal: GoalKey | null) => {
  remembered = goal;
};

/** Test helper: a new page load. */
export const forgetGoal = () => remember(null);

/**
 * "What do you want to achieve?" next to the hero: choose a goal, open the best next action or the alternative
 * (lib/goals.ts). The configurator is offered only while it is switched on.
 */
export function GoalPicker({ locale, text, links, unsureHref }: { locale: Locale; text: GoalTexts; links: GoalLinks; unsureHref: string }) {
  const [goal, setGoal] = useState<GoalKey | null>(() => remembered);
  const configurator = useConfiguratorEnabled();
  const choices = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // On a slow connection a goal can be chosen before, or while, the page becomes interactive. The inputs are
    // uncontrolled, so React does not reset such a choice, and it is read here.
    const early = choices.current?.querySelector<HTMLInputElement>("input:checked")?.value as GoalKey | undefined;
    if (!early) return;
    remember(early);
    setGoal((current) => current ?? early);
  }, []);

  function choose(key: GoalKey) {
    if (key !== goal) trackFunnelChoice("goal_selected", locale, key);
    remember(key);
    setGoal(key);
  }

  const answer = goal && goalAnswer(goal, (target) => Boolean(links[target]) && (target !== "configurator" || configurator));
  const best = answer && links[answer.best];
  const alternative = answer && links[answer.alternative];

  return (
    <div className="grid gap-6 rounded-[var(--radius-xl)] border border-line-default bg-surface-1 p-5 sm:p-6 lg:grid-cols-2 lg:gap-10" data-testid="goal-picker">
      <fieldset className="min-w-0">
        <legend className="t-h3">{text.question}</legend>
        <div ref={choices} className="mt-4 grid gap-2 min-[480px]:grid-cols-2">
          {GOAL_KEYS.map((key) => (
            <label key={key} className="fc-choice">
              <input type="radio" name="goal" value={key} defaultChecked={goal === key} onChange={() => choose(key)} data-testid={`goal-${key}`} />
              <span className="h-full">
                <span className="fc-choice-mark" aria-hidden="true" />
                <span className="min-w-0">{text.goals[key]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex min-w-0 flex-col justify-between gap-5">
        {best && alternative ? (
          <div key={goal} className="fc-panel-enter grid gap-5" data-testid="goal-answer" data-goal={goal}>
            <Answer label={text.best} link={best} reason={text.reasons[answer.best]} minutes={text.minutes} testId="goal-best" strong />
            <Answer label={text.alternative} link={alternative} reason={text.reasons[answer.alternative]} minutes={text.minutes} testId="goal-alternative" />
          </div>
        ) : (
          <p className="leading-relaxed text-fg-muted">{text.hint}</p>
        )}
        <Link href={unsureHref} className="link inline-flex min-h-11 items-center self-start text-sm" data-testid="goal-unsure">
          {text.unsure}
        </Link>
        <p role="status" className="sr-only">
          {best ? `${text.best}: ${best.title}` : ""}
        </p>
      </div>
    </div>
  );
}

function Answer({ label, link, reason, minutes, testId, strong = false }: { label: string; link: GoalLink; reason: string; minutes: string; testId: string; strong?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="t-label">{label}</p>
      <Link href={link.href} className={`group mt-1 inline-flex min-h-11 items-center gap-2 text-fg hover:text-brand ${strong ? "text-lg font-semibold" : "font-medium"}`} data-testid={testId}>
        {link.title}
        <Icon name="arrowRight" className="arrow-nudge h-4 w-4 shrink-0" />
      </Link>
      <p className="text-body-sm leading-relaxed text-fg-muted">
        {reason}
        {link.minutes ? ` (${minutes.replace("{n}", String(link.minutes))})` : ""}
      </p>
    </div>
  );
}
