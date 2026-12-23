// Agent Usage for herdr-app: the herdr-agent-usage plugin's limits pane as a
// section in the left sidebar (docs/design/herdr-app/SPEC.md).
//
// Data comes from the usagebar binary: `collect --format v1` for the panel
// (docs/collect-json-v1.md). Toasts are polled by the always-shown tabs mod.
// Collect runs every 15 s while the panel shows and every 60 s while hidden.
// `watchFiles` are exact Claude cache files: the parent folder is watched and
// a change counts only when that file's content changes. `watchDirs` are Codex
// sessions trees. Paths come from local.json next to this file (written by
// scripts/herdr-app-install.sh), else the defaults below.
// The pure data-to-display logic lives in ./model.js (tested with `node --test`).
// Claude Code on AWS Bedrock has no limit and no usagebar reading: ./bedrock_usage.py
// counts its tokens from the saved conversations for the "Claude on AWS" card.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, machines, home, appHome, readTextFile, watchFolder, agents, panes, layout, theme, settings, run, props } from "herdr";
import {
  FAMILIES, ago, mergeReports, joinAccounts, steadyReport, accountKey, bandColors, fillWidth, openPanes, groupAccounts, groupName, accountTitle, hint, percentWord,
  shareLine, noDataText, metaText, calloutParts, lowCacheText, emptyStateTitle,
  footerText, errorText, earliestRunOut,
  usagebarCommand, showAws, awsRows, awsAbout, costText,
} from "./model.js";

const VISIBLE_MS = 60000; // ponytail: was 15 s; a collect costs ~1.3 s CPU. "r" or the refresh button reads now.
const HIDDEN_EVERY = 5; // ticks: 5 min while hidden
const WATCH_DEBOUNCE_MS = 30000; // was 3 s: busy agents write their session files constantly

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

function shown() {
  const root = layout(), sidebar = find(root, "sidebar"), block = find(root, "usage");
  return Boolean(sidebar && !sidebar.hidden && block && !block.hidden);
}

function parentDir(file) {
  const i = Math.max(String(file).lastIndexOf("/"), String(file).lastIndexOf("\\"));
  return i <= 0 ? String(file) : String(file).slice(0, i);
}
// The monospace face of the user's terminal, for tags and code.
// ~34 characters fit on a line of an account's 11.5px note in the 268px sidebar.
const lines = (text) => Math.max(1, Math.ceil(String(text ?? "").length / 34));
const MAX_PX = 440;
const AWS_KEY = "claude-aws|bedrock"; // its fold, kept with the accounts' folds
const monoFont = () => settings().font_family ?? "JetBrains Mono";

