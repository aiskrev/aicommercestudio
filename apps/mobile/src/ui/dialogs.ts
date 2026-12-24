import { Alert } from "react-native";

/** The system dialog: it handles focus, TalkBack/VoiceOver and the Back button. */
export function confirm(options: { title: string; text?: string; ok: string; cancel: string; destructive?: boolean; onOk: () => void }): void {
  Alert.alert(options.title, options.text, [{ text: options.cancel, style: "cancel" }, { text: options.ok, style: options.destructive ? "destructive" : "default", onPress: options.onOk }], { cancelable: true });
}
