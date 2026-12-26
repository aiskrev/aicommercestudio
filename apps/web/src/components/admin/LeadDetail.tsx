"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { ActivityList } from "@/components/admin/ActivityList";
import { useAdminI18n } from "@/components/admin/AdminI18n";
import { AdminPageHeader } from "@/components/admin/AdminShell";
import { LeadCrm } from "@/components/admin/LeadCrm";
import { LeadWork } from "@/components/admin/LeadWork";
import { OpportunityPanel, ProposalsPanel } from "@/components/admin/Opportunity";
import { ProjectBriefPanel } from "@/components/admin/ProjectBriefPanel";
import { EmptyState, ErrorState, LoadingState, Panel, Pill, StatusBadge } from "@/components/admin/ui";
import { Icon } from "@/components/ui/Icon";
import { buttonClass, cx } from "@/components/ui/primitives";
import { fmt } from "@/i18n/admin";
import { enquiryTexts } from "@/i18n/admin/enquiry";
import { adminFetch, ApiError } from "@/lib/admin-api";
import {
  type AiManagedDetails,
  type AiManagedQualification,
  type AuditEntry,
  type ConfiguratorDetails,
  LEAD_STATUSES,
  type LeadDetail as Lead,
  type LeadNote,
  type LeadStatus,
  type LeadTriage,
  type LinkedAssessment,
  type ReadinessDetails,
  type SolutionDetails,
  type TeamDetails,
} from "@/lib/admin-types";
import { formatDateTime } from "@/lib/format";
import { getContent } from "@/content";
import { getDictionary } from "@/i18n";
import type { FeatureKey } from "@/lib/configurator";
import type { BasketView } from "@/lib/quote-basket";
import { formatEuro } from "@/lib/prices";
import { routes } from "@/lib/routes";
import { useAdminData } from "@/lib/use-admin-data";