export default class AgentUsage extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.report = null; this.error = null; this.busy = false; this.updatedAt = null;
    this.bedrock = null; this.bedrockError = null;
    this.all = localStorage.getItem("filter") === "all";
    // props.providers (e.g. ["claude"]): show only these families, always, with no Open panes/All toggle.
    this.readOnly();
    this.watching = new Set(); this.watchedFiles = new Map(); this.fingerprints = new Map();
    this.lastWatchRefresh = 0; this.watchTrailing = false; this.watchDeadline = 0;
    this.generation = 0; this.rerun = false; this.tick = 0;
    // Each account's windows as last shown, so a stale reading can't pull them back (model.js steadyReport).
    // Kept across restarts, or the first reading after one could be a stale one.
    try {
      this.steady = new Map(JSON.parse(localStorage.getItem("steady") ?? "[]"));
    } catch {
      this.steady = new Map();
    }
    // Accounts folded to one line, kept across restarts.
    try {
      this.folded = new Set(JSON.parse(localStorage.getItem("folded") ?? "[]"));
    } catch {
      this.folded = new Set();
    }
    // Each machine's last good report: one failed run over ssh keeps it rather than dropping its rows.
    this.lastRemote = new Map();
    this.paths = { binary: `${home()}/.local/bin/usagebar`, configDir: `${appHome()}/mods/agent-usage/usagebar` };
    cx.spawn(async (cx) => {
      try {
        const local = JSON.parse((await readTextFile(`${appHome()}/mods/agent-usage/local.json`)) ?? "{}");
        // The pack's own usagebar config, whatever local.json says, so the meters show "used" everywhere.
        this.paths = { ...this.paths, ...local, configDir: `${appHome()}/mods/agent-usage/usagebar` };
      } catch { /* defaults */ }
      this.refresh(cx);
    });
    cx.timer.every(VISIBLE_MS, (cx) => {
      this.tick += 1;
      if (shown() || this.tick % HIDDEN_EVERY === 0) this.refresh(cx);
    });
    // No one-shot timer in the host. This tick launches a trailing watch refresh
    // once its debounce deadline has passed, without bypassing the hidden cadence.
    cx.timer.every(WATCH_DEBOUNCE_MS, (cx) => this.pumpWatch(cx));
  }

  usagebar(args) {
    const { command, args: argv } = usagebarCommand(this.paths, args);
    return exec(command, argv);
  }

  // This machine's Bedrock use. A failed run keeps the last numbers and says why in the error line.
  async bedrockUsage() {
    try {
      const r = await exec("/usr/bin/python3", ["-I", `${appHome()}/mods/agent-usage/bedrock_usage.py`], { timeout: 60000 });
      if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim() || `exited ${r.code}`);
      this.bedrock = JSON.parse(r.stdout); this.bedrockError = null;
    } catch (e) { this.bedrockError = `Claude on AWS: ${e?.message ?? e}`; }
  }

  // usagebar on every other connected machine that has it in ~/.local/bin; a machine
  // without it, or one that fails, just adds nothing.
  async remoteReports(wantAll) {
    const names = machines().filter((m) => m.name && m.layout === "ready").map((m) => m.name);
    const runs = names.map(async (machine) => {
      try {
        const mine = agents().filter((a) => a.address?.startsWith(`${machine}/`));
        const args = ["collect", "--format", "v1", ...(wantAll ? ["--all"] : []), "--panes", JSON.stringify(openPanes(mine, panes()))];
        const r = await exec("/bin/sh", ["-c", 'b="$HOME/.local/bin/usagebar"; [ -x "$b" ] || exit 0; exec "$b" "$@"', "sh", ...args], { on: machine, timeout: 20000 });
        const report = r.code === 0 && r.stdout.trim() ? JSON.parse(r.stdout) : null;
        if (report?.version !== 1) return this.lastRemote.get(machine) ?? null;
        this.lastRemote.set(machine, { machine, report });
        return { machine, report };
      } catch { return this.lastRemote.get(machine) ?? null; }
    });
    return (await Promise.all(runs)).filter(Boolean);
  }

  // A filter change invalidates a collect. A slow same-selection refresh still
  // publishes, then the single queued rerun runs from finally.
  refresh(cx) {
    const token = this.generation;
    if (this.busy) { this.rerun = true; return; }
    this.busy = true; this.rerun = false;
    const wantAll = this.all;
    const panesArg = JSON.stringify(openPanes(agents(), panes()));
    cx.spawn(async (cx) => {
      let stale = () => token !== this.generation || wantAll !== this.all;
      const bedrock = this.bedrockUsage();
      try {
        const r = await this.usagebar(["collect", "--format", "v1", ...(wantAll ? ["--all"] : []), "--panes", panesArg]);
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim() || `usagebar exited ${r.code}`);
        const report = JSON.parse(r.stdout);
        if (report.version !== 1) throw new Error(`unsupported usagebar report version ${report.version}`);
        const remotes = await this.remoteReports(wantAll);
        if (stale()) return;
        this.report = steadyReport(joinAccounts(mergeReports(report, remotes), Date.now()), this.steady, Date.now()); this.error = null; this.updatedAt = Date.now();
        localStorage.setItem("steady", JSON.stringify([...this.steady]));
        this.watch(report, cx);
      } catch (e) {
        if (stale()) return;
        this.error = errorText(e?.message ?? e, this.paths.binary, home());
      } finally {
        await bedrock;
        this.busy = false;
        if (this.rerun) this.refresh(cx);
        else this.pumpWatch(cx);
        cx.notify();
      }
    });
    cx.notify();
  }

  // Hidden watches wait for the 60 s timer. Visible ones refresh, coalescing
  // while a collect is in flight or inside the debounce window without dropping the last one.
  requestWatchRefresh(cx) {
    if (!shown()) return;
    const now = Date.now();
    // A busy collect holds a watch event to the debounce deadline, so an early finish cannot rerun it.
    if (this.busy || now - this.lastWatchRefresh < WATCH_DEBOUNCE_MS) {
      this.watchTrailing = true;
      this.watchDeadline = this.lastWatchRefresh + WATCH_DEBOUNCE_MS;
      return;
    }
    this.lastWatchRefresh = now;
    this.watchTrailing = false;
    this.refresh(cx);
  }

  pumpWatch(cx) {
    if (!this.watchTrailing || this.busy || !shown() || Date.now() < this.watchDeadline) return;
    this.watchTrailing = false;
    this.lastWatchRefresh = Date.now();
    this.refresh(cx);
  }

  // Parent folders of exact cache files, plus Codex sessions trees.
  // A folder that can't be watched just leaves the timer in charge.
  watch(report, cx) {
    const files = Array.isArray(report?.watchFiles) ? report.watchFiles : [];
    const dirs = Array.isArray(report?.watchDirs) ? report.watchDirs : [];
    const parents = new Set();
    for (const file of files) {
      if (!file) continue;
      const parent = parentDir(file);
      parents.add(parent);
      const group = this.watchedFiles.get(parent) ?? new Set();
      group.add(file);
      this.watchedFiles.set(parent, group);
      this.armFiles(parent, cx);
    }
    for (const dir of dirs) {
      if (dir && !parents.has(dir)) this.armDir(dir, cx);
    }
  }

  armFiles(parent, cx) {
    if (this.watching.has(parent)) return;
    this.watching.add(parent);
    cx.spawn(async (cx) => {
      try {
        await this.seedFingerprints(parent);
        if (await this.fingerprintsChanged(parent)) this.requestWatchRefresh(cx);
        for (;;) {
          await watchFolder(parent);
          if (await this.fingerprintsChanged(parent)) this.requestWatchRefresh(cx);
        }
      } catch { this.watching.delete(parent); }
    });
  }

  armDir(dir, cx) {
    const key = `dir:${dir}`;
    if (this.watching.has(key)) return;
    this.watching.add(key);
    cx.spawn(async (cx) => {
      try {
        for (;;) {
          await watchFolder(dir);
          this.requestWatchRefresh(cx);
        }
      } catch { this.watching.delete(key); }
    });
  }

  async seedFingerprints(parent) {
    for (const file of this.watchedFiles.get(parent) ?? []) this.fingerprints.set(file, await readTextFile(file));
  }

  async fingerprintsChanged(parent) {
    let changed = false;
    for (const file of this.watchedFiles.get(parent) ?? []) {
      const next = await readTextFile(file);
      if (next !== this.fingerprints.get(file)) { this.fingerprints.set(file, next); changed = true; }
    }
    return changed;
  }

  setFilter(all, cx) {
    if (this.all === all) return;
    this.all = all; this.generation += 1; localStorage.setItem("filter", all ? "all" : "open");
    this.report = null; this.error = null;
    cx.notify();
    this.refresh(cx);
  }

  // No fit-to-content size in layouts, so size the sidebar block from what render draws.
  // ponytail: px estimates per row; wrapped notes/callouts are guessed at one line, re-tune if they clip.
  fitHeight(groups, count) {
    let h = 30 + 1 + (this.errorLine() ? 27 : 0); // header, top border, error line
    if (count === 0) return h + 110;
    if (this.awsShown()) h += 6 + 30 + (this.folded.has(AWS_KEY) ? 6 : 8 + 44) + (groups.length ? 1 : 0);
    groups.forEach((g, i) => {
      h += 6 + 30 + (this.isFolded(g.members[0]) ? 6 : 8) + (i > 0 ? 1 : 0);
      for (const p of g.members) {
        const folded = this.isFolded(p);
        if (!folded) h += 22 * p.windows.length;
        if (!folded && shareLine(p, this.paths.showPaneShare)) h += 20;
        if (p.status === "needs-login" && p.note) h += 42;
      }
    });
    if ((this.report?.lowCachePanes ?? []).length > 0) h += 32;
    return Math.min(MAX_PX, Math.ceil(h)); // past the cap the list scrolls
  }

  // Read on every draw: a layout edit changes props without starting the mod again.
  readOnly() {
    const only = Array.isArray(props()?.providers) ? props().providers : null;
    if (only && !this.all) { this.all = true; this.generation += 1; }
    this.only = only;
  }

  render(cx) {
    this.readOnly();
    const t = theme(), now = Date.now();
    // Only accounts with a usage window; no-data, login and error rows stay hidden.
    const groups = groupAccounts(this.report)
      .filter((g) => !this.only || this.only.includes(g.family))
      .map((g) => ({ ...g, members: g.members.filter((p) => p.windows?.length) }))
      .filter((g) => g.members.length);
    const aws = this.awsShown();
    const count = groups.reduce((n, g) => n + g.members.length, 0) + (aws ? 1 : 0);
    const px = this.fitHeight(groups, count);
    if (px !== this.fitted && (this.report || this.error)) { this.fitted = px; run("layout.resize", { id: "usage", px }); }
    return v_flex().id("agent-usage").size_full().min_h(0).overflow_hidden().border_t(1).border_color(t.border)
      .text_color(t.foreground).text_size(13).track_focus(this.handle)
      .on_mouse_down("left", () => this.handle.focus())
      .on_key_down((e, cx) => { if (e.key === "r") { this.refresh(cx); cx.stop_propagation(); } })
      .child(this.header(t, count, cx))
      .when(Boolean(this.errorLine()), (el) => el.child(div().px(14).py(6).text_size(11.5).text_color(t.ansi1).border_b(1).border_color(t.border).child(this.errorLine())))
      .child(count === 0 ? this.empty(t) : v_flex().id("agent-usage-list").flex_1().min_h(0).overflow_y_scrollbar()
        .children(groups.map((g, i) => this.group(g, i, t, now)))
        .when(aws, (el) => el.child(this.awsCard(groups.length, t, now)))
        .when((this.report?.lowCachePanes ?? []).length > 0, (el) => el.child(div().px(14).py(8).text_size(11.5).text_color(t.ansi1)
          .child(lowCacheText(this.report)))))
  }

  header(t, count, cx) {
    const seg = (id, label, on, action) => div().id(id).h(20).px(6).flex().items_center().rounded(4).text_size(11.5)
      .bg(on ? t.raised : t.background).border_1().border_color(on ? t.border : t.background).text_color(on ? t.foreground : t.muted)
      .cursor_pointer().on_click(action).child(label);
    // Sized like the pane and side panel headers: 30 px, 12 px text, 20 px buttons.
    return h_flex().h(30).flex_none().px(10).gap(8).text_size(12).items_center().border_b(1).border_color(t.border)
      .child(div().font_medium().text_color(t.foreground).child("Agent Usage"))
      .child(div().flex_1())
      .when(!this.only, (el) => el.child(h_flex().p(2).gap(2).rounded(6).bg(t.chrome)
        .child(seg("filter-open", "Open panes", !this.all, (_e, cx) => this.setFilter(false, cx)))
        .child(seg("filter-all", "All", this.all, (_e, cx) => this.setFilter(true, cx)))))
      // Refresh as an icon; when it last read and how often shows on hover.
      .child(div().id("refresh").size(20).flex_none().flex().items_center().justify_center().rounded(4).text_color(t.dim)
        .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(`${footerText(this.updatedAt, this.busy, VISIBLE_MS)} · r`)
        .on_click((_e, cx) => { cx.stop_propagation(); this.refresh(cx); })
        .child(this.busy ? svg("mods/agent-usage/refresh.svg").size(14).spin(900) : svg("mods/agent-usage/refresh.svg").size(14)));
  }

  icon(family, t, size = 16) {
    const f = FAMILIES[family];
    if (!f) return div().size(size).flex_none();
    return f.tint ? svg(f.icon).size(size).flex_none().text_color(t.foreground) : image(f.icon).size(size).flex_none();
  }

  // One card per account: icon, name, the account (email or home), and "stale" when the
  // numbers are old. Plan, source and freshness are in the heading's tooltip.
  isFolded(p) {
    return this.folded.has(accountKey(p));
  }

  toggleFold(p, cx) {
    const key = accountKey(p);
    if (!this.folded.delete(key)) this.folded.add(key);
    localStorage.setItem("folded", JSON.stringify([...this.folded]));
    cx.notify();
  }

  // A folded account's limits in short, "5h 9%  7d 98%", each in its colour; its resets are on hover.
  compactLimits(p, t) {
    const bands = bandColors(t);
    return h_flex().id(`compact-${accountKey(p)}`).flex_none().gap(8).items_center().text_size(11.5)
      .when(p.status === "stale", (el) => el.opacity(0.5))
      .tooltip(p.windows.map((w) => `${w.tag} ${w.displayPercent}%${w.resetIn ? ` · resets ${w.resetIn}` : ""}`).join("\n"))
      .children(p.windows.map((w) => h_flex().gap(4)
        .child(div().text_color(t.dim).child(w.tag))
        .child(div().text_color(bands[w.band] ?? t.muted).child(`${w.displayPercent}%`))));
  }

  // The arrow that ends an account's row; the whole row folds it.
  foldArrow(p, t) {
    return svg(`mods/agent-usage/chevron-${this.isFolded(p) ? "right" : "down"}.svg`).size(12).flex_none().text_color(t.dim);
  }

  group(g, index, t, now) {
    const first = g.members[0];
    const stale = first.status === "stale";
    const early = earliestRunOut(g.members);
    const folded = this.isFolded(first);
    const about = g.members.map((p) => [accountTitle(p), p.planType, metaText(p, now, home()), p.currentLoginEmail && `login ${p.currentLoginEmail}`]
      .filter(Boolean).join(" · ")).join("\n");
    const age = first.fetchedAtMs ? ago(first.fetchedAtMs, now) : null;
    // Amber: a long limit used faster than it resets. Grey: old numbers, and how old.
    const note = early
      ? { icon: "triangle-alert", color: t.ansi3, text: `${early.tag} full in ${early.short}`,
          hover: `At the current pace the ${early.tag} limit is full in ${early.short}, before it resets in ${early.resetIn}` }
      : stale
        ? { icon: "clock-fading", color: t.muted, text: age ? `from ${age}` : "old numbers",
            hover: `Old numbers${age ? `, last read ${age}` : ""}. Use ${groupName(g)} once to update them.` }
        : null;
    const heading = h_flex().id(`head-${index}`).h(30).gap(8).items_center().tooltip(about)
      .cursor_pointer().on_click((_e, cx) => this.toggleFold(first, cx))
      .child(this.icon(g.family, t))
      .child(div().flex_none().font_semibold().child(groupName(g)))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim)
        .child(hint(first, home())))
      .when(folded, (el) => el.child(this.compactLimits(first, t)))
      // The card's note: words, then an icon. Folded, only the icon. Its place never moves, and
      // every folded card keeps it so the percents line up.
      .when(folded || Boolean(note), (el) => el.child(h_flex().id(`note-${index}`).flex_none().gap(6).items_center().text_size(11.5)
        .when(Boolean(note), (el) => el.text_color(note.color).tooltip(note.hover).when(!folded, (el) => el.child(note.text)))
        .child(note ? svg(`mods/agent-usage/${note.icon}.svg`).size(14).flex_none().text_color(note.color) : div().size(14).flex_none())))
      .child(this.foldArrow(first, t));
    return v_flex().id(`group-${index}`).px(14).pt(6).pb(folded ? 6 : 8).when(index > 0, (el) => el.border_t(1).border_color(t.border))
      .child(heading)
      .children(g.members.map((p) => this.account(p, t, now)));
  }

  // One line per limit: tag, bar, percent, and when it resets.
  account(p, t, now) {
    const bands = bandColors(t);
    const stale = p.status === "stale";
    const used = percentWord(this.report) === "used";
    const rows = [];
    // A long limit used faster than it resets: its hover says when it runs out (the heading's badge says it too).
    const early = earliestRunOut([p]);
    const folded = this.isFolded(p);
    for (const w of folded ? [] : p.windows) {
      const band = bands[w.band] ?? t.muted;
      const full = (used ? w.displayPercent : 100 - w.displayPercent) >= 100;
      // The reset time always shows; the run-out estimate is on hover.
      const out = !full && w.runOut?.text ? w.runOut.text.replace(/^empty in\s*/i, "Runs out in ") : null;
      const warn = early?.tag === w.tag;
      rows.push(h_flex().id(`w-${w.tag}`).h(22).gap(8).items_center().when(stale, (el) => el.opacity(0.5))
        .when(Boolean(out), (el) => el.tooltip(`${out} at the current pace${warn ? `, before it resets in ${w.resetIn}` : ""}`))
        .child(div().w(24).flex_none().font_family(monoFont()).text_size(11.5).text_color(t.muted).child(w.tag))
        .child(div().flex_1().min_w(0).h(6).rounded(3).bg(band + "26")
          .child(div().h_full().rounded(3).bg(band).w(fillWidth(w))))
        .child(div().w(34).flex_none().text_right().text_size(12).text_color(band).child(full ? "full" : `${w.displayPercent}%`))
        .child(div().w(92).flex_none().text_right().text_size(11.5).text_color(t.dim)
          .child(w.resetIn ? `resets ${w.resetIn}` : "")));

    }
    // Hidden unless local.json sets "showPaneShare": true (the per-pane split is noisy).
    const share = folded ? null : shareLine(p, this.paths.showPaneShare);
    if (share) {
      rows.push(h_flex().gap(6).py(2).items_start().text_size(11.5)
        .child(div().flex_none().text_color(t.dim).child(share.tag))
        .child(div().flex_1().min_w(0).text_color(t.muted).child(share.text)));
    }
    if (p.status === "no-data" && !p.windows?.length) rows.push(div().py(3).text_size(12).text_color(t.dim).child(noDataText(p, home())));
    // The boxed callout is for something the user must fix (a login).
    else if (p.status === "needs-login" && p.note) rows.push(this.callout(p.note, t));
    return v_flex().pl(24).children(rows);
  }

  errorLine() {
    return [this.error, this.bedrockError].filter(Boolean).join(" · ");
  }

  // Shown with Claude: in All, or while a Claude pane is open; only once AWS was used this week.
  awsShown() {
    if (!showAws(this.bedrock) || (this.only && !this.only.includes("claude"))) return false;
    return this.all || agents().some((a) => (a.program?.key ?? a.app) === "claude");
  }

  // Claude Code on AWS Bedrock: no limit, so tokens and an estimated cost, today and over 7 days.
  awsCard(index, t, now) {
    const b = this.bedrock, folded = this.folded.has(AWS_KEY);
    const rows = awsRows(b);
    const toggle = (_e, cx) => {
      if (!this.folded.delete(AWS_KEY)) this.folded.add(AWS_KEY);
      localStorage.setItem("folded", JSON.stringify([...this.folded]));
      cx.notify();
    };
    const heading = h_flex().id("head-aws").h(30).gap(8).items_center().tooltip(awsAbout(b, now))
      .cursor_pointer().on_click(toggle)
      .child(this.icon("claude", t))
      .child(div().flex_none().font_semibold().child("Claude on AWS"))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child("Bedrock · no limit"))
      .when(folded, (el) => el.child(h_flex().flex_none().gap(4).text_size(11.5)
        .child(div().text_color(t.dim).child("7d")).child(div().text_color(t.muted).child(costText(b.week.cost))))
        .child(div().size(14).flex_none()))
      .child(svg(`mods/agent-usage/chevron-${folded ? "right" : "down"}.svg`).size(12).flex_none().text_color(t.dim));
    return v_flex().id("group-aws").px(14).pt(6).pb(folded ? 6 : 8).when(index > 0, (el) => el.border_t(1).border_color(t.border))
      .child(heading)
      .when(!folded, (el) => el.child(v_flex().pl(24).children(rows.map((r) => h_flex().id(`aws-${r.tag}`).h(22).gap(8).items_center().tooltip(r.hover)
        .child(div().w(24).flex_none().font_family(monoFont()).text_size(11.5).text_color(t.muted).child(r.tag))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(r.tokens))
        .child(div().w(92).flex_none().text_right().text_size(12).text_color(t.muted).child(r.cost))))));
  }

  // A note with the command to run drawn as code (`grok login`).
  callout(note, t) {
    const parts = calloutParts(note);
    return h_flex().my(4).px(10).py(7).gap(0).flex_wrap().items_center().rounded(7).bg("#ffffff08").border_1().border_color(t.border)
      .text_size(12).text_color(t.muted)
      // Words are separate items so a long note wraps around the code.
      .children(parts.flatMap((part, i) => (i % 2
        ? [div().mr(4).px(4).rounded(4).bg(t.raised).text_color(t.foreground).font_family(monoFont()).child(part)]
        : part.split(/\s+/).filter(Boolean).map((word) => div().mr(4).child(word)))));
  }

  empty(t) {
    const open = !this.all;
    const title = emptyStateTitle(this.report, this.error, this.all);
    return v_flex().flex_1().min_h(0).items_center().justify_center().gap(6).px(24)
      .child(div().font_semibold().text_size(14).child(title))
      .when(Boolean(this.report) && open, (el) => el.child(div().text_center().text_size(12.5).text_color(t.dim)
        .child("Limits show for providers with an open agent pane. Choose All to see every configured account.")));
  }
}
