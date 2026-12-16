// Switch a repo's branch. In a folder of repos (like sapa), pick the repo first,
// starting on the one picked in Source Control; in a repo, go straight to its branches.
// Type to filter, ↑/↓ and Enter to pick, Esc (or Backspace on an empty filter) to go back.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import { spaces, panes, exec, theme, props, closeOverlay, notify, shared } from "herdr";

const git = (args, cwd, on) => exec("git", args, { cwd, on });

// The focused terminal's folder in the shown tab, as the PR panel finds it.
function here() {
  const sp = spaces().find((s) => s.active);
  if (!sp) return null;
  const tab = sp.tabs?.find((t) => t.active)?.id;
  const ps = panes().filter((p) => p.tab === tab && p.cwd);
  const p = ps.find((p) => p.focused) ?? ps[0];
  return { space: sp.id, folder: (p?.cwd ?? sp.folder ?? "").replace(/\/+$/, ""), on: sp.machine ?? null };
}

export default class BranchSwitch extends View {
  init(_props, cx) {
    this.ctx = here();
    this.repos = null; // [{name, root, branch}] in a folder of repos
    this.repo = null; // the repo whose branches show
    this.branches = null;
    this.error = null;
    this.busy = false;
    this.at = 0;
    this.scroll = ScrollHandle.new();
    this.input = InputState.new({ placeholder: "Filter…" });
    this.filter = "";
    this.input.on("change", (_e, cx) => {
      if (this.input.value() === this.filter) return; // our own clear, not typing
      this.filter = this.input.value();
      this.at = 0;
      cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.pick(this.rows()[this.at], cx));
    this.input.focus();
    cx.timer.after(600, () => this.input.focus());
    cx.spawn(async (cx) => {
      await this.load(cx);
      cx.notify();
    });
  }

  close() {
    closeOverlay(props().overlay);
  }

  async load(cx) {
    const { folder, on } = this.ctx ?? {};
    if (!folder) return (this.error = "No terminal folder here.");
    const top = await git(["rev-parse", "--show-toplevel"], folder, on);
    if (top.code === 0) return this.openRepo({ name: top.stdout.trim().split("/").pop(), root: top.stdout.trim() }, cx);
    const r = await exec(
      "sh",
      ["-c", 'for d in */; do [ -e "$d.git" ] && printf "%s\\t%s\\n" "${d%/}" "$(git -C "$d" branch --show-current)"; done'],
      { cwd: folder, on },
    );
    this.repos = r.stdout.split("\n").filter(Boolean).map((l) => {
      const [name, branch] = l.split("\t");
      return { name, root: `${folder}/${name}`, branch };
    });
    if (!this.repos.length) return (this.error = "Not a git repo, and no repos inside this folder.");
    // Start on Source Control's repo, so Enter Enter switches that one.
    const pick = (shared("source-control.repo") ?? {})[this.ctx.space]?.root;
    this.at = Math.max(0, this.repos.findIndex((r) => r.root === pick));
    this.scroll.scroll_to_item(this.at);
  }

  async openRepo(repo, cx) {
    this.repo = repo;
    this.branches = null;
    this.error = null;
    this.filter = "";
    this.input.set_value("");
    this.at = 0;
    cx.notify();
    const r = await git(
      ["for-each-ref", "--sort=-committerdate", "--format=%(refname)\t%(HEAD)", "refs/heads", "refs/remotes"],
      repo.root,
      this.ctx.on,
    );
    if (r.code !== 0) return (this.error = r.stderr.trim());
    const rows = r.stdout.split("\n").filter(Boolean).map((l) => l.split("\t"));
    const local = rows.filter(([ref]) => ref.startsWith("refs/heads/")).map(([ref, head]) => ({ name: ref.slice(11), current: head === "*" }));
    const have = new Set(local.map((b) => b.name));
    // Remote branches without a local copy; picking one makes a tracking branch.
    const remote = rows
      .map(([ref]) => ref.slice(13))
      .filter((n, i) => rows[i][0].startsWith("refs/remotes/") && !n.endsWith("/HEAD") && !have.has(n.slice(n.indexOf("/") + 1)))
      .map((n) => ({ name: n, remote: true }));
    this.branches = [...local.sort((a, b) => b.current - a.current), ...remote];
    this.at = 0;
    this.scroll.scroll_to_item(0);
  }

  rows() {
    const f = this.input.value().toLowerCase();
    const all = this.repo ? (this.branches ?? []) : (this.repos ?? []);
    return f ? all.filter((r) => r.name.toLowerCase().includes(f)) : all;
  }

  back(cx) {
    if (!this.repo || !this.repos) return this.close();
    const i = this.repos.indexOf(this.repo);
    this.repo = null;
    this.branches = null;
    this.error = null;
    this.filter = "";
    this.input.set_value("");
    this.at = Math.max(0, i);
    this.scroll.scroll_to_item(this.at);
    cx.notify();
  }

  pick(row, cx) {
    if (!row || this.busy) return;
    if (!this.repo) {
      cx.spawn(async (cx) => {
        await this.openRepo(row, cx);
        cx.notify();
      });
      return;
    }
    if (row.current) return this.close();
    const args = row.remote ? ["switch", "--track", row.name] : ["switch", row.name];
    this.busy = true;
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await git(args, this.repo.root, this.ctx.on);
      this.busy = false;
      if (r.code !== 0) {
        // Uncommitted changes in the way, and the like: git says why, nothing is stashed.
        this.error = (r.stderr || r.stdout).trim();
        return cx.notify();
      }
      this.close();
      const name = row.remote ? row.name.slice(row.name.indexOf("/") + 1) : row.name;
      notify({ title: `${this.repo.name} → ${name}`, level: "info", timeout: 3000 });
    });
  }

  row(r, i, t) {
    const on = i === this.at;
    const detail = this.repo ? (r.current ? "current" : r.remote ? "remote" : "") : r.branch;
    return h_flex()
      .id(`bs-${i}`)
      .h(32)
      .flex_none()
      .mx(4)
      .px(10)
      .gap(10)
      .rounded(7)
      .items_center()
      .cursor_pointer()
      .when(on, (el) => el.bg(t.hover))
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.pick(r, cx))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_color(r.remote ? t.muted : t.foreground)
          .when(Boolean(r.current), (el) => el.font_semibold())
          .child(r.name),
      )
      .child(div().flex_none().max_w(220).truncate().text_size(11).text_color(r.current ? t.accent : t.dim).child(detail ?? ""));
  }

  render() {
    const t = theme();
    const rows = this.rows();
    this.at = Math.max(0, Math.min(this.at, rows.length - 1));
    const loading = this.repo ? !this.branches : !this.repos;
    const title = this.repo ? this.repo.name : "Switch branch: pick a repo";
    return v_flex()
      .id("branch-switch")
      .w_full()
      .p(18)
      .gap(10)
      .bg(t.popover)
      .text_size(13)
      .on_key_down((e, cx) => {
        const k = e.key;
        if (k === "escape") this.back(cx);
        else if (k === "backspace" && !this.input.value() && this.repo && this.repos) this.back(cx);
        else if (k === "down" && rows.length) this.at = (this.at + 1) % rows.length;
        else if (k === "up" && rows.length) this.at = (this.at + rows.length - 1) % rows.length;
        else return;
        this.scroll.scroll_to_item(this.at);
        cx.stop_propagation();
        cx.notify();
      })
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .when(Boolean(this.repo && this.repos), (el) =>
            el.child(
              div()
                .id("bs-back")
                .px(6)
                .py(2)
                .rounded(5)
                .text_size(11)
                .text_color(t.dim)
                .cursor_pointer()
                .hover((s) => s.bg(t.hover).text_color(t.foreground))
                .on_click((_e, cx) => this.back(cx))
                .child("← repos"),
            ),
          )
          .child(svg("mods/workspace-chrome/branch.svg").size(15).text_color(t.dim))
          .child(div().flex_1().truncate().text_size(15).font_semibold().text_color(t.foreground).child(title))
          .when(this.busy, (el) => el.child(div().text_size(11).text_color(t.dim).child("Switching…"))),
      )
      .child(
        h_flex()
          .h(36)
          .flex_none()
          .px(10)
          .items_center()
          .rounded(9)
          .border_1()
          .border_color(t.accent)
          .bg(t.background)
          .child(Input.new(this.input).flex_1().h_full().text_size(12.8).text_color(t.foreground)),
      )
      .when(Boolean(this.error), (el) =>
        el.child(div().px(4).text_size(12).whitespace_normal().text_color(t.blocked).child(this.error)),
      )
      .child(
        v_flex()
          .id("bs-list")
          .h(320)
          .flex_none()
          .overflow_y_scrollbar()
          .track_scroll(this.scroll)
          .when(loading && !this.error, (el) => el.child(div().p(10).text_color(t.dim).child("Loading…")))
          .when(!loading && !rows.length, (el) => el.child(div().p(10).text_color(t.dim).child("Nothing matches.")))
          .children(rows.map((r, i) => this.row(r, i, t))),
      );
  }
}