export function LeadDetail({ id }: { id: string }) {
  const lead = useAdminData<Lead>(`/api/admin/leads/${id}`);
  const history = useAdminData<AuditEntry[]>(`/api/admin/leads/${id}/audit`);
  const { t: dict, labels, locale } = useAdminI18n();
  const t = dict.lead;

  if (lead.loading && !lead.data) return <LoadingState />;
  if (lead.error && !lead.data) {
    return (
      <div className="grid gap-4">
        <ErrorState message={lead.error} requestId={lead.errorId} onRetry={lead.reload} />
        <Link href={routes.adminLeads} className="text-sm text-cyan-300">
          {t.backToList}
        </Link>
      </div>
    );
  }
  if (!lead.data) return null;

  const data = lead.data;
  const date = (value: string) => formatDateTime(value, locale);
  const sources: Record<string, string> = { ...enquiryTexts[locale].sources, synthetic_seed: t.sourceSynthetic, readiness_assessment: t.sourceReadiness, team_configurator: t.sourceTeam };
  const sourceLabel = sources[data.source] ?? data.source;
  const refresh = (updated?: Lead) => {
    if (updated) lead.replace(updated);
    else lead.reload();
    history.reload();
  };

  return (
    <>
      <Link href={routes.adminLeads} className="mb-4 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white">
        {t.back}
      </Link>
      <AdminPageHeader
        title={data.name}
        description={`${data.company ?? t.noCompany} · #${data.reference}`}
        actions={<StatusBadge status={data.status} />}
      />

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="grid content-start gap-6">
          <Panel title={t.panel}>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <Info label={t.email}>
                <a href={`mailto:${data.email}`} className="text-cyan-300 hover:text-cyan-200">
                  {data.email}
                </a>
              </Info>
              <Info label={t.phone}>{data.phone ?? <span className="text-slate-400">{t.noPhone}</span>}</Info>
              <Info label={t.type}>{labels.inquiryType[data.inquiry_type] ?? data.inquiry_type}</Info>
              <Info label={t.service}>
                {labels.service[data.service] ?? data.service}
                {data.submitted_service !== data.service && (
                  <span className="block text-xs text-slate-400">
                    {fmt(t.originally, { service: labels.service[data.submitted_service] ?? data.submitted_service })}
                  </span>
                )}
              </Info>
              <Info label={t.language}>
                <span data-testid="lead-locale">{labels.locale[data.locale] ?? data.locale}</span>
              </Info>
              {data.inquiry_type === "quote" && (
                <>
                  <Info label={t.platform}>{labels.platform[data.platform ?? ""] ?? "—"}</Info>
                  <Info label={t.budget}>{labels.budget[data.budget_range ?? ""] ?? "—"}</Info>
                  <Info label={t.timeline}>{labels.timeline[data.timeline ?? ""] ?? "—"}</Info>
                  <Info label={t.website}>
                    {data.website_url ? (
                      <a
                        href={data.website_url}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="break-all text-cyan-300 hover:text-cyan-200"
                      >
                        {data.website_url}
                      </a>
                    ) : (
                      "—"
                    )}
                  </Info>
                </>
              )}
              <Info label={t.received}>{date(data.created_at)}</Info>
              <Info label={t.source}>
                {sourceLabel}
              </Info>
              <Info label={t.statusChanged}>{data.status_changed_at ? date(data.status_changed_at) : "—"}</Info>
            </dl>
            <div className="mt-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t.message}</p>
              <p className="mt-2 whitespace-pre-wrap rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 leading-relaxed text-slate-200">
                {data.message}
              </p>
            </div>
          </Panel>

          {data.project_brief && <ProjectBriefPanel brief={data.project_brief} service={(labels.service as Record<string, string>)[data.submitted_service] ?? data.submitted_service} source={sourceLabel} />}
          {data.ai_managed && <AiManagedPanel details={data.ai_managed} />}
          {data.ai_managed_qualification && <QualificationPanel qualification={data.ai_managed_qualification} />}
          {data.solution && <SolutionPanel details={data.solution} />}
          {data.configurator && <ConfiguratorPanel details={data.configurator} />}
          {data.quote_basket && <QuoteBasketPanel basket={data.quote_basket.basket} modelVersion={data.quote_basket.model_version} />}
          {data.readiness && <ReadinessPanel leadId={data.id} details={data.readiness} />}
          {data.team && <TeamPanel leadId={data.id} details={data.team} />}
          {data.advisor_assessment && <LinkedAssessmentPanel linked={data.advisor_assessment} />}

          <OpportunityPanel leadId={data.id} onSaved={() => history.reload()} />
          <ProposalsPanel leadId={data.id} onChanged={() => history.reload()} />
          <LeadWork leadId={data.id} onChanged={() => history.reload()} />
          <LeadCrm leadId={data.id} ownerId={data.owner_id ?? null} onOwnerChanged={() => refresh()} />

          <Notes lead={data} onAdded={(note) => refresh({ ...data, notes: [note, ...data.notes] })} />
          <AiTriage lead={data} onDone={() => history.reload()} onApplied={(updated) => refresh(updated)} />
        </div>

        <div className="grid content-start gap-6">
          <StatusEditor lead={data} onSaved={(updated) => refresh(updated)} onConflict={() => refresh()} />
          <ServiceEditor lead={data} onSaved={(updated) => refresh(updated)} onConflict={() => refresh()} />

          <Panel title={t.consents}>
            <dl className="grid gap-3 text-sm">
              <Info label={t.privacy}>
                {fmt(t.privacyAck, { date: date(data.privacy_acknowledged_at), version: data.privacy_notice_version })}
              </Info>
              <Info label={t.marketing}>
                {data.marketing_consent && data.marketing_consent_at
                  ? data.marketing_consent_version
                    ? fmt(t.marketingVersion, { date: date(data.marketing_consent_at), version: data.marketing_consent_version })
                    : fmt(t.marketingGiven, { date: date(data.marketing_consent_at) })
                  : t.marketingNone}
              </Info>
            </dl>
          </Panel>

          <Panel title={t.history}>
            {history.loading && !history.data && <LoadingState />}
            {history.error && <ErrorState message={history.error} requestId={history.errorId} onRetry={history.reload} />}
            {history.data && history.data.length === 0 && <EmptyState icon="activity" title={t.noHistory} />}
            {history.data && history.data.length > 0 && <ActivityList entries={history.data} linkLeads={false} />}
          </Panel>

          <DeleteLead lead={data} />
        </div>
      </div>
    </>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-slate-400">{label}</dt>
      <dd className="mt-1 text-slate-200">{children}</dd>
    </div>
  );
}

