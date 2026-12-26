import { act, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ANSWER_TIMEOUT_MS, onceValue } from "@/lib/once-value";

const setup = (ask: () => Promise<boolean>) => {
  const store = onceValue(false, ask);
  return { store, View: () => <p>{store.useValue() ? "on" : "off"}</p> };
};

beforeEach(() => vi.stubGlobal("fetch", vi.fn()));
afterEach(() => vi.unstubAllGlobals());

describe("onceValue", () => {
  it("asks once for several users and shows the answer to all", async () => {
    const ask = vi.fn(async () => true);
    const { View } = setup(ask);
    render(<><View /><View /></>);
    expect(await screen.findAllByText("on")).toHaveLength(2);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("matches the server when a part becomes interactive after the answer has arrived", async () => {
    const { store, View } = setup(async () => true);
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = renderToString(<View />);
    await store.load();
    const problems = vi.fn();
    let root: ReturnType<typeof hydrateRoot>;
    await act(async () => {
      root = hydrateRoot(container, <View />, { onRecoverableError: problems });
    });
    expect(problems).not.toHaveBeenCalled();
    expect(container).toHaveTextContent("on");
    await act(async () => root.unmount());
    container.remove();
  });

  it("keeps the fallback when the request fails and asks again on the next mount", async () => {
    const ask = vi.fn<() => Promise<boolean>>().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(true);
    const { View } = setup(ask);
    const first = render(<View />);
    await act(async () => {});
    expect(screen.getByText("off")).toBeInTheDocument();
    first.unmount();
    render(<View />);
    expect(await screen.findByText("on")).toBeInTheDocument();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("gives up on a slow answer, so nobody waits for it", async () => {
    vi.useFakeTimers();
    try {
      const { store } = setup(() => new Promise<boolean>(() => {}));
      const answer = store.load();
      await vi.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS);
      await expect(answer).resolves.toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores an answer that arrives after a reset", async () => {
    let answer!: (value: boolean) => void;
    const { store, View } = setup(() => new Promise((resolve) => (answer = resolve)));
    render(<View />);
    store.reset();
    await act(async () => answer(true));
    expect(screen.getByText("off")).toBeInTheDocument();
  });
});
