// The bar: one row of tabs that scrolls sideways, the + after them, then the toolbar and ⋮.
import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, panes, run, openOverlay, theme, window, shared, layout, settings, layoutOptions } from "herdr";
import { find } from "../actions/engine.js";
import { TEXT, Icon, IconButton, DropLine } from "./ui.js";

const CHAR_WIDTH = 8; // Roughly, to size the drag preview.
const TAB_HEIGHT = 29;
const TAB_GAP = 6; // Between the tab strip, the + and the toolbar.
const TAB_EXTRA = 60; // Icon, padding and close slot around the name.
const BAR_HEIGHT = 42;
const BAR_PADDING = BAR_HEIGHT - TAB_HEIGHT;
// Tabs reach the bar's bottom edge, so the active one sits on the pane below.
const STRIP_HEIGHT = BAR_HEIGHT - BAR_PADDING / 2;

const CORNER = 10; // The active tab's top corners.
const FOOT = 12; // Its curved feet, a little wider, so the base flares out softly into the pane.

// The bar's color. A theme whose chrome is the panes' color (deck) would hide the active tab,
// so the bar takes the darker canvas there.
const barColor = (t) => (t.chrome === t.background ? t.canvas : t.chrome);

// A curved foot beside the active tab's base, as in Chrome: a square in the panes' color with
// the bar's color over it, rounded on the corner that faces the tab. `side` is which side of the
// active tab it flares from. The neighbour on that side draws it (`inNeighbour`), under its own
// hover pill, so the pill paints over the foot rather than the foot cutting a notch in the pill.
const foot = (side, t, inNeighbour = false) =>
  div()
    .absolute()
    .bottom(0)
    .size(FOOT)
    .when(side === "left", (el) => (inNeighbour ? el.right(0) : el.left(-FOOT)))
    .when(side === "right", (el) => (inNeighbour ? el.left(0) : el.right(-FOOT)))
    .overflow_hidden()
    .bg(t.background)
    // GPUI caps a radius at half the box, so the bar's piece is twice the foot, clipped to it.
    .child(
      div()
        .absolute()
        .top(-FOOT)
        .size(FOOT * 2)
        .bg(barColor(t))
        .when(side === "left", (el) => el.left(-FOOT).rounded_br(FOOT))
        .when(side === "right", (el) => el.left(0).rounded_bl(FOOT)),
    );

const contains = (bounds, point) =>
  bounds &&
  point.x >= bounds.x &&
  point.x <= bounds.x + bounds.width &&
  point.y >= bounds.y &&
  point.y <= bounds.y + bounds.height;

