// Which pane a `{ file }` editor is. A mod pane can't learn its own pane id, so it is worked
// out from what Herdr shows: a file-editor pane no other file has (`file-editor.shown`, keyed
// by pane), in a tab named after the file (tab.new names it so), or for Open beside the pane
// that has the keyboard. The focused one first, else the only one; else none yet.
// ponytail: two same-basename files opened within one draw can be claimed crosswise; a
// per-pane id, if Herdr ever gives one to mod panes, would end the guessing.
export function claimPane({ file, beside, focused, panes, tabNames, shown }) {
  const name = file.path.split(/[\\/]/).filter(Boolean).pop() ?? file.path;
  const on = file.on ?? null;
  const found = panes.filter((p) => {
    if (p.mod !== "file-editor") return false;
    const e = shown?.[p.pane];
    if (e && (e.path !== file.path || (e.on ?? null) !== on)) return false;
    if (beside) return p.pane === focused?.pane || e?.beside === true;
    // My own plain entry (left from before a restart) counts even if the tab was renamed.
    return e ? e.beside !== true : tabNames[p.tab] === name;
  });
  const p = found.find((p) => p.pane === focused?.pane) ?? (found.length === 1 ? found[0] : null);
  return p ? { tab: p.tab, pane: p.pane } : null;
}
