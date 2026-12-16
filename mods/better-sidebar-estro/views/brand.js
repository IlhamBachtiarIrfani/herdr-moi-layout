// The sidebar's top row: the Herdr mark and name, and search. The block it sits in
// drags the window, so the button stops its press. The sidebar doesn't fold in this
// layout, so there is no fold button.
import { div, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, run, window } from "herdr";
import { IconButton } from "./ui.js";

export class Brand {
  init() {}

  render() {
    const t = theme();
    const w = window();
    return h_flex()
      .size_full()
      .bg(t.chrome)
      // On macOS the traffic lights sit at the left of this row.
      .pl(w?.platform === "macos" && !w?.fullscreen ? 76 : 14)
      .pr(10)
      .gap(8)
      .items_center()
      .text_size(13.5)
      .child(image("frame/welcome/herdr.png").size(20).rounded(5))
      .child(div().flex_1().font_semibold().text_color(t.foreground).child("Herdr"))
      .child(
        div()
          .id("brand-search")
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .child(IconButton({ id: "search", icon: "search", label: "Search", muted: true, onClick: () => run("mod.open", { name: "picker" }) })),
      );
  }
}
