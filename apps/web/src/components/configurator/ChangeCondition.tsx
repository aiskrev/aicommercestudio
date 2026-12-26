import type { SiteContent } from "@/content";
import type { Dictionary } from "@/i18n";
import {
  type ConfiguratorAnswers,
  type ConfiguratorDraft,
  type FeatureKey,
  isFeatureAvailable,
  missingInStep,
  normaliseDraft,
  OPTIONS,
  type OperationKey,
  sellsProducts,
  setAsideFeatures,
  STEPS,
} from "@/lib/configurator";

type SingleChoice = "project_type" | "pages" | "products" | "languages" | "build" | "branding" | "design_level" | "timeline" | "budget_range";

/**
 * Every answer in one place next to the review: one condition changes, the rest stays. An answer that does not apply to
 * a new project type is kept in the draft and named here (lib/configurator.ts: changeDraft).
 */
export function ChangeCondition({
  texts: t,
  inquiry,
  draft,
  onChange,
  onToggle,
}: {
  texts: SiteContent["configurator"];
  inquiry: Dictionary["inquiry"];
  /** The visitor's own answers, before they are fitted to the project type. */
  draft: ConfiguratorDraft;
  onChange: (patch: Partial<ConfiguratorDraft>) => void;
  onToggle: <K extends "features" | "operations">(key: K, value: K extends "features" ? FeatureKey : OperationKey, on: boolean) => void;
}) {
  const x = t.explain.change;
  const q = t.questions;
  const shown = normaliseDraft(draft);
  const type = shown.project_type;
  const missing = STEPS.flatMap((step) => missingInStep(step, shown));
  const setAside = setAsideFeatures(draft);

  const words = (labels: Record<string, string | { label: string }>) => (value: string) => {
    const label = labels[value];
    return typeof label === "string" ? label : label.label;
  };
  const singles: { key: SingleChoice; label: string; name: (value: string) => string }[] = [
    { key: "project_type", label: q.project_type.label, name: words(q.project_type.options) },
    ...(type === "landing_page" ? [] : [{ key: "pages" as const, label: q.pages.label, name: words(q.pages.options) }]),
    ...(sellsProducts(type) ? [{ key: "products" as const, label: q.products.label, name: words(q.products.options) }] : []),
    { key: "languages", label: q.languages.label, name: words(q.languages.options) },
    { key: "build", label: q.build.label, name: words(q.build.options) },
    { key: "branding", label: q.branding.label, name: words(q.branding.options) },
    { key: "design_level", label: q.design_level.label, name: words(q.design_level.options) },
    { key: "timeline", label: inquiry.timeline, name: words(inquiry.timelines) },
    { key: "budget_range", label: inquiry.budget, name: words(inquiry.budgets) },
  ];

  const tick = (id: string, label: string, checked: boolean, change: (on: boolean) => void, disabled = false) => (
    <label key={id} htmlFor={`change-${id}`} className="flex min-h-11 cursor-pointer items-center gap-3 text-body-sm text-fg-secondary">
      <input id={`change-${id}`} type="checkbox" className="checkbox" checked={checked} disabled={disabled} onChange={(event) => change(event.target.checked)} />
      <span>{label}</span>
    </label>
  );

  return (
    <details className="group rounded-[var(--radius-lg)] border border-line-subtle bg-surface-1 p-4 sm:p-5" data-testid="change-condition">
      <summary className="flex min-h-11 cursor-pointer items-center text-lg font-semibold text-fg">{x.title}</summary>
      <p className="mt-2 text-body-sm text-fg-muted">{x.lead}</p>
      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        {singles.map(({ key, label, name }) => {
          const value = shown[key];
          const id = `change-${key}`;
          const isMissing = missing.includes(key as keyof ConfiguratorAnswers);
          return (
            <div key={key} className="min-w-0">
              <label htmlFor={id} className="field-label">
                {label}
              </label>
              <select
                id={id}
                className="field mt-1.5"
                value={value ?? ""}
                aria-invalid={isMissing || undefined}
                aria-describedby={isMissing ? `${id}-error` : undefined}
                onChange={(event) => onChange({ [key]: event.target.value } as Partial<ConfiguratorDraft>)}
              >
                {value === undefined && (
                  <option value="" disabled>
                    {x.choose}
                  </option>
                )}
                {(OPTIONS[key] as string[])
                  .filter((option) => !(key === "products" && type === "online_store" && option === "none"))
                  .map((option) => (
                    <option key={option} value={option}>
                      {name(option)}
                    </option>
                  ))}
              </select>
              {isMissing && (
                <p id={`${id}-error`} className="field-error" role="alert">
                  {x.missing}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <fieldset className="mt-6">
        <legend className="field-label">{q.features.label}</legend>
        <div className="mt-1 grid gap-x-6 sm:grid-cols-2">
          {OPTIONS.features
            .filter((feature) => isFeatureAvailable(type, feature))
            .map((feature) =>
              tick(`feature-${feature}`, q.features.options[feature], shown.features.includes(feature), (on) => onToggle("features", feature, on), feature === "user_dashboard" && !shown.features.includes("customer_accounts")),
            )}
        </div>
        {setAside.length > 0 && (
          <p className="field-hint" data-testid="set-aside">
            {x.setAside.replace("{items}", setAside.map((feature) => q.features.options[feature]).join(", "))}
          </p>
        )}
      </fieldset>
      <fieldset className="mt-6">
        <legend className="field-label">{x.content}</legend>
        <div className="mt-1 grid gap-x-6 sm:grid-cols-2">
          {tick("content_migration", q.content_migration, shown.content_migration, (on) => onChange({ content_migration: on }))}
          {type === "online_store" && tick("store_migration", q.store_migration, shown.store_migration, (on) => onChange({ store_migration: on }))}
          {tick("accessibility", q.accessibility, shown.accessibility, (on) => onChange({ accessibility: on }))}
          {tick("interactive_elements", q.interactive_elements, shown.interactive_elements, (on) => onChange({ interactive_elements: on }))}
        </div>
      </fieldset>
      <fieldset className="mt-6">
        <legend className="field-label">{q.operations.label}</legend>
        <div className="mt-1 grid gap-x-6 sm:grid-cols-2">
          {OPTIONS.operations.map((operation) => tick(`operation-${operation}`, q.operations.options[operation], shown.operations.includes(operation), (on) => onToggle("operations", operation, on)))}
        </div>
      </fieldset>
    </details>
  );
}
