import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signed } from "@/components/tools/roi/format";
import { RoiCalculator } from "@/components/tools/roi/RoiCalculator";
import { getContent } from "@/content";
import { briefTexts } from "@/i18n/brief";
import { roiCompareTexts } from "@/i18n/roi-compare";
import { BRIEF_STORAGE_KEY, clearBrief, resetBriefStore } from "@/lib/project-brief-store";
import { VARIANT_FIELDS, type VariantField } from "@/lib/roi-compare";
import { resetSiteFlags } from "@/lib/use-site-flags";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

type User = ReturnType<typeof userEvent.setup>;
const bg = getContent("bg");
const t = roiCompareTexts.bg;

beforeEach(async () => {
  resetBriefStore();
  await clearBrief();
  resetSiteFlags({ projectBrief: true });
});
afterEach(() => {
  window.history.replaceState(null, "", "/");
  window.sessionStorage.clear();
});

/** Order of the share code: the fields of lib/roi.ts. 100 tasks × 60 min × 5 €/h, 60% of them automated: 300 € saved, 100 € running, 1000 € once. */
const DOCUMENTED = "100~60~5~60~100~0~0~1000~60~40~12~100";

function renderRoi(code: string, locale: "bg" | "en" = "bg") {
  const content = getContent(locale);
  window.history.replaceState(null, "", code ? `/?r=${code}` : "/");
  return render(<RoiCalculator content={content.roiTool} ui={content.tools.ui} locale={locale} contactHref="/bg/contact" />);
}
/** Non-breaking spaces of the number formats read as plain ones. */
const text = (element: HTMLElement) => (element.textContent ?? "").replace(/\s/g, " ");

const comparison = () => screen.getByTestId("roi-comparison");
const optionB = () => within(comparison()).getByRole("group", { name: new RegExp(t.comparison.fieldsB) });
async function fillB(user: User, values: Partial<Record<VariantField, string>>) {
  for (const [field, value] of Object.entries(values)) {
    const input = within(optionB()).getByLabelText(bg.roiTool.fields[field as VariantField].label);
    await user.clear(input);
    if (value) await user.type(input, value);
  }
}
const row = (key: string) => Array.from(comparison().querySelectorAll<HTMLElement>(`[data-row="${key}"] td`)).map(text);

describe("break-even volume", () => {
  it("shows the threshold, the formula with the visitor's figures and the check one task below", () => {
    renderRoi(DOCUMENTED);
    // The calculator itself: 300 − 100 = 200 € a month, 5 months, 1400 € over 12.
    expect(text(screen.getByTestId("roi-net-monthly"))).toContain("200 €");
    expect(screen.getByTestId("roi-payback")).toHaveTextContent("5 месеца");
    expect(text(screen.getByTestId("roi-net12"))).toContain("1400 €");
    // (1000 / 12 + 100) / 3 = 61.11 → 62 tasks.
    expect(screen.getByTestId("roi-break-even-volume")).toHaveTextContent("62 задачи на месец");
    expect(text(screen.getByTestId("roi-break-even-formula"))).toBe("(1000,00 € / 12 + 100,00 €) / 3,00 € = 61,11, закръглено нагоре: 62");
    expect(text(screen.getByTestId("roi-break-even-check"))).toBe("Проверка: при 62 задачи нетният ефект за 12 месеца е 32,00 €, а при 61 е -4,00 €.");
    expect(screen.getByTestId("roi-break-even-position")).toHaveTextContent("Въвели сте 100 на месец: с 38 над прага.");
  });

  it("says how many tasks are missing, and when the volume is exactly enough", () => {
    const { unmount } = renderRoi(DOCUMENTED.replace(/^100/, "50"));
    expect(screen.getByTestId("roi-break-even-position")).toHaveTextContent("до прага не достигат 12");
    unmount();
    renderRoi(DOCUMENTED.replace(/^100/, "62"));
    expect(screen.getByTestId("roi-break-even-position")).toHaveTextContent("точно колкото е прагът");
  });

  it("answers before a volume is entered, and follows a changed period", async () => {
    const user = userEvent.setup();
    renderRoi(DOCUMENTED);
    await user.clear(screen.getByLabelText(bg.roiTool.fields.volume.label));
    expect(screen.getByTestId("roi-break-even-volume")).toHaveTextContent("62 задачи на месец");
    expect(screen.getByTestId("roi-break-even-position")).toHaveTextContent(t.breakEven.noVolume);
    await user.click(screen.getByRole("radio", { name: "24 месеца" }));
    // (1000 / 24 + 100) / 3 = 47.2 → 48.
    expect(screen.getByTestId("roi-break-even-volume")).toHaveTextContent("48 задачи на месец");
  });

  it.each([
    ["no_coverage", "100~60~5~0~100~0~0~1000~60~40~12~100"],
    ["no_time_saved", "100~60~5~60~50~45~0~1000~60~40~12~100"],
    ["no_realization", "100~60~5~60~100~0~0~1000~60~40~12~0"],
    ["above_limit", "100~0.1~1~1~1~0~0~10000000~60~40~12~100"],
  ] as const)("explains why there is no threshold: %s", (reason, code) => {
    renderRoi(code);
    expect(screen.queryByTestId("roi-break-even-volume")).toBeNull();
    const [start] = t.breakEven.reasons[reason].split("{");
    expect(screen.getByTestId("roi-break-even")).toHaveTextContent(start.trim());
  });

  it("stays away until there is something to calculate", () => {
    renderRoi("");
    expect(screen.queryByTestId("roi-break-even")).toBeNull();
    expect(screen.queryByTestId("roi-comparison")).toBeNull();
  });
});

