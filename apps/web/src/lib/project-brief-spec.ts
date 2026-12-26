import { getContent } from "@/content";
import type { ServiceKey } from "@/content/types";
import { demoFlowTexts } from "@/i18n/demo-flows";
import { demoTexts } from "@/i18n/demos";
import { totalCostTexts } from "@/i18n/total-cost";
import { INTEGRATION_CATEGORIES, LIBRARY_KEYS, LIBRARY_VERSION, agentText, workflowText } from "@/lib/agent-library";
import { COMPLEXITY_BANDS, DEPARTMENTS, DEPLOYMENTS, OPERATIONS, TEAM_MODEL_VERSION } from "@/lib/ai-team";
import { OPTIONS, UNPRICED_KEYS } from "@/lib/configurator";
import assessments from "@/lib/project-brief-assessments.json";
import { DEMO_FLOW_KEYS, DEMO_NEEDS } from "@/lib/demo-flow-keys";
import { DEMO_KEYS } from "@/lib/demo-slugs";
import { READINESS_MODEL_VERSION } from "@/lib/readiness";
import { ROI_BOUNDS, ROI_MODEL_VERSION, type RoiField } from "@/lib/roi";
import { PROJECT_PACKAGES } from "@/lib/project-packages";
import { CAPABILITIES, OBJECTIVES, SENSITIVITIES, SOLUTION_MODEL_VERSION, SOLUTION_WORKFLOWS } from "@/lib/solution";
import { AI_LEVELS, EXTERNAL_KEYS, MAX_HORIZON } from "@/lib/total-cost";

/**
 * Builds the shared specification of the project brief (docs/PROJECT_BRIEF.md): which facts of which tool may be handed
 * over, their type, unit, bounds, origin and names in both languages. The generated file `project-brief-spec.json` is
 * what the site and the API read (project-brief-spec.test.ts keeps it equal; the API holds an identical copy). There is
 * no free text in the contract: a fact is a number or a key of a list below.
 */
export type Text = { bg: string; en: string };
/** entered = typed by the visitor; calculated = computed from it; estimate = our assumption, not an approved price;
 *  catalogue = a published list; demo = invented demonstration data. */
export type Origin = "entered" | "calculated" | "estimate" | "catalogue" | "demo";
export type Unit = "count" | "tasks_month" | "minutes" | "hours_month" | "eur" | "eur_hour" | "eur_month" | "eur_year" | "percent" | "months" | "score";

export interface FactSpec {
  type: "number" | "choice" | "list";
  label: Text;
  /** The first one is the default when the browser does not name an origin. */
  origins: Origin[];
  unit?: Unit;
  min?: number;
  max?: number;
  integer?: boolean;
  /** A number that may be "not reached" (null), with the words for it. */
  none?: Text;
  options?: Record<string, Text>;
  maxItems?: number;
  /** Amounts of money: "leave the amounts out" removes all of them at once. */
  money?: true;
  /** Left out until the visitor ticks it. */
  optIn?: true;
}

export interface BriefToolSpec {
  title: Text;
  /** Preselected service of the enquiry. */
  service: ServiceKey;
  version: string;
  facts: Record<string, FactSpec>;
}

export interface BriefSpec {
  version: string;
  goals: Record<string, Text>;
  nextSteps: Record<string, Text>;
  constraints: Record<string, Text>;
  questions: Record<string, Text>;
  tools: Record<string, BriefToolSpec>;
}

export const BRIEF_SCHEMA_VERSION = "1";

const bg = getContent("bg");
const en = getContent("en");
const text = (b: string, e: string): Text => ({ bg: b, en: e });
const pick = (read: (content: typeof bg) => string): Text => ({ bg: read(bg), en: read(en as unknown as typeof bg) });
const options = <K extends string>(keys: readonly K[], read: (content: typeof bg, key: K) => string): Record<string, Text> =>
  Object.fromEntries(keys.map((key) => [key, pick((content) => read(content, key))]));

