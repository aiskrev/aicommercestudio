import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

const DELAY = 400;

/**
 * Form state that saves itself: shortly after the last change, when the app goes to the background and
 * when the screen closes. A phone may kill the app at any moment, so nothing waits for a button.
 */
export function useDraft<T>(initial: () => T, save: (value: T) => void) {
  const [value, setValue] = useState(initial);
  const latest = useRef(value);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saver = useRef(save);
  useEffect(() => {
    saver.current = save;
  });

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!dirty.current) return;
    dirty.current = false;
    saver.current(latest.current);
  }, []);
  const update = useCallback(
    (change: (current: T) => T) => {
      latest.current = change(latest.current);
      dirty.current = true;
      setValue(latest.current);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, DELAY);
    },
    [flush],
  );
  /** After an explicit save that already stored the draft. */
  const settle = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    dirty.current = false;
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => state !== "active" && flush());
    return () => {
      subscription.remove();
      flush();
    };
  }, [flush]);

  return { value, update, flush, settle };
}