describe("two options", () => {
  it("starts closed and empty, and calculates nothing before every field is filled", async () => {
    const user = userEvent.setup();
    renderRoi(DOCUMENTED);
    const toggle = screen.getByRole("button", { name: t.comparison.open });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await user.click(toggle);
    for (const field of VARIANT_FIELDS) expect(within(optionB()).getByLabelText(bg.roiTool.fields[field].label)).toHaveValue("");
    // The shared values can only be read here.
    expect(within(optionB()).queryByLabelText(bg.roiTool.fields.volume.label)).toBeNull();
    expect(comparison()).toHaveTextContent(t.comparison.missing);
    expect(screen.queryByTestId("roi-comparison-result")).toBeNull();
  });

  it("compares hours, savings, costs, net effect and payback, with decimal commas", async () => {
    const user = userEvent.setup();
    renderRoi(DOCUMENTED);
    await user.click(screen.getByRole("button", { name: t.comparison.open }));
    await user.selectOptions(within(comparison()).getByLabelText("Вид решение: Вариант А"), "ai_review");
    await user.selectOptions(within(comparison()).getByLabelText("Вид решение: Вариант Б"), "rules");
    // Half of the tasks are automated: 250 € saved, 12.50 € running, 300 € once.
    await fillB(user, { coverage: "50", timeReduction: "100", reviewMinutes: "0", exceptionRate: "0", implementationCost: "300", runCost: "12,5", maintenanceCost: "0" });
    expect(row("hoursReleased")).toEqual(["60 ч", "50 ч", "−10 ч"]);
    expect(row("realizedSavings")).toEqual(["300 €", "250 €", "−50 €"]);
    expect(row("investment")).toEqual(["1000 €", "300 €", "−700 €"]);
    // Cents in one value show in the whole row, so the three figures add up.
    expect(row("runningCosts")).toEqual(["100,00 €", "12,50 €", "−87,50 €"]);
    expect(row("netMonthly")).toEqual(["200,00 €", "237,50 €", "+37,50 €"]);
    expect(row("netHorizon")).toEqual(["1400 €", "2550 €", "+1150 €"]);
    expect(row("paybackMonths")).toEqual(["5 мес.", "1,3 мес.", "−3,7 мес."]);
    // (300 / 12 + 12.5) / 2.5 = 15 exactly.
    expect(row("breakEven")).toEqual(["62", "15", "−47"]);
    const outcome = screen.getByTestId("roi-comparison-outcome");
    expect(text(outcome)).toContain("Вариант Б дава с 1150 € по-висок нетен ефект за 12 месеца.");
    expect(outcome).toHaveTextContent(t.comparison.withoutAi);
    expect(comparison()).toHaveTextContent(t.comparison.capacity);

    // The period is one for both options.
    await user.click(screen.getByRole("radio", { name: "24 месеца" }));
    expect(row("netHorizon")).toEqual(["3800 €", "5400 €", "+1600 €"]);
  });

  it("can say that neither option is worth it, and shows a negative option honestly", async () => {
    const user = userEvent.setup();
    renderRoi("20~60~5~60~100~0~0~1000~60~40~12~100");
    await user.click(screen.getByRole("button", { name: t.comparison.open }));
    // Review takes longer than the automation saves.
    await fillB(user, { coverage: "100", timeReduction: "10", reviewMinutes: "20", exceptionRate: "0", implementationCost: "0", runCost: "0", maintenanceCost: "0" });
    expect(screen.getByTestId("roi-comparison-result")).toHaveAttribute("data-outcome", "neither");
    expect(screen.getByTestId("roi-comparison-outcome")).toHaveTextContent("Нито един от вариантите не се изплаща за 12 месеца");
    expect(row("hoursReleased")[1]).toMatch(/^-4,7 ч$/);
    expect(row("paybackMonths")).toEqual(["няма", "няма", "–"]);
    expect(row("breakEven")).toEqual(["62", "няма", "–"]);
  });

  it("copies the values of option A on request and reports an equal result", async () => {
    const user = userEvent.setup();
    renderRoi("100~60~5~60~100~0~0~1000~60.5~39.5~12~100");
    await user.click(screen.getByRole("button", { name: t.comparison.open }));
    await user.click(screen.getByRole("button", { name: t.comparison.copy }));
    expect(within(optionB()).getByLabelText(bg.roiTool.fields.runCost.label)).toHaveValue("60,5");
    expect(screen.getByText(t.comparison.copied)).toBeInTheDocument();
    expect(screen.getByTestId("roi-comparison-result")).toHaveAttribute("data-outcome", "equal");
    expect(row("netHorizon")[2]).toBe("0 €");
  });

  it("copies three decimals so that they read back as the same number", async () => {
    const user = userEvent.setup();
    renderRoi("100~60~5~60~100~0.125~0~1000~60.125~40~12~100");
    await user.click(screen.getByRole("button", { name: t.comparison.open }));
    await user.click(screen.getByRole("button", { name: t.comparison.copy }));
    expect(screen.getByTestId("roi-comparison-result")).toHaveAttribute("data-outcome", "equal");
    expect(row("netHorizon")[2]).toBe("0 €");
  });

  it("explains a wrong value and keeps the entries when option A becomes incomplete", async () => {
    const user = userEvent.setup();
    renderRoi(DOCUMENTED);
    await user.click(screen.getByRole("button", { name: t.comparison.open }));
    await fillB(user, { coverage: "150" });
    await user.tab();
    const input = within(optionB()).getByLabelText(bg.roiTool.fields.coverage.label);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Въведете стойност между 0 и 100.");
    const volume = screen.getByLabelText(bg.roiTool.fields.volume.label);
    await user.clear(volume);
    expect(comparison()).toHaveTextContent(t.comparison.needsA);
    await user.type(volume, "100");
    expect(within(optionB()).getByLabelText(bg.roiTool.fields.coverage.label)).toHaveValue("150");
  });

  it("hands the outcome over to the enquiry, not the assumptions, and leaves the address alone", async () => {
    const user = userEvent.setup();
    renderRoi(DOCUMENTED);
    await user.type(screen.getByLabelText(bg.roiTool.description.label), "Фактури на Мария");
    await user.click(screen.getByRole("button", { name: t.comparison.open }));
    await user.click(screen.getByRole("button", { name: t.comparison.copy }));
    await user.click(within(comparison()).getByRole("button", { name: briefTexts.bg.add }));
    await waitFor(() => expect(window.sessionStorage.getItem(BRIEF_STORAGE_KEY)).not.toBeNull());
    const { brief } = JSON.parse(window.sessionStorage.getItem(BRIEF_STORAGE_KEY)!);
    const item = brief.items.find((entry: { tool: string }) => entry.tool === "roi_comparison");
    expect(item.facts.a_break_even_tasks.value).toBe(62);
    expect(item.facts.b_net_horizon.value).toBe(1400);
    expect(Object.keys(item.facts).filter((key) => /coverage|minutes|cost/.test(key))).toEqual([]);
    expect(JSON.stringify(brief)).not.toContain("Мария");
    expect(window.location.search).toBe(`?r=${DOCUMENTED}`);
  });
});

describe("texts and signs", () => {
  it("has the same texts and placeholders in both languages", () => {
    const shape = (value: unknown): unknown => (typeof value === "string" ? [value.trim() !== "", ...(value.match(/\{\w+\}/g) ?? []).sort()] : Object.fromEntries(Object.entries(value as object).map(([k, v]) => [k, shape(v)])));
    expect(shape(roiCompareTexts.en)).toEqual(shape(roiCompareTexts.bg));
    expect(JSON.stringify(roiCompareTexts.en)).not.toMatch(/[А-я]/);
  });

  it("is shown in English too", () => {
    renderRoi(DOCUMENTED, "en");
    expect(screen.getByTestId("roi-break-even-volume")).toHaveTextContent("62 tasks per month");
    expect(screen.getByRole("button", { name: roiCompareTexts.en.comparison.open })).toBeInTheDocument();
  });

  it("gives a difference its sign, and none when it rounds to zero", () => {
    expect([12.4, -12.6, 0.2, -0.2].map((value) => signed(value, String))).toEqual(["+12", "−13", "0", "0"]);
    expect(signed(-0.04, String, 1)).toBe("0");
    expect([87.5, -87.5].map((value) => signed(value, String))).toEqual(["+88", "−88"]);
  });
});
