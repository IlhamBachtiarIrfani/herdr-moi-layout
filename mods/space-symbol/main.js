// Picks a space's symbol and color: the sidebar opens this as a popup when a space's symbol is
// clicked, with props { space }. Any Lucide icon can be the symbol (icons/, searched by name and
// by Lucide's own tags, and browsed by Lucide's categories, both in symbols.json); the choice is kept in shared("space.symbols") by space
// id, and "Automatic" drops it, so the space goes back to the symbol its name picks. The color is
// the space's entry in shared("space.colors"), which Herdr's own space menus read too.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle, Scrollbar } from "gpui-base";
import { props, shared, setShared, closeOverlay, theme, spaces, appHome, readTextFile, checking } from "herdr";

// What the grid shows before anything is typed.
const FEATURED = [
  "rocket", "leaf", "mountain", "anchor", "flame", "compass", "gem", "feather", "shell", "orbit",
  "sprout", "zap", "cloud", "tent", "sailboat", "bird", "cat", "dog", "fish", "rabbit", "squirrel",
  "turtle", "bug", "flower", "tree-pine", "sun", "moon", "star", "snowflake", "droplet", "wind",
  "coffee", "pizza", "cherry", "apple", "carrot", "music", "gamepad-2", "palette", "camera", "book",
  "briefcase", "building-2", "house", "store", "landmark", "bot", "brain", "cpu", "database",
  "server", "terminal", "code", "shield", "lock", "key", "heart", "crown", "trophy", "target",
  "flag", "map", "globe", "plane", "car", "bike", "ship", "train-front", "atom", "flask-conical",
];
// The colors a space can have, by hue. The ansi names are the ones every mod hands out on its
// own (drawn as Better Sidebar's AVATAR_COLORS); the rest are stored as #rrggbb, which Herdr's
// own space menus draw as they are.
const COLORS = [
  ["#ef4444", "#ef4444"], ["ansi3", "#e3814f"], ["#eab308", "#eab308"], ["ansi2", "#3fae6a"],
  ["ansi6", "#22a99a"], ["#0ea5e9", "#0ea5e9"], ["ansi4", "#5b8def"], ["#6366f1", "#6366f1"],
  ["ansi5", "#8b7cf6"], ["#d946ef", "#d946ef"], ["ansi1", "#d9649a"], ["#94a3b8", "#94a3b8"],
];
const colorOf = (key) => (key?.startsWith("#") ? key : COLORS.find(([k]) => k === key)?.[1]);
const PER_ROW = 7;
const GRID_HEIGHT = 262; // About seven rows show at a time.
const SIDE = 150; // The category list.
const ROW = 38;
const SPARE = 6; // Rows built past each edge of the view.
const icon = (name) => `mods/space-symbol/icons/${name}.svg`;

// A scroll area of the grid's height with its bar always shown (the theme's bars show only while
// scrolling). The bar finds the area by its id.
function withBar(id, area, onBarMove) {
  return div()
    .relative()
    .h(GRID_HEIGHT)
    .flex_none()
    .child(area.id(id).size_full().overflow_y_scroll())
    .child(
      Scrollbar.vertical(id)
        .mode("always")
        .absolute()
        .inset_0()
        .when(Boolean(onBarMove), (el) => el.on_mouse_up("left", (_e, cx) => onBarMove(cx))),
    );
}

// The tags and categories, read once and kept for every later popup (module code is shared by copies).
let loaded = null;

export default class SpaceSymbol extends View {
  init(_props, cx) {
    this.data = loaded ?? { tags: {}, categories: [] };
    this.category = null; // null: all icons.
    this.search = InputState.new({ placeholder: "Search icons" });
    // A new list starts at its top: a fresh handle (and grid id) for each category and search.
    this.search.on("change", (_e, cx) => {
      this.scroll = ScrollHandle.new();
      cx.notify();
    });
    this.scroll = ScrollHandle.new();
    if (checking()) return;
    this.search.focus();
    if (loaded) return;
    cx.spawn(async (cx) => {
      try {
        const data = JSON.parse((await readTextFile(`${appHome()}/mods/space-symbol/symbols.json`)) ?? "{}");
        loaded = { tags: data.tags ?? {}, categories: data.categories ?? [] };
      } catch {
        loaded = { tags: {}, categories: [] };
      }
      this.data = loaded;
      cx.notify();
    });
  }

  close() {
    this.search?.release();
  }

  // The chosen category's icons (all: the featured ones first, then the rest by name). A search
  // looks inside it, names first, then Lucide's tags ("boat" finds sailboat).
  shown() {
    const q = this.search.value().trim().toLowerCase();
    const tags = this.data.tags;
    const cat = this.data.categories.find(([id]) => id === this.category);
    let names = cat ? cat[3] : Object.keys(tags);
    if (!cat && !q) {
      const featured = new Set(FEATURED);
      names = [...FEATURED, ...names.filter((n) => !featured.has(n))];
    }
    if (!q) return names;
    const byName = names.filter((n) => n.includes(q));
    const byTag = names.filter((n) => !n.includes(q) && (tags[n] ?? "").includes(q));
    return [...byName, ...byTag];
  }

  pickCategory(id, cx) {
    this.category = id;
    this.scroll = ScrollHandle.new();
    cx.notify();
  }

