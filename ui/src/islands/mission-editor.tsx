import { IslandDialog } from "./island-dialog";
import { Slot } from "./slot";

export type MissionEditorModel = {
  open: boolean;
  /** The page's own mission form (#empty), moved in while the editor is open and back to the map when it closes. */
  form: HTMLElement | null;
  /** Escape or a press on the backdrop. */
  onDismiss: () => void;
};

const closed: MissionEditorModel = { open: false, form: null, onDismiss: () => {} };

/**
 * The expanded mission editor (#missionEditor): New mission with its brief open, and Edit brief. It is a shadcn
 * Dialog at every size, because the form needs the whole screen on a phone as much as on a desk.
 *
 * The page keeps the form: one node, so the summary card on the map and this editor share a single draft. It is
 * labelled by the form's own heading (#nmTitle). The dialog's place and size are the page's (`#missionEditor` in
 * dist/index.html), which follow the visual viewport when a phone's keyboard is up.
 */
export function MissionEditor({ model }: { model: MissionEditorModel | null }) {
  const m = model ?? closed;
  return (
    <IslandDialog id="missionEditor" open={m.open} onDismiss={m.onDismiss} labelledBy="nmTitle" phone="dialog">
      {() => <Slot node={m.form} className="contents" />}
    </IslandDialog>
  );
}
