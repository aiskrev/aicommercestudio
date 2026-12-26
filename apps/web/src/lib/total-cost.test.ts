import { describe, expect, it } from "vitest";

import { getContent } from "@/content";
import { totalCostTexts } from "@/i18n/total-cost";
import { CARE_PLANS } from "@/lib/care-plans";
import { CONFIGURATOR_MODEL_VERSION, type ConfiguratorReview, OPTIONS, UNPRICED_KEYS } from "@/lib/configurator";
import { AI_MANAGED_PRICES, CARE_PLAN_PRICES, SERVICE_PRICES } from "@/lib/prices";
import { toItem } from "@/lib/project-brief";
import { projectBriefSpec } from "@/lib/project-brief-spec";
import { PROJECT_PACKAGES } from "@/lib/project-packages";
import {
  AI_LEVELS,
  type Amount,
  calculateTotalCost,
  componentsFromReview,
  componentsFromSelection,
  type CostComponent,
  EMPTY_SELECTION,
  EXTERNAL_KEYS,
  EXTRA_SERVICES,
  isSupport,
  NO_ASSUMPTIONS,
  parseOwnAmount,
} from "@/lib/total-cost";
import { totalCostFacts, unknownItemKey } from "@/lib/total-cost-brief";

const exact = (value: number): Amount => ({ value, bound: "exact", origin: "own" });
const part = (id: string, charge: CostComponent["charge"], amount: Amount | null, extra: Partial<CostComponent> = {}): CostComponent => ({ id, pays: id, charge, payee: "studio", amount, ...extra });
const EXAMPLE = [part("project", "one_time", exact(1200)), part("support", "monthly", exact(100)), part("domain", "yearly", exact(60), { payee: "third_party" })];

const from = (key: keyof typeof SERVICE_PRICES) => SERVICE_PRICES[key].bg.from;

describe("the calculation", () => {
  it.each([
    [12, 2460],
    [24, 1200 + 2400 + 120],
    [36, 1200 + 3600 + 180],
    [18, 1200 + 1800 + 120], // a started year is paid as a whole
  ])("1200 once + 100 a month + 60 a year over %i months is %i", (horizon, expected) => {
    const result = calculateTotalCost(EXAMPLE, horizon);
    expect(result.known).toBe(expected);
    expect(result.knownStudio + result.knownThirdParty).toBe(expected);
    expect(result.charged).toEqual({ one_time: 1200, monthly: 100, yearly: 60, usage: 0 });
    expect(result.unknown).toEqual([]);
  });

  it("without the support only the project and the domain are left", () => {
    expect(calculateTotalCost(EXAMPLE.filter((component) => component.id !== "support"), 12).known).toBe(1260);
  });

  it.each([null, exact(0), exact(-5), exact(Number.NaN), exact(Number.POSITIVE_INFINITY)])("an amount that is not known (%o) is listed, not counted as zero", (amount) => {
    const result = calculateTotalCost([...EXAMPLE, part("erp", "one_time", amount)], 12);
    expect(result.known).toBe(2460);
    expect(result.unknown).toEqual(["erp"]);
    expect(result.lines.find((line) => line.id === "erp")).toMatchObject({ amount: null, total: null });
  });

  it("counts what one component already pays for only once", () => {
    const same = [part("a", "monthly", exact(90), { pays: "service:maintenance" }), part("b", "monthly", exact(90), { pays: "service:maintenance" })];
    expect(calculateTotalCost(same, 12)).toMatchObject({ known: 1080, skipped: [{ id: "b", because: "a" }] });
    const covered = [part("payments", "one_time", exact(450)), part("store", "one_time", exact(1000), { covers: ["payments"] })];
    expect(calculateTotalCost(covered, 12)).toMatchObject({ known: 1000, skipped: [{ id: "payments", because: "store" }] });
    // Two components that name each other do not make both disappear.
    const mutual = [part("a", "one_time", exact(10), { covers: ["b"] }), part("b", "one_time", exact(20), { covers: ["a"] })];
    expect(calculateTotalCost(mutual, 12).lines).toHaveLength(1);
  });

  it("adds cents without rounding errors and keeps the period within its limits", () => {
    expect(calculateTotalCost([part("a", "usage", exact(0.1)), part("b", "one_time", exact(0.2))], 1).known).toBe(0.3);
    expect(calculateTotalCost(EXAMPLE, Number.NaN).horizon).toBe(12);
    expect(calculateTotalCost(EXAMPLE, 0).horizon).toBe(1);
    expect(calculateTotalCost(EXAMPLE, 999).horizon).toBe(60);
  });
});

