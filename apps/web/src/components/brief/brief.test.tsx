import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AddToBrief } from "@/components/brief/AddToBrief";
import { ProjectBriefView } from "@/components/brief/ProjectBriefView";
import { ProjectBriefPanel } from "@/components/admin/ProjectBriefPanel";
import { AdminI18nProvider } from "@/components/admin/AdminI18n";
import { ContactForm } from "@/components/contact/ContactForm";
import { contactFormProps } from "@/lib/contact-form-props";
import { EMPTY_BRIEF, differs, factText, readBrief, toBriefPayload, toItem, withAmounts, withFact, withItem } from "@/lib/project-brief";
import { roiFacts } from "@/lib/project-brief-adapters";
import type { BriefSpec } from "@/lib/project-brief-spec";
import rawSpec from "@/lib/project-brief-spec.json";
import { briefTexts } from "@/i18n/brief";
import { BRIEF_MAX_AGE_MS, BRIEF_STORAGE_KEY, clearBrief, openBrief, resetBriefStore } from "@/lib/project-brief-store";
import { calculateRoi, type RoiInputs } from "@/lib/roi";
import vectors from "@/lib/roi.vectors.json";
import { resetSiteFlags } from "@/lib/use-site-flags";

const spec = rawSpec as unknown as BriefSpec;
const inputs = vectors.vectors[0].inputs as unknown as RoiInputs;
const facts = roiFacts(inputs, calculateRoi(inputs));
const stored = () => JSON.parse(window.sessionStorage.getItem(BRIEF_STORAGE_KEY) ?? "null");

beforeEach(async () => {
  window.sessionStorage.clear();
  resetBriefStore();
  await clearBrief();
  resetSiteFlags({ projectBrief: true });
  vi.unstubAllGlobals();
});

describe("contract functions", () => {
  const item = toItem(spec, "roi", facts)!;

  it("keeps numbers with two decimals and their origin, and leaves the hourly cost out at first", () => {
    expect(item.facts.net_monthly).toEqual({ value: 85.2, origin: "calculated" });
    expect(item.facts.hourly_cost).toEqual({ value: 18, origin: "entered", off: true });
    expect(toBriefPayload({ ...EMPTY_BRIEF, items: [item] }, spec, "bg")!.items[0].facts.map((f) => f.key)).not.toContain("hourly_cost");
  });

  it("drops everything the contract does not know", () => {
    expect(toItem(spec, "roi", { volume: 0.5, note: "Мария от склада", minutes: 5 } as never)!.facts).toEqual({ minutes: { value: 5, origin: "entered" } });
    expect(toItem(spec, "unknown", facts)).toBeNull();
    expect(readBrief({ goal: "buy", items: [{ ...item, facts: { volume: { value: "<b>", origin: "entered" } } }] }, spec)).toEqual({ ...EMPTY_BRIEF, goal: undefined, nextStep: undefined });
  });

  it("removes all amounts at once and keeps the visitor's choices when the result is replaced", () => {
    const without = withAmounts({ ...EMPTY_BRIEF, items: [item] }, spec, false);
    const sent = toBriefPayload(without, spec, "en")!.items[0].facts.map((f) => f.key);
    expect(sent).toEqual(["volume", "minutes", "coverage", "time_reduction", "review_minutes", "exception_rate", "horizon", "realization", "hours_released", "payback_months"]);
    const changed = toItem(spec, "roi", { ...facts, run_cost: 99 })!;
    expect(withItem(without, changed).items[0].facts.run_cost).toEqual({ value: 99, origin: "entered", off: true });
    expect(differs(item, changed)).toBe(true);
    expect(differs(withFact({ ...EMPTY_BRIEF, items: [item] }, "roi", "volume", false).items[0], item)).toBe(false);
  });

  it("names values in both languages", () => {
    const rule = spec.tools.roi.facts.net_monthly;
    expect(factText(rule, 1234.5, "bg").replace(/\s/g, " ")).toBe("1 234,5 €/мес.");
    expect(factText(rule, 1234.5, "en")).toBe("1,234.5 €/month");
    expect(factText(spec.tools.roi.facts.payback_months, null, "bg")).toContain("не се откупува");
  });
});

