import assert from "node:assert/strict";
import { claimPane } from "../claim.js";

const file = { path: "/x/a.json", on: null };
const ed = (pane, tab) => ({ pane, tab, mod: "file-editor" });
const tabNames = { t1: "a.json", t2: "b.json", t3: "zsh" };
const base = { file, beside: false, focused: null, panes: [], tabNames, shown: {} };
const claim = (o) => claimPane({ ...base, ...o });

// A focused file-editor pane in a tab named after the file.
assert.deepEqual(claim({ focused: { pane: "p1", tab: "t1" }, panes: [ed("p1", "t1")] }), { tab: "t1", pane: "p1" });
// A focused terminal pane.
assert.equal(claim({ focused: { pane: "p1", tab: "t1" }, panes: [{ pane: "p1", tab: "t1" }] }), null);
// The tab is named after another file.
assert.equal(claim({ focused: { pane: "p2", tab: "t2" }, panes: [ed("p2", "t2")] }), null);
// The pane shows another file.
assert.equal(claim({ focused: { pane: "p1", tab: "t1" }, panes: [ed("p1", "t1")], shown: { p1: { tab: "t1", pane: "p1", path: "/y/a.json", on: null } } }), null);
assert.equal(claim({ focused: { pane: "p1", tab: "t1" }, panes: [ed("p1", "t1")], shown: { p1: { tab: "t1", pane: "p1", path: "/x/a.json", on: "box" } } }), null);
// Its entry is my own, left from before a restart.
assert.deepEqual(claim({ panes: [ed("p1", "t1")], shown: { p1: { tab: "t1", pane: "p1", path: "/x/a.json", on: null } } }), { tab: "t1", pane: "p1" });
// Its entry is my own plain one, but the tab was renamed.
assert.deepEqual(claim({ panes: [ed("p1", "t5")], tabNames: { ...tabNames, t5: "renamed" }, shown: { p1: { tab: "t5", pane: "p1", path: "/x/a.json", on: null } } }), { tab: "t5", pane: "p1" });
// Unfocused: one candidate is claimed, two are not.
assert.deepEqual(claim({ focused: { pane: "p9", tab: "t3" }, panes: [ed("p1", "t1"), ed("p2", "t2")] }), { tab: "t1", pane: "p1" });
assert.equal(claim({ panes: [ed("p1", "t1"), ed("p4", "t4")], tabNames: { ...tabNames, t4: "a.json" } }), null);
// Focused wins over the other candidates.
assert.deepEqual(claim({ focused: { pane: "p4", tab: "t4" }, panes: [ed("p1", "t1"), ed("p4", "t4")], tabNames: { ...tabNames, t4: "a.json" } }), { tab: "t4", pane: "p4" });
// Beside: the focused file-editor pane in a terminal tab.
assert.deepEqual(claim({ beside: true, focused: { pane: "p3", tab: "t3" }, panes: [{ pane: "p0", tab: "t3" }, ed("p3", "t3")] }), { tab: "t3", pane: "p3" });
// Beside, after a restart: an unfocused pane whose entry is mine and beside.
assert.deepEqual(claim({ beside: true, panes: [ed("p3", "t3")], shown: { p3: { tab: "t3", pane: "p3", path: "/x/a.json", on: null, beside: true } } }), { tab: "t3", pane: "p3" });
// Beside: an unfocused pane with no entry is not a beside pane.
assert.equal(claim({ beside: true, panes: [ed("p3", "t3")] }), null);
// No file-editor panes at all.
assert.equal(claim({}), null);

console.log("claim ok");
