// Source Control: every repository for the focused folder in one list, VS Code style.
// Built from Better Changes' sidebar. Each section is a RepoView: Better Changes' sidebar logic
// pinned to one repository (`source`), so its state, commit box and actions stay in that repo.
// Diffs open in Better Changes' own diff tab (same shared keys); the graph is git-graph (a clone of Herdr's git-panel),
// pinned to the repo, in a tab of its own.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, TextareaState } from "gpui-base";
import { spaces, panes, focused, exec, theme, shared, setShared, nextCommand, layout, run, checking, window as app } from "herdr";
import { loadSettings, duration } from "./settings.js";
import { followFileIcons } from "./file-icons.js";
import { gitMethods } from "./git/repository.js";
import { sidebarMethods } from "./views/sidebar.js";
import { diffMethods } from "./views/diff.js";
import { discover, glance } from "./git/discover.js";
import { TEXT, SPIN_MS, Panel, PanelHeader, PanelTitle, shortPath, IconButton, Chevron, Message, Icon } from "./views/ui.js";

const MOD = "source-control";
const MAX_OPEN = 4;
const TICK_MS = 300;
const SURVEY_MS = 300000;
const GLANCE_MS = 30000, GLANCE_AT_ONCE = 4;
const DEFAULT_SETTINGS = {
  refresh: { status: "10s" },
  limits: { files: 200, diff_lines: 1500, line_length: 4000, commits_per_page: 50 },
  default: { view: "flat", diff: "split" },
  panel: { toggle: false },
};

const keyOf = (root, on) => JSON.stringify([on ?? null, root]);
const baseName = (p) => p.slice(p.lastIndexOf("/") + 1);
const load = (name, fallback) => {
  try { return JSON.parse(localStorage.getItem(name) ?? "null") ?? fallback; } catch { return fallback; }
};

// The folder the panel follows: the focused terminal's. A tab with no terminal (a diff tab, a
// Graph tab) keeps the last folder seen in that tab, else in the space (git-panel's `held`).
const heldTab = new Map(), heldSpace = new Map();
function location() {
  const space = spaces().find((s) => s.active), f = focused();
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  if (pane?.mod || !pane) {
    const kept = heldTab.get(pane?.tab ?? f?.tab) ?? heldSpace.get(space?.id);
    if (kept) return kept;
  }
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  const at = { cwd: pane?.cwd || f?.cwd || space?.folder, on, space: space?.id };
  if (pane && !pane.mod && at.cwd) { heldTab.set(pane.tab, at); heldSpace.set(space?.id, at); }
  return at;
}

// Whether this mod's block is on screen: no hidden block or unselected stack child above it.
function visible() {
  const walk = (node, shown) => {
    if (!node || typeof node !== "object") return null;
    const here = shown && !node.hidden;
    if (node.content?.mod === MOD) return here;
    let found = null;
    for (const child of node.children ?? []) {
      const r = walk(child, here && (node.type !== "stack" || (node.active ?? node.children[0]?.id) === child.id));
      if (r) return true;
      if (r === false) found = false;
    }
    return found;
  };
  return walk(layout(), true) !== false;
}

// One repository's section: Better Changes' sidebar methods, pinned to `root`.
class RepoView {
  constructor(panel, root, on, cx) {
    this.panel = panel;
    this.source = { cwd: root, on: on ?? null };
    this.mode = "sidebar";
    this.tab = "changes";
    this.closed = new Set();
    this.collapsed = new Set(load("collapsed", []));
    this.files = [];
    this.rows = [];
    this.resetCommits();
    this.initCommitBox(cx);
  }
  get settings() { return this.panel.settings; }
  get view() { return this.panel.view; }
  get fileIcons() { return this.panel.fileIcons; }
  get diffLayout() { return this.panel.diffLayout; }

  pick(file, scope, cx) {
    this.panel.choose(this.root);
    diffMethods.pick.call(this, file, scope, cx);
  }

