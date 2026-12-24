import { type ReactNode, type Ref, useEffect, useState } from "react";
import { Animated, KeyboardAvoidingView, Platform, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, type TextInputProps, type TextProps, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, type AppIcon } from "@/ui/Icon";
import { useApp } from "@/ui/app-context";
import { MOTION, TOUCH, radius, space } from "@/ui/theme";

type Variant = "title" | "heading" | "subheading" | "body" | "label" | "small" | "number";
const TYPE: Record<Variant, { fontSize: number; lineHeight: number; fontWeight: "400" | "500" | "600" | "700" }> = {
  title: { fontSize: 26, lineHeight: 32, fontWeight: "700" },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: "700" },
  subheading: { fontSize: 17, lineHeight: 23, fontWeight: "600" },
  body: { fontSize: 16, lineHeight: 23, fontWeight: "400" },
  label: { fontSize: 15, lineHeight: 21, fontWeight: "600" },
  small: { fontSize: 14, lineHeight: 20, fontWeight: "400" },
  number: { fontSize: 24, lineHeight: 30, fontWeight: "700" },
};
type Tone = "text" | "secondary" | "muted" | "brand" | "success" | "warning" | "danger" | "onFill";

export function Txt({ v = "body", tone = "text", style, ...props }: TextProps & { v?: Variant; tone?: Tone }) {
  const { colors } = useApp();
  const header = v === "title" || v === "heading" || v === "subheading";
  return <Text accessibilityRole={header ? "header" : undefined} {...props} style={[TYPE[v], { color: colors[tone] }, v === "number" && styles.tabular, style]} />;
}

/** Page body: scrolls, avoids the keyboard and system bars, keeps the footer above the keyboard. */
export function Screen({ children, footer, tabs, testID, scrollRef }: { children: ReactNode; footer?: ReactNode; /** Inside the tab bar: it already covers the bottom inset. */ tabs?: boolean; testID?: string; scrollRef?: Ref<ScrollViewInstance> }) {
  const { colors } = useApp();
  const insets = useSafeAreaInsets();
  const bottom = tabs ? 0 : insets.bottom;
  const side = { paddingLeft: Math.max(insets.left, space.l), paddingRight: Math.max(insets.right, space.l) };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.page }} behavior="padding" keyboardVerticalOffset={tabs ? 0 : insets.top + (Platform.OS === "ios" ? 54 - bottom : 56)} testID={testID}>
      <ScrollView ref={scrollRef} contentContainerStyle={[styles.page, side, { paddingBottom: space.xl + (footer ? 0 : bottom) }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View style={styles.column}>{children}</View>
      </ScrollView>
      {footer ? <View style={[styles.footer, side, { paddingBottom: space.m + bottom, backgroundColor: colors.card, borderTopColor: colors.line }]}>{footer}</View> : null}
    </KeyboardAvoidingView>
  );
}

export function Button({ title, onPress, kind = "primary", icon, disabled, busy, testID, hint, style }: { title: string; onPress: () => void; kind?: "primary" | "secondary" | "plain" | "danger"; icon?: AppIcon; disabled?: boolean; busy?: boolean; testID?: string; hint?: string; style?: ViewStyle }) {
  const { colors } = useApp();
  const filled = kind === "primary" || kind === "danger";
  const color = filled ? colors.onFill : kind === "plain" ? colors.brand : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={hint}
      accessibilityState={{ disabled: Boolean(disabled || busy), busy: Boolean(busy) }}
      disabled={disabled || busy}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: kind === "primary" ? colors.fill : kind === "danger" ? colors.dangerFill : kind === "secondary" ? colors.raised : "transparent", borderColor: kind === "secondary" ? colors.fieldLine : "transparent", opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        kind === "plain" && { paddingHorizontal: space.s },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={20} color={color} /> : null}
      <Text style={[TYPE.label, { color, flexShrink: 1, textAlign: "center" }]}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress, testID }: { icon: AppIcon; label: string; onPress: () => void; testID?: string }) {
  const { colors } = useApp();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} testID={testID} style={({ pressed }) => [styles.iconButton, { opacity: pressed ? 0.6 : 1 }]}>
      <Icon name={icon} color={colors.text} />
    </Pressable>
  );
}

export function Card({ children, style, testID }: { children: ReactNode; style?: ViewStyle; testID?: string }) {
  const { colors } = useApp();
  return <View testID={testID} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }, style]}>{children}</View>;
}

