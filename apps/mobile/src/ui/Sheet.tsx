import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useApp } from "@/ui/app-context";
import { Button, Txt } from "@/ui/kit";
import { radius, space } from "@/ui/theme";

/** A bottom sheet for short tasks. The system Back button and the scrim close it. */
export function Sheet({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const { colors, reduceMotion, t } = useApp();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType={reduceMotion ? "none" : "fade"} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable style={{ position: "absolute", inset: 0, backgroundColor: "rgba(0,0,0,0.6)" }} onPress={onClose} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
        <View accessibilityViewIsModal style={{ maxHeight: "85%", backgroundColor: colors.card, borderTopLeftRadius: radius.l, borderTopRightRadius: radius.l, width: "100%", maxWidth: 720, alignSelf: "center" }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.l, paddingBottom: space.l + insets.bottom, gap: space.m }}>
            <Txt v="heading">{title}</Txt>
            {children}
            <Button kind="plain" title={t.common.close} onPress={onClose} testID="sheet-close" />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
