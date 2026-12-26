import type { SiteContent } from "@/content";
import type { CareLevel, CareOffer } from "@/lib/care-guide";
import { CARE_PLANS } from "@/lib/care-plans";

/**
 * What each published offer includes and what it does not, taken from the published content only (offer pages, the care
 * table of /paketi and the AI Managed Services levels). Built on the server and handed to the guide as plain text.
 */
export interface CareScope {
  name: string;
  forWho: string;
  included: string[];
  excluded: string[];
  separate: string[];
  clarify: string[];
}
export type CareScopes = Record<CareOffer | `ai_level_${CareLevel}`, CareScope>;

const LEVELS: readonly CareLevel[] = ["essential", "managed", "advanced"];
/** How the published table marks a task that is not part of a plan. */
const SEPARATE = /^(Отделно|Separate)/;
const unique = (items: string[]) => [...new Set(items.filter(Boolean))];

export function careScopes(content: SiteContent): CareScopes {
  const { carePlans, v5, aiManaged } = content;
  const plans = CARE_PLANS.map(({ key }): [string, CareScope] => {
    const plan = carePlans.plans[key];
    const rows = v5.care.rows.filter((row) => row.cells[0].includes(plan.name));
    return [
      key,
      {
        name: plan.name,
        forWho: plan.forWho,
        included: [...plan.covers],
        excluded: [plan.excludes],
        separate: unique(rows.flatMap((row) => [SEPARATE.test(row.cells[0]) ? `${row.label}: ${row.cells[0]}` : "", row.cells[2] === "—" ? "" : `${row.label}: ${row.cells[2]}`])),
        clarify: unique([...rows.map((row) => (row.cells[3] === "—" ? "" : `${row.label}: ${row.cells[3]}`)), `${carePlans.labels.response}: ${carePlans.responseValue}`]),
      },
    ];
  });
  const levels = LEVELS.map((level): [string, CareScope] => {
    const text = aiManaged.levels.items[level];
    return [
      `ai_level_${level}`,
      {
        name: aiManaged.packages.items.find((item) => item.key === level)!.name,
        forWho: text.ideal.join("; "),
        included: [...text.included],
        excluded: [...text.excluded],
        separate: [aiManaged.packages.thirdPartyNote],
        clarify: [...text.configurable],
      },
    ];
  });
  return Object.fromEntries([
    ...plans,
    ...levels,
    [
      "ai_managed",
      {
        name: aiManaged.hero.eyebrow,
        forWho: aiManaged.value.lead,
        included: [...aiManaged.scope.included],
        excluded: [...aiManaged.scope.excluded],
        separate: [aiManaged.packages.thirdPartyNote],
        clarify: [aiManaged.packages.noSlaNote],
      },
    ],
  ]) as CareScopes;
}
