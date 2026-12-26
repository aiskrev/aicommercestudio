import type { FactInput } from "@/lib/project-brief";
import type { TotalCost } from "@/lib/total-cost";

/** Component id → key of the closed list `unknown_items` in the project brief contract. */
export function unknownItemKey(id: string): string {
  if (id.startsWith("package:")) return "package_scope";
  return id.replace(/^assessment:/, "").replace(":", "_");
}

/**
 * What the total cost hands over to the enquiry. An amount is left out when nothing of its kind is known, so a missing
 * price never arrives as zero; the lines without a price travel by name.
 */
export function totalCostFacts(result: TotalCost): FactInput {
  const keys = (prefix: string) => result.lines.filter((line) => line.id.startsWith(prefix)).map((line) => line.id.slice(prefix.length));
  const amount = (value: number) => (value > 0 ? value : undefined);
  const list = (values: string[]) => (values.length > 0 ? values : undefined);
  return {
    horizon: result.horizon,
    package: keys("package:")[0],
    services: list(keys("service:")),
    care_plans: list(keys("care:")),
    ai_level: keys("ai:")[0],
    one_time_known: amount(result.charged.one_time),
    monthly_known: amount(result.charged.monthly),
    yearly_known: amount(result.charged.yearly),
    usage_known: amount(result.charged.usage),
    total_known: amount(result.known),
    starting_prices: result.startingPrices,
    own_amounts: result.ownAmounts,
    unknown_parts: result.unknown.length,
    unknown_items: list([...new Set(result.unknown.map(unknownItemKey))]),
  };
}