const same = (value: string): Text => text(value, value);
const unknown = text("Не знам", "I don't know");
const agents = options(LIBRARY_KEYS, (c, key) => agentText(c, key).name);
const services = options(bg.services.map((s) => s.key), (c, key) => c.services.find((s) => s.key === key)!.shortTitle);
const complexity = options(COMPLEXITY_BANDS.map((b) => b.band), (c, key) => c.teamTool.complexity[key]);
const level = { low: text("Нисък", "Low"), medium: text("Среден", "Medium"), high: text("Висок", "High") };

const roiLabel = (field: RoiField) => pick((c) => c.roiTool.fields[field].label);
const roiInput = (field: RoiField, unit: Unit, extra: Partial<FactSpec> = {}): FactSpec => ({
  type: "number",
  label: roiLabel(field),
  origins: ["entered"],
  unit,
  ...ROI_BOUNDS[field],
  ...extra,
});
const BIG = 1_000_000_000;
const number = (label: Text, unit: Unit, origin: Origin, extra: Partial<FactSpec> = {}): FactSpec => ({ type: "number", label, origins: [origin], unit, min: 0, max: BIG, ...extra });
const choice = (label: Text, opts: Record<string, Text>, origin: Origin, extra: Partial<FactSpec> = {}): FactSpec => ({ type: "choice", label, origins: [origin], options: opts, ...extra });
const list = (label: Text, opts: Record<string, Text>, origin: Origin, extra: Partial<FactSpec> = {}): FactSpec => ({ type: "list", label, origins: [origin], options: opts, maxItems: 12, ...extra });

const notReached = pick((c) => c.roiTool.result.paybackNever);
const months = text("Хоризонт", "Horizon");
/** In demo mode the advisor fills templates, so what it suggests is an example and not a calculation. */
const ADVISOR_ORIGINS: Partial<FactSpec> = { origins: ["calculated", "demo"] };

/** Site tool key → key of the assessment definition behind it. */
export const ENGINE_ASSESSMENTS = {
  cloud_maturity: "cloud_platform",
  devops_maturity: "devops_delivery",
  observability: "observability_reliability",
  ecommerce_architecture: "ecommerce_architecture",
  data_integration: "data_integration",
  ai_governance: "ai_governance",
  ai_ops_readiness: "ai_ops_readiness",
  finops: "finops",
} as const;
const ENGINE_SERVICE: Record<keyof typeof ENGINE_ASSESSMENTS, ServiceKey> = {
  cloud_maturity: "audit",
  devops_maturity: "audit",
  observability: "audit",
  ecommerce_architecture: "maintenance",
  data_integration: "integrations",
  ai_governance: "audit",
  ai_ops_readiness: "ai_managed",
  finops: "audit",
};

const engineTools = Object.fromEntries(
  (Object.entries(ENGINE_ASSESSMENTS) as [keyof typeof ENGINE_ASSESSMENTS, keyof typeof assessments][]).map(([tool, key]) => {
    const definition = assessments[key];
    const spec: BriefToolSpec = {
      title: definition.title,
      service: ENGINE_SERVICE[tool],
      version: definition.version,
      facts: {
        overall: number(text("Обща оценка (0–100)", "Overall score (0–100)"), "score", "calculated", { max: 100, integer: true }),
        band: choice(text("Ниво", "Level"), definition.bands, "calculated"),
        priorities: list(text("Приоритети", "Priorities"), definition.recommendations, "calculated", { maxItems: 5 }),
      },
    };
    return [tool, spec];
  }),
);

const variantKinds = {
  rules: text("Автоматизация с правила", "Rule-based automation"),
  ai_review: text("AI с човешки преглед", "AI with human review"),
  integration: text("Интеграция между системите", "Integration between the systems"),
  other: text("Друг вариант", "Another option"),
};
const variantFacts = (side: "a" | "b", name: Text): Record<string, FactSpec> => {
  const label = (t: Text): Text => text(`${name.bg}: ${t.bg}`, `${name.en}: ${t.en}`);
  return {
    [`${side}_kind`]: choice(label(text("вид", "type")), variantKinds, "entered"),
    [`${side}_hours_released`]: number(label(text("освободено време на месец", "time released per month")), "hours_month", "calculated", { min: -BIG }),
    [`${side}_payback_months`]: number(label(text("срок на откупуване", "payback period")), "months", "calculated", { none: notReached }),
    [`${side}_break_even_tasks`]: number(label(text("най-малък обем, при който има смисъл", "smallest volume that makes sense")), "tasks_month", "calculated", {
      integer: true,
      none: text("няма такъв обем при тези допускания", "no such volume with these assumptions"),
    }),
    [`${side}_net_horizon`]: number(label(text("нетен резултат за периода", "net result over the period")), "eur", "calculated", { min: -BIG, money: true }),
  };
};

