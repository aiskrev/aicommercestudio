import type { ServiceKey } from "@/content/types";
import { CARE_PLANS, type CarePlanKey } from "@/lib/care-plans";
import type { ConfiguratorReview } from "@/lib/configurator";
import model from "@/lib/configurator-model.json";
import { ACTIVE_PRICE_SCHEDULE, AI_MANAGED_PRICES, CARE_PLAN_PRICES, type PriceItem, SERVICE_PRICES } from "@/lib/prices";
import { packagePrice, PROJECT_PACKAGES, type ProjectPackageKey } from "@/lib/project-packages";

/**
 * Total cost of a project with its support over a period (docs/TOTAL_COST_AND_CARE_GUIDE.md). Pure functions.
 *
 * An amount is either a published starting price (lib/prices.ts) or the visitor's own assumption. A line without an
 * amount stays unknown: it is listed by name and never counted as zero. A sum that contains a starting price is a
 * starting sum as well ("from"), and the typical ranges are never added up.
 */
export type Charge = "one_time" | "monthly" | "yearly" | "usage";
export const CHARGES: readonly Charge[] = ["one_time", "monthly", "yearly", "usage"];

export interface Amount {
  value: number;
  /** `from` = a starting price: the real amount may be higher. */
  bound: "from" | "exact";
  origin: "published" | "own";
}

/**
 * Whether the chosen solution works without a component. `depends` = it follows from the platform, the providers or the
 * scope, so neither of the other two would be true for everybody.
 */
export type Need = "required" | "optional" | "depends";

export interface CostComponent {
  id: string;
  need: Need;
  /** What the money is paid for. Two components that pay for the same thing are counted once. */
  pays: string;
  charge: Charge;
  payee: "studio" | "third_party";
  /** null = there is no known amount. `usage` amounts are per month. */
  amount: Amount | null;
  /** What this component already includes, so it is not counted a second time. */
  covers?: readonly string[];
}

export interface CostLine extends CostComponent {
  /** The amount over the whole period; null when unknown. */
  total: number | null;
}

export interface TotalCost {
  horizon: number;
  lines: CostLine[];
  /** Not counted, because `because` already pays for it. */
  skipped: { id: string; because: string }[];
  /** Ids of the lines without an amount. */
  unknown: string[];
  /** Known amounts as they are charged: once, per month, per year, per month of usage. Not multiplied by the period. */
  charged: Record<Charge, number>;
  /** Everything known over the period, and the same split by who is paid. */
  known: number;
  knownStudio: number;
  knownThirdParty: number;
  startingPrices: number;
  ownAmounts: number;
}

/** The section of /tseni that shows the calculation. */
export const TOTAL_COST_ANCHOR = "total-cost";
export const HORIZONS = [12, 24, 36] as const;
export const MAX_HORIZON = 60;
export const MAX_AMOUNT = 10_000_000;

const cents = (value: number) => Math.round(value * 100);
const known = (amount: Amount | null): amount is Amount => amount !== null && Number.isFinite(amount.value) && amount.value > 0;

/** How many times an amount is charged in the period. A started year is paid as a whole. */
export function timesCharged(charge: Charge, horizon: number): number {
  if (charge === "one_time") return 1;
  return charge === "yearly" ? Math.ceil(horizon / 12) : horizon;
}

export function calculateTotalCost(components: readonly CostComponent[], months: number): TotalCost {
  const horizon = Math.min(MAX_HORIZON, Math.max(1, Math.trunc(Number.isFinite(months) ? months : HORIZONS[0])));
  const skipped = new Map<string, string>();
  components.forEach((component, index) => {
    const paidBy = components.find(
      (other, position) => position !== index && !skipped.has(other.id) && (other.pays === component.pays ? position < index : other.covers?.includes(component.pays)),
    );
    if (paidBy) skipped.set(component.id, paidBy.id);
  });

  const charged: Record<Charge, number> = { one_time: 0, monthly: 0, yearly: 0, usage: 0 };
  const paid = { studio: 0, third_party: 0 };
  let startingPrices = 0;
  let ownAmounts = 0;
  const lines = components
    .filter((component) => !skipped.has(component.id))
    .map((component): CostLine => {
      if (!known(component.amount)) return { ...component, amount: null, total: null };
      const once = cents(component.amount.value);
      const total = once * timesCharged(component.charge, horizon);
      charged[component.charge] += once;
      paid[component.payee] += total;
      if (component.amount.bound === "from") startingPrices += 1;
      if (component.amount.origin === "own") ownAmounts += 1;
      return { ...component, total: total / 100 };
    });

  return {
    horizon,
    lines,
    skipped: [...skipped].map(([id, because]) => ({ id, because })),
    unknown: lines.filter((line) => line.total === null).map((line) => line.id),
    charged: Object.fromEntries(CHARGES.map((charge) => [charge, charged[charge] / 100])) as Record<Charge, number>,
    known: (paid.studio + paid.third_party) / 100,
    knownStudio: paid.studio / 100,
    knownThirdParty: paid.third_party / 100,
    startingPrices,
    ownAmounts,
  };
}

