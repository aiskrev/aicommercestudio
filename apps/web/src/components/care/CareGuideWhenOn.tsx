"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";

import { useSiteFlags } from "@/lib/use-site-flags";

const CareGuide = dynamic(() => import("@/components/care/CareGuide").then((module) => module.CareGuide));

/** While CARE_GUIDE_ENABLED is off a visitor does not download the guide. While it is on, it is in the HTML of the page. */
export function CareGuideWhenOn(props: ComponentProps<typeof CareGuide>) {
  return useSiteFlags().careGuide ? <CareGuide {...props} /> : null;
}
