import { screen, waitFor, within } from "expo-router/testing-library";
import { Alert, Linking } from "react-native";

import { toItem, withItem } from "@/core/generated/project-brief";
import { appConfig } from "@/data/config";
import { briefSpec, toEnquiryBrief } from "@/features/enquiry/brief";
import { app, fresh, press, restart, start, type } from "@/test-app";

jest.mock("@/data/open", () => ({ openStore: () => jest.requireActual("@/test-app").app.store, deleteLocalDatabase: jest.fn() }));

type Answer = { status: number; body: unknown } | "lost";
let posts: Record<string, unknown>[] = [];
let answer: Answer;
/** What form-token names; an older server names nothing. */
let accepts: string[] | undefined;
let online: boolean;
beforeEach(() => {
  fresh();
  jest.useRealTimers();
  appConfig.nativeRequests = true;
  appConfig.projectBrief = true;
  accepts = undefined;
  online = true;
  posts = [];
  answer = { status: 201, body: { status: "received", reference: "AICS-TEST-1", message: "", inquiry_type: "quote" } };
  global.fetch = jest.fn(async (url: string, init: RequestInit) => {
    if (!online) throw new TypeError("offline");
    if (url.endsWith("/form-token")) return new Response(JSON.stringify({ token: "t", ...(accepts ? { accepts } : {}) }), { status: 200 });
    posts.push(JSON.parse(String(init.body)));
    if (answer === "lost") throw new TypeError("connection reset");
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  }) as never;
});

async function fillContacts() {
  await type("quote-name", "Тест Тестов");
  await type("quote-company", "Тест ООД");
  await type("quote-email", "test@example.test");
  await press("quote-privacy-yes");
  await press("wizard-next");
}
async function reachSend(prepare: (id: string) => void = () => undefined) {
  const id = app.store.create("automation", "Обработка на поръчки");
  app.store.saveBrief(id, { answers: { goal: ["enquiries"] }, edited: { goals: "По-малко ръчно въвеждане на поръчки от имейл в ERP системата." } });
  app.store.saveNotes(id, "ТАЙНА БЕЛЕЖКА");
  prepare(id);
  await start(`/project/${id}/quote`);
  await press("wizard-next");
  for (const choice of ["quote-service-automation", "quote-platform-custom", "quote-budget-undisclosed", "quote-timeline-flexible"]) await press(choice);
  await press("wizard-next");
  await fillContacts();
  expect(posts).toHaveLength(0);
  return id;
}

test("a confirmed request keeps the reference, never the contacts, and never sends notes", async () => {
  const id = await reachSend();
  await press("wizard-next");
  await waitFor(() => expect(screen.getByTestId("quote-reference")).toHaveTextContent("AICS-TEST-1"), { timeout: 10_000 });
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({ service: "automation", platform: "custom", marketing_consent: false, website: "", privacy_acknowledged: true, form_token: "t" });
  // The live server refuses fields it does not know, so an older one gets exactly what it got before.
  expect(posts[0]).not.toHaveProperty("submission_key");
  expect(posts[0]).not.toHaveProperty("project_brief");
  expect(String(posts[0].message)).toContain("По-малко ръчно въвеждане");
  expect(String(posts[0].message)).not.toContain("ТАЙНА");
  const stored = JSON.stringify(app.db.all("SELECT * FROM records")) + JSON.stringify(app.db.all("SELECT * FROM projects"));
  expect(stored).not.toMatch(/Тестов|example\.test|Тест ООД/);
  await restart(`/project/${id}`);
  expect(screen.getByText(/AICS-TEST-1/)).toBeTruthy();
});

test("a lost answer is shown as unknown and is not repeated", async () => {
  answer = "lost";
  const id = await reachSend();
  await press("wizard-next");
  await waitFor(() => expect(screen.getByTestId("quote-again")).toBeTruthy(), { timeout: 10_000 });
  expect(posts).toHaveLength(1);
  await restart(`/project/${id}/quote`);
  expect(screen.getByTestId("quote-again")).toBeTruthy();
  expect(posts).toHaveLength(1);
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  await press("quote-again");
  expect(alert).toHaveBeenCalled();
  expect(posts).toHaveLength(1);
});

test("a refused field returns to its step; the request can be sent again", async () => {
  answer = { status: 422, body: { errors: [{ field: "email", message: "Невалиден имейл" }] } };
  await reachSend();
  await press("wizard-next");
  await waitFor(() => expect(screen.getByText("Невалиден имейл")).toBeTruthy(), { timeout: 10_000 });
  expect(screen.getByTestId("quote-name")).toHaveProp("value", "Тест Тестов");
});

