import { getContent } from "@/content";
import type { Locale } from "@/i18n/config";
import { TOOLS, type ToolKey, isToolAvailable, toolHrefs, toolMinutes } from "@/lib/tools";

export interface GuideTool {
  key: ToolKey;
  title: string;
  /** What the visitor receives. */
  output: string;
  href: string;
  minutes?: number;
}

/** The tools the guide may recommend: available, and described in this language. */
export function guideTools(locale: Locale): GuideTool[] {
  const { items } = getContent(locale).tools;
  const hrefs = toolHrefs(locale);
  const minutes = toolMinutes();
  return TOOLS.filter(isToolAvailable).flatMap(({ key }) => {
    const text = items.find((item) => item.key === key);
    const href = hrefs[key];
    if (!text?.title || !text.output || !href) return [];
    return [{ key, title: text.title, output: text.output, href, ...(minutes[key] === undefined ? {} : { minutes: minutes[key] }) }];
  });
}
