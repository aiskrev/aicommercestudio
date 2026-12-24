import { screen, waitFor } from "expo-router/testing-library";
import { Alert, Linking } from "react-native";

import { appConfig } from "@/data/config";
import { app, fresh, press, restart, start, type } from "@/test-app";

jest.mock("@/data/open", () => ({ openStore: () => jest.requireActual("@/test-app").app.store, deleteLocalDatabase: jest.fn() }));

type Answer = { status: number; body: unknown } | "lost";
let posts: Record<string, unknown>[] = [];
let answer: Answer;
beforeEach(() => {
  fresh();
  jest.useRealTimers();
  appConfig.nativeRequests = true;
  posts = [];
  answer = { status: 201, body: { status: "received", reference: "AICS-TEST-1", message: "", inquiry_type: "quote" } };
  global.fetch = jest.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith("/form-token")) return new Response(JSON.stringify({ token: "t" }), { status: 200 });
    posts.push(JSON.parse(String(init.body)));
    if (answer === "lost") throw new TypeError("connection reset");
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  }) as never;
});

async function reachSend() {
  const id = app.store.create("automation", "Обработка на поръчки");
  app.store.saveBrief(id, { answers: { goal: ["enquiries"] }, edited: { goals: "По-малко ръчно въвеждане на поръчки от имейл в ERP системата." } });
  app.store.saveNotes(id, "ТАЙНА БЕЛЕЖКА");
  await start(`/project/${id}/quote`);
  await press("wizard-next");
  for (const choice of ["quote-service-automation", "quote-platform-custom", "quote-budget-undisclosed", "quote-timeline-flexible"]) await press(choice);
  await press("wizard-next");
  await type("quote-name", "Тест Тестов");
  await type("quote-company", "Тест ООД");
  await type("quote-email", "test@example.test");
  await press("quote-privacy-yes");
  await press("wizard-next");
  expect(posts).toHaveLength(0);
  return id;
}

test("a confirmed request keeps the reference, never the contacts, and never sends notes", async () => {
  const id = await reachSend();
  await press("wizard-next");
  await waitFor(() => expect(screen.getByTestId("quote-reference")).toHaveTextContent("AICS-TEST-1"), { timeout: 10_000 });
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({ service: "automation", platform: "custom", marketing_consent: false, website: "", privacy_acknowledged: true, form_token: "t" });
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