describe("adding a result", () => {
  it("draws nothing while the brief is off, and when the flags cannot be read", async () => {
    resetSiteFlags();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const { container } = render(<AddToBrief locale="bg" tool="roi" facts={facts} />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("adds, notices a changed result, updates and never sends anything", async () => {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    const user = userEvent.setup();
    const { rerender } = render(<AddToBrief locale="bg" tool="roi" facts={facts} />);
    await user.click(await screen.findByRole("button", { name: "Добави към запитване" }));
    expect(await screen.findByText(/Нищо не е изпратено/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Преглед на резюмето/ })).toHaveAttribute("href", "/bg/proektno-rezyume");
    // The pressed button is gone; the keyboard goes on from the link beside it.
    expect(screen.getByRole("link", { name: /Преглед на резюмето/ })).toHaveFocus();
    rerender(<AddToBrief locale="bg" tool="roi" facts={{ ...facts, volume: 500 }} />);
    expect(await screen.findByText(/вече е различен/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Обнови в резюмето" }));
    await waitFor(() => expect(stored().brief.items[0].facts.volume.value).toBe(500));
    expect(stored().brief.items).toHaveLength(1);
    expect(network).not.toHaveBeenCalled();
  });

  it("adds agents one by one", async () => {
    const user = userEvent.setup();
    render(
      <>
        <AddToBrief locale="en" tool="agents" merge label="Choose this agent" facts={{ agents: ["support"] }} />
        <AddToBrief locale="en" tool="agents" merge label="Choose that agent" facts={{ agents: ["lead_qualification"] }} />
      </>,
    );
    const known = Object.keys(spec.tools.agents.facts.agents.options!);
    expect(known).toContain("lead_qualification");
    await user.click(await screen.findByRole("button", { name: "Choose that agent" }));
    await waitFor(() => expect(stored().brief.items[0].facts.agents.value).toEqual(["lead_qualification"]));
  });

  it("works without browser storage until the page is left", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const user = userEvent.setup();
    render(
      <>
        <AddToBrief locale="bg" tool="roi" facts={facts} />
        <ProjectBriefView locale="bg" toolHrefs={{}} />
      </>,
    );
    await user.click(await screen.findByRole("button", { name: "Добави към запитване" }));
    expect(await screen.findByText(/не позволява запазване/)).toBeInTheDocument();
    expect(screen.getByTestId("brief-item-roi")).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it("forgets an old brief", async () => {
    const item = toItem(spec, "roi", facts);
    window.sessionStorage.setItem(BRIEF_STORAGE_KEY, JSON.stringify({ savedAt: Date.now() - BRIEF_MAX_AGE_MS - 1, brief: { ...EMPTY_BRIEF, items: [item] } }));
    expect(await openBrief()).toEqual(EMPTY_BRIEF);
    expect(stored()).toBeNull();
  });
});

const save = (brief: object) => window.sessionStorage.setItem(BRIEF_STORAGE_KEY, JSON.stringify({ savedAt: Date.now(), brief }));

describe("summary page", () => {
  it("removes a line, the amounts, one result and everything; the other language shows the same content", async () => {
    save({ ...EMPTY_BRIEF, items: [toItem(spec, "roi", facts), toItem(spec, "agents", { agents: ["lead_qualification"] })] });
    const user = userEvent.setup();
    const { unmount } = render(<ProjectBriefView locale="bg" toolHrefs={{ roi: "/bg/x" }} />);
    const roi = await screen.findByTestId("brief-item-roi");
    await user.click(within(roi).getByRole("checkbox", { name: /Задачи на месец/ }));
    await user.click(screen.getByRole("button", { name: "Махни паричните суми" }));
    await waitFor(() => expect(stored().brief.items[0].facts.net_monthly.off).toBe(true));
    expect(stored().brief.items[0].facts.volume.off).toBe(true);
    unmount();
    render(<ProjectBriefView locale="en" toolHrefs={{}} />);
    expect(within(await screen.findByTestId("brief-item-roi")).getByText(/Net monthly/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Remove .*agent/i }));
    await waitFor(() => expect(stored().brief.items).toHaveLength(1));
    await user.click(screen.getByRole("button", { name: "Clear everything" }));
    expect(await screen.findByTestId("brief-empty")).toBeInTheDocument();
    expect(stored()).toBeNull();
  });

  it("keeps the keyboard focus on the page after a result is removed and after everything is cleared", async () => {
    save({ ...EMPTY_BRIEF, goal: "stop_manual_entry", items: [toItem(spec, "roi", facts), toItem(spec, "agents", { agents: ["lead_qualification"] })] });
    const user = userEvent.setup();
    render(<ProjectBriefView locale="en" toolHrefs={{}} />);
    await user.click((await screen.findAllByRole("button", { name: /Remove/ }))[0]);
    await waitFor(() => expect(document.getElementById("brief-results-title")).toHaveFocus());
    await user.click(screen.getByRole("button", { name: "Clear everything" }));
    await waitFor(() => expect(document.getElementById("brief-empty-text")).toHaveFocus());
  });

  it.each(["bg", "en"] as const)("%s: says next to the results that they are as they were when added", async (locale) => {
    save({ ...EMPTY_BRIEF, goal: "stop_manual_entry", items: [toItem(spec, "roi", facts)] });
    const { unmount } = render(<ProjectBriefView locale={locale} toolHrefs={{}} />);
    const results = (await screen.findByTestId("brief-item-roi")).closest("section")!;
    expect(within(results).getByText(briefTexts[locale].asAdded)).toBeInTheDocument();
    unmount();
    save({ ...EMPTY_BRIEF, goal: "stop_manual_entry" });
    render(<ProjectBriefView locale={locale} toolHrefs={{}} />);
    await screen.findByTestId("project-brief");
    expect(screen.queryByText(briefTexts[locale].asAdded)).not.toBeInTheDocument();
  });

  it.each(["bg", "en"] as const)("%s: prints with the browser, and only what is included", async (locale) => {
    const t = briefTexts[locale];
    const [chosen, other] = Object.keys(spec.constraints);
    save({ ...EMPTY_BRIEF, goal: "stop_manual_entry", constraints: [chosen], items: [toItem(spec, "roi", facts)] });
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    const user = userEvent.setup();
    render(<ProjectBriefView locale={locale} toolHrefs={{ roi: "/bg/x" }} />);
    await user.click(await screen.findByRole("button", { name: t.print }));
    expect(print).toHaveBeenCalledTimes(1);
    expect(network).not.toHaveBeenCalled();
    print.mockRestore();

    // The paper gets what has no `print:hidden` on it or around it.
    const onPaper = (node: Element) => node.closest('[class~="print:hidden"]') === null;
    const roi = screen.getByTestId("brief-item-roi");
    const label = (key: string) => within(roi).getByText(spec.tools.roi.facts[key].label[locale]);
    expect(onPaper(label("net_monthly"))).toBe(true);
    expect(onPaper(label("hourly_cost"))).toBe(false); // left out until the visitor includes it
    expect(onPaper(screen.getByText(t.notOffer))).toBe(true);
    expect(onPaper(screen.getByText(t.asAdded))).toBe(true);
    expect(onPaper(screen.getByLabelText(t.goal))).toBe(true);
    expect(onPaper(screen.getByLabelText(spec.constraints[chosen][locale]))).toBe(true);
    expect(onPaper(screen.getByLabelText(spec.constraints[other][locale]))).toBe(false);
    expect(onPaper(screen.getByRole("group", { name: t.questions }))).toBe(false); // nothing chosen, no empty heading
    expect([...screen.getAllByRole("button"), ...screen.getAllByRole("link")].filter(onPaper)).toEqual([]);
    // The clipboard text says the same.
    expect(onPaper(within(roi).getAllByRole("checkbox")[0])).toBe(false);
  });

  it("warns about a result of an older version", async () => {
    save({ ...EMPTY_BRIEF, items: [{ ...toItem(spec, "roi", facts), version: "2025-01" }] });
    render(<ProjectBriefView locale="bg" toolHrefs={{}} />);
    expect(await screen.findByText(/по-стара версия/)).toBeInTheDocument();
  });
});

describe("contact form", () => {
  const byId = (field: string) => document.getElementById(`contact-${field}`)!;
  const props = contactFormProps("bg");
  type Sent = { url: string; body: Record<string, unknown> };
  function api(answers: (Response | Error)[], access: object = { token: "t", company_required: true, accepts: ["submission_key", "project_brief"] }) {
    const sent: Sent[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/form-token")) return Response.json(access);
        sent.push({ url, body: JSON.parse(String(init?.body)) });
        const answer = answers.shift()!;
        if (answer instanceof Error) throw answer;
        return answer;
      }),
    );
    return sent;
  }
  const accepted = () => Response.json({ reference: "ABCD1234" }, { status: 201 });
  async function fillIn(user: ReturnType<typeof userEvent.setup>, company = "Тест ЕООД") {
    await user.type(byId("name"), "Тест Клиент");
    if (company) await user.type(byId("company"), company);
    await user.type(byId("email"), "test@example.com");
    await user.type(byId("message"), "Въвеждам поръчките ръчно в складова система.");
    await user.click(document.getElementById("contact-privacy_acknowledged")!);
  }
  const submit = () => document.querySelector<HTMLButtonElement>("button[type=submit]")!;

  it("sends only the approved lines, once, and clears the brief", async () => {
    save({ ...EMPTY_BRIEF, goal: "stop_manual_entry", items: [toItem(spec, "roi", facts)] });
    const sent = api([new Error("lost"), accepted()]);
    const user = userEvent.setup();
    render(<ContactForm {...props} attachBrief />);
    expect(await screen.findByTestId("contact-brief")).toHaveAttribute("data-attached", "true");
    await waitFor(() => expect(document.querySelector<HTMLSelectElement>("#contact-service")!.value).toBe("automation"));
    await user.click(screen.getByText("Вижте какво се изпраща"));
    await user.click(screen.getByRole("button", { name: /Премахни Задачи на месец/ }));
    await waitFor(() => expect(screen.getByText("Вижте какво се изпраща")).toHaveFocus()); // the focus moves a frame later
    await fillIn(user);
    await user.click(submit());
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(byId("name")).toHaveValue("Тест Клиент");
    await user.click(submit());
    expect(await screen.findByTestId("contact-success")).toHaveTextContent("ABCD1234");
    expect(sent).toHaveLength(2);
    // The retry after the lost answer is the same operation.
    expect(sent[1].body.submission_key).toBe(sent[0].body.submission_key);
    const brief = sent[1].body.project_brief as { goal: string; items: { facts: { key: string }[] }[] };
    expect(brief.goal).toBe("stop_manual_entry");
    const keys = brief.items[0].facts.map((f) => f.key);
    expect(keys).toContain("net_monthly");
    expect(keys).not.toContain("volume");
    expect(keys).not.toContain("hourly_cost");
    expect(stored()).toBeNull();
  });

  it("every kind of line can be removed before sending, also with the keyboard", async () => {
    save({
      ...EMPTY_BRIEF,
      goal: "stop_manual_entry",
      nextStep: Object.keys(spec.nextSteps)[0],
      constraints: Object.keys(spec.constraints).slice(0, 2),
      questions: Object.keys(spec.questions).slice(0, 2),
      items: [toItem(spec, "agents", { agents: ["lead_qualification"] })],
    });
    const sent = api([accepted()]);
    const user = userEvent.setup();
    render(<ContactForm {...props} initialService="seo" attachBrief />);
    await user.click(await screen.findByText("Вижте какво се изпраща"));
    const press = async (label: string) => {
      screen.getByRole("button", { name: `Премахни ${label}` }).focus();
      await user.keyboard("{Enter}");
      await waitFor(() => expect(screen.queryByRole("button", { name: `Премахни ${label}` })).not.toBeInTheDocument());
      await waitFor(() => expect(screen.getByText("Вижте какво се изпраща")).toHaveFocus());
    };
    await press("Цел");
    await press("Предпочитан следващ ход");
    await press(Object.values(spec.constraints)[0].bg);
    await press(Object.values(spec.questions)[1].bg);
    // The summary itself is changed, so the page of the summary shows the same.
    expect(stored().brief).toMatchObject({ constraints: [Object.keys(spec.constraints)[1]], questions: [Object.keys(spec.questions)[0]] });
    await fillIn(user);
    await user.click(submit());
    await screen.findByTestId("contact-success");
    const brief = sent[0].body.project_brief as Record<string, unknown>;
    expect(brief).not.toHaveProperty("goal");
    expect(brief).not.toHaveProperty("next_step");
    expect(brief.constraints).toEqual([Object.keys(spec.constraints)[1]]);
    expect(brief.open_questions).toEqual([Object.keys(spec.questions)[0]]);
  });

  it("removing the last line leaves the keyboard in the form", async () => {
    save({ ...EMPTY_BRIEF, goal: "stop_manual_entry" });
    api([]);
    const user = userEvent.setup();
    render(<ContactForm {...props} attachBrief />);
    await user.click(await screen.findByText("Вижте какво се изпраща"));
    await user.click(screen.getByRole("button", { name: "Премахни Цел" }));
    await waitFor(() => expect(screen.queryByTestId("contact-brief")).not.toBeInTheDocument());
    await waitFor(() => expect(byId("message")).toHaveFocus());
    expect(stored()).toBeNull();
  });

  it("the way to change the summary is an ordinary page load once something is typed, so the browser asks first", async () => {
    save({ ...EMPTY_BRIEF, goal: "stop_manual_entry" });
    api([]);
    const user = userEvent.setup();
    render(<ContactForm {...props} attachBrief />);
    const link = async () => screen.findByRole("link", { name: "Промени резюмето" });
    const before = await link();
    await user.type(byId("name"), "Тест");
    const after = await link();
    expect(after).toHaveAttribute("href", before.getAttribute("href"));
    // Another element: the one of the router is gone.
    expect(after).not.toBe(before);
    const leaving = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
  });

  it("Back after a sent summary: nothing is attached and nothing is sent again", async () => {
    save({ ...EMPTY_BRIEF, goal: "stop_manual_entry", items: [toItem(spec, "roi", facts)] });
    const sent = api([accepted()]);
    const user = userEvent.setup();
    const { unmount } = render(<ContactForm {...props} initialService="seo" attachBrief />);
    await screen.findByTestId("contact-brief");
    await fillIn(user);
    await user.click(submit());
    await screen.findByTestId("contact-success");
    unmount();
    // The address still says that the visitor came from the summary.
    render(<ContactForm {...props} initialService="seo" attachBrief />);
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("/form-token"))).toHaveLength(2));
    expect(screen.queryByTestId("contact-brief")).not.toBeInTheDocument();
    for (const field of ["name", "email", "message"]) expect(byId(field), field).toHaveValue("");
    expect(sent).toHaveLength(1);
  });

  it("does not say that a summary was sent when every line of it was left out", async () => {
    save({ ...EMPTY_BRIEF, items: [toItem(spec, "agents", { agents: ["lead_qualification"] })] });
    const sent = api([accepted()]);
    const user = userEvent.setup();
    render(<ContactForm {...props} initialService="seo" attachBrief />);
    await user.click(await screen.findByText("Вижте какво се изпраща"));
    await user.click(screen.getByRole("button", { name: /^Премахни / }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Премахни / })).not.toBeInTheDocument());
    await waitFor(() => expect(document.body).not.toHaveFocus());
    await fillIn(user);
    await user.click(submit());
    const success = await screen.findByTestId("contact-success");
    expect(sent[0].body).not.toHaveProperty("project_brief");
    expect(success).not.toHaveTextContent("Приложеното резюме е изпратено");
    expect(stored()).not.toBeNull();
  });

  it("offers a stored brief without attaching it, and a changed enquiry is a new operation", async () => {
    save({ ...EMPTY_BRIEF, items: [toItem(spec, "roi", facts)] });
    const sent = api([new Error("lost"), accepted()]);
    const user = userEvent.setup();
    render(<ContactForm {...props} initialService="seo" />);
    expect(await screen.findByTestId("contact-brief")).toHaveAttribute("data-attached", "false");
    await fillIn(user);
    await user.click(submit());
    await waitFor(() => expect(sent).toHaveLength(1));
    await waitFor(() => expect(screen.getByRole("alert").parentElement).toHaveFocus()); // the message takes the focus before the visitor goes on
    await user.type(byId("name"), " Втори");
    await user.click(submit());
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[0].body).not.toHaveProperty("project_brief");
    expect(sent[1].body.submission_key).not.toBe(sent[0].body.submission_key);
    await screen.findByTestId("contact-success");
    expect(stored()).not.toBeNull();
  });

  it("sends nothing new to an older API", async () => {
    save({ ...EMPTY_BRIEF, items: [toItem(spec, "roi", facts)] });
    const sent = api([accepted()], { token: "t" });
    const user = userEvent.setup();
    render(<ContactForm {...props} attachBrief initialService="automation" />);
    await fillIn(user);
    await user.click(submit());
    await screen.findByTestId("contact-success");
    expect(Object.keys(sent[0].body).sort()).toEqual(
      ["company", "email", "form_token", "locale", "marketing_consent", "message", "name", "phone", "privacy_acknowledged", "service", "website"].sort(),
    );
    expect(screen.queryByTestId("service-questions")).toBeNull();
  });

  it("asks for a company only when it is needed and adds the optional answers", async () => {
    const sent = api([accepted()], { token: "t", company_required: false, accepts: ["submission_key", "project_brief"] });
    const user = userEvent.setup();
    render(<ContactForm {...props} initialService="automation" />);
    const questions = await screen.findByTestId("service-questions");
    await user.selectOptions(within(questions).getByLabelText(/Колко често/), "unknown");
    await fillIn(user, "");
    await user.click(submit());
    await screen.findByTestId("contact-success");
    expect(sent[0].body).not.toHaveProperty("company");
    expect(sent[0].body.marketing_consent).toBe(false);
    expect((sent[0].body.project_brief as { items: object[] }).items).toEqual([
      { tool: "service_questions", version: "1", facts: [{ key: "frequency", origin: "entered", value: "unknown" }] },
    ]);
  });

  it("still needs a company for a written quote", async () => {
    const sent = api([], { token: "t", company_required: false, accepts: [] });
    const user = userEvent.setup();
    render(<ContactForm {...props} initialService="seo" initialInquiry="quote" />);
    await fillIn(user, "");
    await user.click(submit());
    expect(document.getElementById("contact-company-error")).toHaveTextContent(/\S/);
    expect(sent).toHaveLength(0);
  });
});

