"use client";

import { useSearchParams } from "next/navigation";
import { type ComponentProps, useLayoutEffect, useState } from "react";

import { ContactForm } from "@/components/contact/ContactForm";
import type { ContactValues } from "@/lib/contact-validation";
import { pickEarly, readEarlyInput } from "@/lib/early-input";

const KEPT = ["inquiry_type", "service", "name", "company", "email", "phone", "message", "privacy_acknowledged", "marketing_consent"] as const satisfies readonly (keyof ContactValues)[];

/** What was typed into the form of the prerendered page (`waiting`), which this one replaces, and where the cursor was. */
function takeOver(): { values: Partial<ContactValues>; focus: string } {
  const form = typeof document === "undefined" ? null : document.querySelector<HTMLFormElement>("form[data-waiting]");
  return { values: pickEarly<ContactValues>(readEarlyInput(form), KEPT), focus: form?.contains(document.activeElement) ? (document.activeElement?.id ?? "") : "" };
}

/**
 * Pre-fills the form from the URL. Bulgarian URLs use `?usluga=<service key>&tip=oferta&sreshta=<workshop key>`,
 * English URLs `?service=<service key>&type=quote&workshop=<workshop key>` (see `localizeSearch`); both are accepted.
 * An unknown workshop key is ignored.
 */
export function ContactFormWithParams({
  workshopTitles = {},
  ...props
}: Omit<ComponentProps<typeof ContactForm>, "initialService" | "initialInquiry" | "initialWorkshop" | "attachBrief" | "typedEarly" | "waiting"> & {
  workshopTitles?: Record<string, string>;
}) {
  const searchParams = useSearchParams();
  const [early] = useState(takeOver);
  useLayoutEffect(() => {
    if (early.focus) document.getElementById(early.focus)?.focus({ preventScroll: true });
  }, [early]);
  const service = searchParams.get("usluga") ?? searchParams.get("service") ?? "";
  const quote = searchParams.get("tip") === "oferta" || searchParams.get("type") === "quote";
  const workshopKey = searchParams.get("sreshta") ?? searchParams.get("workshop") ?? "";
  const workshop = Object.hasOwn(workshopTitles, workshopKey) ? { key: workshopKey, title: workshopTitles[workshopKey] } : undefined;
  // Only says that the visitor came from the project summary; the content itself never travels in an address.
  const attachBrief = (searchParams.get("rezyume") ?? searchParams.get("summary")) === "1";
  // "contact" is checked in the prerendered form, so only the other kind is a choice of the visitor.
  const { inquiry_type: kind, ...typed } = early.values;
  return (
    <ContactForm
      {...props}
      initialService={service}
      initialInquiry={quote || kind === "quote" ? "quote" : "contact"}
      initialWorkshop={workshop}
      attachBrief={attachBrief}
      typedEarly={typed}
    />
  );
}