  visibleRows(list, rowCount, cell) {
    const top = Math.max(0, this.scroll.offset().y);
    const first = Math.max(0, Math.floor(top / ROW) - SPARE);
    const last = Math.min(rowCount, Math.ceil((top + GRID_HEIGHT) / ROW) + SPARE);
    const rows = [div().h(first * ROW).flex_none()];
    for (let i = first; i < last; i++)
      rows.push(h_flex().h(ROW).flex_none().gap(4).children(list.slice(i * PER_ROW, (i + 1) * PER_ROW).map(cell)));
    rows.push(div().h((rowCount - last) * ROW).flex_none());
    return rows;
  }

  setSymbol(name) {
    const { space, overlay } = props();
    const all = { ...(shared("space.symbols") ?? {}) };
    if (name) all[space] = name;
    else delete all[space];
    setShared("space.symbols", all);
    closeOverlay(overlay);
  }

  setColor(color) {
    const { space } = props();
    setShared("space.colors", { ...(shared("space.colors") ?? {}), [space]: color });
  }

  render() {
    const t = theme();
    const { space } = props() ?? {};
    const chosen = shared("space.symbols")?.[space];
    const color = shared("space.colors")?.[space];
    const fill = colorOf(color) ?? t.foreground;
    const name = spaces().find((s) => s.id === space)?.name ?? "Space";
    const list = this.shown();
    const key = `${this.category}|${this.search.value().trim().toLowerCase()}`;
    const cell = (s) =>
      h_flex()
        .id(`symbol-${s}`)
        .size(34)
        .flex_none()
        .items_center()
        .justify_center()
        .rounded(7)
        .cursor_pointer()
        .tooltip(s)
        .when(s === chosen, (el) => el.bg(t.selected).border(1).border_color(t.accent))
        .when(s !== chosen, (el) => el.hover((st) => st.bg(t.hover)))
        .on_click(() => this.setSymbol(s))
        .child(svg(icon(s)).size(18).text_color(fill));
    const rowCount = Math.ceil(list.length / PER_ROW);
    const swatch = ([value, hex]) =>
      div()
        .id(`color-${value}`)
        .size(22)
        .flex_none()
        .rounded(11)
        .cursor_pointer()
        .bg(hex)
        .border(2)
        .border_color(value === color ? t.foreground : t.popover)
        .on_click((_e, cx) => {
          this.setColor(value);
          cx.notify();
        });
    const catRow = (id, title, iconName, count) =>
      h_flex()
        .id(`cat-${id ?? "all"}`)
        .h(26)
        .flex_none()
        .px(6)
        .gap(7)
        .items_center()
        .rounded(6)
        .cursor_pointer()
        .text_color(this.category === id ? t.foreground : t.muted)
        .when(this.category === id, (el) => el.bg(t.selected))
        .when(this.category !== id, (el) => el.hover((st) => st.bg(t.hover)))
        .on_click((_e, cx) => this.pickCategory(id, cx))
        .child(svg(icon(iconName)).size(14).flex_none())
        .child(div().flex_1().min_w(0).truncate().child(title))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(`${count}`));
    return v_flex()
      .size_full()
      .p(8)
      .gap(8)
      .text_size(12)
      .text_color(t.foreground)
      .child(
        h_flex()
          .px(2)
          .justify_between()
          .text_color(t.muted)
          .child(div().truncate().child(`Symbol for ${name}`))
          .child(div().text_color(t.dim).child(`${list.length}`)),
      )
      .child(
        Input.new(this.search)
          .id("symbol-search")
          .h(28)
          .px(10)
          .rounded(8)
          .border_1()
          .border_color(t.border)
          .bg(t.input)
          .text_color(t.foreground),
      )
      .child(
        h_flex()
          .gap(8)
          .items_start()
          .child(
            withBar(
              "symbol-categories",
              v_flex()
                .pr(10)
                .gap(1)
                .child(catRow(null, "All", "layout-grid", Object.keys(this.data.tags).length))
                .children(this.data.categories.map(([id, title, ic, names]) => catRow(id, title, ic, names.length))),
            ).w(SIDE),
          )
          .child(
            // A plain scroll area (a lazy list draws nothing in a popup). Only the rows near the view
            // are built, between two spacers that keep the full height, so all two thousand icons
            // scroll smoothly. The scroll position is the last frame's, hence a few spare rows.
            list.length
              ? withBar(
                  `symbol-grid-${key}`,
                  v_flex()
                    .pr(10)
                    .track_scroll(this.scroll)
                    .on_scroll_wheel((_e, cx) => cx.notify())
                    .on_mouse_up("left", (_e, cx) => cx.notify())
                    .children(this.visibleRows(list, rowCount, cell)),
                  // Dragging the bar moves the grid too: build the rows it brings into view.
                  (cx) => cx.notify(),
                ).flex_1()
              : div().h(GRID_HEIGHT).flex_1().p(8).text_color(t.dim).child("No icon matches."),
          ),
      )
      .child(
        h_flex().gap(6).px(2).children(COLORS.map(swatch)),
      )
      .child(
        h_flex()
          .id("symbol-auto")
          .h(26)
          .px(8)
          .items_center()
          .rounded(6)
          .cursor_pointer()
          .text_color(chosen ? t.foreground : t.dim)
          .hover((st) => st.bg(t.hover))
          .on_click(() => this.setSymbol(null))
          .child(chosen ? "Automatic symbol (from the name)" : "Automatic symbol ✓"),
      );
  }
}
