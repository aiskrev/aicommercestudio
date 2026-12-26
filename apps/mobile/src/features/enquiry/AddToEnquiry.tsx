import { useRouter } from "expo-router";

import { differs, withItem } from "@/core/generated/project-brief";
import { appConfig } from "@/data/config";
import { changeBrief, toEnquiryBrief } from "@/features/enquiry/brief";
import { type EnquiryTool, currentItem } from "@/features/enquiry/facts";
import { useApp } from "@/ui/app-context";
import { Button, Card, Txt } from "@/ui/kit";
import type { ProjectProps } from "@/ui/with-project";

/** Puts the shown result in the project summary. Nothing leaves the phone; draws nothing without a result. */
export function AddToEnquiry({ project, records, tool, draft, hint }: ProjectProps & { tool: EnquiryTool; draft: unknown; hint?: string }) {
  const { store, t, say } = useApp();
  const router = useRouter();
  const e = t.enquiry;
  const current = appConfig.projectBrief ? currentItem(tool, draft) : null;
  if (!current) return null;
  const stored = toEnquiryBrief(records.enquiry).items.find((item) => item.tool === tool);
  const same = stored !== undefined && !differs(stored, current);
  const add = () => {
    changeBrief(store, project.id, (brief) => withItem(brief, current));
    say(e.added);
  };
  return (
    <Card testID="enquiry-add">
      <Txt v="small" tone={same ? "success" : stored ? "warning" : "muted"}>{same ? e.added : stored ? e.changed : hint ?? e.addHint}</Txt>
      {same ? null : <Button kind="secondary" icon={stored ? "refresh" : "plus"} title={stored ? e.update : e.add} onPress={add} testID="enquiry-add-result" />}
      {stored ? <Button kind="plain" title={e.review} onPress={() => router.push(`/project/${project.id}/enquiry`)} testID="enquiry-review" /> : null}
    </Card>
  );
}