export const tabBarMethods = {
  // A small button that ignores the click a drag's release can leave behind.
  simple(id, content, label, action) {
    return IconButton({
      id,
      content,
      label,
      onClick: (event, cx) => {
        if (!(Date.now() < this.ignoreClickUntil)) action(event, cx);
      },
    });
  },

  tabIcon(tab, ps, t) {
    const mine = ps.filter((p) => p.tab === tab.id);
    const draw = (pic) =>
      pic?.icon ? (pic.tint ? svg(pic.icon).size(14).text_color(t.muted) : image(pic.icon).size(14)) : null;
    // A program pane leads, picked the way Better Sidebar's lead() picks it: an agent, else the
    // focused one, else the first. So both show the same icon for a tab.
    const progs = mine.filter((p) => !p.mod);
    const program = (progs.find((p) => p.program?.agent) ?? progs.find((p) => p.focused) ?? progs[0])?.program;
    if (program?.icon) return draw(program);
    // Mod panes carry no program. Any of them may publish its own icon in shared("pane-heads"), as
    // a Better Files or Better Changes tab does for its file, with color: true for a full-colour
    // picture; else the mod may publish an icon for itself.
    const heads = shared("pane-heads") ?? {};
    const head = heads[mine.find((p) => p.mod && heads[p.pane]?.icon)?.pane];
    if (head) return draw({ icon: head.icon, tint: !head.color });
    return draw({ icon: shared("mod-icons")?.[mine.find((p) => p.mod)?.mod], tint: true });
  },

  // Smooth touchpad gestures can emit many small events. Accumulate them into
  // one tab step at a time, while a wheel notch switches immediately.
  wheelTabs(event) {
    if (event.delta_lines) {
      if (event.delta_lines.y) run(event.delta_lines.y > 0 ? "tab.prev" : "tab.next");
      return;
    }
    const swipe = this.swipe;
    const now = Date.now();
    if (
      event.touch_phase === "started" ||
      now - swipe.at > 250 ||
      event.delta.y * swipe.acc < 0
    )
      Object.assign(swipe, { acc: 0, steps: 0 });
    swipe.at = now;
    swipe.acc += event.delta.y;
    const step = swipe.steps ? 60 : 20;
    if (Math.abs(swipe.acc) < step || now - swipe.last < 100) return;
    swipe.acc -= Math.sign(swipe.acc) * step;
    swipe.steps++;
    swipe.last = now;
    run(event.delta.y > 0 ? "tab.prev" : "tab.next");
  },

  // Browser-style: every tab the same width, side by side with no gap. The active tab is
  // filled with the panes' color and flares into the pane below on two curved feet.
  // Inactive tabs stay transparent, so the next tab can't paint over the active one's foot.
  tabItem(tab, space, ps, t, prev, next) {
    const icon = this.tabIcon(tab, ps, t);
    const drag = this.tabDrag;
    const calm = (x) => x && !x.active && this.hoveredTab !== x.id;
    const divider = calm(prev) && calm(tab);
    return h_flex()
      .id(`tab-${tab.id}`)
      .relative()
      .h_full()
      .w(this.settings.tabs.max_width + TAB_EXTRA)
      .pl(10)
      .pr(2)
      .gap(7)
      .rounded_t(CORNER)
      .items_center()
      .flex_none()
      .text_size(TEXT.tab)
      .when(tab.active, (el) =>
        el
          .bg(t.background)
          .when(!prev, (el) => el.child(foot("left", t)))
          .when(!next, (el) => el.child(foot("right", t))),
      )
      .text_color(tab.active ? t.foreground : t.muted)
      // Hover is a pill inset from the edges, as in Chrome.
      .on_hover((hovered, cx) => {
        if (hovered) this.hoveredTab = tab.id;
        else if (this.hoveredTab === tab.id) this.hoveredTab = null;
        cx.notify();
      })
      .when(Boolean(next?.active), (el) => el.child(foot("left", t, true)))
      .when(Boolean(prev?.active), (el) => el.child(foot("right", t, true)))
      .when(!tab.active && this.hoveredTab === tab.id, (el) =>
        el.child(
          div()
            .absolute()
            .top(3)
            .bottom(5)
            .left(4)
            .right(4)
            .rounded(9)
            .bg(t.hover),
        ),
      )
      .when(drag?.active && drag.id === tab.id, (el) => el.opacity(0.35))
      .on_mouse_down("left", (event, cx) => this.beginTabDrag(tab, event, cx))
      .on_mouse_move((event, cx) => this.hoverTab(tab, event, cx))
      .on_mouse_up("left", (event, cx) => this.finishTabDrag(tab, event, cx))
      .on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        this.cancelDrags(cx);
        openOverlay({
          mod: "menu",
          kind: "popup",
          width: 200,
          props: { tab: "tab", target: { id: tab.id, space: space.id } },
        });
      })
      .when(Boolean(icon), (el) => el.child(icon))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .tooltip(tab.name)
          .child(tab.zoomed ? `${tab.name} Z` : tab.name),
      )
      .when(tab.status === "working", (el) =>
        el.child(Icon("spinner", 12).text_color(t.working).spin(900)),
      )
      .when(["blocked", "done"].includes(tab.status), (el) =>
        el.child(div().size(6).rounded(3).bg(t[tab.status])),
      )
      // Inactive tabs keep the close button's 26px slot, so names line up the same either way.
      .child(tab.active ? this.closeTabButton(tab) : div().size(26).flex_none())
      .when(divider, (el) => el.child(div().absolute().left(-1).top(11).bottom(12).w(1).bg(t.border)))
      .when(drag?.active && drag.target?.id === tab.id, (el) =>
        el.child(DropLine(drag.target.after)),
      );
  },

  closeTabButton(tab) {
    return this.simple(`close-${tab.id}`, Icon("close", 12), "Close tab", (_e, cx) => {
      this.cancelDrags(cx);
      run("tab.close", { id: tab.id });
    }).on_mouse_up("left", (_e, cx) => cx.stop_propagation());
  },

  dragPreview(t) {
    const drag = this.tabDrag?.active ? this.tabDrag : this.actionDrag();
    if (!drag?.active) return null;
    const width = Math.min(
      200,
      Math.max(90, String(drag.label).length * CHAR_WIDTH + (drag.icon ? 52 : 32)),
    );
    const x = drag.point.x - (this.barBounds?.x ?? 0);
    // Offset the preview from the pointer so it cannot cover the drop hitbox.
    const left = x + width + 12 < (this.width ?? 1200) ? x + 12 : Math.max(0, x - width - 12);
    return h_flex()
      .id("drag-preview")
      .absolute()
      .left(left)
      .top(4)
      .h(29)
      .w(width)
      .px(9)
      .gap(5)
      .items_center()
      .rounded(7)
      .border(1)
      .border_color(t.accent)
      .bg(t.raised)
      .text_color(t.foreground)
      .opacity(0.95)
      .when(Boolean(drag.icon), (el) => el.child(Icon(drag.icon)))
      .child(div().min_w(0).truncate().child(drag.label));
  },

  // One row: the bar is always BAR_HEIGHT. Bars an older wrapping build made taller shrink back once.
  fitHeight() {
    if (this.barHeight === BAR_HEIGHT) return;
    this.barHeight = BAR_HEIGHT;
    run("layout.resize", { id: find(layout(), "tabs-row") ? "tabs-row" : "tabs", px: BAR_HEIGHT });
  },

  // Room for the macOS traffic lights when the sidebar doesn't already clear them.
  leftPadding() {
    const root = layout();
    const w = window();
    if (w?.platform !== "macos" || w.titlebar !== "none" || w.fullscreen || !root?.traffic_lights)
      return 10;
    const sidebar = find(root, "sidebar");
    const lights = (root.traffic_lights[0] + 64) / (settings().zoom || 1);
    return Math.max(10, lights - (sidebar?.hidden ? 0 : (sidebar?.size?.px ?? 0)));
  },

  render() {
    if (this.config().mode === "overflow") return this.renderOverflow();
    const t = theme();
    const bar = h_flex()
      .id("better-tabs-root")
      .relative()
      .text_size(TEXT.tab)
      .size_full()
      .min_w(0)
      .px(10)
      .pl(this.leftPadding())
      .pt(BAR_PADDING / 2)
      .gap(TAB_GAP)
      .items_start()
      .bg(barColor(t))
      .on_size_change((size, cx) => {
        if (this.width !== size.width) {
          this.width = size.width;
          cx.notify();
        }
      })
      .on_mouse_move((event, cx) => this.movePointer(event, cx))
      .on_scroll_wheel((event) => this.wheelTabs(event))
      .on_mouse_up("left", (_event, cx) => {
        this.commitTabDrag(cx);
        this.finishActionDrag(cx);
      })
      .on_mouse_down_out((_event, cx) => this.cancelDrags(cx))
      .on_hover((hovered, cx) => {
        if (!hovered) this.cancelDrags(cx);
      })
      .child(this.renderTabList(t))
      .child(this.renderToolbar(t));
    if (window()?.buttons) bar.children(this.windowButtons());
    const preview = this.dragPreview(t);
    if (preview) bar.child(preview);
    return bar;
  },

  // With the layout's Tabs option on "Sidebar only", the sidebar lists the tabs and the bar
  // just says where you are: the space, then the shown tab with its icon, program and status.
  renderWhere(t) {
    const space = spaces().find((s) => s.active);
    const tab = space?.tabs?.find((x) => x.active);
    const ps = panes();
    const prog = ps.find((p) => p.tab === tab?.id && p.focused)?.program?.name ?? ps.find((p) => p.tab === tab?.id)?.program?.name;
    return h_flex()
      .flex_1()
      .min_w(0)
      .h(STRIP_HEIGHT - BAR_PADDING / 2)
      .gap(7)
      .items_center()
      .text_size(TEXT.tab)
      .when(Boolean(space), (el) =>
        el
          .child(div().flex_none().text_color(t.muted).child(space.name))
          .child(div().flex_none().text_color(t.dim).child("/")),
      )
      .when(Boolean(tab), (el) =>
        el
          .child(this.tabIcon(tab, ps, t) ?? div())
          .child(div().min_w(0).truncate().font_medium().text_color(t.foreground).tooltip(tab.name).child(tab.name))
          .when(Boolean(prog) && prog !== tab.name, (el) => el.child(div().flex_none().text_color(t.dim).child(`· ${prog}`)))
          .when(tab.status === "working", (el) => el.child(Icon("spinner", 12).text_color(t.working).spin(900)))
          .when(["blocked", "done"].includes(tab.status), (el) => el.child(div().size(6).rounded(3).bg(t[tab.status]))),
      );
  },

  renderTabList(t) {
    if (layoutOptions().tabs === "sidebar") return this.renderWhere(t);
    const space = spaces().find((s) => s.active);
    const tabs = space?.tabs ?? [];
    const ps = panes();
    // Bring the active tab into view when it changes (a click, a key, a new tab).
    const active = tabs.findIndex((tab) => tab.active);
    if (active >= 0 && tabs[active].id !== this.revealed) {
      this.revealed = tabs[active].id;
      this.tabScroll.scroll_to_item(active);
    }
    return h_flex()
      .flex_1()
      .min_w(0)
      .h(STRIP_HEIGHT + 1)
      .items_center()
      .gap(2)
      .child(
        h_flex()
          .id("tab-scroll")
          .flex_shrink_1()
          // Room for the active tab's outer feet; none after the last tab unless it is the active
          // one, so the + sits close.
          .pl(FOOT)
          .pr(tabs.at(-1)?.active ? FOOT : 0)
          .min_w(0)
          .h_full()
          .items_center()
          .overflow_x_scroll()
          .track_scroll(this.tabScroll)
          .children(tabs.map((tab, i) => this.tabItem(tab, space, ps, t, tabs[i - 1], tabs[i + 1]))),
      )
      // After an active last tab, the + tucks in beside its foot rather than past all of it.
      .child(this.newTabButton(tabs).when(Boolean(tabs.at(-1)?.active), (el) => el.ml(4 - FOOT)));
  },

  // Dropping a tab on the + puts it last.
  newTabButton(tabs) {
    const asLast = (event) => ({ ...event, local_position: { x: Infinity } });
    return this.simple("tab-new", Icon("plus", 14), "New tab", () =>
      openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }),
    )
      .on_mouse_move((event, cx) => {
        if (tabs.length) this.hoverTab(tabs.at(-1), asLast(event), cx);
      })
      .on_mouse_up("left", (event, cx) => {
        if (this.tabDrag && tabs.length) this.finishTabDrag(tabs.at(-1), asLast(event), cx);
      });
  },

  renderToolbar(t) {
    const { visible, overflow } = this.toolbar();
    const toolbar = h_flex()
      .id("action-toolbar")
      .h(TAB_HEIGHT)
      .gap(TAB_GAP)
      .items_center()
      .flex_none()
      .on_mouse_move((event, cx) => {
        const drag = this.actionDrag();
        if (!drag || contains(drag.target?.bounds, event.position ?? drag.point)) return;
        this.moveActionDrag(event, cx, {
          kind: "toolbar",
          id: visible.at(-1)?.id ?? null,
          after: true,
          bounds: event.bounds,
        });
      })
      .on_hover((hovered, cx) => {
        if (!hovered && this.actionDrag()?.target) this.moveActionDrag({}, cx, null);
      });
    let group;
    for (const entry of visible) {
      if (group !== undefined && entry.group !== group)
        toolbar.child(div().w(1).h(16).mx(4).bg(t.border));
      group = entry.group;
      toolbar.child(this.actionButton(entry));
    }
    return toolbar.child(this.moreButton(overflow, t));
  },

  // The ⋮: lists hidden actions, and takes a dragged action to hide it.
  moreButton(overflow, t) {
    const drag = this.actionDrag();
    return this.simple(
      "actions-more",
      Icon("more-vertical", 16),
      "More actions · drop a toolbar action here to hide it",
      () => this.openActions(overflow),
    )
      .when(drag?.active && drag.target?.kind === "overflow", (el) =>
        el.bg(t.selected).border(1).border_color(t.accent),
      )
      .on_mouse_down("left", (event, cx) => {
        cx.stop_propagation();
        this.moreBounds = event.bounds ?? this.moreBounds;
      })
      .on_mouse_move((event, cx) => {
        this.moreBounds = event.bounds ?? this.moreBounds;
        this.moveActionDrag(event, cx, { kind: "overflow", bounds: event.bounds });
      })
      .on_mouse_up("left", (_event, cx) => {
        cx.stop_propagation();
        this.finishActionDrag(cx);
      });
  },

  // Windows and Linux draw their own window controls.
  windowButtons() {
    const w = window();
    const windows = w.platform === "windows";
    return [
      this.simple("minimize", windows ? Icon("win-min", 16) : "−", "Minimize", () =>
        run("window.minimize"),
      ),
      this.simple(
        "maximize",
        windows ? Icon(w.maximized ? "win-restore" : "win-max", 16) : "□",
        "Maximize",
        () => run("window.maximize"),
      ),
      this.simple("close-window", Icon("close", 13), "Close window", () => run("window.close")),
    ];
  },
};
