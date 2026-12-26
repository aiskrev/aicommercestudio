import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ContactForm } from "@/components/contact/ContactForm";
import { LanguageSwitcher } from "@/components/layout/LanguageSwitcher";
import { buildSlugMap } from "@/content";
import { bg } from "@/i18n/dictionaries/bg";
import { en } from "@/i18n/dictionaries/en";
import { registerAnalyticsSink } from "@/lib/analytics";
import { contactFormProps } from "@/lib/contact-form-props";
import { LIMITS } from "@/lib/contact-validation";

vi.mock("next/navigation", () => ({ usePathname: () => "/bg/kontakti" }));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const services = [
  { value: "seo", label: "SEO и органичен растеж" },
  { value: "other", label: "Друго / не съм сигурен" },
];

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => {
    if (url === "/api/public/form-token") return jsonResponse(200, { token: "tok-1" });
    return jsonResponse(201, { status: "received", reference: "AB12CD34", message: "ok" });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderForm(initialService = "", initialInquiry: "contact" | "quote" = "contact") {
  return render(
    <ContactForm
      labels={bg.form}
      messages={bg.validation}
      inquiry={bg.inquiry}
      services={services}
      initialService={initialService}
      initialInquiry={initialInquiry}
      privacyHref="/poveritelnost"
      aiLabels={bg.aiManagedForm}
      locale="bg"
    />,
  );
}

async function fillValid(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByLabelText(/Услуга/), "seo");
  await user.type(screen.getByLabelText(/Име и фамилия/), "Иван Петров");
  await user.type(screen.getByLabelText(/^Фирма/), "Примерна Фирма ЕООД");
  await user.type(screen.getByLabelText(/^Имейл/), "ivan@example.com");
  await user.type(screen.getByLabelText(/Описание на проекта/), "Нуждаем се от технически SEO одит на магазина.");
  await user.click(screen.getByRole("checkbox", { name: /Запознах се с Политиката за поверителност/ }));
}

describe("ContactForm", () => {
  it("renders all fields with accessible labels", () => {
    renderForm();
    for (const label of [/Услуга/, /Име и фамилия/, /^Фирма/, /^Имейл/, /Телефон/, /Описание на проекта/]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: "Политиката за поверителност" })).toHaveAttribute("href", "/poveritelnost");
  });

  it("pre-selects a valid initial service and ignores unknown ones", () => {
    const { unmount } = renderForm("seo");
    expect(screen.getByLabelText(/Услуга/)).toHaveValue("seo");
    unmount();
    renderForm("does-not-exist");
    expect(screen.getByLabelText(/Услуга/)).toHaveValue("");
  });

  it("shows validation errors and does not submit an empty form", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole("button", { name: bg.form.submit }));

    expect(await screen.findByText(bg.form.errorSummary)).toBeInTheDocument();
    expect(screen.getByText(bg.validation.service)).toBeInTheDocument();
    expect(screen.getByText(bg.validation.privacy)).toBeInTheDocument();
    expect(screen.getByLabelText(/Име и фамилия/)).toHaveAttribute("aria-invalid", "true");
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/public/leads")).toHaveLength(0);
  });

  it("submits a valid form and shows the reference number", async () => {
    const user = userEvent.setup();
    renderForm();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/public/form-token", expect.anything()));
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: bg.form.submit }));

    expect(await screen.findByTestId("contact-success")).toHaveTextContent("AB12CD34");
    const [, init] = fetchMock.mock.calls.find(([url]) => url === "/api/public/leads")!;
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({
      service: "seo",
      name: "Иван Петров",
      email: "ivan@example.com",
      phone: null,
      privacy_acknowledged: true,
      marketing_consent: false,
      website: "",
      form_token: "tok-1",
    });
  });

  it("reports a consultation request, and only its name, when a plain enquiry is sent", async () => {
    const user = userEvent.setup();
    const sink = vi.fn();
    const unregister = registerAnalyticsSink(sink);
    renderForm();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/public/form-token", expect.anything()));
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: bg.form.submit }));
    await screen.findByTestId("contact-success");
    unregister();
    // The first change of a field, once, and the confirmed enquiry.
    expect(sink.mock.calls.map(([event]) => event)).toEqual([
      { name: "contact_started", tool: "funnel", locale: "bg" },
      { name: "consultation_requested", tool: "funnel", locale: "bg" },
    ]);
    expect(JSON.stringify(sink.mock.calls)).not.toMatch(/ivan|AB12CD34|example.com/i);
  });

  it("maps server-side field errors onto the form", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url === "/api/public/form-token") return jsonResponse(200, { token: "tok-1" });
      return jsonResponse(422, {
        detail: "Моля, коригирайте маркираните полета.",
        errors: [{ field: "email", message: "Въведете валиден имейл адрес.", type: "value_error" }],
      });
    });
    const user = userEvent.setup();
    renderForm();
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: bg.form.submit }));

    expect(await screen.findByText("Въведете валиден имейл адрес.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Имейл/)).toHaveAttribute("aria-invalid", "true");
  });

  it("shows a friendly message when rate limited", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url === "/api/public/form-token" ? jsonResponse(200, { token: "t" }) : jsonResponse(429, { detail: "x" }),
    );
    const user = userEvent.setup();
    renderForm();
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: bg.form.submit }));
    expect(await screen.findByText(bg.form.rateLimited)).toBeInTheDocument();
  });
});