/** What the client told us about their AI system (descriptive only — no access data is collected). */
function AiManagedPanel({ details }: { details: AiManagedDetails }) {
  const { t: dict, labels } = useAdminI18n();
  const t = dict.aiManaged;
  const ai = labels.aiManaged;
  const list = (values: string[], map: Record<string, string>) => values.map((v) => map[v] ?? v).join(", ");
  return (
    <Panel title={t.title}>
      <div className="grid gap-4 text-sm" data-testid="ai-managed-details">
        <p className="text-xs text-slate-400">{t.note}</p>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Info label={t.sector}>{ai.sector[details.sector] ?? details.sector}</Info>
          <Info label={t.agentsCount}>{ai.agentsCount[details.agents_count] ?? details.agents_count}</Info>
          <Info label={t.systemTypes}>{list(details.system_types, ai.systemType)}</Info>
          <Info label={t.interests}>{list(details.support_interests, ai.interest)}</Info>
          <Info label={t.provider}>{details.ai_provider || "—"}</Info>
          <Info label={t.hosting}>{details.hosting ? (ai.hosting[details.hosting] ?? details.hosting) : "—"}</Info>
          <Info label={t.communication}>
            {labels.locale[details.communication_language] ?? details.communication_language}
          </Info>
        </dl>
        {QUALIFICATION_ANSWERS.some(([key]) => details[key]) && (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t.answers}</p>
            <dl className="mt-3 grid gap-4 sm:grid-cols-2" data-testid="ai-qualification-answers">
              {QUALIFICATION_ANSWERS.filter(([key]) => details[key]).map(([key, label, options]) => (
                <Info key={key} label={ai.qualification[label]}>
                  {(ai.qualification[options] as Record<string, string>)[details[key]!] ?? details[key]}
                </Info>
              ))}
            </dl>
          </div>
        )}
        {details.additional_notes && (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t.notes}</p>
            <p className="mt-2 whitespace-pre-wrap rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 leading-relaxed text-slate-200">
              {details.additional_notes}
            </p>
          </div>
        )}
      </div>
    </Panel>
  );
}

const QUALIFICATION_ANSWERS = [
  ["desired_level", "desiredLevel", "desiredLevelOptions"],
  ["production_status", "productionStatus", "productionStatusOptions"],
  ["technical_owner", "technicalOwner", "technicalOwnerOptions"],
  ["access_readiness", "accessReadiness", "accessReadinessOptions"],
  ["test_environment", "testEnvironment", "testEnvironmentOptions"],
  ["data_sensitivity", "dataSensitivity", "dataSensitivityOptions"],
  ["change_frequency", "changeFrequency", "changeFrequencyOptions"],
  ["response_needs", "responseNeeds", "responseNeedsOptions"],
] as const;

/** Rule-based triage of an AI Managed inquiry: suggested level, onboarding readiness and why. */
function QualificationPanel({ qualification: q }: { qualification: AiManagedQualification }) {
  const { t: dict } = useAdminI18n();
  const t = dict.aiManaged;
  const names = (keys: string[], map: Record<string, string>) => keys.map((k) => map[k] ?? k).join(", ") || "—";
  return (
    <Panel title={t.qualificationTitle}>
      <div className="grid gap-4 text-sm" data-testid="ai-qualification-triage">
        <p className="text-xs text-slate-400">{t.qualificationNote}</p>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Info label={t.suggestedLevel}>
            <span data-level={q.suggested_level}>{t.levels[q.suggested_level]}</span>{" "}
            <span className="text-xs text-slate-400">({fmt(t.points, { points: q.points })})</span>
          </Info>
          <Info label={t.readiness}>
            <span data-readiness={q.readiness}>{t.readinessNames[q.readiness]}</span>
          </Info>
          <Info label={t.desiredLevel}>
            {q.desired_level && q.desired_level !== "unsure" ? (t.levels as Record<string, string>)[q.desired_level] ?? q.desired_level : "—"}
            {q.matches_desired !== null && <span className="text-xs text-slate-400"> ({q.matches_desired ? t.matchesDesired.yes : t.matchesDesired.no})</span>}
          </Info>
          <Info label={t.reasons}>{names(q.reasons, t.reasonNames as Record<string, string>)}</Info>
          <Info label={t.blockers}>{names(q.blockers, t.blockerNames as Record<string, string>)}</Info>
        </dl>
      </div>
    </Panel>
  );
}

/** Quote basket: the sums and extras, then one configurator panel per configured project. */
function QuoteBasketPanel({ basket, modelVersion }: { basket: BasketView; modelVersion: string }) {
  const { t: dict, locale } = useAdminI18n();
  const t = dict.quoteBasket;
  const content = getContent(locale);
  const extraName = (group: string, key: string) =>
    (group === "service"
      ? content.services.find((service) => service.key === key)?.shortTitle
      : group === "care_plan"
        ? content.carePlans.plans[key as keyof typeof content.carePlans.plans]?.name
        : group === "ai_managed"
          ? content.aiManaged.packages.items.find((item) => item.key === key)?.name
          : content.workshops.texts[key as keyof typeof content.workshops.texts]?.title) ?? key;
  const extras = basket.items.filter((item) => item.extra);
  return (
    <>
      <Panel title={t.title}>
        <div className="grid gap-4 text-sm" data-testid="quote-basket-details">
          <p className="text-xs text-slate-400">{t.note}</p>
          <dl className="grid gap-4 sm:grid-cols-3">
            <Info label={t.oneTime}>{basket.totals.one_time_from ? formatEuro(locale, basket.totals.one_time_from) : "—"}</Info>
            <Info label={t.monthly}>{basket.totals.monthly_from ? formatEuro(locale, basket.totals.monthly_from) : "—"}</Info>
            <Info label={t.unpriced}>{basket.totals.unpriced_lines}</Info>
          </dl>
          <Info label={t.extras}>
            {extras.length
              ? extras
                  .map((item) => `${extraName(item.extra!.group, item.extra!.key)} (${formatEuro(locale, item.extra!.band.from)}${item.extra!.band.unit === "month" ? ` ${content.configurator.review.perMonth}` : ""})`)
                  .join(", ")
              : t.none}
          </Info>
        </div>
      </Panel>
      {basket.items.map((item) => item.review && item.answers && <ConfiguratorPanel key={item.id} details={{ model_version: modelVersion, answers: item.answers, review: item.review }} />)}
    </>
  );
}

