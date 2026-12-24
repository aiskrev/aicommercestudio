import type { AppIcon } from "@/ui/Icon";

/** Order of the tools list. Each one except the library saves into a project. */
export const TOOL_PAGES = [
  { key: "brief", icon: "fileText" },
  { key: "roi", icon: "chart" },
  { key: "finder", icon: "search" },
  { key: "team", icon: "users" },
  { key: "readiness", icon: "gauge" },
  { key: "solution", icon: "plug" },
  { key: "library", icon: "bot" },
] as const satisfies readonly { key: string; icon: AppIcon }[];
export type ToolPage = (typeof TOOL_PAGES)[number]["key"];
export type ProjectTool = Exclude<ToolPage, "library">;
export const isProjectTool = (value: unknown): value is ProjectTool => value !== "library" && TOOL_PAGES.some((tool) => tool.key === value);
