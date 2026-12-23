// The design kit: Herdr's own conventions, measured from its shipped mods, as
// tokens and small components. UI only: values in, callbacks out, no Git or
// Herdr commands. Components return ordinary elements, so callers can chain.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Popover } from "gpui-base";
import { theme, machines } from "herdr";

// Plain px: Herdr scales a mod's sizes by zoom itself.
export const TEXT = {
  badge: 10,
  avatar: 10.5,
  caption: 11,
  label: 11.5,
  small: 12,
  menu: 12.8,
  body: 13,
};
const RADIUS = { small: 4, control: 6, row: 7 };
export const SIZE = { group: 30, menu: 31, row: 28, icon: 26, iconSmall: 20 };

// A machine's own colour, the same in the sidebar and the status bar (status-branch keeps a copy):
// this computer blue, the others by name order violet, teal, amber, red, green. Fixed colours, not the
// theme's ANSI ones: muted themes make those too close to tell apart.
const MACHINE_COLORS = ["#c678dd", "#2bc4b4", "#e5a50a", "#ef6f6f", "#5fbf6a"];
export function machineColor(name) {
  if (!name) return "#4f9cf9";
  const names = [...new Set(machines().map((m) => m.name).filter(Boolean))].sort();
  return MACHINE_COLORS[Math.max(0, names.indexOf(name)) % MACHINE_COLORS.length];
}

export const Icon = (name, size = 14) =>
  svg(`mods/better-sidebar-estro/icons/${name}.svg`).size(size).flex_none();

export function Badge(text) {
  const t = theme();
  return div()
    .flex_none()
    .px(5)
    .py(1)
    .rounded(RADIUS.small)
    .border_1()
    .border_color(t.border)
    .text_size(TEXT.badge)
    .text_color(t.muted)
    .child(String(text));
}

export function IconButton({ id, icon, label, onClick, iconSize = 15, muted = false }) {
  const t = theme();
  return div()
    .id(id)
    .size(SIZE.icon)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .rounded(RADIUS.control)
    .text_color(muted ? t.dim : t.foreground)
    .cursor_pointer()
    .accessibility_label(label)
    .tooltip(label)
    .hover((s) => s.bg(t.hover).text_color(t.foreground))
    .when(Boolean(onClick), (el) =>
      el.on_click((_e, cx) => {
        cx.stop_propagation();
        onClick(cx);
      }),
    )
    .child(Icon(icon, iconSize));
}

// A section heading in a list. Its chevron and click fold the section.
export function GroupHeader({
  id,
  label,
  count,
  labelColor,
  folded = false,
  divided = false,
  action,
  onClick,
}) {
  const t = theme();
  return h_flex()
    .id(id)
    .h(SIZE.group)
    .flex_none()
    .px(8)
    .gap(6)
    .items_center()
    .text_size(TEXT.caption)
    .text_color(t.muted)
    .cursor_pointer()
    .when(divided, (el) => el.mt(4).border_t(1).border_color(t.border))
    .hover((s) => s.text_color(t.foreground))
    .on_click((_e, cx) => onClick(cx))
    .child(Icon(folded ? "chevron-right" : "chevron-down", 12).text_color(t.dim))
    .child(
      div()
        .min_w(0)
        .truncate()
        .font_medium()
        .text_color(labelColor ?? t.muted)
        .child(label),
    )
    .child(Badge(count))
    .child(div().flex_1())
    .when(Boolean(action), (el) => el.child(action));
}

// A see-through theme color laid over another, as one solid color: lines that meet then show
// one color, where a see-through one would show brighter at every overlap.
export function solid(color, under) {
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  if (!/^#[0-9a-f]{8}$/i.test(color ?? "") || !/^#[0-9a-f]{6}/i.test(under ?? "")) return color;
  const a = parseInt(color.slice(7, 9), 16) / 255;
  const [top, bottom] = [rgb(color), rgb(under)];
  return `#${top.map((c, i) => Math.round(c * a + bottom[i] * (1 - a)).toString(16).padStart(2, "0")).join("")}`;
}

// One step of a tree's line: "│" passes by, "├" branches here and goes on, "└" branches and ends.
// The line is solid, so where pieces meet they show one color. Every branch bends into its row
// with the same curve; on "├" a grey bend is drawn under the line, so a lit line stays whole past
// it, and a lit bend over it. `lit` colors the path to the selected row: { above, branch, below }
// say which pieces take `color`.
const RAIL_X = 17.5;
const RAIL_W = 1.5;
const BEND = 10; // The bend's box; a radius is at most half the box, so 10 gives a 5px curve.
export function Rail(kind, mid = 15, lit = null, color = null) {
  const t = theme();
  const grey = solid(t.input, t.chrome);
  const tone = (on) => (on && color ? color : grey);
  const line = (on) => div().absolute().left(RAIL_X).w(RAIL_W).bg(tone(on));
  const bend = (on) =>
    div()
      .absolute()
      .left(RAIL_X)
      .top(mid - BEND)
      .size(BEND)
      .border_l(RAIL_W)
      .border_b(RAIL_W)
      .rounded_bl(BEND / 2)
      .border_color(tone(on));
  const el = div().relative().w(24).flex_none().self_stretch();
  if (kind === "│") return el.child(line(lit?.below).top(0).bottom(0));
  if (kind === "├")
    return el
      .when(!lit?.branch, (e) => e.child(bend(false)))
      .child(line(lit?.above).top(0).h(mid - BEND / 2))
      .child(line(lit?.below).top(mid - BEND / 2).bottom(0))
      .when(Boolean(lit?.branch), (e) => e.child(bend(true)));
  if (kind === "└") return el.child(line(lit?.above).top(0).h(mid - BEND)).child(bend(lit?.branch));
  return el;
}

// A popup anchored to its trigger.
export function Menu({ id, open, onOpenChange, focus, trigger, children, width = 220 }) {
  const t = theme();
  const body = v_flex()
    .id(`${id}-body`)
    .w(width)
    .p(5)
    .gap(1)
    .rounded(RADIUS.row)
    .border_1()
    .border_color(t.border)
    .bg(t.popover)
    .text_color(t.foreground)
    .track_focus(focus)
    .on_key_down((event, cx) => {
      if (event.key !== "escape") return;
      cx.stop_propagation();
      onOpenChange(false, cx);
    })
    .children(children);
  return Popover.new(id)
    .open(open)
    .anchor("top_right")
    .track_focus(focus)
    .on_open_change((value, cx) => onOpenChange(value, cx))
    .trigger(trigger)
    .when(open, (el) => el.content(body));
}

export function MenuLabel(text) {
  const t = theme();
  return div()
    .px(8)
    .pt(6)
    .pb(3)
    .text_size(TEXT.caption)
    .font_medium()
    .text_color(t.dim)
    .child(text);
}

export function MenuOption({ id, icon, label, selected, onClick }) {
  const t = theme();
  return h_flex()
    .id(id)
    .h(SIZE.menu)
    .flex_none()
    .px(8)
    .gap(9)
    .items_center()
    .rounded(RADIUS.row)
    .cursor_pointer()
    .text_size(TEXT.menu)
    .role("menu_item_radio")
    .aria_selected(Boolean(selected))
    .hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => onClick(cx))
    .child(Icon(icon, 14).text_color(t.muted))
    .child(div().flex_1().child(label))
    .when(selected, (el) => el.child(Icon("check", 14)));
}
