// Files and folders dropped on the tree are copied into the folder under the pointer,
// on the tree's machine: over ssh with rsync for another machine (Herdr's own drop on a
// terminal stops at 8 MB a file). send.sh runs rsync in the background and logs its progress.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, exec, hc, home, notify, readTextFile } from "herdr";
import { TEXT, Icon } from "../views/ui.js";

// What send.sh's log says so far: percent of all bytes, speed, rsync's pid and exit code.
export function sendProgress(log) {
  const total = Number(/^TOTAL (\d+)/m.exec(log)?.[1] ?? 0);
  const pid = /^PID (\d+)/m.exec(log)?.[1] ?? null;
  const exit = /^EXIT (\d+)/m.exec(log)?.[1];
  let done = 0, current = 0, speed = "";
  for (const line of log.split("\n")) {
    const segs = line.split("\r").map((s) => /^\s*([\d,.]+)B?\s+\d+%\s+([\d.,]+)(\w+\/s)/.exec(s)).filter(Boolean);
    if (!segs.length) continue;
    const last = segs[segs.length - 1];
    // Newer rsyncs write 3,000,000 (some with a B), macOS's 3000000.
    const bytes = Number(last[1].replace(/\D/g, ""));
    speed = `${last[2]} ${last[3]}`;
    // A finished file's line ends in "(xfer#N, to-check=...)", or "(xfr#N, to-chk=...)" on newer rsyncs.
    if (/xfe?r#/.test(line)) { done += bytes; current = 0; }
    else current = bytes;
  }
  const pct = total ? Math.min(100, Math.floor(((done + current) / total) * 100)) : 0;
  return { pct, speed, pid, exit: exit == null ? null : Number(exit) };
}

// A path for the remote shell rsync goes through.
export const shellQuote = (s) => `'${s.replace(/'/g, `'\\''`)}'`;

// ssh's user@host for a machine name, from hc's machine list.
export async function machineTarget(hc, machine) {
  const r = await hc(["machine", "ls", "--json"]);
  const m = JSON.parse(r.stdout || "{}").machines?.find((x) => x.name === machine);
  if (!m?.target) throw new Error(`no ssh target for ${machine}`);
  return m.target;
}

const shortName = (path) => path?.split("/").pop() || path;

export const sendMethods = {
  // The folder a drag over this row would land in: the row if a folder, else its parent ("" is the root).
  dropFolder(relative, dir) {
    return dir ? relative : relative.includes("/") ? relative.slice(0, relative.lastIndexOf("/")) : "";
  },

  // A drag from outside the app reaches the tree as moves with the button held.
  // A row's move runs before the list's, so the list only claims a move no row took.
  dragOver(folder, e, cx) {
    if (folder === null && this.rowTookMove) { this.rowTookMove = false; return; }
    if (folder !== null) this.rowTookMove = true;
    const next = e.pressed_button === "left" ? (folder ?? "") : null;
    if (next !== this.dropTo) { this.dropTo = next; cx.notify(); }
  },

  dragGone(cx) {
    if (this.dropTo == null) return;
    this.dropTo = null;
    cx.notify();
  },

  dropped(folder, e, cx) {
    // Both the row and the list get the drop; the row's comes first.
    if (folder === null && this.dropTaken) { this.dropTaken = false; return; }
    if (folder !== null) this.dropTaken = true;
    this.dropTo = null;
    this.startSend(folder ?? "", e.paths ?? [], cx);
    cx.notify();
  },

  startSend(folder, paths, cx) {
    // A row dragged from this tree onto itself is not a send.
    if (!paths.length || !this.root || paths.every((p) => p.startsWith(`${this.root}/`))) return;
    const names = paths.map((p) => p.replace(/\/+$/, "").split("/").pop());
    if (this.send) {
      notify({ title: "Still sending", body: `Try ${names[0]} again when it's done.`, level: "warning" });
      return;
    }
    const dir = folder ? `${this.root}/${folder}` : this.root;
    const on = this.on ?? null;
    const log = `${home()}/.cache/herdr-send/${Date.now()}.log`;
    const s = (this.send = { log, on, dir, folder, names, pct: 0, speed: "", pid: null, started: false });
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const dest = on ? `${await machineTarget(hc, on)}:${shellQuote(dir + "/")}` : `${dir}/`;
        const r = await exec("/bin/sh", [`${appHome()}/mods/better-files/files/send.sh`, log, dest, ...paths]);
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim() || `send.sh exited ${r.code}`);
        s.started = true;
        if (!this.sendTimer) {
          this.sendTimer = true;
          cx.timer.every(500, (cx) => this.pollSend(cx));
        }
      } catch (e) {
        this.send = null;
        notify({ title: `Couldn't send ${names[0]}`, body: String(e?.message ?? e), level: "error" });
      }
      cx.notify();
    });
  },

  cancelSend() {
    const s = this.send;
    if (!s) return;
    s.cancelled = true;
    if (s.pid) exec("kill", [s.pid]);
  },

  // Reads the log; once done, the paths are copied, the tree reloads and a toast says where they went.
  pollSend(cx) {
    const s = this.send;
    if (!s?.started || this.polling) return;
    this.polling = true;
    cx.spawn(async (cx) => {
      try {
        Object.assign(s, sendProgress((await readTextFile(s.log)) ?? ""));
        if (s.exit == null) return;
        this.send = null;
        const where = s.on ? `${s.on}:${s.dir}` : s.dir;
        const paths = s.names.map((n) => `${s.dir}/${n}`);
        if (s.exit === 0) {
          cx.write_to_clipboard(paths.join(" "));
          notify({ title: `Sent ${s.names.length > 1 ? `${s.names.length} items` : s.names[0]}`, body: `to ${where} · path copied`, level: "success" });
          this.refresh(cx);
        } else if (s.cancelled) {
          notify({ title: `Stopped sending ${s.names[0]}`, body: "Part of it may be there already.", level: "info" });
        } else {
          const err = ((await readTextFile(`${s.log}.err`)) ?? "").trim().split("\n").pop();
          notify({ title: `Couldn't send ${s.names[0]}`, body: err || `rsync exited ${s.exit}`, level: "error" });
        }
        exec("rm", ["-f", s.log, `${s.log}.err`]);
      } finally {
        this.polling = false;
        cx.notify();
      }
    });
  },

  // Over the whole list while files are dragged in: where they would land. It has no
  // handlers, so the rows under it still see the drag and light the target folder.
  dropOverlay(t) {
    const to = this.dropTo ? `${this.dropTo}/` : shortName(this.root);
    return div().absolute().inset_0().m(4).rounded(10).border_2().border_dashed().border_color(t.accent)
      .bg(`${t.accent}14`).flex().items_center().justify_center()
      .child(v_flex().max_w_full().px(18).py(14).gap(6).items_center().rounded(10).bg(t.popover).border_1().border_color(t.border)
        .child(Icon("upload", 26).text_color(t.accent))
        .child(div().text_size(14).font_semibold().text_color(t.foreground).child("Drop to upload"))
        .child(div().max_w_full().truncate().text_size(TEXT.caption).text_color(t.muted)
          .child(`into ${to}${this.on ? ` on ${this.on}` : ""}`)));
  },

  // Above the tree while a send runs: what, a bar, percent and speed, and cancel.
  sendStrip(t) {
    const s = this.send;
    if (!s) return null;
    const what = s.names.length > 1 ? `${s.names[0]} +${s.names.length - 1}` : s.names[0];
    return h_flex().id("files-send").mx(6).mb(4).h(24).px(8).gap(8).items_center().rounded(6).bg(t.raised)
      .text_size(TEXT.caption)
      .tooltip(`Copying ${s.names.join(", ")} into ${s.on ? `${s.on}:` : ""}${s.dir}`)
      .child(div().flex_none().max_w(120).truncate().text_color(t.muted).child(`↑ ${what}`))
      .child(div().flex_1().min_w(30).h(4).rounded(2).bg(`${t.accent}33`)
        .child(div().h_full().rounded(2).bg(t.accent).w(`${s.pct}%`)))
      .child(div().flex_none().text_color(t.dim).child(s.pid ? `${s.pct}%${s.speed ? ` · ${s.speed}` : ""}` : "starting…"))
      .child(div().id("files-send-cancel").flex_none().p(2).rounded(4).text_color(t.dim).cursor_pointer()
        .hover((st) => st.bg(t.hover).text_color(t.foreground)).tooltip("Cancel")
        .on_click((_e, cx) => { cx.stop_propagation(); this.cancelSend(); })
        .child(Icon("close", 11)));
  },
};
