import assert from "node:assert/strict";
import { fileKey, findOpen, pending, openFile } from "../open-file.js";

const shown = { e1: { tab: "t1", pane: "p1", path: "/a.json", on: null } };
const f = { path: "/a.json" };
const ctx = { tabs: ["t1"], livePanes: ["p1"] };
assert.equal(fileKey({ path: "/a.json", on: "m" }), "m:/a.json");
assert.equal(fileKey(f), "local:/a.json");
assert.deepEqual(findOpen(shown, f, ctx), { tab: "t1", pane: "p1" });
assert.equal(findOpen(shown, f, { ...ctx, livePanes: [] }), null);
assert.equal(findOpen(shown, { path: "/a.json", on: "moi-server" }, ctx), null);
assert.equal(findOpen(shown, f, { ...ctx, tabs: ["t9"] }), null);
{
  const s = { b: { tab: "t1", pane: "p1", path: "/a.json", on: null, beside: true } };
  assert.equal(findOpen(s, f, ctx), null);
  assert.deepEqual(findOpen(s, f, { ...ctx, beside: { tab: "t1" } }), { tab: "t1", pane: "p1" });
  assert.equal(findOpen(shown, f, { ...ctx, beside: { tab: "t1" } }), null);
}
assert.equal(pending({ "local:/a.json": 1000 }, f, 2500), true);
assert.equal(pending({ "local:/a.json": 1000 }, f, 3500), false);

function host({ active = true, pane = "p0", sharedInit = {} } = {}) {
  const store = { ...sharedInit }, calls = [];
  return {
    store, calls,
    spaces: () => (active ? [{ id: "s1", active: true, tabs: [{ id: "t1" }] }] : [{ id: "s1", active: false, tabs: [] }]),
    panes: () => [{ pane: "p0", tab: "t1" }, { pane: "p1", tab: "t1" }],
    focused: () => (pane ? { pane, tab: "t1" } : null),
    shared: (k) => store[k],
    setShared: (k, v) => { store[k] = v; },
    run: (c, a) => calls.push([c, a]),
  };
}
{
  const h = host(), file = { path: "C:\\x\\a.json", on: null };
  assert.equal(openFile(file, {}, h), "opened");
  assert.deepEqual(h.calls, [["tab.new", { space: "s1", name: "a.json", mod: "file-editor", props: { file: { path: "C:\\x\\a.json", on: null } } }]]);
  assert.equal(openFile(file, {}, h), "pending");
  assert.equal(h.calls.length, 1);
}
{
  const h = host({ sharedInit: { "file-editor.shown": shown } });
  assert.equal(openFile(f, { line: 7 }, h), "selected");
  assert.deepEqual(h.calls, [["tab.select", { id: "t1" }], ["pane.focus", { pane: "p1" }]]);
  assert.equal(h.store["file-editor.goto"].line, 7);
}
{
  const h = host();
  openFile(f, { line: 42 }, h);
  const g = h.store["file-editor.goto"];
  assert.deepEqual([g.path, g.on, g.line, g.column], ["/a.json", null, 42, 1]);
}
{
  const h = host();
  assert.equal(openFile(f, { beside: true }, h), "opened");
  assert.deepEqual(h.calls, [["pane.split", { pane: "p0", direction: "right", mod: "file-editor", props: { file: { path: "/a.json", on: null }, beside: true } }]]);
}
{
  const h = host({ sharedInit: { "file-editor.opening": { "local:/old": Date.now() - 5000 } } });
  openFile(f, {}, h);
  assert.deepEqual(Object.keys(h.store["file-editor.opening"]), ["local:/a.json"]);
}
{
  const h = host({ active: false });
  assert.equal(openFile(f, { line: 3 }, h), "none");
  assert.equal(h.calls.length, 0);
  const h2 = host({ pane: null });
  assert.equal(openFile(f, { beside: true }, h2), "none");
  assert.equal(h2.calls.length, 0);
}
console.log("open-file ok");
