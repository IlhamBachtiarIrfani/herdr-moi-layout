// The sidebar: the folder tree, and the box for a prompt to an agent.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { openOverlay, panes, shared, spaces, theme, window } from "herdr";
import { openFolderLabel } from "../files/shell.js";
import { holdsChange, markKey, TOTAL_ROWS } from "../files/model.js";
import { editorId, foundEditors, ownFileManager } from "../actions/outside.js";
import { agentName } from "../actions/agents.js";
import { TEXT, Button, PanelTitle, shortPath, Chevron, FileIcon, Icon, markColor, IconButton, Message, Panel, PanelHeader, StatusLetter, TextBox } from "./ui.js";

const INDENT = 14;
// Every row has a border, so the marker's doesn't move the text.
const CLEAR = "#00000000";

export const treeMethods = {
  // What a menu or an agent needs to know about a row, all of it plain data: it crosses to
  // the menu's own copy of this mod.
  targetOf(relative, dir) {
    const path = `${this.root}/${relative}`;
    const key = markKey(path);
    const change = this.marks[key];
    const top = this.top && markKey(this.top);
    return {
      path,
      root: this.root,
      on: this.on ?? null,
      top: this.top,
      dir,
      relative: top && key.startsWith(`${top}/`) ? key.slice(top.length + 1) : relative,
      changed: Boolean(change),
      staged: Boolean(change?.staged),
    };
  },

  showRowMenu(target, extra = {}) {
    openOverlay({
      mod: "better-files",
      kind: "popup",
      width: 260,
      height: 520,
      props: { mode: "menu", target, ...extra },
    });
  },

  fileOf(relative) {
    return { path: `${this.root}/${relative}`, root: this.root, on: this.on ?? null };
  },

  clickFile(relative, event, cx) {
    this.openFile(this.fileOf(relative), cx);
  },

  // Git ignores the path, or a folder above it inside the tree's folder.
  isIgnored(path) {
    if (!this.ignored?.size) return false;
    for (let p = markKey(path); p.length > this.root.length; p = p.slice(0, p.lastIndexOf("/")))
      if (this.ignored.has(p)) return true;
    return false;
  },

  // A live editor pane in the active space shows the file (a closed tab's entry is left behind).
  isOpen(path) {
    const live = new Set(panes().map((p) => p.pane)), tabs = spaces().find((s) => s.active)?.tabs ?? [];
    return Object.values(shared("file-editor.shown") ?? {}).some((e) =>
      e.path === path && (e.on ?? null) === (this.on ?? null) && live.has(e.pane) && tabs.some((t) => t.id === e.tab));
  },

  // match: the row's place among the filter's matches, which decides whether it shows open.
  row(relative, name, dir, depth, t, match = null) {
    const path = `${this.root}/${relative}`;
    const open = match ? match.open : this.folders.has(relative);
    const change = this.marks[markKey(path)];
    const ignored = this.isIgnored(path);
    const color = ignored ? t.dim : dir ? (holdsChange(this.marks, path) ? t.ansi3 : null) : markColor(change?.mark, t);
    const selected = !dir && this.isOpen(path);
    const marked = relative === this.cursor && this.showsCursor();
    const into = this.dropFolder(relative, dir);
    const target = dir && this.dropTo === relative;
    return h_flex()
      .id(`files-row-${relative}`)
      .h(26)
      .flex_none()
      .pl(8 + depth * INDENT)
      .pr(8)
      .gap(6)
      .min_w(0)
      .items_center()
      .rounded(7)
      .border_1()
      .border_color(marked ? t.accent : CLEAR)
      .text_size(TEXT.body)
      .cursor_pointer()
      .drag_paths([path], { on: this.on ?? null })
      .when(selected, (el) => el.bg(t.selected))
      .when(!selected, (el) => el.hover((s) => s.bg(t.hover)))
      // Dropped files land in this folder, or a file's own folder.
      .when(target, (el) => el.bg(`${t.accent}22`).border_color(t.accent))
      .on_mouse_move((e, cx) => this.dragOver(into, e, cx))
      .on_drop((e, cx) => this.dropped(into, e, cx))
      .on_click((event, cx) => {
        this.cursor = relative;
        if (!this.filterText()) this.treeFocus.focus();
        if (!dir) this.clickFile(relative, event, cx);
        else if (match) this.revealFolder(relative, cx);
        else if (event?.click_count !== 2) this.toggleFolder(relative, cx);
      })
      .on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        this.showRowMenu(this.targetOf(relative, dir));
      })
      .child(dir ? Chevron(open) : div().w(14).flex_none())
      .child(div().flex_none().when(ignored, (el) => el.opacity(0.45))
        .child(FileIcon({ icons: this.fileIcons, path, dir, open, color: t.muted, t })))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .when(Boolean(color), (el) => el.text_color(color))
          .when(Boolean(match && !match.hit && !color), (el) => el.text_color(t.dim))
          .child(name),
      )
      .when(Boolean(change), (el) => el.child(StatusLetter(change.mark)))
      .when(dir && holdsChange(this.marks, path), (el) =>
        el.child(div().size(6).flex_none().rounded(3).bg(t.ansi3)),
      );
  },

  // The rows on show, in order, as data: what the tree draws and what the keys move through.
  visibleRows() {
    if (this.filterText()) return this.matches().rows;
    const out = [];
    const walk = (prefix, depth) => {
      for (const entry of this.entries.get(prefix) ?? []) {
        if (out.length >= TOTAL_ROWS) return;
        if (!this.dotfiles && entry.name.startsWith(".")) continue;
        const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
        out.push({ relative, name: entry.name, dir: entry.dir, depth });
        if (entry.dir && this.folders.has(relative)) walk(relative, depth + 1);
      }
    };
    walk("", 0);
    return out;
  },

  // The whole folder on show, in an editor or Finder/Explorer/the file manager. This computer's apps only.
  folderMenu(t) {
    const FINDER = "finder";
    const editors = foundEditors();
    return this.chooser({
      id: "files-folder",
      accessibilityLabel: "Open this folder",
      width: 200,
      trigger: div()
        .id("files-folder-trigger")
        .size(20)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(4)
        .text_color(t.dim)
        .cursor_pointer()
        .accessibility_label("Open this folder")
        .tooltip("Open this folder")
        .hover((el) => el.bg(t.hover).text_color(t.foreground))
        .child(Icon("folder", 14)),
      choices: [
        ...editors.map((e) => ({ id: editorId(e), label: `Open in ${e.name}` })),
        { id: FINDER, label: openFolderLabel(window()?.platform, ownFileManager()) },
      ],
      onChoose: (id) => {
        if (id === FINDER) this.openFolder(this.root);
        else this.openInEditor(editors.find((e) => editorId(e) === id), this.root);
      },
    });
  },

  composerView() {
    const t = theme();
    const { target, address } = this.composer;
    const agent = this.agentAt(address);
    return v_flex()
      .id("files-composer")
      .flex_none()
      .p(10)
      .gap(8)
      .border_t(1)
      .border_color(t.border)
      .child(
        div()
          .truncate()
          .text_size(TEXT.small)
          .font_medium()
          .child(agent ? `Send to ${agentName(agent)}` : "That agent is no longer running."),
      )
      .child(div().truncate().text_size(TEXT.caption).text_color(t.dim).child(target.relative))
      .child(TextBox({ id: "files-prompt", state: this.editor, label: "What should it do?" }))
      .child(
        h_flex()
          .gap(8)
          .justify_end()
          .child(
            Button({
              id: "files-prompt-close",
              label: "Close",
              onClick: (cx) => this.closeComposer(cx),
            }),
          )
          .child(
            Button({
              id: "files-prompt-send",
              label: this.sending ? "Sending…" : "Send",
              primary: true,
              disabled: this.sending || !agent || !this.editor.value().trim(),
              onClick: (cx) => this.sendToAgent(cx),
            }),
          ),
      );
  },

  sidebarView() {
    const t = theme();
    const failure = this.error ?? this.treeError ?? shared("better-files.error");
    const root = Panel({ id: "better-files" }).child(
      PanelHeader()
        .child(PanelTitle("Files", shortPath(this.root)))
        .when(Boolean(this.root && !this.on), (el) => el.child(this.folderMenu(t)))
        .child(
          IconButton({
            id: "files-refresh",
            icon: "refresh",
            label: "Refresh",
            header: true,
            spinning: Boolean(this.loading),
            onClick: (cx) => this.refresh(cx),
          }),
        ),
    );
    if (this.root) root.child(this.filterRow(t));
    if (failure) root.child(Message(failure, true));
    if (shared("better-files.cleanupOverflow")) root.child(Message("Image cache cleanup is pending. Keep Better Files open to retry.", true));
    if (this.notice) root.child(Message(this.notice));
    const strip = this.root ? this.sendStrip(t) : null;
    if (strip) root.child(strip);
    const body = v_flex()
      .id("files-list")
      .flex_1()
      .min_h(0)
      .min_w(0)
      .overflow_y_scrollbar()
      .track_scroll(this.treeScroll)
      .track_focus(this.treeFocus)
      .on_key_down((event, cx) => this.treeKey(event, cx))
      .on_mouse_move((e, cx) => this.dragOver(null, e, cx))
      .on_hover((on, cx) => { if (!on) this.dragGone(cx); })
      .on_drop((e, cx) => this.dropped(null, e, cx))
      .p(6);
    if (!this.root) body.child(Message("Select a space to see its files."));
    else if (this.filterText()) this.matchesView(body, t);
    else {
      const rows = this.visibleRows();
      if (!rows.length && !this.loading) body.child(Message("This folder is empty."));
      body.children(rows.map((r) => this.row(r.relative, r.name, r.dir, r.depth, t)));
      if (rows.length >= TOTAL_ROWS) body.child(Message(`Showing the first ${TOTAL_ROWS} rows.`));
      else if (this.limited) body.child(Message("File list limited to 500 entries per folder and 5,000 total."));
      // A folder revealed from the filter is scrolled to once its row is there.
      const at = this.scrollTo ? rows.findIndex((r) => r.relative === this.scrollTo) : -1;
      if (at !== -1) {
        this.treeScroll.scroll_to_item(at);
        this.scrollTo = null;
      }
    }
    root.child(div().id("files-drop-area").relative().flex_1().min_h(0).flex().flex_col().child(body)
      // The list's own leave doesn't come during a drag from outside: any move in the window
      // outside this box, or with the button up, ends the overlay.
      .when(this.dropTo != null, (el) => el.on_window_mouse_move((e, cx) => {
        const { x, y } = e.local_position, b = e.bounds;
        if (e.pressed_button !== "left" || x < 0 || y < 0 || x > b.width || y > b.height) this.dragGone(cx);
      }))
      .when(this.dropTo != null, (el) => el.child(this.dropOverlay(t))));
    if (this.composer) root.child(this.composerView());
    return root;
  },
};
