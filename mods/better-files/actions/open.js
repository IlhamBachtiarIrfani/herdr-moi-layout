// Opening files goes through the shared helper: every file opens in one file-editor pane.
// Also hands a changed file to Better Changes.
import { focused, panes, run, shared, setShared, spaces } from "herdr";
import { baseName } from "../files/model.js";
import { openFile } from "../open-file.js";

const h = { spaces, panes, focused, shared, setShared, run };

export const openMethods = {
  openFile(file, cx, opts = {}) {
    openFile({ path: file.path, on: file.on ?? null }, opts, h);
    cx?.notify();
  },

  // Hands a changed file to Better Changes, the way its own list does. `top` is the Git
  // root, which is what it knows a file by.
  showDiff(target, cx) {
    const space = spaces().find((s) => s.active);
    if (!space || !target.top) return;
    const source = { cwd: target.top, on: target.on ?? null };
    const selection = {
      context: JSON.stringify(source),
      root: target.top,
      on: target.on ?? null,
      path: target.relative,
      scope: target.staged ? "staged" : "unstaged",
      at: Date.now(),
    };
    const entries = shared("better-changes.diff-tabs") ?? {};
    const ids = new Set((space.tabs ?? []).map((t) => t.id));
    const tab = panes().find((p) => p.mod === "better-changes" && ids.has(p.tab))?.tab;
    const name = baseName(target.path);
    setShared("better-changes.selection", selection);
    setShared("better-changes.diff-tabs", {
      ...entries,
      [space.id]: { source, selection, pending: tab ? null : Date.now() },
    });
    if (tab) {
      run("tab.rename", { id: tab, name });
      run("tab.select", { id: tab });
    } else
      run("tab.new", {
        space: space.id,
        name,
        mod: "better-changes",
        props: { mode: "diff", space: space.id, source, selection },
      });
    cx?.notify();
  },
};
