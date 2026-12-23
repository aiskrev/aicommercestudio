"use client";

import { type AnimationEvent, type KeyboardEvent, useId, useRef, useState } from "react";

import { useSwapDirection } from "@/components/motion/indicator";
import { Icon } from "@/components/ui/Icon";
import type { ProcessStage } from "@/content/v5-types";

/**
 * Interactive project timeline (Future Commerce §4): Discovery → Design → Development → Testing → Launch →
 * Maintenance. The stages are WAI-ARIA tabs (← → ↑ ↓ Home End); the panel shows what you get and what we need.
 *
 * An ordinary block: it is as tall as its content and never reacts to the page scroll. From 64rem, without reduced
 * motion, it plays by itself: the rail fills towards the next stage (CSS animation `rail-run`, `--stage-time`) and
 * the end of that animation selects the next stage. There is no timer, so whatever pauses the CSS animation pauses
 * the change too: off screen (`data-loop`), the pointer over the panel, keyboard focus inside, the site-wide pause.
 * Choosing a stage stops it; the button under the panel stops and starts it. Phones and tablets: a vertical stepper
 * that changes only when a stage is chosen. Without JavaScript the first stage is shown.
 */
export function ProcessStepper({
  steps,
  label,
  outputLabel,
  inputLabel,
  pauseLabel,
  playLabel,
  testId,
}: {
  steps: ProcessStage[];
  label: string;
  outputLabel: string;
  inputLabel: string;
  pauseLabel: string;
  playLabel: string;
  testId?: string;
}) {
  const [selected, setSelected] = useState(0);
  const [auto, setAuto] = useState(true);
  const direction = useSwapDirection(
    steps.map((_, index) => index),
    selected,
  );
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const base = useId();
  const tabId = (index: number) => `${base}-stage-${index}`;
  const panelId = `${base}-panel`;

  const select = (index: number) => {
    setAuto(false);
    setSelected(index);
  };

  function onRailEnd(event: AnimationEvent<HTMLSpanElement>) {
    if (event.animationName === "rail-run") setSelected((selected + 1) % steps.length);
  }

  function onKeyDown(event: KeyboardEvent<HTMLOListElement>) {
    const last = steps.length - 1;
    const target = { ArrowRight: selected === last ? 0 : selected + 1, ArrowDown: selected === last ? 0 : selected + 1, ArrowLeft: selected === 0 ? last : selected - 1, ArrowUp: selected === 0 ? last : selected - 1, Home: 0, End: last }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    select(target);
    refs.current[target]?.focus({ preventScroll: true });
  }

  return (
    // data-offscreen from the server: the rail waits until MotionRuntime has seen the block on screen.
    <div className="process-stepper" data-auto={auto} data-loop="" data-offscreen="">
      <div
        className="process-steps"
        style={{ ["--stages" as string]: steps.length, ["--from" as string]: selected / steps.length, ["--progress" as string]: (selected + 1) / steps.length }}
      >
        <div className="fc-steps-track" aria-hidden="true">
          <span key={auto ? selected : "chosen"} onAnimationEnd={onRailEnd} />
        </div>
        <ol role="tablist" aria-label={label} className="process-list" onKeyDown={onKeyDown} data-testid={testId}>
          {steps.map((item, index) => (
            <li key={item.title} role="presentation" className="min-w-0">
              <button
                ref={(el) => {
                  refs.current[index] = el;
                }}
                type="button"
                role="tab"
                id={tabId(index)}
                aria-selected={index === selected}
                aria-controls={panelId}
                tabIndex={index === selected ? 0 : -1}
                onClick={() => select(index)}
                className="fc-step h-full"
                data-done={index < selected || undefined}
              >
                <span className="t-index">{String(index + 1).padStart(2, "0")}</span>
                <span className="text-body-sm font-semibold text-fg">{item.title}</span>
                <span className="hidden text-xs leading-snug text-fg-muted sm:block">{item.text}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <div role="tabpanel" id={panelId} aria-labelledby={tabId(selected)} tabIndex={0} className="process-panel tab-panel mt-4" data-testid="process-stage-panel">
        <div className="swap-stack swap-stack-detail" data-swapped={direction !== null} data-dir={direction ?? undefined}>
          {steps.map((step, index) => {
            const active = index === selected;
            return (
              <div
                key={step.title}
                data-active={active}
                aria-hidden={!active || undefined}
                className="grid gap-4 rounded-[var(--radius-xl)] border border-line-subtle bg-surface-1 p-5 sm:p-6 md:grid-cols-[minmax(0,0.6fr)_minmax(0,1fr)_minmax(0,1fr)] md:gap-8"
              >
                <div>
                  <span className="t-index">
                    {String(index + 1).padStart(2, "0")} / {String(steps.length).padStart(2, "0")}
                  </span>
                  <h3 className="t-h3-lg mt-2">{step.title}</h3>
                </div>
                <div>
                  <p className="t-label flex items-center gap-2">
                    <Icon name="check" className="h-3.5 w-3.5 text-success" />
                    {outputLabel}
                  </p>
                  <p className="mt-2 leading-relaxed text-fg-secondary">{step.output}</p>
                </div>
                <div>
                  <p className="t-label flex items-center gap-2">
                    <Icon name="users" className="h-3.5 w-3.5 text-brand" />
                    {inputLabel}
                  </p>
                  <p className="mt-2 leading-relaxed text-fg-secondary">{step.input}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <button type="button" className="process-toggle vl-motion-toggle" onClick={() => setAuto(!auto)} data-testid="process-toggle">
        <span className="process-toggle-icon" aria-hidden="true" />
        {auto ? pauseLabel : playLabel}
      </button>
    </div>
  );
}