/** A tappable row: icon, title, text and a chevron. */
export function LinkRow({ title, text, icon, onPress, testID, badge, external }: { title: string; text?: string; icon?: AppIcon; onPress: () => void; testID?: string; badge?: string; external?: boolean }) {
  const { colors } = useApp();
  return (
    <Pressable accessibilityRole={external ? "link" : "button"} accessibilityLabel={[title, badge, text].filter(Boolean).join(". ")} onPress={onPress} testID={testID} style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.raised : colors.card, borderColor: colors.line }]}>
      {icon ? <Icon name={icon} color={colors.brand} /> : null}
      <View style={styles.grow}>
        <Txt v="label">{title}</Txt>
        {badge ? <Txt v="small" tone="brand">{badge}</Txt> : null}
        {text ? <Txt v="small" tone="muted">{text}</Txt> : null}
      </View>
      <Icon name={external ? "external" : "chevronRight"} size={18} color={colors.muted} />
    </Pressable>
  );
}

export function Field({ label, hint, error, unit, note, multiline, testID, ...props }: Omit<TextInputProps, "style"> & { label: string; hint?: string; error?: string; unit?: string; /** Where the value came from. */ note?: string }) {
  const { colors, t } = useApp();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Txt v="label" importantForAccessibility="no" accessibilityElementsHidden>{label}</Txt>
      <View style={[styles.inputBox, { backgroundColor: colors.field, borderColor: error ? colors.danger : focused ? colors.brand : colors.fieldLine, borderWidth: error || focused ? 2 : 1 }]}>
        <TextInput
          {...props}
          multiline={multiline}
          inputAccessoryViewButtonLabel={t.common.done} // iPhone number pads have no key that closes them
          testID={testID}
          accessibilityLabel={[label, unit, note].filter(Boolean).join(", ")}
          accessibilityHint={error ?? hint}
          placeholderTextColor={colors.muted}
          selectionColor={colors.brand}
          onFocus={(event) => { setFocused(true); props.onFocus?.(event); }}
          onBlur={(event) => { setFocused(false); props.onBlur?.(event); }}
          style={[styles.input, TYPE.body, { color: colors.text, lineHeight: undefined }, multiline && styles.multiline]}
        />
        {unit ? <Txt v="small" tone="muted" style={styles.unit} importantForAccessibility="no">{unit}</Txt> : null}
      </View>
      {note ? <Txt v="small" tone="brand">{note}</Txt> : null}
      {error ? <ErrorText>{error}</ErrorText> : hint ? <Txt v="small" tone="muted">{hint}</Txt> : null}
    </View>
  );
}

export function ErrorText({ children }: { children: string }) {
  const { colors } = useApp();
  return (
    <View style={styles.inline} accessibilityLiveRegion="polite">
      <Icon name="alert" size={16} color={colors.danger} />
      <Txt v="small" tone="danger" style={styles.grow}>{children}</Txt>
    </View>
  );
}

export interface ChoiceOption<T extends string> { value: T; title: string; text?: string; disabled?: boolean }
/** Radio buttons or check boxes with large targets. The mark shows the choice, not only the colour. */
export function Choice<T extends string>({ legend, hint, options, value, onChange, multi, error, testID }: { legend?: string; hint?: string; options: ChoiceOption<T>[]; value: T | T[] | undefined; onChange: (value: T) => void; multi?: boolean; error?: string; testID?: string }) {
  const { colors } = useApp();
  const chosen = (v: T) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <View style={styles.field} accessibilityRole={multi ? undefined : "radiogroup"} testID={testID}>
      {legend ? <Txt v="label">{legend}</Txt> : null}
      {hint ? <Txt v="small" tone="muted">{hint}</Txt> : null}
      {options.map((option) => {
        const on = chosen(option.value);
        return (
          <Pressable
            key={option.value}
            accessibilityRole={multi ? "checkbox" : "radio"}
            accessibilityState={{ checked: on, disabled: option.disabled }}
            accessibilityLabel={[option.title, option.text].filter(Boolean).join(". ")}
            disabled={option.disabled}
            onPress={() => onChange(option.value)}
            testID={testID ? `${testID}-${option.value}` : undefined}
            style={({ pressed }) => [styles.choice, { backgroundColor: on ? colors.tint : colors.card, borderColor: on ? colors.brand : colors.fieldLine, opacity: option.disabled ? 0.5 : pressed ? 0.8 : 1 }]}
          >
            <View style={[multi ? styles.box : styles.dot, { borderColor: on ? colors.brand : colors.fieldLine, backgroundColor: on ? colors.fill : "transparent" }]}>{on ? <Icon name="check" size={14} color={colors.onFill} /> : null}</View>
            <View style={styles.grow}>
              <Txt style={{ fontWeight: on ? "600" : "400" }}>{option.title}</Txt>
              {option.text ? <Txt v="small" tone="muted">{option.text}</Txt> : null}
            </View>
          </Pressable>
        );
      })}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </View>
  );
}