describe("ContactForm — quote requests", () => {
  it("shows the quote fields only for quote requests", async () => {
    const user = userEvent.setup();
    renderForm();
    expect(screen.queryByTestId("quote-fields")).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /Заявка за оферта/ }));
    expect(screen.getByTestId("quote-fields")).toBeInTheDocument();
    expect(screen.getByLabelText(/Платформа/)).toBeInTheDocument();
  });

  it("requires platform, budget and timeline for a quote", async () => {
    const user = userEvent.setup();
    renderForm("", "quote");
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: bg.form.submit }));
    expect(await screen.findAllByText(bg.validation.select)).toHaveLength(3);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("quote-requests"))).toHaveLength(0);
  });

  it("submits a quote to the quote endpoint with structured fields", async () => {
    const user = userEvent.setup();
    renderForm("", "quote");
    await fillValid(user);
    await user.selectOptions(screen.getByLabelText(/Платформа/), "shopify");
    await user.selectOptions(screen.getByLabelText(/Ориентировъчен бюджет/), "2500_10000");
    await user.selectOptions(screen.getByLabelText(/Желан срок/), "asap");
    await user.type(screen.getByLabelText(/Адрес на сайта/), "example.bg");
    await user.click(screen.getByRole("button", { name: bg.form.submit }));

    expect(await screen.findByTestId("contact-success")).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls.find(([u]) => String(u).includes("quote-requests"))!;
    expect(url).toBe("/api/public/quote-requests");
    expect(JSON.parse(init.body)).toMatchObject({
      platform: "shopify",
      budget_range: "2500_10000",
      timeline: "asap",
      website_url: "example.bg",
    });
  });

  it("does not send quote fields to the contact endpoint", async () => {
    const user = userEvent.setup();
    renderForm();
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: bg.form.submit }));
    await screen.findByTestId("contact-success");
    const [, init] = fetchMock.mock.calls.find(([u]) => u === "/api/public/leads")!;
    const body = JSON.parse(init.body);
    expect(body).not.toHaveProperty("platform");
    expect(body).not.toHaveProperty("website_url");
  });

  it("sends the workshop the enquiry is about, and drops it when the visitor removes it", async () => {
    const workshopLabels = { about: "Запитване за: {title}", remove: "Премахнете" };
    const props = {
      labels: bg.form,
      messages: bg.validation,
      inquiry: bg.inquiry,
      services,
      privacyHref: "/poveritelnost",
      aiLabels: bg.aiManagedForm,
      locale: "bg" as const,
      workshopLabels,
    };
    const user = userEvent.setup();
    const { unmount } = render(<ContactForm {...props} initialWorkshop={{ key: "kubernetes_review", title: "Преглед на Kubernetes платформата" }} />);
    expect(screen.getByTestId("contact-workshop")).toHaveTextContent("Запитване за: Преглед на Kubernetes платформата");
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: bg.form.submit }));
    await screen.findByTestId("contact-success");
    let [, init] = fetchMock.mock.calls.find(([url]) => url === "/api/public/leads")!;
    expect(JSON.parse(init.body).workshop).toBe("kubernetes_review");
    unmount();

    fetchMock.mockClear();
    render(<ContactForm {...props} initialWorkshop={{ key: "kubernetes_review", title: "Преглед на Kubernetes платформата" }} />);
    await user.click(screen.getByRole("button", { name: "Премахнете" }));
    expect(screen.queryByTestId("contact-workshop")).toBeNull();
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: bg.form.submit }));
    await screen.findByTestId("contact-success");
    [, init] = fetchMock.mock.calls.find(([url]) => url === "/api/public/leads")!;
    expect(JSON.parse(init.body)).not.toHaveProperty("workshop");
  });
});

