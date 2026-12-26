import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it } from "vitest";

import { CareGuideWhenOn } from "@/components/care/CareGuideWhenOn";
import { TotalCostWhenOn } from "@/components/pricing/TotalCostWhenOn";
import { getContent } from "@/content";
import { careScopes } from "@/lib/care-scopes";
import { SwitchesProvider } from "@/lib/server-switches";
import { NO_FLAGS } from "@/lib/site-flags";

const scopes = careScopes(getContent("bg"));

describe("optional parts of the pages", () => {
  it("draw nothing while they are off", () => {
    const { container } = render(
      <>
        <CareGuideWhenOn locale="bg" scopes={scopes} />
        <TotalCostWhenOn {...({ locale: "bg" } as ComponentProps<typeof TotalCostWhenOn>)} />
      </>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("draw the guide when the server says that it is on", async () => {
    render(
      <SwitchesProvider flags={{ ...NO_FLAGS, careGuide: true }} configurator={false}>
        <CareGuideWhenOn locale="bg" scopes={scopes} />
      </SwitchesProvider>,
    );
    expect(await screen.findByTestId("care-guide", {}, { timeout: 5000 })).toBeInTheDocument();
  });
});