/** A compact single choice that wraps (filters, scenarios, language). */
export function Segments<T extends string>({ label, options, value, onChange, testID }: { label: string; options: { value: T; title: string }[]; value: T; onChange: (value: T) => void; testID?: string }) {
  const { colors } = useApp();
  return (
    <View style={styles.segments} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={option.title} onPress={() => onChange(option.value)} testID={testID ? `${testID}-${option.value}` : undefined} style={[styles.segment, { backgroundColor: on ? colors.fill : colors.card, borderColor: on ? colors.fill : colors.fieldLine }]}>
            <Text style={[TYPE.small, { color: on ? colors.onFill : colors.text, fontWeight: on ? "700" : "500" }]}>{option.title}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Notice({ tone = "info", title, children, action }: { tone?: "info" | "success" | "warning" | "danger"; title?: string; children?: ReactNode; action?: ReactNode }) {
  const { colors } = useApp();
  const color = tone === "info" ? colors.brand : colors[tone];
  return (
    <View style={[styles.notice, { backgroundColor: colors.card, borderColor: color }]}>
      <Icon name={tone === "success" ? "check" : tone === "info" ? "info" : "alert"} size={20} color={color} />
      <View style={[styles.grow, { gap: space.xs }]}>
        {title ? <Txt v="label">{title}</Txt> : null}
        {typeof children === "string" ? <Txt v="small" tone="secondary">{children}</Txt> : children}
        {action}
      </View>
    </View>
  );
}

export function Section({ title, text, children, testID }: { title?: string; text?: string; children?: ReactNode; testID?: string }) {
  return (
    <View style={styles.section} testID={testID}>
      {title ? <Txt v="heading">{title}</Txt> : null}
      {text ? <Txt tone="muted">{text}</Txt> : null}
      {children}
    </View>
  );
}

export function Bullets({ items }: { items: readonly string[] }) {
  const { colors } = useApp();
  return (
    <View style={{ gap: space.s }}>
      {items.map((item, i) => (
        <View key={`${i}-${item}`} style={styles.inline}>
          <View style={[styles.bullet, { backgroundColor: colors.brand }]} />
          <Txt tone="secondary" style={styles.grow}>{item}</Txt>
        </View>
      ))}
    </View>
  );
}

export function Disclosure({ title, children, testID }: { title: string; children: ReactNode; testID?: string }) {
  const { colors } = useApp();
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line, padding: 0, gap: 0 }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={title} onPress={() => setOpen(!open)} testID={testID} style={styles.disclosure}>
        <Txt v="label" style={styles.grow}>{title}</Txt>
        <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}><Icon name="chevronDown" size={20} color={colors.muted} /></View>
      </Pressable>
      {open ? <View style={styles.disclosed}>{children}</View> : null}
    </View>
  );
}

export function StepProgress({ step, total, title }: { step: number; total: number; title: string }) {
  const { colors, t } = useApp();
  const text = t.common.step.replace("{n}", String(step)).replace("{total}", String(total));
  return (
    <View style={{ gap: space.s }}>
      <Txt v="small" tone="muted">{text}</Txt>
      <View style={styles.progress} accessible accessibilityRole="progressbar" accessibilityLabel={text} accessibilityValue={{ min: 0, max: total, now: step }}>
        {Array.from({ length: total }, (_, i) => <View key={i} style={[styles.progressPart, { backgroundColor: i < step ? colors.brand : colors.line }]} />)}
      </View>
      <Txt v="heading">{title}</Txt>
    </View>
  );
}

