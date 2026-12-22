// Remote Links' popup: the open tunnels to other machines' localhost, each with
// open and close, and Close all. Opened from the forwards in the bottom bar.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, theme, props, closeOverlay, checking } from "herdr";
import { shareTunnels } from "./tunnels.js";

const icon = (name, size = 14) => svg(`mods/remote-links/${name}.svg`).size(size).flex_none();

export default class RemoteLinks extends View {
  init(_props, cx) {
    this.list = null;
    if (!checking()) this.reload(cx);
  }

  // Tunnels end on their own too (a dropped connection), so the list is read again on open.
  reload(cx) {
    cx.spawn(async (cx) => {
      this.list = await shareTunnels();
      cx.notify();
    });
  }

  close(pids, cx) {
    cx.spawn(async (cx) => {
      if (pids.length) await exec("kill", pids);
      this.list = await shareTunnels();
      if (!this.list.length && props()?.overlay) closeOverlay(props().overlay);
      cx.notify();
    });
  }

  button(t, id, child, label, onClick) {
    return div().id(id).p(4).rounded(5).flex_none().text_color(t.dim).cursor_pointer().tooltip(label)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .child(child);
  }

  row(x, t) {
    const url = `http://localhost:${x.here}`;
    return h_flex().id(`tunnel-${x.pid}`).h(32).px(8).gap(8).items_center().rounded(6).text_size(12.5)
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => cx.open_url(url))
      .child(icon("arrow-left-right", 13).text_color(t.accent))
      .child(div().flex_none().font_medium().child(`localhost:${x.here}`))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(`→ ${x.machine}:${x.port}`))
      .child(this.button(t, `open-${x.pid}`, icon("external-link", 13), "Open in browser", (cx) => cx.open_url(url)))
      .child(this.button(t, `close-${x.pid}`, icon("x", 13), "Close this forward", (cx) => this.close([x.pid], cx)));
  }

  render() {
    const t = theme();
    const list = this.list ?? [];
    return v_flex().id("remote-links").size_full().p(6).gap(2).bg(t.popover).text_color(t.foreground)
      .child(h_flex().h(28).px(8).items_center().text_size(12).text_color(t.muted)
        .child(div().flex_1().child(this.list === null ? "Forwards" : `Forwards · ${list.length}`))
        .when(list.length > 1, (el) => el.child(div().id("close-all").px(6).py(2).rounded(5).text_color(t.dim).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => this.close(list.map((x) => x.pid), cx)).child("Close all"))))
      .children(list.map((x) => this.row(x, t)))
      .when(this.list !== null && !list.length, (el) => el.child(div().px(8).py(6).text_size(12).text_color(t.dim)
        .child("No forwards open. Ctrl-click a localhost link in another machine's terminal to open one.")));
  }
}