test("without approval for native requests nothing is posted: the text is copied and the website opens", async () => {
  appConfig.nativeRequests = false;
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  const id = app.store.create("automation", "Проект");
  app.store.saveBrief(id, { answers: {}, edited: { goals: "Достатъчно дълъг текст за заданието." } });
  await start(`/project/${id}/quote`);
  await press("wizard-next");
  expect(open).toHaveBeenCalledWith("https://ai-commercestudio.com/bg/kontakti");
  expect(global.fetch).not.toHaveBeenCalled();
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const long = { timeout: 10_000 };
const sentOf = (id: string) => (app.store.records(id).quote?.draft as { sent?: Record<string, unknown> }).sent;
const content = ({ form_token: _, ...rest }: Record<string, unknown>) => rest;

describe("repeating a request whose answer was lost", () => {
  beforeEach(() => {
    accepts = ["submission_key"];
    answer = "lost";
  });

  test("sends the same key and the same content, also after a restart on a later day", async () => {
    const id = await reachSend();
    await press("wizard-next");
    await waitFor(() => expect(screen.getByTestId("quote-repeat")).toBeTruthy(), long);
    expect(posts[0].submission_key).toMatch(UUID);
    expect(screen.queryByTestId("quote-again")).toBeNull();
    const today = Date.now.bind(Date);
    const clock = jest.spyOn(Date, "now").mockImplementation(() => today() + 3 * 86_400_000);
    await restart(`/project/${id}/quote`);
    expect(posts).toHaveLength(1);
    await press("quote-repeat");
    expect(posts).toHaveLength(1);
    await fillContacts();
    answer = { status: 200, body: { status: "received", reference: "AICS-TEST-1", message: "", inquiry_type: "quote" } };
    await press("wizard-next");
    await waitFor(() => expect(screen.getByTestId("quote-reference")).toHaveTextContent("AICS-TEST-1"), long);
    expect(posts).toHaveLength(2);
    expect(content(posts[1])).toEqual(content(posts[0]));
    expect(sentOf(id)).toEqual({ state: "sent", reference: "AICS-TEST-1", at: expect.any(Number) });
    await screen.unmount();
    clock.mockRestore();
  });

  test("without a restart one tap repeats it; a failed repeat keeps the state unknown and the same key", async () => {
    const id = await reachSend();
    await press("wizard-next");
    await waitFor(() => expect(screen.getByTestId("quote-repeat")).toBeTruthy(), long);
    online = false;
    await press("quote-repeat");
    await waitFor(() => expect(screen.getByText(/Още не знаем дали първото изпращане/)).toBeTruthy(), long);
    expect(screen.getByTestId("human-phone")).toBeTruthy();
    expect(sentOf(id)).toMatchObject({ state: "unknown", operation: { key: posts[0].submission_key } });
    online = true;
    answer = { status: 429, body: {} };
    await press("wizard-next");
    await waitFor(() => expect(posts).toHaveLength(2), long);
    await waitFor(() => expect(sentOf(id)).toMatchObject({ state: "unknown" }), long);
    expect(new Set(posts.map((p) => p.submission_key)).size).toBe(1);
  });

  test("a repeat with other content says that the first one is with the studio", async () => {
    const id = await reachSend();
    await press("wizard-next");
    await waitFor(() => expect(screen.getByTestId("quote-repeat")).toBeTruthy(), long);
    answer = { status: 409, body: { code: "submission_conflict", message: "" } };
    await press("quote-repeat");
    await waitFor(() => expect(screen.getByText("Студиото вече има запитването ви")).toBeTruthy(), long);
    expect(sentOf(id)).toEqual({ state: "received", at: expect.any(Number) });
    await restart(`/project/${id}`);
    expect(screen.getByText(/номерът не е получен/)).toBeTruthy();
  });

  test("when the server no longer recognises repeats, nothing more is sent without a warning", async () => {
    await reachSend();
    await press("wizard-next");
    await waitFor(() => expect(screen.getByTestId("quote-repeat")).toBeTruthy(), long);
    accepts = [];
    await press("quote-repeat");
    await waitFor(() => expect(screen.getByTestId("quote-again")).toBeTruthy(), long);
    expect(posts).toHaveLength(1);
  });

  test("a new request after a refusal has a new key", async () => {
    answer = { status: 400, body: { code: "form_token_invalid" } };
    const id = await reachSend();
    await press("wizard-next");
    await waitFor(() => expect(screen.getByText(/Формата изтече/)).toBeTruthy(), long);
    expect(sentOf(id)).toBeUndefined();
    answer = { status: 201, body: { status: "received", reference: "AICS-TEST-2" } };
    await press("wizard-next");
    await waitFor(() => expect(screen.getByTestId("quote-reference")).toBeTruthy(), long);
    expect(posts[1].submission_key).not.toBe(posts[0].submission_key);
  });
});

test("without a connection the user gets the phone, the email and the text to copy", async () => {
  await reachSend(() => {
    online = false;
  });
  await press("wizard-next");
  await waitFor(() => expect(screen.getByText(/Няма връзка\. Нищо не е изпратено/)).toBeTruthy(), long);
  for (const testID of ["human-phone", "human-email", "human-copy"]) expect(screen.getByTestId(testID)).toBeTruthy();
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  await press("human-email");
  expect(open).toHaveBeenLastCalledWith(`mailto:${appConfig.contactEmail}`);
  open.mockRestore();
  expect(posts).toHaveLength(0);
});

describe("the project summary with a request", () => {
  const withSummary = (id: string) => {
    const item = toItem(briefSpec, "readiness", { overall: 42, band: "foundation" })!;
    app.store.saveDraft(id, "enquiry", withItem(toEnquiryBrief(undefined), item));
  };
  const attach = (id: string) => {
    withSummary(id);
    app.store.saveDraft(id, "quote", { attach: true });
  };

  test("is offered, but goes only when the user chooses it", async () => {
    accepts = ["submission_key", "project_brief"];
    await reachSend(withSummary);
    expect(screen.queryByTestId("quote-brief")).toBeNull();
    await press("wizard-next");
    await waitFor(() => expect(posts).toHaveLength(1), long);
    expect(posts[0]).not.toHaveProperty("project_brief");
  });

  test("is shown line by line before sending and goes as structured data", async () => {
    accepts = ["submission_key", "project_brief"];
    const id = await reachSend(attach);
    expect(within(screen.getByTestId("quote-brief")).getByText(/42/)).toBeTruthy();
    await press("wizard-next");
    await waitFor(() => expect(screen.getByTestId("quote-reference")).toBeTruthy(), long);
    expect(posts[0].project_brief).toMatchObject({ schema_version: briefSpec.version, locale: "bg", items: [{ tool: "readiness", facts: [{ key: "overall", value: 42, origin: "calculated" }, { key: "band" }] }] });
    expect(toEnquiryBrief(app.store.records(id).enquiry).items).toHaveLength(1);
  });

  test("an older server: nothing is sent until the user chooses text or no summary", async () => {
    await reachSend(attach);
    await press("wizard-next");
    await waitFor(() => expect(screen.getByTestId("quote-brief-as-text")).toBeTruthy(), long);
    expect(posts).toHaveLength(0);
    await press("quote-brief-as-text");
    await press("wizard-next");
    await waitFor(() => expect(posts).toHaveLength(1), long);
    expect(posts[0]).not.toHaveProperty("project_brief");
    expect(String(posts[0].message)).toContain(`${briefSpec.tools.readiness.facts.overall.label.bg}: 42`);
  });

  test("refused by the server, it can be left out", async () => {
    accepts = ["submission_key", "project_brief"];
    answer = { status: 422, body: { errors: [{ field: "project_brief", message: "Резюмето не беше прието" }] } };
    const id = await reachSend(attach);
    await press("wizard-next");
    await waitFor(() => expect(screen.getByText("Резюмето не беше прието")).toBeTruthy(), long);
    expect(sentOf(id)).toBeUndefined();
    await press("quote-brief-without");
    answer = { status: 201, body: { status: "received", reference: "AICS-TEST-3" } };
    await press("wizard-next");
    await waitFor(() => expect(screen.getByTestId("quote-reference")).toBeTruthy(), long);
    expect(posts[1]).not.toHaveProperty("project_brief");
  });

  test("switched off, a stored choice is never sent", async () => {
    appConfig.projectBrief = false;
    accepts = ["submission_key", "project_brief"];
    await reachSend(attach);
    await press("wizard-next");
    await waitFor(() => expect(posts).toHaveLength(1), long);
    expect(posts[0]).not.toHaveProperty("project_brief");
  });
});