  // Better Changes' commit box: Enter makes a new line; only the button commits.
  initCommitBox(cx) {
    this.message = "";
    this.messageRevision = 0;
    this.commitMode = "commit";
    this.commitMenuOpen = false;
    this.commitMenuFocus = cx.focus_handle();
    this.amendToken = 0;
    this.amendLoading = false;
    this.amendHead = null;
    this.typing = false;
    this.input = TextareaState.new({ placeholder: "Commit message", rows: 4 });
    this.input.on("change", (_e, cx) => { this.message = this.input.value(); this.messageRevision++; cx.notify(); });
    this.input.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
  }
}
Object.assign(RepoView.prototype, gitMethods, sidebarMethods, diffMethods);

class SourceControl extends View {
  init(_props, cx) {
    this.settings = DEFAULT_SETTINGS;
    this.view = localStorage.getItem("view") === "flat" ? "flat" : "tree";
    this.diffLayout = shared("better-changes.diff-layout") ?? "split";
    this.menuOpen = false;
    this.menuFocus = cx.focus_handle();
    this.repos = [];          // roots listed, in order
    this.linked = new Set();  // the roots that are linked worktrees (each listed after its repo)
    this.here = null;         // the repo the focused folder is in
    this.on = null;
    this.views = new Map();   // key -> RepoView, kept so drafts survive collapsing
    this.glances = new Map(); // key -> { branch, ahead, behind, count }
    this.pinned = load("pinned", []);       // keys the person opened, oldest first
    this.shut = new Set(load("shut", []));  // keys the person closed
    this.graphTabs = load("graph-tabs", {}); // "space|key" -> tab id
    this.syncing = new Set();  // keys being synced
    this.syncNotes = new Map(); // key -> what went wrong
    if (checking()) return;
    setShared("mod-icons", { ...(shared("mod-icons") ?? {}), "git-graph": "mods/git-graph/graph.svg" });
    followFileIcons(this, cx);
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.spawn(async (cx) => {
      const { settings } = await loadSettings(MOD, DEFAULT_SETTINGS);
      for (const k of Object.keys(settings.limits)) if (!(settings.limits[k] > 0)) settings.limits[k] = DEFAULT_SETTINGS.limits[k];
      this.settings = settings;
      if (localStorage.getItem("view") === null) this.view = settings.default.view === "flat" ? "flat" : "tree";
      cx.timer.every(Math.max(1000, duration(settings.refresh.status, 10000)), (cx) => { if (this.live()) this.refreshOpen(cx); });
      cx.notify();
    });
    cx.spawn(async (cx) => { for (;;) this.command(await nextCommand(), cx); });
  }

  close() { for (const v of this.views.values()) v.stopWatching(); }

  live() { return visible() && app()?.active !== false; }

  command(c, cx) {
    if (c === "refresh") { this.refreshAll(cx); this.reconcile(cx); }
    if (c === "flat" || c === "tree") this.setView(c, cx);
    if (c === "inline" || c === "split") this.setDiffLayout(c, cx);
  }

  tick(cx) {
    const style = shared("better-changes.diff-layout");
    if (style && style !== this.diffLayout) { this.diffLayout = style; cx.notify(); }
    this.trackGraphTab();
    if (!this.live()) return;
    const at = location(), folder = JSON.stringify(at);
    if (folder !== this.folder || Date.now() - (this.surveyedAt ?? 0) > SURVEY_MS) this.survey(at, folder, cx);
    // Another copy (Better Changes' diff tab, a stage from elsewhere) wrote to a repo we show.
    const reload = shared("better-changes.reload");
    if (reload && reload.at !== this.reloadAt) {
      this.reloadAt = reload.at;
      const key = keyOf(reload.root, reload.on);
      if (this.openKeys().has(key)) this.views.get(key)?.refresh(cx);
    }
    if (Date.now() - (this.glancedAt ?? 0) > Math.max(GLANCE_MS, (this.glanceCost ?? 0) * 10)) this.glanceAll(cx);
  }

  survey(at, folder, cx) {
    if (this.surveying === folder) return;
    this.surveying = folder;
    this.surveyedAt = Date.now();
    cx.spawn(async (cx) => {
      let found = { here: null, repos: [], linked: new Set() };
      try { if (at.cwd) found = await discover(at.cwd, at.on); } catch {}
      if (this.surveying !== folder) return;
      this.surveying = null;
      const moved = folder !== this.folder;
      this.folder = folder; this.cwd = at.cwd ?? null; this.on = at.on ?? null; this.spaceId = at.space; this.here = found.here; this.repos = found.repos; this.linked = found.linked;
      this.noFolder = !at.cwd;
      this.reconcile(cx);
      if (moved) { this.glancedAt = 0; }
      cx.notify();
    });
  }

