// The list of Makefile targets, drawn like Herdr's own panels (Changes, Files): a 42 pt header with
// a count, a search field, then 28 pt rows grouped by folder. A click or Enter runs a target in a
// new tab. `v` is the View of main.js.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { filterMatches } from "./vars.js";
import * as U from "./ui.js";

const query = (v) => (v.search?.value() ?? "").trim().toLowerCase();
const matched = (v) => {
  const all = v.shownList().filter((a) => a.name.toLowerCase().includes(query(v)));
  return [...all.filter((a) => v.isPinned(a)).sort((x, y) => v.pinRank(x) - v.pinRank(y)), ...all.filter((a) => !v.isPinned(a))];
};
// A search shows every match, folded folders too. Pinned rows are never folded.
const folded = (v, dir, a) => Boolean(dir) && !query(v) && v.folded.has(dir) && !(a && v.isPinned(a));

/** The rows on screen (search matches outside folded folders), in file order: ↑ ↓ and Enter use them. */
export function visible(v) {
  return matched(v).filter((a) => !folded(v, a.dir, a));
}

/** False when the filter of the action leaves out the target terminal. */
export const allowed = (v, a) => { const c = v.demo ? v.demoCtx : v.ctx; return !c || filterMatches(a.filter, c); };

const baseName = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "").split("/").pop() || "~";

const nudge = (t, id, icon, label, onClick) => div().id(id).size(20).flex_none().flex().items_center().justify_center().rounded(5)
  .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(label)
  .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
  .child(svg(U.icon(icon)).size(12));

// prev / next: the pinned rows around this one, for the move buttons.
function row(v, t, a, i, prev = null, next = null) {
  const selected = i === v.selected, running = v.running === a.id, pinned = v.isPinned(a);
  const showPin = pinned || v.hoverRow === a.id || selected;
  return h_flex().id(`qa-row-${i}`).h(28).flex_none().px(8).gap(8).items_center().rounded(7).cursor_pointer()
    .when(selected, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover))
    .tooltip(`Run ${a.script} in a new tab`)
    .on_click((_e, cx) => { v.selected = i; v.runNow(cx, a); })
    .on_hover((over, cx) => { const id = over ? a.id : v.hoverRow === a.id ? null : v.hoverRow; if (id !== v.hoverRow) { v.hoverRow = id; cx.notify(); } })
    .child(running
      ? svg(U.icon("refresh")).size(12).flex_none().spin(900).text_color(t.accent)
      : svg(U.icon("play")).size(12).flex_none().text_color(selected ? t.foreground : t.dim))
    .child(div().flex_1().min_w(0).truncate().text_color(selected ? t.foreground : t.muted).child(pinned ? a.name : (a.target ?? a.name)))
    .when(pinned && (v.hoverRow === a.id || selected) && Boolean(prev), (e) => e.child(nudge(t, `qa-up-${i}`, "arrow-up", "Move up", (cx) => v.movePin(a, prev, cx))))
    .when(pinned && (v.hoverRow === a.id || selected) && Boolean(next), (e) => e.child(nudge(t, `qa-down-${i}`, "arrow-down", "Move down", (cx) => v.movePin(a, next, cx))))
    .when(showPin, (e) => e.child(div().id(`qa-pin-${i}`).size(20).flex_none().flex().items_center().justify_center().rounded(5)
      .text_color(pinned ? t.accent : t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(pinned ? "Unpin" : "Pin to the top")
      .on_click((_e, cx) => { cx.stop_propagation(); v.togglePin(a, cx); })
      .child(svg(U.icon("pin")).size(12))));
}

function heading(v, t, dir, count) {
  const closed = folded(v, dir);
  return h_flex().id(`qa-dir-${dir}`).h(26).flex_none().px(6).gap(4).items_center().rounded(7).cursor_pointer()
    .text_size(11).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.muted))
    .on_click((_e, cx) => { if (v.folded.has(dir)) v.folded.delete(dir); else v.folded.add(dir); cx.notify(); })
    .child(svg(closed ? "mods/files/chevron-right.svg" : "mods/files/chevron-down.svg").size(12).flex_none())
    .child(div().flex_1().min_w(0).truncate().child(dir))
    .child(div().flex_none().child(String(count)));
}

export function listView(v, t, notice) {
  const list = visible(v);
  if (v.selected >= list.length) v.selected = Math.max(0, list.length - 1);
  const all = v.shownList();
  const c = v.demo ? v.demoCtx : v.ctx;
  const where = c ? baseName(c.folder) : v.targetError || (v.target ? "Reading…" : "No terminal");

  const items = [], shown = matched(v), pins = shown.filter((a) => v.isPinned(a)), rest = shown.filter((a) => !v.isPinned(a));
  let i = 0;
  if (pins.length) {
    items.push(h_flex().h(26).flex_none().px(6).gap(4).items_center().text_size(11).text_color(t.dim)
      .child(svg(U.icon("pin")).size(11).flex_none()).child(div().flex_1().child("Pinned")).child(div().child(String(pins.length))));
    pins.forEach((a, k) => items.push(row(v, t, a, i++, pins[k - 1], pins[k + 1])));
    if (rest.length) items.push(div().h(1).mx(6).my(6).flex_none().bg(t.border));
  }
  rest.forEach((a, k) => {
    if (a.dir && a.dir !== rest[k - 1]?.dir) items.push(heading(v, t, a.dir, rest.filter((x) => x.dir === a.dir).length));
    if (!folded(v, a.dir)) items.push(row(v, t, a, i++));
  });

  return v_flex().size_full().min_h(0).text_size(13)
    .child(h_flex().h(30).flex_none().px(10).gap(8).text_size(12).items_center().border_b(1).border_color(t.border)
      .child(div().font_semibold().child("Make"))
      .child(div().px(5).py(1).rounded(4).border_1().border_color(t.border).text_size(10).text_color(t.muted).child(`${all.length} targets`))
      .child(div().flex_1())
      .child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(where))
      .when(Boolean(c), (e) => e.child(div().id("qa-reload").size(20).flex_none().flex().items_center().justify_center()
        .rounded(4).cursor_pointer().text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip("Read the Makefiles again").on_click((_e, cx) => v.reloadMake(cx))
        .child(v.makeLoading ? svg(U.icon("refresh")).size(14).spin(900) : svg(U.icon("refresh")).size(14))))
      .when(Boolean(U.closeX(t)), (e) => e.child(U.closeX(t))))
    .when(Boolean(notice), (e) => e.child(div().px(14).py(6).text_size(11).text_color(t.blocked).child(notice)))
    .when(all.length > 0, (e) => e
      .child(div().px(8).pt(8).flex_none().key_context("QuickActionsSearch").child(U.field(t, v.search)))
      .child(shown.length
        ? v_flex().id("qa-list").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(v.listScroll).p(6).children(items)
        : div().p(14).text_size(12).text_color(t.dim).child("No target has this name.")))
    .when(all.length === 0, (e) => e.child(div().p(14).text_size(12).text_color(t.dim)
      .child(c ? "No Makefile in this folder or the repos under it." : "Focus a terminal to see its Makefile targets.")));
}
