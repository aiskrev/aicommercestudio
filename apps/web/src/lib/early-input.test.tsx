import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { act, render } from "@testing-library/react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const params = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useSearchParams: () => new URLSearchParams(params.value) }));

import { AdvisorTool } from "@/components/advisor/AdvisorTool";
import { ContactFormWithParams } from "@/components/contact/ContactFormWithParams";
import { getContent } from "@/content";
import { contactFormProps } from "@/lib/contact-form-props";
import { pickEarly, readEarlyInput } from "@/lib/early-input";

const html = `<form data-waiting method="post">
  <input type="radio" name="inquiry_type" value="contact" checked /><input type="radio" name="inquiry_type" value="quote" />
  <select name="service"><option value="">-</option><option value="seo">seo</option></select>
  <input id="contact-name" name="name" /><input name="email" /><input name="website" /><input type="password" name="secret" />
  <textarea name="message"></textarea>
  <input type="checkbox" name="privacy_acknowledged" /><input type="checkbox" name="tools" value="a" /><input type="checkbox" name="tools" value="b" />
</form>`;
const field = (name: string) => document.querySelector<HTMLInputElement>(`form[data-waiting] [name="${name}"]`)!;

beforeEach(() => {
  document.body.innerHTML = "";
  params.value = "";
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
});

describe("input before the scripts load", () => {
  it("reads only what was filled in, and neither passwords nor the trap for robots", () => {
    document.body.innerHTML = html;
    field("name").value = "Анна";
    field("website").value = "robot";
    field("secret").value = "x";
    field("privacy_acknowledged").checked = true;
    document.querySelectorAll<HTMLInputElement>('[name="tools"]').forEach((box) => (box.checked = true));
    const found = readEarlyInput(document.querySelector("form"));
    expect(found).toEqual({ inquiry_type: "contact", name: "Анна", privacy_acknowledged: true, tools: ["a", "b"] });
    expect(pickEarly<{ name: string; email: string }>(found, ["name", "email"])).toEqual({ name: "Анна" });
    expect(readEarlyInput(null)).toEqual({});
  });

  it("the contact form takes over the text, the choices and the cursor", () => {
    document.body.innerHTML = html;
    field("name").value = "Анна";
    field("message").value = "Написано по-рано.";
    field("privacy_acknowledged").checked = true;
    field("name").focus();
    params.value = "usluga=automation";
    const host = document.body.appendChild(document.createElement("div"));
    // React removes the prerendered form while it shows this one, so its id is free by then.
    const form = render(<ContactFormWithParams {...contactFormProps("bg")} />, { container: host });
    expect(host.querySelector<HTMLInputElement>("#contact-name")!.value).toBe("Анна");
    expect(host.querySelector<HTMLTextAreaElement>("#contact-message")!.value).toBe("Написано по-рано.");
    expect(host.querySelector<HTMLInputElement>("#contact-privacy_acknowledged")!.checked).toBe(true);
    expect(host.querySelector<HTMLInputElement>("#contact-marketing_consent")!.checked).toBe(false);
    expect(host.querySelector<HTMLSelectElement>("#contact-service")!.value).toBe("automation");
    form.unmount();
  });

  it("the advisor keeps a description typed before it came to life", async () => {
    const props = { locale: "bg" as const, content: getContent("bg").advisor, contact: contactFormProps("bg") as React.ComponentProps<typeof AdvisorTool>["contact"], retentionDays: 90 };
    const host = document.body.appendChild(document.createElement("div"));
    host.innerHTML = renderToString(<AdvisorTool {...props} />);
    host.querySelector<HTMLTextAreaElement>("textarea")!.value = "Поръчките се преписват на ръка.";
    let root!: Root;
    await act(async () => {
      root = hydrateRoot(host, <AdvisorTool {...props} />);
    });
    expect(host.querySelector<HTMLTextAreaElement>("textarea")!.value).toBe("Поръчките се преписват на ръка.");
    await act(async () => root.unmount());
  });

  it("no form of the site can put what was typed in the address", () => {
    const root = path.join(process.cwd(), "src");
    const files = (readdirSync(root, { recursive: true }) as string[]).filter((file) => file.endsWith(".tsx") && !file.includes(".test."));
    const without = files.flatMap((file) => [...readFileSync(path.join(root, file), "utf8").matchAll(/<form\b(?![\s\S]{0,60}?\bmethod="post")/g)].map(() => file));
    expect(without).toEqual([]);
  });
});
