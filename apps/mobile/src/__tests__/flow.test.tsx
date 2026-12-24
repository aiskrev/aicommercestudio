import { screen, waitFor } from "expo-router/testing-library";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Alert, Share } from "react-native";

import { app, fresh, press, restart, start, type } from "@/test-app";

jest.mock("@/data/open", () => ({ openStore: () => jest.requireActual("@/test-app").app.store, deleteLocalDatabase: jest.fn() }));
beforeEach(fresh);

const VALUES = { volume: "400", minutes: "12", hourlyCost: "18", coverage: "70", timeReduction: "60", reviewMinutes: "1", exceptionRate: "5", implementationCost: "3000", runCost: "60", maintenanceCost: "90" };

async function createProject() {
  await start();
  await press("home-new");
  await type("project-name", "Обработка на поръчки");
  await press("kind-automation");
  await press("create-project");
  expect(screen.getByTestId("project-title")).toHaveTextContent("Обработка на поръчки");
}

test("first flow: project, ROI with three scenarios, save, restart, duplicate, compare, English, share", async () => {
  await createProject();
  await press("open-roi");
  for (const [field, value] of Object.entries(VALUES)) await type(`roi-${field}`, value);
  await press("roi-horizon-12");
  await press("roi-realization-50");
  await press("roi-see");
  // Checked by hand: H0 = 400×12/60 = 80 h. H1 = 120×12/60 + 280×(4.8+1)/60 + 280×0.05×12/60 = 24 + 27.07 + 2.8 = 53.87 h.
  // Released 26.13 h × 18 € × 50 % = 235.20 €, minus 150 € running = 85.20 € a month; payback 3000/85.2 = 35.2 months.
  const headline = () => screen.getByTestId("roi-headline");
  expect(headline()).toHaveTextContent(/85/);
  expect(headline()).toHaveTextContent(/35,2/);
  await press("scenario-conservative");
  expect(headline()).not.toHaveTextContent(/35,2/);
  await press("scenario-optimistic");
  expect(headline()).not.toHaveTextContent(/35,2/);
  await press("roi-save");
  expect(app.store.records("p1").roi?.savedAt).toBeTruthy();

  await restart();
  await press("home-continue");
  await press("open-roi");
  expect(headline()).toHaveTextContent(/85/);

  const copy = app.store.duplicate("p1", "Копие");
  await restart(`/project/${copy}/roi`);
  await press("roi-view-form");
  await type("roi-coverage", "90");
  await press("roi-see");
  await press("roi-save");
  expect((app.store.records("p1").roi?.inputs as { coverage: number }).coverage).toBe(70);

  await restart(`/compare?a=p1&b=${copy}`);
  expect(screen.getByTestId("compare-result")).toBeTruthy();
  expect(screen.getByText(/Различни входни стойности/)).toBeTruthy();

  await restart("/settings");
  await press("language-en");
  expect(screen.getByTestId("project-count")).toHaveTextContent(/2/);

  await restart("/project/p1/export");
  await press("share-pdf");
  await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalled());
  expect((Print.printToFileAsync as jest.Mock).mock.calls[0][0].html).toContain("Обработка на поръчки");
  const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction", activityType: undefined });
  await press("share-text");
  expect(share.mock.calls[0][0]).toMatchObject({ message: expect.stringContaining("Net monthly") });
});

test("invalid values show an error next to the field and no result", async () => {
  await createProject();
  await press("open-roi");
  await type("roi-volume", "abc");
  await press("roi-see");
  expect(screen.queryByTestId("roi-result")).toBeNull();
  expect(screen.getAllByText("Въведете число.").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Въведете стойност.").length).toBeGreaterThan(5);
});

test("an unfinished form survives a restart", async () => {
  const id = app.store.create("automation", "Чернова");
  await start(`/project/${id}/roi`);
  await type("roi-volume", "123");
  await restart(`/project/${id}/roi`);
  expect(screen.getByTestId("roi-volume")).toHaveProp("value", "123");
});

test("a deleted or invented project shows a message instead of a crash", async () => {
  await start("/project/none/roi");
  expect(screen.getByTestId("not-found")).toBeTruthy();
});

test("delete asks first and removes the project", async () => {
  await createProject();
  const alert = jest.spyOn(Alert, "alert").mockImplementation((_t, _m, buttons) => buttons?.[1].onPress?.());
  await press("project-menu");
  await press("action-delete");
  expect(alert).toHaveBeenCalled();
  expect(app.store.list()).toHaveLength(0);
});

test("ROI with a missing value: the result button lists what is missing at the top of the form", async () => {
  await createProject();
  await press("open-roi");
  for (const [field, value] of Object.entries(VALUES)) if (field !== "hourlyCost") await type(`roi-${field}`, value);
  await press("roi-horizon-12");
  await press("roi-realization-50");
  expect(screen.queryByTestId("roi-missing")).toBeNull();
  await press("roi-see");
  expect(screen.queryByTestId("roi-headline")).toBeNull();
  expect(screen.getByTestId("roi-missing")).toHaveTextContent(/отбелязаните полета/);
  expect(screen.getByTestId("roi-missing").children).toHaveLength(2);
  await type("roi-hourlyCost", "18");
  expect(screen.queryByTestId("roi-missing")).toBeNull();
  await press("roi-see");
  expect(screen.getByTestId("roi-headline")).toHaveTextContent(/85/);
});
