import { screen, waitFor } from "expo-router/testing-library";

import { CRITERIA } from "@/core/generated/finder";
import { READINESS_QUESTION_ORDER } from "@/core/generated/readiness";
import { toRoiForm } from "@/features/roi/model";
import { app, fresh, press, restart, start, type } from "@/test-app";

jest.mock("@/data/open", () => ({ openStore: () => jest.requireActual("@/test-app").app.store, deleteLocalDatabase: jest.fn() }));
beforeEach(fresh);

test("process analysis: rate, rank, save and hand only the name to the calculator", async () => {
  const id = app.store.create("automation", "Процеси");
  await start(`/project/${id}/finder`);
  await type("process-0", "Фактури");
  await press("rate-0");
  for (const criterion of CRITERIA) await press(`rate-${criterion}-3`);
  await press("finder-rate-done");
  await press("finder-see");
  expect(screen.getByTestId("opportunity-1")).toHaveTextContent(/Фактури/);
  await press("save-result");
  expect(app.store.records(id).finder?.savedAt).toBeTruthy();
  await press("opportunity-roi-1");
  await press("roi-here");
  const draft = toRoiForm(app.store.records(id).roi?.draft);
  expect(draft.description).toBe("Фактури");
  expect(draft.values).toEqual({});
  expect(screen.getByTestId("roi-description")).toHaveProp("value", "Фактури");
});

test("AI team: plan offline, costs online on request only, transfer of the three costs", async () => {
  const id = app.store.create("automation", "Екип");
  const calls: { url: string; body: string }[] = [];
  let online = false;
  global.fetch = jest.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, body: String(init.body) });
    if (!online) throw new TypeError("offline");
    return new Response(JSON.stringify({ estimate: { assumptions_version: "v1", scenarios: { expected: { one_time: { total: 5000 }, monthly: { infrastructure: 40, model_usage: 20.4, monitoring: 90, oversight: 300 } } } } }), { status: 200 });
  }) as never;
  await start(`/project/${id}/team`);
  for (const choice of ["challenge-slow_response", "lead-support", "volume-v100_1k", "industry-ecommerce", "size-s1_10"]) await press(choice);
  await press("wizard-next");
  await press("wizard-next");
  await press("agent-customer_support");
  await press("wizard-next");
  await press("deployment-managed_cloud");
  await press("operations-shared");
  await press("wizard-next");
  await press("wizard-next");
  expect(screen.getByTestId("team-result")).toBeTruthy();
  await press("save-result");
  expect(calls).toHaveLength(0);
  await press("team-costs-load");
  await waitFor(() => expect(screen.getByText(/Няма връзка\. Останалата част/)).toBeTruthy());
  online = true;
  await press("team-costs-load");
  await waitFor(() => expect(screen.getByTestId("team-to-roi")).toBeTruthy());
  expect(calls[1].body).not.toContain("Екип");
  await press("team-to-roi");
  expect(toRoiForm(app.store.records(id).roi?.draft)).toMatchObject({ values: { implementationCost: "5000", runCost: "60", maintenanceCost: "90" }, origin: { implementationCost: "team", runCost: "team", maintenanceCost: "team" } });
});

test("readiness: every step needs an answer; the result is saved and survives a restart", async () => {
  const id = app.store.create("automation", "Готовност");
  await start(`/project/${id}/readiness`);
  await press("wizard-next");
  expect(screen.getAllByText("Липсва отговор").length).toBe(2);
  for (let step = 0; step < 6; step++) {
    for (const q of READINESS_QUESTION_ORDER.slice(step * 2, step * 2 + 2)) await press(`${q}-4`);
    await press("wizard-next");
  }
  expect(screen.getByText(/^100 /)).toBeTruthy();
  await press("save-result");
  await restart(`/project/${id}/readiness`);
  expect(screen.getByTestId("readiness-result")).toBeTruthy();
});

test("solution builder: parts come with the process and the result shows where a person approves", async () => {
  const id = app.store.create("automation", "Решение");
  await start(`/project/${id}/solution`);
  await press("objective-faster_response");
  await press("wizard-next");
  await press("workflow-support_resolution");
  await press("wizard-next");
  await press("wizard-next");
  await press("wizard-next");
  await press("sensitivity-personal");
  await press("approval-before_external");
  await press("deployment-managed_cloud");
  await press("wizard-next");
  expect(screen.getByTestId("solution-result")).toBeTruthy();
  await press("save-result");
  expect(app.store.records(id).solution?.savedAt).toBeTruthy();
});

test("brief: answers become an editable summary; unknown answers become open questions", async () => {
  const id = app.store.create("website", "Сайт");
  await start(`/project/${id}/brief`);
  await press("brief-goal-enquiries");
  await type("brief-audience", "Строителни фирми");
  await press("wizard-next");
  await press("brief-languages-unknown");
  while (screen.queryByTestId("wizard-next")) await press("wizard-next");
  expect(screen.getByTestId("summary-goals")).toHaveTextContent(/Повече запитвания/);
  expect(screen.getByTestId("summary-open")).toHaveTextContent(/На какви езици/);
});
