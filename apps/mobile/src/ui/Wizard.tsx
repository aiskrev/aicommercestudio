import { type ReactNode, useEffect, useRef } from "react";
import { BackHandler, type ScrollViewInstance, View } from "react-native";

import { useApp } from "@/ui/app-context";
import { Button, Screen, StepProgress, Txt } from "@/ui/kit";
import { space } from "@/ui/theme";

/** The system Back button does `handler` instead of leaving the screen while `active`. */
export function useBack(active: boolean, handler: () => void) {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    if (!active) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      latest.current();
      return true;
    });
    return () => subscription.remove();
  }, [active]);
}

/** One step at a time. "Back" never loses an answer: every answer is already saved as a draft. */
export function Wizard({ step, total, title, text, children, onBack, onNext, nextTitle, testID }: { step: number; total: number; title: string; text?: string; children: ReactNode; onBack?: () => void; onNext: () => void; nextTitle?: string; testID?: string }) {
  const { t } = useApp();
  const scroll = useRef<ScrollViewInstance>(null);
  useEffect(() => scroll.current?.scrollTo({ y: 0, animated: false }), [step]);
  useBack(Boolean(onBack), () => onBack?.());
  return (
    <Screen
      testID={testID}
      scrollRef={scroll}
      footer={
        <View style={{ flexDirection: "row", gap: space.s }}>
          {onBack ? <Button kind="secondary" title={t.common.back} onPress={onBack} style={{ flex: 1 }} testID="wizard-back" /> : null}
          <Button title={nextTitle ?? t.common.next} onPress={onNext} style={{ flex: 2 }} testID="wizard-next" />
        </View>
      }
    >
      <StepProgress step={step + 1} total={total} title={title} />
      {text ? <Txt tone="muted">{text}</Txt> : null}
      {children}
      <Txt v="small" tone="muted">{t.common.draftSaved}</Txt>
    </Screen>
  );
}
