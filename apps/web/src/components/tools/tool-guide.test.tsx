import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { ToolGuide } from "@/components/tools/ToolGuide";
import { toolGuideTexts } from "@/i18n/tool-guide";
import { registerAnalyticsSink } from "@/lib/analytics";
import { GUIDE_GOALS } from "@/lib/tool-guide";
import { guideTools } from "@/lib/tool-guide-data";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const t = toolGuideTexts.bg;
const tools = guideTools("bg");
const title = (key: string) => tools.find((tool) => tool.key === key)!.title;
const start = (key: string) => t.recommendation.replace("{tool}", title(key));

describe("ToolGuide", () => {
  it("asks three questions, all skipped at first, and shows no result before it is asked", () => {
    render(<ToolGuide locale="bg" tools={tools} />);
    const groups = screen.getAllByRole("group");
    expect(groups).toHaveLength(3);
    for (const group of groups) expect(within(group).getByRole("radio", { name: t.skip })).toBeChecked();
    expect(within(groups[0]).getAllByRole("radio")).toHaveLength(GUIDE_GOALS.length + 1);
    expect(screen.queryByTestId("tool-guide-result")).toBeNull();
    // The section carries the anchor other pages link to.
    expect(document.getElementById("koi-instrument")).toContainElement(screen.getByRole("heading", { level: 2 }));
    expect(document.getElementById("koi-instrument")).toHaveAccessibleName(t.title);
  });

  it("reports only the key of the recommended tool", async () => {
    const user = userEvent.setup();
    const events: unknown[] = [];
    const remove = registerAnalyticsSink((event) => events.push({ ...event }));
    render(<ToolGuide locale="bg" tools={tools} />);
    await user.click(screen.getByRole("radio", { name: t.goal.options.reliability }));
    await user.click(screen.getByRole("button", { name: t.submit }));
    remove();
    expect(events).toEqual([{ name: "guide_completed", tool: "funnel", locale: "bg", result: "observability" }]);
  });

  it("recommends one tool with a reason, time, inputs and result, and follows a changed answer", async () => {
    const user = userEvent.setup();
    render(<ToolGuide locale="bg" tools={tools} />);
    await user.click(screen.getByRole("radio", { name: t.goal.options.manual_work }));
    await user.click(screen.getByRole("radio", { name: t.result.options.money }));
    await user.click(screen.getByRole("button", { name: t.submit }));

    const result = screen.getByTestId("tool-guide-result");
    await waitFor(() => expect(within(result).getByRole("heading", { level: 3, name: start("roi") })).toHaveFocus());
    expect(result).toHaveTextContent(t.tools.roi.why);
    expect(result).toHaveTextContent(t.tools.roi.needs);
    expect(result).toHaveTextContent("около 4 мин");
    expect(result).toHaveTextContent(tools.find((tool) => tool.key === "roi")!.output);
    expect(result).toHaveTextContent(`${t.goal.options.manual_work}; ${t.result.options.money}`);
    expect(within(result).getByRole("link", { name: t.open })).toHaveAttribute("href", tools.find((tool) => tool.key === "roi")!.href);
    expect(within(screen.getByTestId("tool-guide-alternatives")).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();

    await user.click(screen.getByRole("radio", { name: t.goal.options.reliability }));
    expect(screen.getByTestId("tool-guide-result")).toHaveAttribute("data-tool", "observability");
    expect(screen.getByRole("status")).toHaveTextContent(title("observability"));
    // It measures no amounts, and the guide says so.
    expect(screen.getByTestId("tool-guide-result")).toHaveTextContent(t.otherResult.replace("{result}", t.result.options.money));
  });

  it("works with the keyboard alone and with every question skipped", async () => {
    const user = userEvent.setup();
    render(<ToolGuide locale="bg" tools={tools} />);
    await user.tab();
    await user.tab();
    await user.tab();
    await user.tab();
    expect(screen.getByRole("button", { name: t.submit })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByTestId("tool-guide-result")).toHaveTextContent(t.noAnswers);
    expect(screen.getByTestId("tool-guide-result")).toHaveAttribute("data-tool", "finder");
  });

  it("counts a tool once and links to the whole list", () => {
    render(<ToolGuide locale="bg" tools={[...tools, tools[0], tools[3]]} catalogueHref="#vsichki-instrumenti" />);
    expect(screen.getByRole("link", { name: t.all.replace("{count}", String(tools.length)) })).toHaveAttribute("href", "#vsichki-instrumenti");
  });

  it("never offers a tool that is switched off", async () => {
    const user = userEvent.setup();
    render(<ToolGuide locale="bg" tools={tools.filter((tool) => tool.key !== "roi")} />);
    await user.click(screen.getByRole("radio", { name: t.known.options.numbers }));
    await user.click(screen.getByRole("radio", { name: t.result.options.money }));
    await user.click(screen.getByRole("button", { name: t.submit }));
    const result = screen.getByTestId("tool-guide-result");
    expect(result).toHaveAttribute("data-tool", "finder");
    expect(within(result).queryByRole("link", { name: title("roi") })).toBeNull();
  });

  it("says what to do when there is no tool at all", () => {
    render(<ToolGuide locale="en" tools={[]} />);
    const empty = screen.getByTestId("tool-guide-empty");
    expect(empty).toHaveTextContent(toolGuideTexts.en.empty);
    expect(within(empty).getByRole("link", { name: toolGuideTexts.en.contact })).toHaveAttribute("href", "/en/contact");
    expect(screen.queryByRole("radio")).toBeNull();
  });
});