  // Which sections are open: the person's picks (at most MAX_OPEN among those listed), then
  // the focused repo if there is room and the person didn't close it.
  openKeys() {
    const listed = new Set(this.repos.map((r) => keyOf(r, this.on)));
    const open = this.pinned.filter((k) => listed.has(k)).slice(-MAX_OPEN);
    const auto = this.here && keyOf(this.here, this.on);
    if (auto && listed.has(auto) && !this.shut.has(auto) && !open.includes(auto) && open.length < MAX_OPEN) open.push(auto);
    return new Set(open);
  }

  // Open sections get a RepoView and a read; closed ones stop watching their folder.
  reconcile(cx) {
    const open = this.openKeys();
    for (const root of this.repos) {
      const key = keyOf(root, this.on);
      let v = this.views.get(key);
      if (open.has(key)) {
        if (!v) this.views.set(key, (v = new RepoView(this, root, this.on, cx)));
        if (!v.root && !v.loading) v.refresh(cx);
      } else v?.stopWatching();
    }
    for (const [key, v] of this.views) if (!open.has(key)) v.stopWatching();
    // Keep Branch PR / Branch Issue on a listed repo: the last chosen, else the first open one.
    const now = (shared("source-control.repo") ?? {})[this.spaceId];
    const listed = this.repos.includes(now?.root) && (now.on ?? null) === this.on;
    const first = this.repos.find((r) => open.has(keyOf(r, this.on)));
    if (!listed && first) this.choose(first);
  }

  toggle(root, cx) {
    const key = keyOf(root, this.on), open = this.openKeys();
    this.pinned = this.pinned.filter((k) => k !== key);
    if (open.has(key)) this.shut.add(key);
    else {
      this.shut.delete(key);
      this.pinned.push(key);
      this.choose(root);
      const listed = new Set(this.repos.map((r) => keyOf(r, this.on)));
      // Over the cap: the oldest pick among those listed closes, without counting as closed by hand.
      while (this.pinned.filter((k) => listed.has(k)).length > MAX_OPEN)
        this.pinned.splice(this.pinned.findIndex((k) => listed.has(k)), 1);
    }
    localStorage.setItem("pinned", JSON.stringify(this.pinned.slice(-50)));
    localStorage.setItem("shut", JSON.stringify([...this.shut].slice(-200)));
    this.reconcile(cx);
    cx.notify();
  }

  // Tells Branch PR and Branch Issue which repo to show when the terminal is in a folder of repos.
  choose(root) {
    // Only for the space these repos were found in, and only while it is the shown one.
    const space = spaces().find((s) => s.active), key = keyOf(root, this.on);
    if (!space || !root || space.id !== this.spaceId) return;
    const branch = this.views.get(key)?.branch ?? this.glances.get(key)?.branch ?? null;
    setShared("source-control.repo", { ...(shared("source-control.repo") ?? {}), [space.id]: { root, on: this.on, branch } });
  }

  refreshOpen(cx) {
    const open = this.openKeys();
    for (const [key, v] of this.views) if (open.has(key)) v.refresh(cx);
  }

  refreshAll(cx) {
    this.surveyedAt = 0; this.glancedAt = 0;
    this.refreshOpen(cx);
    cx.notify();
  }

  // Branch, ahead/behind and change count for every listed repo, a few at a time.
  glanceAll(cx) {
    if (this.glancing || !this.repos.length) return;
    this.glancing = true;
    this.glancedAt = Date.now();
    const roots = [...this.repos], on = this.on, began = Date.now();
    cx.spawn(async (cx) => {
      try {
        for (let i = 0; i < roots.length; i += GLANCE_AT_ONCE) {
          await Promise.all(roots.slice(i, i + GLANCE_AT_ONCE).map(async (root) => {
            const g = await glance(root, on);
            if (g) this.glances.set(keyOf(root, on), g);
          }));
          cx.notify();
        }
      } finally {
        this.glancing = false;
        this.glanceCost = Date.now() - began;
        this.glancedAt = Date.now();
      }
    });
  }

