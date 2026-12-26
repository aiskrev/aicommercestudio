import type { Brief } from "@/core/generated/project-brief";
import { briefGroups, lineText } from "@/features/enquiry/brief";
import { useApp } from "@/ui/app-context";
import { KeyValue, Section, Txt } from "@/ui/kit";

/** The lines that go with a request, word for word. */
export function BriefLines({ brief }: { brief: Brief }) {
  const { locale } = useApp();
  return briefGroups(brief, locale).map((group) => (
    <Section key={group.key} testID={`brief-lines-${group.key}`}>
      <Txt v="label">{group.title}</Txt>
      {group.lines.map((line) => <KeyValue key={line.key} label={line.label} value={lineText(line, locale)} />)}
    </Section>
  ));
}
