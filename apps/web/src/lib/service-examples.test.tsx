import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { SeeExamples } from "@/components/sections/SeeExamples";
import type { ServiceKey } from "@/content/types";
import { locales } from "@/i18n/config";
import { DEMO_KEYS } from "@/lib/demo-slugs";
import { DOMAINS } from "@/lib/domains";
import { domainExamples, SERVICE_EXAMPLES } from "@/lib/service-examples";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe("examples between a service and its tools", () => {
  it("exist for every service and every domain", () => {
    for (const key of Object.keys(SERVICE_EXAMPLES) as ServiceKey[]) expect(SERVICE_EXAMPLES[key].demos.length + SERVICE_EXAMPLES[key].scenarios.length, key).toBeGreaterThan(0);
    for (const { key } of DOMAINS) expect(domainExamples(key).scenarios.length, key).toBeGreaterThan(0);
  });

  it("lead to every demonstration from at least one service", () => {
    const linked = new Set(Object.values(SERVICE_EXAMPLES).flatMap((item) => item.demos));
    expect(DEMO_KEYS.filter((key) => !linked.has(key))).toEqual([]);
  });

  it.each(locales)("say that the data is invented and name the kind of every example (%s)", (locale) => {
    render(<SeeExamples locale={locale} examples={SERVICE_EXAMPLES.automation} id="x" />);
    const block = screen.getByTestId("see-examples");
    expect(block).toHaveTextContent(locale === "bg" ? "не са клиентски проекти" : "not client projects");
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    for (const item of items) {
      expect(item).toHaveTextContent(locale === "bg" ? /Симулация|Примерен сценарий/ : /Simulation|Example scenario/);
      expect(within(item).getByRole("link").getAttribute("href")).toMatch(new RegExp(`^/${locale}/`));
    }
  });
});