  // VS Code's Sync: pull (fast-forward only), then push to the upstream. Never forced; no
  // credential prompt (it would hang). Only offered when the branch has an upstream.
  sync(root, cx) {
    const on = this.on, key = keyOf(root, on);
    if (this.syncing.has(key)) return;
    this.syncing.add(key);
    this.syncNotes.delete(key);
    this.choose(root);
    cx.notify();
    cx.spawn(async (cx) => {
      const net = (args) => exec("env", ["GIT_TERMINAL_PROMPT=0", "git", ...args], { cwd: root, on, timeout: 120000 });
      try {
        for (const [args, what] of [[["pull", "--ff-only"], "Pull"], [["push"], "Push"]]) {
          const r = await net(args);
          if (r.code !== 0) throw Error(`${what} failed: ${(r.stderr || r.stdout).trim().split("\n").slice(-2).join(" ")}`);
        }
      } catch (e) {
        this.syncNotes.set(key, e.message);
      } finally {
        this.syncing.delete(key);
        const g = await glance(root, on);
        if (g) this.glances.set(key, g);
        if (this.openKeys().has(key)) this.views.get(key)?.refresh(cx);
        cx.notify();
      }
    });
  }

  // ── Graph tab ───────────────────────────────────────────────────────────
  openGraph(root, cx) {
    const space = spaces().find((s) => s.active);
    if (!space) return;
    this.choose(root);
    const slot = `${space.id}|${keyOf(root, this.on)}`, known = this.graphTabs[slot];
    if (known && panes().some((p) => p.tab === known && p.mod === "git-graph")) { run("tab.select", { id: known }); return; }
    this.pendingGraph = { slot, at: Date.now(), before: new Set(panes().filter((p) => p.mod === "git-graph").map((p) => p.tab)) };
    run("tab.new", { space: space.id, name: `${baseName(root)} · Graph`, mod: "git-graph", props: { root, on: this.on, view: "graph" } });
    cx.notify();
  }

  // tab.new gives no id: the new tab is the git-panel one that wasn't there before.
  trackGraphTab() {
    const p = this.pendingGraph;
    if (!p) return;
    const tab = panes().find((x) => x.mod === "git-graph" && !p.before.has(x.tab))?.tab;
    if (tab) {
      const alive = new Set(panes().map((x) => x.tab));
      this.graphTabs = Object.fromEntries(Object.entries(this.graphTabs).filter(([, t]) => alive.has(t)));
      this.graphTabs[p.slot] = tab;
      localStorage.setItem("graph-tabs", JSON.stringify(this.graphTabs));
    }
    if (tab || Date.now() - p.at > 5000) this.pendingGraph = null;
  }

  // ── Drawing ─────────────────────────────────────────────────────────────
  render() {
    const t = theme();
    const open = this.openKeys();
    const list = v_flex().id("repos").flex_1().min_h(0).overflow_y_scrollbar().p(6).gap(2);
    if (!this.repos.length)
      list.child(Message(this.folder === undefined || this.surveying ? "Looking for repositories…" : this.noFolder ? "No folder" : "Not a Git repository"));
    this.repos.forEach((root, i) => list.child(this.section(root, i, open.has(keyOf(root, this.on)), t)));
    return Panel({ id: MOD, framed: false })
      .child(PanelHeader()
        .child(PanelTitle("Changes", shortPath(this.cwd)))
        .child(IconButton({ id: "refresh", icon: "refresh", label: "Refresh", header: true, onClick: (cx) => this.refreshAll(cx) }))
        .child(this.renderMore()))
      .child(list);
  }