const posts = () => fetchMock.mock.calls.filter(([url]) => url !== "/api/public/form-token");
const message = () => document.querySelector<HTMLTextAreaElement>("#contact-message")!;
/** What the browser does before it leaves the page: a prevented event is its question to the visitor. */
function asksBeforeLeaving(): boolean {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

describe("ContactForm — what the confirmation says", () => {
  it.each([
    ["contact", "Приехме запитване за консултация. Услуга: SEO и органичен растеж."],
    ["quote", "Приехме заявка за писмена оферта. Услуга: SEO и органичен растеж."],
  ] as const)("names the kind and the service and nothing that was typed: %s", async (kind, text) => {
    const user = userEvent.setup();
    renderForm("", kind);
    await fillValid(user);
    if (kind === "quote") {
      await user.selectOptions(screen.getByLabelText(/Платформа/), "shopify");
      await user.selectOptions(screen.getByLabelText(/Ориентировъчен бюджет/), "2500_10000");
      await user.selectOptions(screen.getByLabelText(/Желан срок/), "asap");
    }
    await user.click(screen.getByRole("button", { name: bg.form.submit }));
    const success = await screen.findByTestId("contact-success");
    expect(screen.getByTestId("contact-accepted")).toHaveTextContent(text);
    expect(success).not.toHaveTextContent(/Иван|Примерна Фирма|example\.com|одит/);
  });

  it("says it in English too", async () => {
    const user = userEvent.setup();
    render(<ContactForm {...contactFormProps("en")} initialService="seo" />);
    await user.type(document.getElementById("contact-name")!, "Test Client");
    await user.type(document.getElementById("contact-company")!, "Test Ltd");
    await user.type(document.getElementById("contact-email")!, "test@example.com");
    await user.type(message(), "We need a technical review of the store.");
    await user.click(document.getElementById("contact-privacy_acknowledged")!);
    await user.click(screen.getByRole("button", { name: en.form.submit }));
    expect(await screen.findByTestId("contact-accepted")).toHaveTextContent(/^We received a consultation request\. Service: SEO/);
  });
});

describe("ContactForm — the text of the visitor", () => {
  it("the outline is offered only for an empty description, so it never replaces typed text", async () => {
    const user = userEvent.setup();
    renderForm("seo");
    const offer = () => screen.queryByRole("button", { name: bg.form.messageTemplateButton });
    expect(offer()).toBeInTheDocument();
    await user.type(message(), "Мой текст");
    expect(offer()).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /Заявка за оферта/ }));
    await user.selectOptions(screen.getByLabelText(/Услуга/), "other");
    expect(message()).toHaveValue("Мой текст");

    await user.clear(message());
    await user.click(offer()!);
    expect(message()).toHaveValue(bg.form.messageTemplate);
    expect(message()).toHaveFocus();
    await user.type(message(), "до пролетта");
    expect(offer()).not.toBeInTheDocument();
    expect(message()).toHaveValue(`${bg.form.messageTemplate}до пролетта`);
  });

  it("sends a long text whole, with its lines", async () => {
    const user = userEvent.setup();
    renderForm();
    await fillValid(user);
    const line = "Въвеждам поръчките ръчно в складовата система и проверявам наличностите.\n";
    const long = line.repeat(Math.floor(LIMITS.message.max / line.length)).trim();
    await user.clear(message());
    await user.click(message());
    await user.paste(long);
    expect(message()).toHaveValue(long);
    expect(document.getElementById("contact-message-counter")).toHaveTextContent(`${long.length} / ${LIMITS.message.max}`);
    await user.click(screen.getByRole("button", { name: bg.form.submit }));
    await screen.findByTestId("contact-success");
    expect(JSON.parse(posts()[0][1].body).message).toBe(long);
  });

  it("does not cut a text over the limit: it says so and keeps every character", async () => {
    const user = userEvent.setup();
    renderForm();
    await fillValid(user);
    const long = "а".repeat(LIMITS.message.max + 1);
    fireEvent.change(message(), { target: { value: long } });
    await user.click(screen.getByRole("button", { name: bg.form.submit }));
    expect(document.getElementById("contact-message-error")).toHaveTextContent(bg.validation.maxLength.replace("{n}", String(LIMITS.message.max)));
    await waitFor(() => expect(message()).toHaveFocus());
    expect(message()).toHaveValue(long);
    expect(posts()).toHaveLength(0);
  });
});

