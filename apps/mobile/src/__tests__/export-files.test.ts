import * as Print from "expo-print";

import { PDF_TIMEOUT_MS, createPdf } from "@/features/export/files";

const print = Print.printToFileAsync as jest.Mock;
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test("a PDF that never finishes ends with an error instead of a button that stays busy", async () => {
  print.mockImplementationOnce(() => new Promise(() => undefined));
  const result = createPdf("<p/>", "a.pdf").then(() => "created", () => "failed");
  await jest.advanceTimersByTimeAsync(PDF_TIMEOUT_MS - 1);
  expect(jest.getTimerCount()).toBe(1);
  await jest.advanceTimersByTimeAsync(1);
  expect(await result).toBe("failed");
});

test("a PDF ready before the limit is returned and the timer is cleared", async () => {
  print.mockImplementationOnce(() => new Promise((done) => setTimeout(() => done({ uri: "file:///cache/Print/x.pdf" }), PDF_TIMEOUT_MS - 1000)));
  const result = createPdf("<p/>", "a.pdf");
  await jest.advanceTimersByTimeAsync(PDF_TIMEOUT_MS - 1000);
  expect(await result).toContain("a.pdf");
  expect(jest.getTimerCount()).toBe(0);
});
