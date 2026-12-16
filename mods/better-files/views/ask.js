// The dialog behind New File, New Folder, Rename and Delete (actions/edit.js).
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, theme } from "herdr";
import { baseName } from "../files/model.js";
import { Button, Message, TEXT, TextField } from "./ui.js";

const TITLES = { "new-file": "New File", "new-folder": "New Folder", rename: "Rename" };
const ACTIONS = { "new-file": "Create", "new-folder": "Create", rename: "Rename" };

export const askMethods = {
  askView() {
    const t = theme();
    const op = this.askOp, target = this.askTarget, name = baseName(target.path);
    const deleting = op === "delete";
    const title = !deleting
      ? TITLES[op]
      : target.on
        ? `Delete ${name}? This can't be undone.`
        : `Move ${name} to the Trash?`;
    const action = !deleting ? ACTIONS[op] : target.on ? "Delete" : "Move to Trash";
    const close = () => closeOverlay(this.askOverlay);
    return v_flex()
      .id("files-ask")
      .track_focus(this.askHandle)
      .on_key_down((e, cx) => {
        if (deleting && e.key === "enter") this.confirmAsk(cx);
        else if (e.key === "escape") close();
        else return;
        cx.stop_propagation();
      })
      .size_full()
      .p(18)
      .gap(12)
      .bg(t.popover)
      .text_color(t.foreground)
      .text_size(TEXT.body)
      .child(div().text_size(15).font_semibold().whitespace_normal().child(title))
      .when(!deleting, (el) => el.child(h_flex().child(TextField({ id: "files-ask-name", state: this.askInput, height: 34 }))))
      .when(Boolean(this.askError), (el) => el.child(Message(this.askError, true)))
      .child(div().flex_1())
      .child(
        h_flex()
          .gap(8)
          .justify_end()
          .child(Button({ id: "files-ask-cancel", label: "Cancel", onClick: close }))
          .child(
            Button({
              id: "files-ask-ok",
              label: this.askBusy ? "Working…" : action,
              primary: true,
              disabled: this.askBusy,
              onClick: (cx) => this.confirmAsk(cx),
            }),
          ),
      );
  },
};
