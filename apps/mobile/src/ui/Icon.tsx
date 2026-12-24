import Svg, { Path } from "react-native-svg";

import { type IconName, iconPaths } from "@/core/generated/icons";

const extra = {
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  plus: "M12 5v14M5 12h14",
  share: "M12 15V3M8 7l4-4 4 4M5 12v8h14v-8",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  settings: "M4 7h10M18 7h2M4 17h2M10 17h10M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  swap: "M7 4v16M7 4L3 8M7 4l4 4M17 20V4M17 20l-4-4M17 20l4-4",
  archive: "M3 4h18v5H3zM5 9v11h14V9M10 13h4",
  external: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
} as const;
export type AppIcon = IconName | keyof typeof extra;
const paths: Record<AppIcon, string> = { ...iconPaths, ...extra };

/** The website's stroke icons. Decorative: the label next to the icon carries the meaning. */
export function Icon({ name, size = 22, color }: { name: AppIcon; size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={paths[name]} />
    </Svg>
  );
}
