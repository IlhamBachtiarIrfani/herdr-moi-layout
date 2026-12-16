// Shared helper: copied byte-identically into every mod that opens files. No imports.
const WINDOW = 2000;

export const fileKey = (file) => `${file.on ?? "local"}:${file.path}`;

export function findOpen(shown, file, { tabs, livePanes, beside }) {
  for (const e of Object.values(shown || {})) {
    if (e.path !== file.path || (e.on ?? null) !== (file.on ?? null) || !livePanes.includes(e.pane)) continue;
    if (beside ? e.beside === true && e.tab === beside.tab : e.beside !== true && tabs.includes(e.tab)) return { tab: e.tab, pane: e.pane };
  }
  return null;
}

export const pending = (opening, file, now) => now - (opening?.[fileKey(file)] ?? -Infinity) < WINDOW;

export function openFile(file, { line, column, beside } = {}, h) {
  const space = h.spaces().find((s) => s.active);
  const focused = h.focused();
  if (!space || (beside && !focused?.pane)) return "none";
  const f = { path: file.path, on: file.on ?? null };
  const now = Date.now();
  if (line) h.setShared("file-editor.goto", { ...f, line, column: column ?? 1, at: now });
  const hit = findOpen(h.shared("file-editor.shown"), f, {
    tabs: space.tabs.map((t) => t.id),
    livePanes: h.panes().map((p) => p.pane),
    beside: beside ? { tab: focused.tab } : undefined,
  });
  if (hit) {
    h.run("tab.select", { id: hit.tab });
    h.run("pane.focus", { pane: hit.pane });
    return "selected";
  }
  const opening = h.shared("file-editor.opening");
  if (pending(opening, f, now)) return "pending";
  const kept = {};
  for (const [k, t] of Object.entries(opening || {})) if (now - t < WINDOW) kept[k] = t;
  kept[fileKey(f)] = now;
  h.setShared("file-editor.opening", kept);
  if (beside) h.run("pane.split", { pane: focused.pane, direction: "right", mod: "file-editor", props: { file: f, beside: true } });
  else h.run("tab.new", { space: space.id, name: f.path.split(/[\\/]/).filter(Boolean).pop() ?? f.path, mod: "file-editor", props: { file: f } });
  return "opened";
}