export function KeyValue({ label, value, negative, strong }: { label: string; value: string; negative?: boolean; strong?: boolean }) {
  return (
    <View style={styles.keyValue} accessible accessibilityLabel={`${label}: ${value}`}>
      <Txt v="small" tone="muted" style={styles.grow}>{label}</Txt>
      <Txt v={strong ? "subheading" : "label"} tone={negative ? "danger" : "text"} accessibilityRole="text" style={[styles.tabular, styles.value]}>{value}</Txt>
    </View>
  );
}

export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return <Card style={{ alignItems: "flex-start" }}><Txt v="subheading">{title}</Txt>{text ? <Txt tone="muted">{text}</Txt> : null}{action}</Card>;
}

export const Buttons = ({ children }: { children: ReactNode }) => <View style={styles.buttons}>{children}</View>;

/** A short confirmation above the bottom edge; also announced to screen readers. */
export function Toast() {
  const { toast, colors, reduceMotion } = useApp();
  const insets = useSafeAreaInsets();
  const [opacity] = useState(() => new Animated.Value(0));
  const [shown, setShown] = useState("");
  if (toast && toast !== shown) setShown(toast); // the text stays while the box fades out
  useEffect(() => {
    if (reduceMotion) opacity.setValue(toast ? 1 : 0);
    else Animated.timing(opacity, { toValue: toast ? 1 : 0, duration: MOTION, useNativeDriver: true }).start();
  }, [toast, reduceMotion, opacity]);
  return (
    <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.toast, { bottom: insets.bottom + 88, opacity, backgroundColor: colors.text }]}>
      <Text style={[TYPE.label, { color: colors.page, textAlign: "center" }]}>{shown}</Text>
    </Animated.View>
  );
}

export const styles = StyleSheet.create({
  page: { paddingTop: space.l, flexGrow: 1 },
  column: { width: "100%", maxWidth: 720, alignSelf: "center", gap: space.l },
  footer: { paddingTop: space.m, borderTopWidth: 1, gap: space.s },
  button: { minHeight: TOUCH, borderRadius: radius.m, borderWidth: 1, paddingHorizontal: space.l, paddingVertical: space.s, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.s },
  buttons: { gap: space.s },
  iconButton: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  card: { borderWidth: 1, borderRadius: radius.l, padding: space.l, gap: space.m },
  row: { borderWidth: 1, borderRadius: radius.l, padding: space.l, flexDirection: "row", alignItems: "center", gap: space.m, minHeight: 64 },
  grow: { flex: 1 },
  field: { gap: space.s },
  inputBox: { borderRadius: radius.m, flexDirection: "row", alignItems: "center", minHeight: TOUCH },
  input: { flex: 1, minHeight: TOUCH - 4, paddingHorizontal: space.m, paddingVertical: space.s },
  multiline: { minHeight: 112, textAlignVertical: "top" },
  unit: { paddingRight: space.m },
  inline: { flexDirection: "row", gap: space.s, alignItems: "flex-start" },
  choice: { minHeight: TOUCH, borderWidth: 1, borderRadius: radius.m, paddingHorizontal: space.m, paddingVertical: space.m, flexDirection: "row", alignItems: "center", gap: space.m },
  box: { width: 22, height: 22, borderWidth: 2, borderRadius: 5, alignItems: "center", justifyContent: "center" },
  dot: { width: 22, height: 22, borderWidth: 2, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  segments: { flexDirection: "row", flexWrap: "wrap", gap: space.s },
  segment: { minHeight: TOUCH, justifyContent: "center", borderWidth: 1, borderRadius: radius.m, paddingHorizontal: space.m, paddingVertical: space.s },
  notice: { flexDirection: "row", gap: space.m, borderWidth: 1, borderRadius: radius.m, padding: space.m },
  section: { gap: space.m, marginTop: space.s },
  bullet: { width: 6, height: 6, borderRadius: 3, marginTop: 9 },
  disclosure: { minHeight: TOUCH, padding: space.l, flexDirection: "row", alignItems: "center", gap: space.m },
  disclosed: { paddingHorizontal: space.l, paddingBottom: space.l, gap: space.m },
  progress: { flexDirection: "row", gap: 3, height: 5 },
  progressPart: { flex: 1, borderRadius: 3 },
  keyValue: { flexDirection: "row", alignItems: "center", gap: space.m, minHeight: 28 },
  value: { maxWidth: "58%", textAlign: "right" },
  tabular: { fontVariant: ["tabular-nums"] },
  toast: { position: "absolute", left: space.l, right: space.l, borderRadius: radius.m, padding: space.m },
});