describe("an own assumption", () => {
  it.each([
    ["1200", 1200],
    ["1 200,50", 1200.5],
    ["1\u00a0200 €", 1200],
    ["1,200.50", 1200.5],
    ["1.200,50", 1200.5],
    ["1,200", 1200],
    ["60.5", 60.5],
  ])("reads %s", (text, value) => expect(parseOwnAmount(text)).toEqual({ ok: true, value }));

  it.each(["0", "0,00", "-5", "abc", "1,2,3", "12.34.56", "1e9", "99999999", "<b>"])("refuses %s", (text) => expect(parseOwnAmount(text)).toEqual({ ok: false }));

  it("an empty field means there is no assumption", () => expect(parseOwnAmount("  ")).toEqual({ ok: true, value: null }));
});

describe("a selection from the published prices", () => {
  const store = { ...EMPTY_SELECTION, package: "store_complete" as const, carePlans: ["commerce" as const] };

  it("uses the published starting prices and says that they are starting prices", () => {
    const result = calculateTotalCost(componentsFromSelection(store), 12);
    expect(result.known).toBe(from("store_development") + 12 * CARE_PLAN_PRICES.commerce.bg.from);
    expect(result.startingPrices).toBe(2);
    expect(result.lines.filter((line) => line.amount).every((line) => line.amount!.bound === "from" && line.amount!.origin === "published")).toBe(true);
    expect(result.unknown).toEqual(["external:hosting", "external:domain", "external:platform_licences", "external:payment_courier_fees"]);
  });

  it("does not ask for payments twice when the store package includes them", () => {
    const result = calculateTotalCost(componentsFromSelection({ ...store, services: ["payments_subscriptions", "integrations"] }), 12);
    expect(result.skipped).toEqual([{ id: "service:payments_subscriptions", because: "package:store_complete" }]);
    expect(result.charged.one_time).toBe(from("store_development") + from("integrations"));
  });

  it("a package without a published price stays unknown", () => {
    for (const key of ["landing_page", "store_setup"] as const) {
      const result = calculateTotalCost(componentsFromSelection({ ...EMPTY_SELECTION, package: key }), 12);
      expect(result.known).toBe(0);
      expect(result.unknown).toContain(`package:${key}`);
    }
  });

  it("an own assumption fills a gap, is marked and never replaces a published price", () => {
    const own = { amounts: { "external:domain": 15, "external:hosting": 20, "package:store_complete": 1 }, dropped: ["platform_licences" as const] };
    const result = calculateTotalCost(componentsFromSelection(store, own), 24);
    expect(result.ownAmounts).toBe(2);
    expect(result.charged).toMatchObject({ one_time: from("store_development"), yearly: 15 });
    expect(result.knownThirdParty).toBe(2 * 15 + 24 * 20);
    expect(result.unknown).toEqual(["external:payment_courier_fees"]);
  });

  it("removing the support removes its price and its external costs, and nothing else", () => {
    const withAi = { ...EMPTY_SELECTION, package: "business_website" as const, carePlans: ["website" as const], aiLevel: "essential" as const };
    const result = calculateTotalCost(componentsFromSelection({ ...withAi, carePlans: [], aiLevel: null }), 36);
    expect(result.known).toBe(from("business_websites"));
    expect(result.unknown).toEqual(["external:hosting", "external:domain"]);
    expect(calculateTotalCost(componentsFromSelection(withAi), 12).charged.monthly).toBe(CARE_PLAN_PRICES.website.bg.from + AI_MANAGED_PRICES.essential.bg.from);
  });

  it("offers no service twice: neither the packages nor the support are among the extras", () => {
    const everything = componentsFromSelection({ package: "business_website", services: EXTRA_SERVICES, carePlans: CARE_PLANS.map((plan) => plan.key), aiLevel: "managed" });
    expect(calculateTotalCost(everything, 12).skipped).toEqual([]);
    expect(new Set(everything.map((component) => component.id)).size).toBe(everything.length);
  });
});

/** Store + ERP + support, where the ERP integration has no published price (scenario R04). */
const REVIEW: ConfiguratorReview = {
  model_version: CONFIGURATOR_MODEL_VERSION,
  schedule_version: "test",
  currency: "EUR",
  owner_approval: "pending",
  tax_treatment: "not_vat_registered",
  binding: false,
  package: "store_complete",
  service: "store_development",
  delivery: "fixed_scope",
  items: [
    { kind: "package", key: "store_complete", reason: "store_complete", band: { unit: "project", from: 1080, typical: [2250, 3600] } },
    { kind: "service", key: "integrations", reason: "feature:erp", band: null },
    { kind: "care_plan", key: "commerce", reason: "operation:maintenance", band: { unit: "month", from: 80, typical: [160, 320] } },
  ],
  included: ["payments"],
  unpriced: ["additional_languages", "operation:backups"],
  assumptions: [],
  exclusions: [],
  totals: { one_time_from: 1080, monthly_from: 80, primary_priced: true },
  human_review: { required: true, reasons: [] },
};

