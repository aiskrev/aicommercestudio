import * as Clipboard from "expo-clipboard";
import { screen, waitFor } from "expo-router/testing-library";
import { Alert, Linking, Platform } from "react-native";

import { serviceKeys } from "@/core/content";
import { LIBRARY_KEYS } from "@/core/generated/agent-library";
import { appConfig } from "@/data/config";
import { app, fresh, press, restart, start, type } from "@/test-app";

jest.mock("@/data/open", () => ({ openStore: () => jest.requireActual("@/test-app").app.store, deleteLocalDatabase: jest.fn() }));
beforeEach(fresh);

type Node = { props?: Record<string, unknown>; children?: unknown[] | null } | string | null;
/** Every text and label on the screen. */
function visible(node: unknown): string[] {
  if (typeof node === "string") return [node];
  if (Array.isArray(node)) return node.flatMap(visible);
  const { props, children } = (node ?? {}) as Exclude<Node, string | null>;
  return [...["accessibilityLabel", "title", "placeholder"].map((k) => props?.[k]).filter((v): v is string => typeof v === "string"), ...visible(children ?? [])];
}

const PAGES = ["/", "/tools", "/projects", "/studio", "/project/new", "/compare", "/tool/roi", "/agents", "/settings", "/privacy", "/policy", "/studio/packages", "/studio/process", "/studio/about", `/service/${serviceKeys[0]}`, `/agents/${LIBRARY_KEYS[0]}`, "/service/none", "/agents/none", "/tool/none", "/nowhere"];

test.each(["bg", "en"])("every page opens in %s without a missing text", async (locale) => {
  const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
  app.store.setSetting("locale", locale);
  for (const page of PAGES) {
    await start(page);
    const text = visible(screen.toJSON()).join("\n");
    expect({ page, bad: text.match(/undefined|\{(?:n|name|total|version|date)\}|NaN/)?.[0] }).toEqual({ page, bad: undefined });
    await screen.unmount();
  }
  const id = app.store.create("automation", "Project");
  for (const page of ["", "/roi", "/enquiry", "/quote"]) {
    await start(`/project/${id}${page}`);
    const text = visible(screen.toJSON()).join("\n");
    expect({ page, bad: text.match(/undefined|\{(?:n|name|total|version|date|max|months|volume|title)\}|NaN/)?.[0] }).toEqual({ page, bad: undefined });
    await screen.unmount();
  }
  expect(error.mock.calls.map((c) => String(c[0]).slice(0, 200))).toEqual([]);
  error.mockRestore();
});

test("projects: Cyrillic search, archive and restore", async () => {
  app.store.create("website", "Нов сайт");
  const other = app.store.create("store", "Магазин за чай");
  await start("/projects");
  await type("projects-search", "МАГАЗИН");
  expect(screen.getAllByTestId("project-row")).toHaveLength(1);
  await press("project-actions");
  await press("action-archive");
  expect(app.store.get(other)?.archived).toBe(true);
  await press("projects-archived-archived");
  expect(screen.getAllByTestId("project-row")).toHaveLength(1);
});

test("clear all asks first, removes every project and keeps the language", async () => {
  app.store.setSetting("locale", "en");
  app.store.create("website", "One");
  await start("/settings");
  const alert = jest.spyOn(Alert, "alert").mockImplementationOnce(() => undefined).mockImplementationOnce((_t, _m, buttons) => buttons?.[1].onPress?.());
  await press("clear-all");
  expect(app.store.list()).toHaveLength(1);
  await press("clear-all");
  expect(alert).toHaveBeenCalledTimes(2);
  expect(app.store.list()).toHaveLength(0);
  await restart("/settings");
  expect(screen.getByText("Language")).toBeTruthy();
});

test("a service can be added to a project", async () => {
  const id = app.store.create("website", "Сайт");
  await start(`/service/${serviceKeys[1]}`);
  await press("service-add");
  await press("pick-project");
  expect(app.store.get(id)?.services).toEqual([serviceKeys[1]]);
});

test("on Android the Studio screen opens the download page for a new version; on an iPhone there is no such row", async () => {
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  await start("/studio");
  expect(open).not.toHaveBeenCalled();
  await press("check-update");
  expect(open.mock.calls).toEqual([["https://ai-commercestudio.com/bg/prilozhenie"]]);
  await screen.unmount();
  const os = jest.replaceProperty(Platform, "OS", "ios");
  await start("/studio");
  expect(screen.getByTestId("open-privacy")).toBeTruthy();
  expect(screen.queryByTestId("check-update")).toBeNull();
  os.restore();
  open.mockRestore();
});

test.each([["bg", "/bg"], ["en", "/en"]])("every outside link in %s has the address of the website or the company contact", async (locale, home) => {
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  app.store.setSetting("locale", locale);
  await start("/studio");
  for (const id of ["contact-phone", "contact-email", "contact-form"]) await press(id);
  const [phone, mail, form] = open.mock.calls.map(([url]) => url);
  expect(phone).toMatch(/^tel:\+\d+$/);
  expect(mail).toMatch(/^mailto:[^@\s]+@ai-commercestudio\.com$/);
  expect(form.startsWith(`https://ai-commercestudio.com${home}/`)).toBe(true);
  open.mockRestore();
});

test.each([["bg", "/bg/"], ["en", "/en/"]])("a wrong address in %s ends with a person to ask, not only with the way home", async (locale, home) => {
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  app.store.setSetting("locale", locale);
  for (const page of ["/nowhere", "/project/none", "/service/none"]) {
    open.mockClear();
    await start(page);
    expect(screen.getByTestId("not-found")).toBeTruthy();
    for (const id of ["contact-phone", "contact-email", "contact-form"]) await press(id);
    const [phone, mail, form] = open.mock.calls.map(([url]) => url);
    expect(phone).toMatch(/^tel:\+\d+$/);
    expect(mail).toBe(`mailto:${appConfig.contactEmail}`);
    expect(form).toContain(`https://ai-commercestudio.com${home}`);
    // The wrong address is not passed on.
    expect(open.mock.calls.join()).not.toMatch(/nowhere|none/);
    await screen.unmount();
  }
  open.mockRestore();
});

test("without a Mail app or a dialler the tap copies the contact and says so", async () => {
  const open = jest.spyOn(Linking, "openURL").mockRejectedValue(new Error("no handler"));
  const copy = Clipboard.setStringAsync as jest.Mock;
  copy.mockClear();
  await start("/studio");
  await press("contact-email");
  await waitFor(() => expect(copy).toHaveBeenCalledWith(appConfig.contactEmail));
  expect(await screen.findByText(new RegExp(`Копирахме: ${appConfig.contactEmail}`), { includeHiddenElements: true })).toBeTruthy();
  open.mockRestore();
});

test.each(["website", "store", "automation", "support", "unknown"])("/project/new?kind=%s creates the project it names", async (kind) => {
  await start(`/project/new?kind=${kind}`);
  await type("project-name", "Проба");
  await press("create-project");
  expect(app.store.list().map((p) => p.kind)).toEqual(kind === "unknown" ? [] : [kind]);
});
