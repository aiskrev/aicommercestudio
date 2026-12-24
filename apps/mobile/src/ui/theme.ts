/** Dark is the website's palette (apps/web globals.css @theme); light is derived from the same brand blue and graphite. */
export interface Palette {
  page: string; card: string; raised: string; field: string; text: string; secondary: string; muted: string; line: string; fieldLine: string;
  brand: string; fill: string; onFill: string; tint: string; success: string; warning: string; danger: string; dangerFill: string; bar: string; barMuted: string;
}
export const dark: Palette = {
  page: "#0b0c0e", card: "#141618", raised: "#191c20", field: "#191c20", text: "#f5f5f5", secondary: "#d4d4d8", muted: "#a1a1aa", line: "#2b3036", fieldLine: "#80808a",
  brand: "#60a5fa", fill: "#2563eb", onFill: "#ffffff", tint: "#16243c", success: "#5fd4a0", warning: "#f2c46d", danger: "#f47a8a", dangerFill: "#c4384f", bar: "#3987e5", barMuted: "#80808a",
};
export const light: Palette = {
  page: "#f5f6f8", card: "#ffffff", raised: "#eceff3", field: "#ffffff", text: "#0e1012", secondary: "#2b3036", muted: "#4f5762", line: "#d5dae1", fieldLine: "#737b87",
  brand: "#1d4ed8", fill: "#1d4ed8", onFill: "#ffffff", tint: "#e3ecfd", success: "#11694a", warning: "#7a4d00", danger: "#b4233b", dangerFill: "#b4233b", bar: "#2563eb", barMuted: "#737b87",
};
export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;
export const radius = { s: 6, m: 10, l: 14 } as const;
/** 48 dp on Android covers the 44 pt iOS minimum. */
export const TOUCH = 48;
export const MOTION = 200;
export type ThemeChoice = "system" | "light" | "dark";