const careKeys = Object.keys(bg.carePlans.plans) as (keyof typeof bg.carePlans.plans)[];

const packages = options(PROJECT_PACKAGES.map((p) => p.key), (c, key) => c.projectPackages.packages[key].name);
const aiLevels = options(AI_LEVELS, (c, key) => c.aiManaged.packages.items.find((item) => item.key === key)!.name);

/** The lines of the total cost that may have no price (lib/total-cost-brief.ts: unknownItemKey). */
const unknownItems: Record<string, Text> = {
  ...options(UNPRICED_KEYS.filter((key) => !key.includes(":")), (c, key) => c.configurator.review.unpricedLabels[key]),
  ...Object.fromEntries(OPTIONS.features.map((key) => [`feature_${key}`, pick((c) => c.configurator.questions.features.options[key])])),
  ...Object.fromEntries(OPTIONS.operations.map((key) => [`operation_${key}`, pick((c) => c.configurator.questions.operations.options[key])])),
  ...Object.fromEntries(Object.entries(services).map(([key, label]) => [`service_${key}`, label])),
  ...Object.fromEntries(careKeys.map((key) => [`care_${key}`, pick((c) => c.carePlans.plans[key].name)])),
  ...Object.fromEntries(EXTERNAL_KEYS.map((key) => [`external_${key}`, { bg: totalCostTexts.bg.externals[key], en: totalCostTexts.en.externals[key] }])),
};

