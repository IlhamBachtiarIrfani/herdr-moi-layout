// New File, New Folder, Rename and Delete. The menu opens a dialog copy of this mod, which
// asks, does the work on the item's machine, and has the sidebar reread. (The shipped prompt
// can't hand the typed name back: a mod command carries no arguments.)
import { InputState } from "gpui-base";
import { closeOverlay, exec, openOverlay, run, window } from "herdr";
import { baseName, parentOf } from "../files/model.js";
import { EXISTS, newFile, newFolder, remove, rename, trash } from "../files/ops.js";

const bad = (part) => !part || part === "." || part === "..";

export const editMethods = {
  // op: "new-file" | "new-folder" | "rename" | "delete"
  ask(op, target) {
    openOverlay({
      mod: "better-files",
      kind: "dialog",
      width: 420,
      height: op === "delete" ? 150 : 190,
      props: { mode: "ask", op, target },
    });
  },

  initAsk(p, cx) {
    this.askOp = p.op;
    this.askOverlay = p.overlay; // props() after an await may be another copy's
    this.askTarget = p.target;
    this.askHandle = cx.focus_handle();
    if (p.op === "delete") {
      this.askHandle.focus();
      return;
    }
    const value = p.op === "rename" ? baseName(p.target.path) : "";
    this.askInput = InputState.new({ value });
    if (value) this.askInput.set_selected_range({ start: 0, end: value.length });
    this.askInput.on("change", (_e, cx) => {
      this.askError = null;
      cx.notify();
    });
    this.askInput.on("submit", (_e, cx) => this.confirmAsk(cx));
    this.askInput.focus();
    cx.timer.after(600, () => this.askInput.focus());
  },

  // What to run for the answer, or { error }, or null for nothing to do.
  askPlan() {
    const op = this.askOp, target = this.askTarget;
    if (op === "delete") return { cmd: target.on ? remove(target.path) : trash(target.path, window()?.platform) };
    const name = this.askInput.value().trim().replace(/\/+$/, "");
    if (!name) return { error: "Type a name." };
    if (op === "rename") {
      if (name === baseName(target.path)) return null;
      if (name.includes("/") || bad(name)) return { error: "That can't be a file name." };
      const to = `${parentOf(target.path)}/${name}`;
      return { name, cmd: rename(target.path, to) };
    }
    if (name.startsWith("/") || name.split("/").some(bad)) return { error: "That can't be a file name." };
    const path = `${target.path}/${name}`;
    return { name, path, cmd: op === "new-file" ? newFile(path) : newFolder(path) };
  },

  confirmAsk(cx) {
    if (this.askBusy) return;
    const plan = this.askPlan();
    if (!plan) return closeOverlay(this.askOverlay);
    if (plan.error) {
      this.askError = plan.error;
      return cx.notify();
    }
    const target = this.askTarget;
    this.askBusy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await exec(plan.cmd.program, plan.cmd.args, { on: target.on ?? null }).catch((e) => ({
        code: 1,
        stderr: String(e),
      }));
      this.askBusy = false;
      if (r.code === 0) {
        run("better-files.refresh");
        if (this.askOp === "new-file") this.openFile({ path: plan.path, root: target.root, on: target.on }, cx);
        closeOverlay(this.askOverlay);
        return;
      }
      this.askError =
        r.code === EXISTS
          ? `“${plan.name}” already exists here.`
          : `It didn't work: ${r.stderr?.trim() || "it failed"}`;
      cx.notify();
    });
  },
};