/** Project configurator quote request: the answers and the review the server computed (indicative, never a quote). */
function ConfiguratorPanel({ details }: { details: ConfiguratorDetails }) {
  const { t: dict, locale } = useAdminI18n();
  const t = dict.configurator;
  const content = getContent(locale);
  const c = content.configurator;
  const inquiry = getDictionary(locale).inquiry;
  const review = details.review;
  const q = c.questions;
  const feature = (key: string) => q.features.options[key as FeatureKey] ?? key;
  const itemName = (kind: string, key: string) =>
    (kind === "package"
      ? content.projectPackages.packages[key as keyof typeof content.projectPackages.packages]?.name
      : kind === "care_plan"
        ? content.carePlans.plans[key as keyof typeof content.carePlans.plans]?.name
        : content.services.find((service) => service.key === key)?.shortTitle) ?? key;
  const unpriced = (key: string) => (key.startsWith("feature:") ? feature(key.slice(8)) : c.review.unpricedLabels[key]) ?? key;
  const answers = details.answers as Record<string, string | boolean | string[] | undefined>;
  const choice = (field: string, options: Record<string, string | { label: string }>) => {
    const option = options[String(answers[field])];
    // An option that no longer exists is shown as it was stored, never as if it had not been answered.
    const stored = answers[field];
    return typeof option === "string" ? option : (option?.label ?? (stored === undefined || stored === null || stored === "" ? "—" : String(stored)));
  };
  const list = (values: unknown, name: (key: string) => string) => (Array.isArray(values) && values.length ? values.map((value) => name(String(value))).join(", ") : "—");
  const flags = [
    answers.content_migration && q.content_migration,
    answers.store_migration && q.store_migration,
    answers.accessibility && q.accessibility,
    answers.interactive_elements && q.interactive_elements,
  ].filter(Boolean);
  return (
    <Panel title={t.title}>
      <div className="grid gap-4 text-sm" data-testid="configurator-details">
        <p className="text-xs text-slate-400">{t.note}</p>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Info label={c.review.package}>
            {itemName("package", review.package)} · {c.review.delivery[review.delivery] ?? review.delivery}
          </Info>
          <Info label={t.schedule}>
            {review.schedule_version} · {review.owner_approval}
          </Info>
        </dl>
        <ul className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.06]" data-testid="configurator-items">
          {review.items.map((item) => (
            <li key={`${item.kind}-${item.key}`} className="flex flex-wrap justify-between gap-2 px-4 py-2.5">
              <span className="text-slate-200">{itemName(item.kind, item.key)}</span>
              <span className="text-slate-300">
                {item.band
                  ? `${c.review.from} ${formatEuro(locale, item.band.from)}${item.band.unit === "month" ? ` ${c.review.perMonth}` : ""} · ${formatEuro(locale, item.band.typical[0])}–${formatEuro(locale, item.band.typical[1])}`
                  : c.review.requiresAssessment}
              </span>
            </li>
          ))}
        </ul>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Info label={c.review.unpriced}>{list(review.unpriced, unpriced)}</Info>
          <Info label={c.review.humanReview}>{list(review.human_review.reasons, (key) => c.review.reasonLabels[key] ?? key)}</Info>
          <Info label={c.review.included}>{list(review.included, feature)}</Info>
          <Info label={c.review.assumptions}>{list(review.assumptions, (key) => c.review.assumptionLabels[key] ?? key)}</Info>
        </dl>
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t.answers}</p>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Info label={q.project_type.label}>{choice("project_type", q.project_type.options)}</Info>
          <Info label={q.pages.label}>{choice("pages", q.pages.options)}</Info>
          <Info label={q.products.label}>{choice("products", q.products.options)}</Info>
          <Info label={q.languages.label}>{choice("languages", q.languages.options)}</Info>
          <Info label={q.build.label}>{choice("build", q.build.options)}</Info>
          <Info label={q.branding.label}>{choice("branding", q.branding.options)}</Info>
          <Info label={q.design_level.label}>{choice("design_level", q.design_level.options)}</Info>
          <Info label={q.features.label}>{list(answers.features, feature)}</Info>
          <Info label={q.operations.label}>{list(answers.operations, (key) => (q.operations.options as Record<string, string>)[key] ?? key)}</Info>
          <Info label={inquiry.timeline}>{choice("timeline", inquiry.timelines)}</Info>
          <Info label={inquiry.budget}>{choice("budget_range", inquiry.budgets)}</Info>
          {flags.length > 0 && <Info label={c.review.yes}>{flags.join(" · ")}</Info>}
        </dl>
      </div>
    </Panel>
  );
}