export function projectBriefSpec(): BriefSpec {
  return {
    version: BRIEF_SCHEMA_VERSION,
    goals: {
      new_site: text("Нов сайт или онлайн магазин", "A new website or online store"),
      more_orders: text("Повече поръчки в съществуващ магазин", "More orders in an existing store"),
      stop_manual_entry: text("Край на ръчното прехвърляне на данни", "No more manual copying of data"),
      connect_systems: text("Свързване на системи", "Connecting systems"),
      reliability: text("По-надеждна и бърза платформа", "A more reliable and faster platform"),
      support: text("Поддръжка на съществуващо решение", "Support for an existing solution"),
    },
    nextSteps: {
      consultation: text("Кратък разговор", "A short conversation"),
      written_quote: text("Писмена оферта", "A written quote"),
      demo: text("Да видя как работи", "To see how it works"),
      unsure: text("Още не знам", "I don't know yet"),
    },
    constraints: {
      fixed_deadline: text("Има твърд краен срок", "There is a fixed deadline"),
      limited_budget: text("Бюджетът е ограничен", "The budget is limited"),
      keep_platform: text("Сегашната платформа остава", "The current platform stays"),
      no_api: text("Някоя от системите няма API", "One of the systems has no API"),
      personal_data: text("Обработват се лични данни", "Personal data is processed"),
      eu_data: text("Данните трябва да останат в ЕС", "The data must stay in the EU"),
      human_approval: text("Човек трябва да одобрява", "A person must approve"),
    },
    questions: {
      volume: text("Какъв е реалният обем", "What the real volume is"),
      system_access: text("Как се достъпват системите", "How the systems can be accessed"),
      data_quality: text("Какво е състоянието на данните", "What state the data is in"),
      scope: text("Какво точно влиза в обхвата", "What exactly is in scope"),
      migration: text("Какво трябва да се прехвърли", "What has to be migrated"),
      cost: text("Колко би струвало", "What it would cost"),
      approval: text("Кой одобрява решенията", "Who approves the decisions"),
      support: text("Кой ще поддържа решението", "Who will support the solution"),
    },
    tools: {
      advisor: {
        title: pick((c) => c.tools.items.find((i) => i.key === "advisor")!.title),
        service: "automation",
        version: "2",
        facts: {
          business_type: choice(pick((c) => c.advisor.form.businessType), options(Object.keys(bg.advisor.options.businessTypes) as (keyof typeof bg.advisor.options.businessTypes)[], (c, k) => c.advisor.options.businessTypes[k]), "entered"),
          monthly_volume: choice(pick((c) => c.advisor.form.volume), options(Object.keys(bg.advisor.options.volumes) as (keyof typeof bg.advisor.options.volumes)[], (c, k) => c.advisor.options.volumes[k]), "entered"),
          complexity: choice(text("Сложност", "Complexity"), options(["low", "medium", "high"] as const, (c, k) => c.advisor.labels.complexity[k]), "calculated", ADVISOR_ORIGINS),
          approaches: list(
            text("Предложени подходи", "Suggested approaches"),
            {
              rules: text("Правила", "Rules"),
              ai_assisted: text("AI с преглед от човек", "AI with human review"),
              integration: text("Интеграция", "Integration"),
              reporting: text("Отчети", "Reporting"),
            },
            "calculated",
            ADVISOR_ORIGINS,
          ),
          approval_points: number(text("Точки за човешко одобрение", "Human approval points"), "count", "calculated", { integer: true, max: 50, ...ADVISOR_ORIGINS }),
        },
      },
      readiness: {
        title: pick((c) => c.readinessTool.title),
        service: "audit",
        version: READINESS_MODEL_VERSION,
        facts: {
          overall: number(text("Обща оценка (0–100)", "Overall score (0–100)"), "score", "calculated", { max: 100, integer: true }),
          band: choice(text("Ниво", "Level"), options(Object.keys(bg.readinessTool.result.bands) as (keyof typeof bg.readinessTool.result.bands)[], (c, k) => c.readinessTool.result.bands[k].title), "calculated"),
          blockers: list(text("Пречки", "Blockers"), options(Object.keys(bg.readinessTool.result.blockers) as (keyof typeof bg.readinessTool.result.blockers)[], (c, k) => c.readinessTool.result.blockers[k].title), "calculated"),
          actions: list(text("Приоритетни действия", "Priority actions"), options(Object.keys(bg.readinessTool.result.actions) as (keyof typeof bg.readinessTool.result.actions)[], (c, k) => c.readinessTool.result.actions[k].title), "calculated", { maxItems: 3 }),
        },
      },
      team: {
        title: pick((c) => c.teamTool.title),
        service: "ai_agents",
        version: TEAM_MODEL_VERSION,
        facts: {
          agents: list(text("Избрани агенти", "Chosen agents"), agents, "entered"),
          complexity: choice(text("Сложност", "Complexity"), complexity, "calculated"),
          deployment: choice(text("Среда", "Environment"), options(DEPLOYMENTS, (c, k) => c.teamTool.teamStep.deployment.options[k].title), "entered"),
          operations: choice(text("Кой управлява екипа", "Who operates the team"), options(OPERATIONS, (c, k) => c.teamTool.teamStep.operations.options[k].title), "entered"),
          one_time_expected: number(text("Ориентировъчен еднократен разход", "Indicative one-time cost"), "eur", "estimate", { money: true }),
          monthly_expected: number(text("Ориентировъчен месечен разход", "Indicative monthly cost"), "eur_month", "estimate", { money: true }),
        },
      },
      roi: {
        title: pick((c) => c.roiTool.title),
        service: "automation",
        version: ROI_MODEL_VERSION,
        facts: {
          volume: roiInput("volume", "tasks_month"),
          minutes: roiInput("minutes", "minutes"),
          hourly_cost: roiInput("hourlyCost", "eur_hour", { money: true, optIn: true }),
          coverage: roiInput("coverage", "percent"),
          time_reduction: roiInput("timeReduction", "percent"),
          review_minutes: roiInput("reviewMinutes", "minutes"),
          exception_rate: roiInput("exceptionRate", "percent"),
          implementation_cost: roiInput("implementationCost", "eur", { money: true, origins: ["entered", "estimate"] }),
          run_cost: roiInput("runCost", "eur_month", { money: true, origins: ["entered", "estimate"] }),
          maintenance_cost: roiInput("maintenanceCost", "eur_month", { money: true, origins: ["entered", "estimate"] }),
          horizon: roiInput("horizon", "months"),
          realization: roiInput("realization", "percent"),
          hours_released: number(pick((c) => c.roiTool.result.hoursReleased), "hours_month", "calculated", { min: -BIG }),
          payback_months: number(pick((c) => c.roiTool.result.payback), "months", "calculated", { none: notReached }),
          realized_savings: number(pick((c) => c.roiTool.result.realizedSavings), "eur_month", "calculated", { min: -BIG, money: true }),
          net_monthly: number(pick((c) => c.roiTool.result.netMonthly), "eur_month", "calculated", { min: -BIG, money: true }),
          net_horizon: number(text("Нетен резултат за хоризонта", "Net result over the horizon"), "eur", "calculated", { min: -BIG, money: true }),
        },
      },
      roi_comparison: {
        title: text("Сравнение на два варианта", "Comparison of two options"),
        service: "automation",
        version: ROI_MODEL_VERSION,
        facts: {
          volume: roiInput("volume", "tasks_month"),
          horizon: roiInput("horizon", "months"),
          ...variantFacts("a", text("Вариант А", "Option A")),
          ...variantFacts("b", text("Вариант Б", "Option B")),
        },
      },
      finder: {
        title: pick((c) => c.finderTool.title),
        service: "automation",
        version: "1",
        facts: {
          area: choice(text("Област на процеса", "Area of the process"), options(DEPARTMENTS, (c, k) => c.teamTool.departments.options[k].title), "entered"),
          suitability: number(text("Пригодност (0–100)", "Suitability (0–100)"), "score", "calculated", { max: 100, integer: true }),
          category: choice(text("Категория", "Category"), options(Object.keys(bg.finderTool.categories) as (keyof typeof bg.finderTool.categories)[], (c, k) => c.finderTool.categories[k].title), "calculated"),
          pattern: choice(text("Подходящ подход", "Suitable approach"), options(Object.keys(bg.finderTool.patterns) as (keyof typeof bg.finderTool.patterns)[], (c, k) => c.finderTool.patterns[k].title), "calculated"),
          risk: choice(text("Риск", "Risk"), level, "calculated"),
          blockers: list(text("Пречки", "Blockers"), options(Object.keys(bg.finderTool.blockers) as (keyof typeof bg.finderTool.blockers)[], (c, k) => c.finderTool.blockers[k]), "calculated"),
          processes: number(text("Оценени процеси", "Processes rated"), "count", "entered", { integer: true, max: 20 }),
        },
      },
      solution: {
        title: pick((c) => c.solutionTool.title),
        service: "ai_agents",
        version: SOLUTION_MODEL_VERSION,
        facts: {
          objective: choice(text("Бизнес цел", "Business goal"), options(OBJECTIVES, (c, k) => c.solutionTool.objectives[k].title), "entered"),
          workflow: choice(text("Процес", "Process"), options(SOLUTION_WORKFLOWS, (c, k) => workflowText(c, k).title), "entered"),
          capabilities: list(text("AI възможности", "AI capabilities"), options(CAPABILITIES, (c, k) => c.solutionTool.capabilities[k].title), "entered"),
          integrations: list(text("Интеграции", "Integrations"), options(INTEGRATION_CATEGORIES, (c, k) => c.agentLibrary.categories[k].title), "entered"),
          sensitivity: choice(text("Най-чувствителните данни", "Most sensitive data"), options(SENSITIVITIES, (c, k) => c.solutionTool.security.sensitivity.options[k].title), "entered"),
          complexity: choice(text("Сложност", "Complexity"), complexity, "calculated"),
        },
      },
      agents: {
        title: pick((c) => c.agentLibrary.title),
        service: "ai_agents",
        version: LIBRARY_VERSION,
        facts: { agents: list(text("Избрани агенти", "Chosen agents"), agents, "entered") },
      },
      ...engineTools,
      demo: {
        title: pick((c) => c.demoCentre.title),
        service: "automation",
        version: "1",
        facts: {
          scenario: choice(text("Видяна демонстрация", "Demonstration seen"), { ...options(DEMO_KEYS, (c, k) => demoTexts[c === en ? "en" : "bg"].scenarios[k].title), ...options(DEMO_FLOW_KEYS, (c, k) => demoFlowTexts[c === en ? "en" : "bg"].flows[k].title) }, "demo"),
          need: choice(text("Какво е нужно най-много", "What is needed most"), options(DEMO_NEEDS, (c, k) => demoFlowTexts[c === en ? "en" : "bg"].mine.needs[k]), "entered"),
        },
      },
      service_questions: {
        title: text("Въпроси за услугата", "Questions about the service"),
        service: "business_websites",
        version: "1",
        facts: {
          platform: choice(text("Платформа на магазина", "Store platform"), { shopify: same("Shopify"), woocommerce: same("WooCommerce"), other: text("Друга платформа", "Another platform"), custom: text("Собствена разработка", "Custom-built"), none: text("Още няма магазин", "No store yet"), unknown }, "entered"),
          catalogue: choice(text("Брой продукти", "Number of products"), { under_100: text("До 100", "Up to 100"), "100_1000": text("100–1 000", "100–1,000"), "1000_10000": text("1 000–10 000", "1,000–10,000"), over_10000: text("Над 10 000", "Over 10,000"), unknown }, "entered"),
          connections: list(text("Връзки с други системи", "Connections to other systems"), { erp: text("ERP или склад", "ERP or warehouse"), accounting: text("Счетоводство", "Accounting"), courier: text("Куриери", "Couriers"), payments: text("Плащания", "Payments"), marketplace: text("Маркетплейс", "Marketplaces"), crm: same("CRM"), none: text("Няма", "None"), unknown }, "entered"),
          frequency: choice(text("Колко често се повтаря задачата", "How often the task repeats"), { daily: text("Всеки ден", "Every day"), weekly: text("Всяка седмица", "Every week"), monthly: text("Всеки месец", "Every month"), irregular: text("Нередовно", "Irregularly"), unknown }, "entered"),
          volume: choice(pick((c) => c.advisor.form.volume), { ...options(Object.keys(bg.advisor.options.volumes) as (keyof typeof bg.advisor.options.volumes)[], (c, k) => c.advisor.options.volumes[k]), unknown }, "entered"),
          approval: choice(text("Одобрение от човек", "Approval by a person"), { always: text("Винаги", "Always"), exceptions: text("Само при изключения", "Only for exceptions"), not_needed: text("Не е нужно", "Not needed"), unknown }, "entered"),
          environment: choice(text("Къде работи системата", "Where the system runs"), { public_cloud: text("Публичен облак", "Public cloud"), hosting: text("Хостинг", "Web hosting"), own_servers: text("Собствени сървъри", "Own servers"), mixed: text("Смесено", "Mixed"), unknown }, "entered"),
          problem: choice(text("Какъв е проблемът", "What the problem is"), { slow: text("Работи бавно", "It is slow"), outages: text("Прекъсвания", "Outages"), security: text("Сигурност", "Security"), releases: text("Трудни обновления", "Difficult releases"), costs: text("Високи разходи", "High costs"), other: text("Друг", "Something else"), unknown }, "entered"),
          desired: choice(text("Какъв резултат търсите", "The result you want"), { stability: text("Стабилност", "Stability"), speed: text("Скорост", "Speed"), lower_cost: text("По-ниски разходи", "Lower costs"), visibility: text("Наблюдение и известия", "Monitoring and alerts"), migration: text("Преместване", "Migration"), unknown }, "entered"),
        },
      },
      care: {
        title: text("Избор на поддръжка", "Choosing a support plan"),
        service: "maintenance",
        version: "1",
        facts: {
          outcome: choice(
            text("Резултат", "Result"),
            { care: text("Месечна поддръжка", "Monthly support"), ai_managed: pick((c) => c.services.find((s) => s.key === "ai_managed")!.shortTitle), repair: text("Еднократна поправка", "A one-off repair"), development: text("Нова разработка", "New development"), none: text("Няма подходящ публичен план", "No public plan fits") },
            "calculated",
          ),
          plan: choice(
            text("Подходящ план", "Suitable plan"),
            { ...options(careKeys, (c, k) => c.carePlans.plans[k].name), ai_managed: pick((c) => c.services.find((s) => s.key === "ai_managed")!.shortTitle), none: text("Няма подходящ публичен план", "No public plan fits") },
            "calculated",
          ),
          level: choice(text("Ниво на поддръжка за AI", "Level of AI support"), aiLevels, "calculated"),
          alternative: choice(
            text("Друга възможност", "Alternative"),
            { ...options(careKeys, (c, k) => c.carePlans.plans[k].name), ai_managed: pick((c) => c.services.find((s) => s.key === "ai_managed")!.shortTitle) },
            "calculated",
          ),
          open_points: list(
            text("Трябва да се уточни", "To be clarified"),
            {
              response_time: text("Време за реакция", "Response time"),
              out_of_hours: text("Работа извън работното време", "Out-of-hours work"),
              integration_owner: text("Кой отговаря за интеграциите", "Who owns the integrations"),
              monitoring: text("Какво наблюдение има днес", "What monitoring exists today"),
              access: text("Достъп до системата", "Access to the system"),
              scope: text("Обхватът е по-голям от публичния план", "The scope is larger than the public plan"),
              human_approval: text("Кой одобрява действията на AI системата", "Who approves the actions of the AI system"),
              platform: text("Платформа на магазина", "Store platform"),
              one_off_repair: text("Нужен е еднократен ремонт", "A one-off repair is needed"),
              new_development: text("Част от задачите са нова разработка", "Some of the tasks are new development"),
            },
            "calculated",
          ),
        },
      },
      total_cost: {
        title: text("Обща стойност на проекта и поддръжката", "Total cost of the project and its support"),
        service: "business_websites",
        version: "1",
        facts: {
          horizon: number(months, "months", "entered", { min: 1, max: MAX_HORIZON, integer: true }),
          services: list(text("Включени услуги", "Services included"), services, "entered"),
          package: choice(text("Проект", "Project"), packages, "entered"),
          care_plans: list(text("Планове за поддръжка", "Support plans"), options(careKeys, (c, k) => c.carePlans.plans[k].name), "entered"),
          ai_level: choice(text("Поддръжка на AI система", "Support for an AI system"), aiLevels, "entered"),
          one_time_known: number(text("Известна еднократна част, поне", "Known one-time part, at least"), "eur", "calculated", { money: true, origins: ["calculated", "catalogue"] }),
          monthly_known: number(text("Известна месечна част, поне", "Known monthly part, at least"), "eur_month", "calculated", { money: true, origins: ["calculated", "catalogue"] }),
          yearly_known: number(text("Известна годишна част, поне", "Known yearly part, at least"), "eur_year", "calculated", { money: true, origins: ["calculated", "catalogue"] }),
          usage_known: number(text("Известна част според употребата, поне", "Known part by usage, at least"), "eur_month", "calculated", { money: true }),
          total_known: number(text("Известна част за периода, поне", "Known part over the period, at least"), "eur", "calculated", { money: true }),
          starting_prices: number(text("Начални цени в сметката", "Starting prices in the calculation"), "count", "calculated", { integer: true, max: 100 }),
          own_amounts: number(text("Допускания на клиента в сметката", "The client's assumptions in the calculation"), "count", "calculated", { integer: true, max: 100 }),
          unknown_parts: number(text("Позиции без известна цена", "Items without a known price"), "count", "calculated", { integer: true, max: 100 }),
          unknown_items: list(text("Без известна цена", "Without a known price"), unknownItems, "calculated", { maxItems: 60 }),
        },
      },
    },
  };
}
