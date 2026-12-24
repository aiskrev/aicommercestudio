import { useApp } from "@/ui/app-context";
import { Button, Buttons } from "@/ui/kit";

/** Save while the shown result differs from the saved one; afterwards the way back to the answers. */
export function ResultFooter({ saved, onSave, onEdit }: { saved: boolean; onSave: () => void; onEdit: () => void }) {
  const { t } = useApp();
  return (
    <Buttons>
      {saved ? null : <Button title={t.common.saveResult} onPress={onSave} testID="save-result" />}
      <Button kind="secondary" title={t.common.edit} onPress={onEdit} testID="edit-answers" />
    </Buttons>
  );
}