const NOTATIONS = [/^(\d+)(?:[.,](\d{1,2}))?$/, /^(\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/, /^(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/];

/**
 * An amount typed by the visitor, in the notation of either language ("1 200,50", "1,200.50", "1200"). Empty = no
 * assumption (null). Zero is not an amount: a cost that does not apply is removed, not set to zero.
 */
export function parseOwnAmount(text: string): { ok: true; value: number | null } | { ok: false } {
  const clean = text.replace(/[\s€]/g, "");
  if (clean === "") return { ok: true, value: null };
  const match = NOTATIONS.map((notation) => notation.exec(clean)).find(Boolean);
  if (!match) return { ok: false };
  const value = Number(`${match[1].replace(/[.,]/g, "")}.${match[2] ?? "0"}`);
  return value > 0 && value <= MAX_AMOUNT ? { ok: true, value } : { ok: false };
}

// --------------------------------------------------------------------------------------------- what can be chosen

/** Costs paid to other companies. We publish no amount for them (/tseni, "What the prices do not include"). */
export const EXTERNAL_COSTS = {
  hosting: "monthly",
  domain: "yearly",
  platform_licences: "monthly",
  system_licences: "monthly",
  ai_usage: "usage",
  payment_courier_fees: "usage",
} as const satisfies Record<string, Charge>;
export type ExternalKey = keyof typeof EXTERNAL_COSTS;
export const EXTERNAL_KEYS = Object.keys(EXTERNAL_COSTS) as ExternalKey[];

export const AI_LEVELS = ["essential", "managed", "advanced"] as const;
export type AiLevel = (typeof AI_LEVELS)[number];

/** Build services are chosen as a package, support services as a care plan or an AI level: they are not extras. */
const NOT_EXTRA: readonly ServiceKey[] = ["business_websites", "store_development", "portals_web_apps", "maintenance", "integration_care", "ai_managed"];
export const EXTRA_SERVICES = (Object.keys(SERVICE_PRICES) as ServiceKey[]).filter((key) => !NOT_EXTRA.includes(key));

export interface CostSelection {
  package: ProjectPackageKey | null;
  services: readonly ServiceKey[];
  carePlans: readonly CarePlanKey[];
  aiLevel: AiLevel | null;
}
export const EMPTY_SELECTION: CostSelection = { package: null, services: [], carePlans: [], aiLevel: null };

/** Amounts typed by the visitor, by component id, and the external costs that do not apply to them. */
export interface OwnAssumptions {
  amounts: Readonly<Record<string, number>>;
  dropped: readonly ExternalKey[];
}
export const NO_ASSUMPTIONS: OwnAssumptions = { amounts: {}, dropped: [] };

const published = (price: PriceItem | null): Amount | null => (price ? { value: price[ACTIVE_PRICE_SCHEDULE].from, bound: "from", origin: "published" } : null);
const chargeOf = (price: PriceItem): Charge => (price.unit === "month" ? "monthly" : "one_time");

/** Commerce Care is the maintenance service and Automation Care is the integration support service, under plan names. */
const planPays = (key: CarePlanKey) => (key === "commerce" ? "service:maintenance" : key === "automation" ? "service:integration_care" : `care:${key}`);

const includedFeatures: Record<string, string[]> = model.included_features;
const pricedFeatures: Record<string, string> = model.priced_features;
const packageCovers = (key: ProjectPackageKey) =>
  [...new Set((includedFeatures[key] ?? []).map((feature) => pricedFeatures[feature]).filter(Boolean))].map((service) => `service:${service}`);

function externals(keys: Iterable<ExternalKey>, own: OwnAssumptions): CostComponent[] {
  const wanted = new Set(keys);
  // Every site needs a domain and a server. Some store platforms include the hosting in their subscription.
  const store = wanted.has("platform_licences");
  return EXTERNAL_KEYS.filter((key) => wanted.has(key) && !own.dropped.includes(key)).map((key) => ({
    id: `external:${key}`,
    need: key === "domain" || (key === "hosting" && !store) ? "required" : "depends",
    pays: `external:${key}`,
    charge: EXTERNAL_COSTS[key],
    payee: "third_party",
    amount: null,
  }));
}

/** The visitor's assumption fills a gap; it never replaces a published price. */
const withOwn = (components: CostComponent[], own: OwnAssumptions) =>
  components.map((component): CostComponent => {
    const value = own.amounts[component.id];
    return component.amount === null && value !== undefined ? { ...component, amount: { value, bound: "exact", origin: "own" } } : component;
  });

/** Which external costs a selection usually brings. The visitor may drop each of them. */
export function externalsOf(selection: CostSelection): ExternalKey[] {
  const store = selection.package === "store_setup" || selection.package === "store_complete" || selection.carePlans.includes("commerce");
  const keys = new Set<ExternalKey>();
  if (selection.package || selection.carePlans.includes("website") || selection.carePlans.includes("cloud")) keys.add("hosting");
  if (selection.package || selection.carePlans.includes("website")) keys.add("domain");
  if (store) keys.add("hosting").add("platform_licences");
  if (selection.package === "store_setup" || selection.package === "store_complete" || selection.services.includes("payments_subscriptions")) keys.add("payment_courier_fees");
  if (selection.services.includes("integrations") || selection.carePlans.includes("automation")) keys.add("system_licences");
  if (selection.services.includes("ai_agents") || selection.services.includes("ai_tools") || selection.aiLevel) keys.add("ai_usage");
  return EXTERNAL_KEYS.filter((key) => keys.has(key));
}

export function componentsFromSelection(selection: CostSelection, own: OwnAssumptions = NO_ASSUMPTIONS): CostComponent[] {
  const definition = PROJECT_PACKAGES.find((item) => item.key === selection.package);
  const components: CostComponent[] = [];
  if (definition) {
    components.push({
      id: `package:${definition.key}`,
      need: "required",
      pays: `service:${definition.service}`,
      charge: "one_time",
      payee: "studio",
      amount: published(packagePrice(definition)),
      covers: packageCovers(definition.key),
    });
  }
  for (const key of EXTRA_SERVICES.filter((service) => selection.services.includes(service))) {
    components.push({ id: `service:${key}`, need: "optional", pays: `service:${key}`, charge: chargeOf(SERVICE_PRICES[key]), payee: "studio", amount: published(SERVICE_PRICES[key]) });
  }
  for (const { key } of CARE_PLANS.filter((plan) => selection.carePlans.includes(plan.key))) {
    components.push({ id: `care:${key}`, need: "optional", pays: planPays(key), charge: "monthly", payee: "studio", amount: published(CARE_PLAN_PRICES[key]) });
  }
  if (selection.aiLevel) {
    components.push({ id: `ai:${selection.aiLevel}`, need: "optional", pays: "service:ai_managed", charge: "monthly", payee: "studio", amount: published(AI_MANAGED_PRICES[selection.aiLevel]) });
  }
  return withOwn([...components, ...externals(externalsOf(selection), own)], own);
}

/** Conditions that describe the project instead of adding something the visitor could leave out. */
const SCOPE_CONDITIONS = ["large_site", "large_catalogue", "accessibility_requirements"];
const needOfRequirement = (key: string): Need => (key === "package_scope" ? "required" : SCOPE_CONDITIONS.includes(key) ? "depends" : "optional");

const isCareRequirement = (key: string) => key.startsWith("operation:") || key === "care_for_application";
/** Whether a component is ongoing care: "without support" leaves these out. */
export const isSupport = (component: Pick<CostComponent, "id">) => /^(care|ai):/.test(component.id) || (component.id.startsWith("assessment:") && isCareRequirement(component.id.slice(11)));

/**
 * The same calculation for a configuration, from the review the server computed. Its amounts are used as they came, so
 * this never shows another price than the review next to it.
 */
export function componentsFromReview(review: ConfiguratorReview, features: readonly string[], own: OwnAssumptions = NO_ASSUMPTIONS): CostComponent[] {
  const components = review.items.map((item): CostComponent => {
    const id = item.kind === "care_plan" ? `care:${item.key}` : `${item.kind}:${item.key}`;
    return {
      id,
      need: item.kind === "package" ? "required" : "optional",
      pays: item.kind === "package" ? `service:${review.service}` : item.kind === "care_plan" ? planPays(item.key as CarePlanKey) : id,
      charge: item.kind === "care_plan" || item.band?.unit === "month" || (item.kind === "service" && SERVICE_PRICES[item.key as ServiceKey]?.unit === "month") ? "monthly" : "one_time",
      payee: "studio",
      amount: item.band ? { value: item.band.from, bound: "from", origin: "published" } : null,
      ...(item.kind === "package" ? { covers: packageCovers(item.key as ProjectPackageKey) } : {}),
    };
  });
  // A package, a service or a plan without a price is already a line without an amount; its key names the same thing.
  const services = model.priced_features as Record<string, string>;
  const isLine = (key: string) =>
    review.items.some(
      (item) =>
        !item.band &&
        (item.kind === "package" ? key === "package_scope" : item.reason === key || (item.kind === "service" && key.startsWith("feature:") && services[key.slice(8)] === item.key)),
    );
  for (const key of review.unpriced) {
    if (isLine(key)) continue;
    components.push({ id: `assessment:${key}`, need: needOfRequirement(key), pays: `assessment:${key}`, charge: isCareRequirement(key) ? "monthly" : "one_time", payee: "studio", amount: null });
  }
  const store = review.package === "store_setup" || review.package === "store_complete";
  const outside: ExternalKey[] = ["hosting", "domain"];
  if (store) outside.push("platform_licences");
  if (features.includes("erp") || features.includes("crm")) outside.push("system_licences");
  if (features.includes("ai_assistant")) outside.push("ai_usage");
  if (store || features.includes("payments")) outside.push("payment_courier_fees");
  return withOwn([...components, ...externals(outside, own)], own);
}