/** AI solution builder enquiry: the enumerated design the server validated. */
function SolutionPanel({ details: d }: { details: SolutionDetails }) {
  const { t: dict, labels, locale } = useAdminI18n();
  const t = dict.solution;
  const s = labels.solution;
  const list = (values: string[], name: (key: string) => string) => values.map(name).join(", ") || "—";
  const builder = locale === "en" ? `/en/tools/solution-builder?s=${d.code}` : `/bg/instrumenti/ai-reshenie?s=${d.code}`;
  return (
    <Panel title={t.title}>
      <div className="grid gap-4 text-sm" data-testid="solution-details">
        <p className="text-xs text-slate-400">{t.note}</p>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Info label={t.workflow}>{d.workflow ? s.workflow(d.workflow) : "—"}</Info>
          <Info label={t.objective}>{d.objective ? s.objective(d.objective) : "—"}</Info>
          <Info label={t.agents}>{list(d.agents, s.agent)}</Info>
          <Info label={t.capabilities}>{list(d.capabilities, s.capability)}</Info>
          <Info label={t.integrations}>{list(d.integrations, s.integration)}</Info>
          <Info label={t.sensitivity}>{d.sensitivity ? s.sensitivity(d.sensitivity) : "—"}</Info>
          <Info label={t.approval}>{d.approval ? s.checkpoint(d.approval) : "—"}</Info>
          <Info label={t.approvalPoints}>{d.approval_points.length}</Info>
          <Info label={t.deployment}>{d.deployment ? s.deployment(d.deployment) : "—"}</Info>
          <Info label={t.complexity}>{d.complexity ? s.complexity(d.complexity) : "—"}</Info>
          <Info label={t.residency}>{d.residency ? t.yes : t.no}</Info>
          <Info label={t.redaction}>{d.redaction ? t.yes : t.no}</Info>
        </dl>
        <a href={builder} target="_blank" rel="noreferrer" className="text-sm font-medium text-cyan-300 hover:underline">
          {t.open}
        </a>
      </div>
    </Panel>
  );
}

/** AI team configurator consultation: enumerated configuration, estimate ranges and the PDF plan. */
function TeamPanel({ leadId, details }: { leadId: string; details: TeamDetails }) {
  const { t: dict, locale } = useAdminI18n();
  const t = dict.team;
  const money = (value: number) =>
    new Intl.NumberFormat(locale === "en" ? "en-IE" : "bg-BG", { style: "currency", currency: details.currency, maximumFractionDigits: 0 }).format(value);
  return (
    <Panel title={t.title}>
      <div className="grid gap-4 text-sm" data-testid="team-details">
        <p className="text-xs text-slate-400">{t.note}</p>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Info label={t.agents}>{details.agents.length}</Info>
          <Info label={t.complexity}>{t.complexityNames[details.complexity] ?? details.complexity}</Info>
          <Info label={t.role}>{details.role || "—"}</Info>
          <Info label={t.deployment}>{[details.deployment, details.operations].filter(Boolean).join(" · ") || "—"}</Info>
          <Info label={t.expected}>
            {fmt(t.expectedValue, { oneTime: money(details.expected_one_time), monthly: money(details.expected_monthly) })}
          </Info>
          <Info label={t.ranges}>
            {fmt(t.rangesValue, {
              oneTimeMin: money(details.one_time_range[0]),
              oneTimeMax: money(details.one_time_range[1]),
              monthlyMin: money(details.monthly_range[0]),
              monthlyMax: money(details.monthly_range[1]),
            })}
          </Info>
        </dl>
        <p className="font-mono text-xs text-slate-400">{details.agents.join(", ")}</p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <a
            href={`/api/admin/leads/${leadId}/team-report`}
            download
            className={cx(buttonClass("secondary", "sm"), "inline-flex")}
            data-testid="team-report-download"
          >
            <Icon name="fileText" className="h-4 w-4" />
            {t.download}
          </a>
          <span className="text-xs text-slate-400">
            {fmt(t.versions, { model: details.model_version, assumptions: details.assumptions_version })}
          </span>
        </div>
      </div>
    </Panel>
  );
}

