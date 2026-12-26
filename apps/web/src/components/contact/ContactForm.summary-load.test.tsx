import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ContactForm } from "@/components/contact/ContactForm";
import { briefTexts } from "@/i18n/brief";
import { contactFormProps } from "@/lib/contact-form-props";

// The contract of the summary is a separate chunk. It can be missing: a new version while the page is open, a dropped
// connection. The enquiry must not depend on it.
vi.mock("@/lib/project-brief-store", async (original) => {
  const failed = () => Promise.reject(new Error("chunk"));
  return { ...(await original<object>()), loadBriefSpec: failed, openBrief: failed, useBrief: () => null };
});

const byId = (field: string) => document.getElementById(`contact-${field}`)!;
const submit = () => document.querySelector<HTMLButtonElement>("button[type=submit]")!;
let sent: Record<string, unknown>[] = [];

beforeEach(() => {
  sent = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/form-token")) return Response.json({ token: "t", company_required: true, accepts: ["submission_key", "project_brief"] });
      sent.push(JSON.parse(String(init?.body)));
      return Response.json({ reference: "ABCD1234" }, { status: 201 });
    }),
  );
});

async function fillIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(byId("name"), "Тест Клиент");
  await user.type(byId("company"), "Тест ЕООД");
  await user.type(byId("email"), "test@example.com");
  await user.type(byId("message"), "Въвеждам поръчките ръчно в складова система.");
  await user.click(byId("privacy_acknowledged"));
}

describe("contact form when the summary cannot be loaded", () => {
  it("says so, keeps the text and sends without the summary on the next press", async () => {
    const user = userEvent.setup();
    render(<ContactForm {...contactFormProps("bg")} initialService="seo" attachBrief />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await fillIn(user);
    await user.click(submit());
    expect(await screen.findByText(briefTexts.bg.form.notLoaded)).toBeInTheDocument();
    expect(sent).toHaveLength(0);
    expect(submit()).toBeEnabled();
    expect(byId("message")).toHaveValue("Въвеждам поръчките ръчно в складова система.");
    await user.click(submit());
    expect(await screen.findByTestId("contact-success")).toHaveTextContent("ABCD1234");
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toHaveProperty("project_brief");
    expect(screen.queryByText(briefTexts.bg.form.clearedAfter)).toBeNull();
  });

  it("does not even ask for it when the visitor has nothing to attach", async () => {
    const user = userEvent.setup();
    render(<ContactForm {...contactFormProps("bg")} initialService="seo" />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await fillIn(user);
    await user.click(submit());
    expect(await screen.findByTestId("contact-success")).toBeInTheDocument();
    expect(sent).toHaveLength(1);
  });
});