describe("a configuration reviewed by the server", () => {
  it("shows a store with an ERP that has no price as a known part and a missing item", () => {
    const result = calculateTotalCost(componentsFromReview(REVIEW, ["erp"]), 12);
    expect(result.known).toBe(1080 + 12 * 80);
    expect(result.unknown).toEqual([
      "service:integrations",
      "assessment:additional_languages",
      "assessment:operation:backups",
      "external:hosting",
      "external:domain",
      "external:platform_licences",
      "external:system_licences",
      "external:payment_courier_fees",
    ]);
  });

  it("follows the amounts of the review, not its own copy of the prices", () => {
    const changed = { ...REVIEW, items: [{ ...REVIEW.items[0], band: { unit: "project" as const, from: 1111, typical: [2, 3] as [number, number] } }], unpriced: [] };
    expect(calculateTotalCost(componentsFromReview(changed, []), 12).known).toBe(1111);
  });

  it("names a package without a price once", () => {
    const unpriced = { ...REVIEW, package: "store_setup" as const, items: [{ ...REVIEW.items[0], key: "store_setup", band: null }], unpriced: ["package_scope"] };
    expect(calculateTotalCost(componentsFromReview(unpriced, []), 12).unknown.filter((id) => /package/.test(id))).toEqual(["package:store_setup"]);
  });

  it("knows which lines are support", () => {
    expect(componentsFromReview(REVIEW, ["erp"]).filter(isSupport).map((component) => component.id)).toEqual(["care:commerce", "assessment:operation:backups"]);
  });
});

describe("hand-over to the enquiry", () => {
  const spec = projectBriefSpec();
  const facts = (result = calculateTotalCost(componentsFromReview(REVIEW, ["erp"]), 24)) => toItem(spec, "total_cost", totalCostFacts(result))!.facts;

  it("carries the known part, the missing items by name and no invented zero", () => {
    expect(facts()).toMatchObject({
      horizon: { value: 24 },
      package: { value: "store_complete" },
      care_plans: { value: ["commerce"] },
      one_time_known: { value: 1080 },
      monthly_known: { value: 80 },
      total_known: { value: 1080 + 24 * 80 },
      starting_prices: { value: 2 },
      own_amounts: { value: 0 },
      unknown_parts: { value: 8 },
    });
    expect(facts().unknown_items.value).toContain("service_integrations");
    expect(facts()).not.toHaveProperty("yearly_known");
    const nothing = facts(calculateTotalCost(componentsFromSelection({ ...EMPTY_SELECTION, package: "landing_page" }), 12));
    expect(Object.keys(nothing).filter((key) => key.endsWith("_known"))).toEqual([]);
  });

  it("has a name in the contract for every line that can lack a price", () => {
    const known = Object.keys(spec.tools.total_cost.facts.unknown_items.options!);
    const ids = [
      ...PROJECT_PACKAGES.map((item) => `package:${item.key}`),
      ...Object.keys(SERVICE_PRICES).map((key) => `service:${key}`),
      ...CARE_PLANS.map((plan) => `care:${plan.key}`),
      ...EXTERNAL_KEYS.map((key) => `external:${key}`),
      ...UNPRICED_KEYS.map((key) => `assessment:${key}`),
      ...OPTIONS.features.map((key) => `assessment:feature:${key}`),
    ];
    expect(ids.map(unknownItemKey).filter((key) => !known.includes(key))).toEqual([]);
    expect(spec.tools.total_cost.facts.unknown_items.maxItems).toBeGreaterThanOrEqual(OPTIONS.features.length + UNPRICED_KEYS.length + EXTERNAL_KEYS.length);
  });

  it("the amounts are named as a lower bound", () => {
    for (const [key, fact] of Object.entries(spec.tools.total_cost.facts)) {
      if (!key.endsWith("_known")) continue;
      expect(fact.label.bg, key).toMatch(/поне$/);
      expect(fact.label.en, key).toMatch(/at least$/);
    }
  });
});

describe("texts", () => {
  it("name every external cost in both languages and contain no amount of ours", () => {
    for (const locale of ["bg", "en"] as const) {
      const t = totalCostTexts[locale];
      expect(EXTERNAL_KEYS.every((key) => t.externals[key].length > 0)).toBe(true);
      expect(getContent(locale).aiManaged.packages.items.map((item) => item.key)).toEqual([...AI_LEVELS]);
      const { invalid, ...own } = t.own;
      expect(invalid).toMatch(/60/); // the only number is an example of how to type
      expect(JSON.stringify({ ...t, own })).not.toMatch(/\d/);
    }
  });

  it("nothing is assumed for the visitor", () => {
    expect(NO_ASSUMPTIONS).toEqual({ amounts: {}, dropped: [] });
  });
});