// Model 2026-11.1 first, then the dimensions of submissions scored with model 2026-10.2.
const READINESS_DIMENSION_ORDER = [
  "strategy",
  "infrastructure",
  "data",
  "governance",
  "talent",
  "organization",
  "process",
  "technology",
  "people",
];
const dimensionRank = (key: string) => {
  const index = READINESS_DIMENSION_ORDER.indexOf(key);
  return index === -1 ? READINESS_DIMENSION_ORDER.length : index;
};

/** AI readiness submission: the server-computed result, plus the PDF report rebuilt from it. */
function ReadinessPanel({ leadId, details }: { leadId: string; details: ReadinessDetails }) {
  const { t: dict } = useAdminI18n();
  const t = dict.readiness;
  return (
    <Panel title={t.title}>
      <div className="grid gap-4 text-sm" data-testid="readiness-details">
        <p className="text-xs text-slate-400">{t.note}</p>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Info label={t.overall}>
            <span className="font-mono text-lg text-white">{details.overall}</span>
            <span className="text-slate-400"> / 100</span>
          </Info>
          <Info label={t.band}>{t.bands[details.band] ?? details.band}</Info>
          <Info label={t.role}>{details.role || "—"}</Info>
          <Info label={t.consultation}>{details.consultation_requested ? t.yes : t.no}</Info>
        </dl>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t.dimensions}</p>
          <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {/* Model order (JSONB does not keep key order); unknown keys from other model versions last. */}
            {Object.entries(details.dimensions)
              .sort(([a], [b]) => dimensionRank(a) - dimensionRank(b))
              .map(([key, score]) => (
                <li key={key} className="flex justify-between gap-3 rounded-lg border border-white/[0.06] px-3 py-2">
                  <span className="text-slate-300">{t.dimensionNames[key] ?? key}</span>
                  <span className="font-mono text-white">{score}</span>
                </li>
              ))}
          </ul>
        </div>
        <Info label={t.blockers}>
          {details.blockers.length ? details.blockers.map((b) => t.blockerNames[b] ?? b).join(", ") : t.noBlockers}
        </Info>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <a
            href={`/api/admin/leads/${leadId}/readiness-report`}
            download
            className={cx(buttonClass("secondary", "sm"), "inline-flex")}
            data-testid="readiness-report-download"
          >
            <Icon name="fileText" className="h-4 w-4" />
            {t.download}
          </a>
          <span className="text-xs text-slate-400">{fmt(t.model, { version: details.model_version })}</span>
        </div>
      </div>
    </Panel>
  );
}

function StatusEditor({
  lead,
  onSaved,
  onConflict,
}: {
  lead: Lead;
  onSaved: (lead: Lead) => void;
  onConflict: () => void;
}) {
  const { t: dict, labels } = useAdminI18n();
  const t = dict.lead;
  const [status, setStatus] = useState<LeadStatus>(lead.status);
  const [synced, setSynced] = useState(lead.status);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [conflict, setConflict] = useState(false);
  // Follow server-side changes (e.g. after a conflict reload) without an effect.
  if (lead.status !== synced) {
    setSynced(lead.status);
    setStatus(lead.status);
    setConflict(false);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const updated = await adminFetch<Lead>(`/api/admin/leads/${lead.id}`, {
        method: "PATCH",
        // expected_status: the server rejects the change (409) if someone else changed the status meanwhile.
        body: JSON.stringify({ status, expected_status: lead.status }),
      });
      onSaved(updated);
      setMessage({ ok: true, text: t.statusSaved });
    } catch (err) {
      setConflict(err instanceof ApiError && err.code === "status_conflict");
      setMessage({ ok: false, text: err instanceof ApiError ? err.message : dict.common.saveError });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel title={t.status}>
      <form method="post" onSubmit={save} className="grid gap-3">
        <label htmlFor="lead-status" className="sr-only">
          {t.statusLabel}
        </label>
        <select
          id="lead-status"
          className="field"
          value={status}
          onChange={(e) => setStatus(e.target.value as LeadStatus)}
        >
          {LEAD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {labels.status[s]}
            </option>
          ))}
        </select>
        <button type="submit" className={buttonClass("primary")} disabled={saving || status === lead.status}>
          {saving ? dict.common.saving : t.saveStatus}
        </button>
        <p aria-live="polite" className={cx("text-sm", message?.ok ? "text-emerald-300" : "text-rose-300")}>
          {message?.text}
        </p>
        {conflict && (
          <button type="button" onClick={onConflict} className={buttonClass("secondary", "sm")}>
            {t.reload}
          </button>
        )}
      </form>
    </Panel>
  );
}