describe("ContactForm — leaving a form that is filled in", () => {
  it("another language is an ordinary page load, and the browser asks before typed text is lost", async () => {
    const user = userEvent.setup();
    render(
      <>
        <LanguageSwitcher locale="bg" slugs={buildSlugMap()} labels={bg.language} />
        <ContactForm {...contactFormProps("bg")} />
      </>,
    );
    // The form itself did not ask for anything yet, and choices alone are not typed text.
    await user.click(screen.getByRole("radio", { name: /Заявка за оферта/ }));
    expect(asksBeforeLeaving()).toBe(false);
    await user.type(document.getElementById("contact-name")!, "Иван Петров");
    expect(asksBeforeLeaving()).toBe(true);

    // A plain link that nothing prevents: the browser loads the other page, so its question applies.
    const other = screen.getByTestId("lang-en");
    expect(other).toHaveAttribute("href", "/en/contact");
    let prevented = true;
    const stop = (event: MouseEvent) => {
      prevented = event.defaultPrevented;
      event.preventDefault(); // jsdom cannot open pages
    };
    window.addEventListener("click", stop);
    await user.click(other);
    window.removeEventListener("click", stop);
    expect(prevented).toBe(false);

    // Nothing typed is kept anywhere on the way.
    expect(`${window.location.href} ${JSON.stringify({ ...window.localStorage })} ${JSON.stringify({ ...window.sessionStorage })} ${document.cookie}`).not.toMatch(/Иван|%D0%98/);
    expect(document.cookie).toBe("acs_locale=en"); // the chosen language, nothing more

    await user.clear(document.getElementById("contact-name")!);
    expect(asksBeforeLeaving()).toBe(false);
  });

  it("does not ask for a text the visitor did not write", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ContactForm {...contactFormProps("bg")} initialMessage="Консултация по препоръките на съветника." />);
    expect(asksBeforeLeaving()).toBe(false);
    await user.type(message(), " Моля, обадете се.");
    expect(asksBeforeLeaving()).toBe(true);
    unmount();
    expect(asksBeforeLeaving()).toBe(false);

    renderForm();
    await user.click(screen.getByRole("button", { name: bg.form.messageTemplateButton }));
    expect(asksBeforeLeaving()).toBe(false);
  });

  it("Back after a sent enquiry sends nothing again and does not show the old data", async () => {
    const user = userEvent.setup();
    const { unmount } = renderForm();
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: bg.form.submit }));
    await screen.findByTestId("contact-success");
    expect(posts()).toHaveLength(1);
    expect(asksBeforeLeaving()).toBe(false);

    // The browser puts the same page back as it was: still the confirmation.
    await act(async () => void window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true })));
    expect(screen.getByTestId("contact-success")).toHaveTextContent("AB12CD34");
    expect(posts()).toHaveLength(1);

    // A new enquiry from the confirmation starts empty.
    await user.click(screen.getByRole("button", { name: bg.form.successAnother }));
    for (const field of ["name", "company", "email", "phone", "message"]) expect(document.getElementById(`contact-${field}`), field).toHaveValue("");
    unmount();

    // The page is opened anew.
    renderForm();
    for (const field of ["name", "company", "email", "phone", "message"]) expect(document.getElementById(`contact-${field}`), field).toHaveValue("");
    expect(screen.getByRole("checkbox", { name: /Запознах се/ })).not.toBeChecked();
    expect(posts()).toHaveLength(1);
  });
});