describe("CRM panel", () => {
  it("separates what the client entered from what was calculated and survives removed keys", async () => {
    render(
      <AdminI18nProvider locale="bg">
        <ProjectBriefPanel
          brief={{
            schema_version: "1",
            locale: "bg",
            goal: "stop_manual_entry",
            next_step: null,
            constraints: [],
            open_questions: ["volume"],
            items: [
              { tool: "roi", version: "2026-11.1", check: "confirmed", facts: [{ key: "volume", origin: "entered", value: 400 }, { key: "net_monthly", origin: "calculated", value: 85.2 }] },
              { tool: "retired", version: "0", check: "other_version", facts: [{ key: "gone", origin: "entered", value: "old_key" }] },
            ],
          }}
        />
      </AdminI18nProvider>,
    );
    const roi = await screen.findByTestId("lead-brief-roi");
    expect(within(roi).getByText("Въведено от клиента")).toBeInTheDocument();
    expect(within(roi).getByText("Изчислено или от каталог")).toBeInTheDocument();
    expect(within(roi).getByText("Преизчислено, съвпада")).toBeInTheDocument();
    expect(screen.getByTestId("lead-brief-retired")).toHaveTextContent("old_key");
  });

  it("names the service and the source, and points to the staff notes instead of mixing them in", async () => {
    render(
      <AdminI18nProvider locale="bg">
        <ProjectBriefPanel service="AI процеси" source="Контактна форма" brief={{ schema_version: "1", locale: "bg", goal: "retired_goal", next_step: null, constraints: [], open_questions: [], items: [] }} />
      </AdminI18nProvider>,
    );
    const panel = await screen.findByTestId("lead-project-brief");
    expect(panel).toHaveTextContent("AI процеси");
    expect(panel).toHaveTextContent("Контактна форма");
    expect(panel).toHaveTextContent("retired_goal");
    expect(panel).toHaveTextContent("Бележките на екипа са отделно");
  });
});
