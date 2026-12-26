"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";

import { useSiteFlags } from "@/lib/use-site-flags";

const TotalCostCalculator = dynamic(() => import("@/components/pricing/TotalCostCalculator").then((module) => module.TotalCostCalculator));

/** While TOTAL_COST_ENABLED is off a visitor does not download the calculator. While it is on, it is in the HTML of the page. */
export function TotalCostWhenOn(props: ComponentProps<typeof TotalCostCalculator>) {
  return useSiteFlags().totalCost ? <TotalCostCalculator {...props} /> : null;
}