function ServiceEditor({ lead, onSaved, onConflict }: { lead: Lead; onSaved: (lead: Lead) => void; onConflict: () => void }) {
  const { t: dict, labels } = useAdminI18n();
  const t = dict.lead;
  const [service, setService] = useState(lead.service);
  const [conflict, setConflict] = useState(false);
  const [synced, setSynced] = useState(lead.service);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  if (lead.service !== synced) {
    setSynced(lead.service);
    setService(lead.service);
    setConflict(false);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const updated = await adminFetch<Lead>(`/api/admin/leads/${lead.id}`, {
        method: "PATCH",
        body: JSON.stringify({ service, expected_service: lead.service }),
      });
      onSaved(updated);
      setMessage({ ok: true, text: t.categorySaved });
    } catch (err) {
      setConflict(err instanceof ApiError && err.code === "status_conflict");
      setMessage({ ok: false, text: err instanceof ApiError ? err.message : dict.common.saveError });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel title={t.category}>
      <form method="post" onSubmit={save} className="grid gap-3">
        <label htmlFor="lead-service" className="sr-only">
          {t.service}
        </label>
        <select id="lead-service" className="field" value={service} onChange={(e) => setService(e.target.value)}>
          {Object.entries(labels.service).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <button type="submit" className={buttonClass("secondary")} disabled={saving || service === lead.service}>
          {saving ? dict.common.saving : t.saveCategory}
        </button>
        <p aria-live="polite" className={cx("text-sm", message?.ok ? "text-emerald-300" : "text-rose-300")}>
          {message?.text}
        </p>
        {conflict && (
          <button type="button" onClick={onConflict} className={buttonClass("secondary", "sm")}>
            {t.reload}
          </button>
        )}
      </form>
    </Panel>
  );
}

function Notes({ lead, onAdded }: { lead: Lead; onAdded: (note: LeadNote) => void }) {
  const { t: dict, locale } = useAdminI18n();
  const t = dict.lead;
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!body.trim()) {
      setError(t.noteEmpty);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const note = await adminFetch<LeadNote>(`/api/admin/leads/${lead.id}/notes`, {
        method: "POST",
        body: JSON.stringify({ body: body.trim() }),
      });
      setBody("");
      onAdded(note);
    } catch (err) {
      setError(err instanceof ApiError ? (err.fieldErrors.body ?? err.message) : dict.common.saveError);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel title={t.notes}>
      <form method="post" onSubmit={add} className="grid gap-3">
        <label htmlFor="note-body" className="sr-only">
          {t.newNote}
        </label>
        <textarea
          id="note-body"
          rows={3}
          maxLength={4000}
          className="field"
          placeholder={t.notePlaceholder}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        {error && (
          <p role="alert" className="text-sm text-rose-300">
            {error}
          </p>
        )}
        <button type="submit" className={cx(buttonClass("secondary"), "justify-self-start")} disabled={saving}>
          {saving ? dict.common.saving : t.addNote}
        </button>
      </form>
      {lead.notes.length === 0 ? (
        <p className="mt-5 text-sm text-slate-400">{t.noNotes}</p>
      ) : (
        <ul className="mt-5 grid gap-3" data-testid="notes-list">
          {lead.notes.map((note) => (
            <li key={note.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-200">{note.body}</p>
              <p className="mt-2 text-xs text-slate-400">
                {note.author_name ?? t.deletedUser} · {formatDateTime(note.created_at, locale)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function AiTriage({
  lead,
  onDone,
  onApplied,
}: {
  lead: Lead;
  onDone: () => void;
  onApplied: (lead: Lead) => void;
}) {
  const { t: dict, labels, locale } = useAdminI18n();
  const t = dict.lead;
  const leadId = lead.id;
  const [result, setResult] = useState<LeadTriage | null>(null);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function applySuggestion(service: string) {
    setApplying(true);
    setError(null);
    try {
      onApplied(
        await adminFetch<Lead>(`/api/admin/leads/${leadId}`, { method: "PATCH", body: JSON.stringify({ service, expected_service: lead.service }) }),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.applyFailed);
    } finally {
      setApplying(false);
    }
  }

  async function run() {
    setLoading(true);
    setError(null);
    try {
      setResult(await adminFetch<LeadTriage>(`/api/admin/leads/${leadId}/ai/triage`, { method: "POST" }));
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.triageUnavailable);
    } finally {
      setLoading(false);
    }
  }

  const suggested = result ? (labels.service[result.suggested_service] ?? result.suggested_service) : "";

  return (
    <Panel
      title={t.triage}
      actions={
        <button type="button" onClick={run} disabled={loading} className={buttonClass("secondary")}>
          <Icon name="sparkles" className="h-4 w-4" />
          {loading ? t.analysing : result ? t.analyseAgain : t.analyse}
        </button>
      }
    >
      {error && <ErrorState message={error} />}
      {!result && !error && <p className="text-sm text-slate-400">{t.triageIntro}</p>}
      {result && (
        <div className="grid gap-4 text-sm" data-testid="ai-triage">
          <div className="flex flex-wrap gap-2">
            <Pill tone="bg-cyan-400/10 text-cyan-200 ring-cyan-400/30">{suggested}</Pill>
            <Pill tone="bg-violet-400/10 text-violet-200 ring-violet-400/30">
              {fmt(t.priority, { priority: labels.priority[result.priority] ?? result.priority })}
            </Pill>
            <Pill tone="bg-white/5 text-slate-300 ring-white/10">
              {result.provider} · {result.model}
            </Pill>
          </div>
          <p className="text-slate-200">{result.summary}</p>
          <p>
            <span className="text-slate-400">{t.nextStep}</span>
            <span className="text-slate-200">{result.suggested_next_step}</span>
          </p>
          {result.suggested_service !== lead.service && (
            <div>
              <button
                type="button"
                onClick={() => applySuggestion(result.suggested_service)}
                disabled={applying}
                className={buttonClass("secondary", "sm")}
              >
                {applying ? t.applying : fmt(t.applyCategory, { service: suggested })}
              </button>
              <p className="mt-1 text-xs text-slate-400">{t.applyNote}</p>
            </div>
          )}
          {result.signals.length > 0 && (
            <ul className="list-inside list-disc text-xs text-slate-400">
              {result.signals.map((signal) => (
                <li key={signal}>{signal}</li>
              ))}
            </ul>
          )}
          <p className="text-xs text-amber-200/80">{result.disclaimer}</p>
          {locale === "en" && result.provider === "mock" && <p className="text-xs text-slate-400">{t.triageLanguageNote}</p>}
        </div>
      )}
    </Panel>
  );
}

function DeleteLead({ lead }: { lead: Lead }) {
  const router = useRouter();
  const { t: dict } = useAdminI18n();
  const t = dict.lead;
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setDeleting(true);
    try {
      await adminFetch(`/api/admin/leads/${lead.id}`, { method: "DELETE" });
      router.push(routes.adminLeads);
    } catch (err) {
      setDeleting(false);
      setError(err instanceof ApiError ? err.message : t.deleteError);
    }
  }

  return (
    <Panel title={t.delete}>
      <p className="text-sm text-slate-400">{t.deleteBody}</p>
      {error && <p className="mt-3 text-sm text-rose-300">{error}</p>}
      {confirming ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={remove}
            disabled={deleting}
            className="inline-flex items-center gap-2 rounded-full bg-rose-500 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-400"
          >
            <Icon name="trash" className="h-4 w-4" />
            {deleting ? t.deleting : t.confirmDelete}
          </button>
          <button type="button" onClick={() => setConfirming(false)} className={buttonClass("secondary")}>
            {dict.common.cancel}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="mt-4 inline-flex items-center gap-2 rounded-full border border-rose-400/40 px-4 py-2 text-sm font-semibold text-rose-200 hover:bg-rose-400/10"
        >
          <Icon name="trash" className="h-4 w-4" />
          {t.deleteLead}
        </button>
      )}
    </Panel>
  );
}

/** Advisor assessment the visitor attached when requesting a consultation (read-only). */
function LinkedAssessmentPanel({ linked }: { linked: LinkedAssessment }) {
  const { t: dict, labels, locale } = useAdminI18n();
  const t = dict.lead;
  const a = linked.assessment;
  return (
    <Panel title={fmt(t.assessment, { reference: linked.reference })}>
      <div className="grid gap-4 text-sm" data-testid="linked-assessment">
        <p className="flex flex-wrap items-center gap-2">
          <Pill tone={linked.mode === "demo" ? "bg-amber-400/10 text-amber-200 ring-amber-400/30" : "bg-cyan-400/10 text-cyan-200 ring-cyan-400/30"}>
            {linked.mode === "demo" ? t.assessmentDemo : t.assessmentAi}
          </Pill>
          <Pill tone="bg-white/5 text-slate-300 ring-white/15">
            {fmt(t.complexity, { level: labels.complexity[a.complexity.level] ?? a.complexity.level })}
          </Pill>
          <span className="text-xs text-slate-400">{formatDateTime(linked.created_at, locale)}</span>
        </p>
        <p className="leading-relaxed text-slate-200">{a.problem_summary}</p>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t.opportunities}</p>
          <ul className="mt-2 list-disc pl-5 text-slate-300">
            {a.opportunities.map((o) => (
              <li key={o.title}>{o.title}</li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t.questions}</p>
          <ul className="mt-2 list-disc pl-5 text-slate-300">
            {a.clarification_questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-slate-400">
          {fmt(t.assessmentMeta, {
            tools: linked.tools.join(", ") || "—",
            volume: linked.monthly_volume,
            team: linked.team_size,
          })}
        </p>
      </div>
    </Panel>
  );
}