  section(root, i, isOpen, t) {
    const key = keyOf(root, this.on), v = this.views.get(key), g = this.glances.get(key);
    const branch = (isOpen && v?.branch) || g?.branch || "";
    const count = isOpen && v?.root ? v.total : g?.count;
    const ahead = g?.ahead ?? 0, behind = g?.behind ?? 0;
    const head = h_flex().id("head").h(30).flex_none().px(4).gap(6).items_center().rounded(7)
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.toggle(root, cx))
      .child(Chevron(isOpen))
      // A worktree sits indented under its repo with a ↳ mark; a repo gets a folder mark.
      .when(this.linked.has(root), (e) => e.pl(28))
      .child(Icon(this.linked.has(root) ? "worktree" : "repo", 13).text_color(t.dim))
      .child(div().flex_none().max_w(170).truncate().font_medium().when(root === this.here, (e) => e.text_color(t.accent)).child(baseName(root)))
      .child(h_flex().flex_1().min_w(0).gap(4).items_center().text_size(TEXT.caption).text_color(t.dim)
        .when(Boolean(branch), (e) => e.child(Icon("commit", 11)).child(div().min_w(0).truncate().child(branch))))
      .when(Boolean(count), (e) => e.child(div().flex_none().text_size(TEXT.caption).text_color(t.blocked).child(`● ${count}`)))
      .when(Boolean(g?.upstream), (e) => e.child(this.syncButton(root, key, ahead, behind, t)))
      .child(IconButton({ id: "graph", icon: "graph", label: "Open graph", small: true, onClick: (cx) => this.openGraph(root, cx) }));
    // Each repo after the first starts below a hairline, so a worktree never reads as part of the list above it.
    const el = v_flex().id(`repo-${i}-${root}`).flex_none()
      .when(i > 0, (e) => e.mt(4).pt(4).border_t(1).border_color(t.border))
      .child(head);
    const note = this.syncNotes.get(key);
    if (note) el.child(div().px(30).pb(4).text_size(TEXT.caption).text_color(t.ansi1).whitespace_normal().child(note));
    if (!isOpen || !v) return el;
    const body = v_flex().id("body").flex_none().pl(8).pb(6);
    if (v.error) return el.child(body.child(Message(v.error, true)));
    body.child(v.renderCommitBox().border_t(0).px(4));
    const conflicts = v.files.filter((f) => f.conflict), staged = v.files.filter((f) => f.staged);
    const unstaged = v.files.filter((f) => f.unstaged && !f.conflict);
    // Committed-but-unpushed files aren't listed, as in VS Code: the ↑ count beside the branch says
    // there is something to push, and the graph shows what.
    const committed = null;
    v.groupsDrawn = 0;
    v.addGroup(body, "conflict", "Conflicts", conflicts);
    v.addGroup(body, "staged", "Staged", staged);
    v.addGroup(body, "unstaged", "Changes", unstaged);
    if (committed) v.addGroup(body, "committed", "Committed", committed.files, committed.label, committed.total);
    if (!conflicts.length && !staged.length && !unstaged.length && !committed)
      body.child(Message(!v.root ? "Loading changes…" : "No changes"));
    if (committed && committed.total > committed.files.length)
      body.child(Message(`Showing the first ${committed.files.length.toLocaleString()} of ${committed.total.toLocaleString()} committed files. Open the graph for all.`));
    if (v.total > this.settings.limits.files) body.child(Message(`Showing the first ${this.settings.limits.files.toLocaleString()} changed files.`));
    return el.child(body);
  }
}

// "Sync" with how far behind/ahead the upstream is: ↓2 ↑18. Spins while it runs.
SourceControl.prototype.syncButton = function (root, key, ahead, behind, t) {
  const busy = this.syncing.has(key);
  // Icon only; the counts show only when there is something to pull or push.
  const label = `${behind ? `↓${behind}` : ""}${behind && ahead ? " " : ""}${ahead ? `↑${ahead}` : ""}`;
  return h_flex().id("sync").h(20).min_w(20).flex_none().px(4).gap(4).justify_center().items_center().rounded(4)
    .text_size(TEXT.caption).text_color(t.dim).cursor_pointer()
    .hover((s) => s.bg(t.hover).text_color(t.foreground))
    .tooltip(busy ? "Syncing…" : "Sync: pull (fast-forward only), then push")
    .on_click((_e, cx) => { cx.stop_propagation(); if (!busy) this.sync(root, cx); })
    .child(busy ? Icon("refresh", 12).spin(SPIN_MS) : Icon("refresh", 12))
    .when(Boolean(label), (e) => e.child(label));
};

for (const name of ["renderMore", "setView", "setDiffLayout"]) SourceControl.prototype[name] = sidebarMethods[name];

export default SourceControl;
