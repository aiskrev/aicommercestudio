import { CRITERIA, MAX_PROCESSES, type ProcessInput, type Ratings, cleanProcessName, isLevel, missingCriteria } from "@/core/generated/finder";
import { DEPARTMENTS } from "@/core/generated/ai-team";

export interface FinderForm { processes: ProcessInput[] }
export const emptyProcess = (name = ""): ProcessInput => ({ name, area: "operations", ratings: {} });

export function toFinderForm(raw: unknown, firstName = ""): FinderForm {
  const list = (raw as Partial<FinderForm> | null)?.processes;
  if (!Array.isArray(list) || list.length === 0) return { processes: [emptyProcess(firstName)] };
  return {
    processes: list.slice(0, MAX_PROCESSES).map((p) => ({
      name: String(p?.name ?? ""),
      area: DEPARTMENTS.includes(p?.area) ? p.area : "operations",
      ratings: Object.fromEntries(CRITERIA.filter((c) => isLevel(p?.ratings?.[c])).map((c) => [c, p.ratings[c]])) as Ratings,
    })),
  };
}
export const nameValid = (name: string) => cleanProcessName(name).length >= 2;
export const processComplete = (p: ProcessInput) => nameValid(p.name) && missingCriteria(p.ratings).length === 0;
export const finderComplete = (form: FinderForm) => form.processes.length > 0 && form.processes.every(processComplete);
