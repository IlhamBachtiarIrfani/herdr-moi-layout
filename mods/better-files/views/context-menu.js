// The right-click menu: its own small copy of this mod, in a popup at the pointer.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { closeOverlay, props, run, shared, theme, window } from "herdr";
import { ownFileManager } from "../actions/outside.js";
import { revealLabel } from "../files/shell.js";
import { agentName } from "../actions/agents.js";
import { TEXT } from "./ui.js";

export const contextMenuMethods = {
  menuItems(target, agents = false) {
    if (agents) return this.agentItems(target);
    const file = { path: target.path, root: target.root, on: target.on };
    const reveal = target.on
      ? []
      : [{ id: "reveal", label: revealLabel(window()?.platform, ownFileManager()), run: () => this.reveal(target.path) }];
    const send = [{ id: "send", label: "Send to Agent…", run: () => this.showRowMenu(target, { agents: true }) }];
    const copy = [
      { id: "copy-path", label: "Copy Path", run: (cx) => cx.write_to_clipboard(target.path) },
      { id: "copy-relative", label: "Copy Relative Path", run: (cx) => cx.write_to_clipboard(target.relative) },
    ];
    const edit = [
      { id: "rename", label: "Rename…", run: () => this.ask("rename", target) },
      { id: "delete", label: "Delete", run: () => this.ask("delete", target) },
    ];
    if (target.dir)
      return [
        [
          { id: "new-file", label: "New File…", run: () => this.ask("new-file", target) },
          { id: "new-folder", label: "New Folder…", run: () => this.ask("new-folder", target) },
        ],
        [
          ...reveal,
          {
            id: "terminal",
            label: "Open in Terminal",
            run: () => run("tab.new", { space: this.menuSpace, folder: target.path, focus: true }),
          },
        ],
        send,
        copy,
        edit,
      ];
    const diff =
      target.changed && shared("better-files.has-changes")
        ? [{ id: "diff", label: "Show Diff", run: (cx) => this.showDiff(target, cx) }]
        : [];
    return [
      [
        { id: "open", label: "Open", run: (cx) => this.openFile(file, cx) },
        { id: "open-beside", label: "Open Beside", run: (cx) => this.openFile(file, cx, { beside: true }) },
      ],
      reveal,
      send,
      diff,
      copy,
      edit,
    ].filter((group) => group.length);
  },

  // Send to Agent…'s own menu: the space's agents, new ones, then sub-agents under the running.
  agentItems(target) {
    const running = this.spaceAgents(this.menuSpace);
    const row = (address, label) => ({ id: `agent-${address}`, label, run: () => this.askForPrompt(target, address) });
    const groups = [
      running.map((a) => row(a.address, agentName(a))),
      this.newAgentChoices().map((a) => row(a.address, agentName(a))),
      running.filter((a) => this.spawnRun(a)).map((a) => row(`spawn:${a.address}`, `${agentName(a)} (spawn)`)),
    ].filter((group) => group.length);
    return groups.length ? groups : [[{ id: "none", label: "No agents found", run: () => {} }]];
  },

  menuView() {
    const t = theme();
    const target = props()?.target ?? this.menuTarget;
    const view = v_flex()
      .id("files-menu")
      .w_full()
      .max_h(520)
      .overflow_y_scrollbar()
      .p(4)
      .rounded(7)
      .border_1()
      .border_color(t.border)
      .bg(t.popover)
      .text_color(t.foreground)
      .text_size(TEXT.tab);
    this.menuItems(target, Boolean(props()?.agents)).forEach((group, i) => {
      if (i) view.child(div().h(1).my(3).flex_none().bg(t.border));
      for (const item of group)
        view.child(
          div()
            .id(`files-menu-${item.id}`)
            .flex_none()
            .h(24)
            .px(8)
            .flex()
            .items_center()
            .rounded(5)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => {
              item.run(cx);
              closeOverlay(props()?.overlay);
            })
            .child(div().truncate().child(item.label)),
        );
    });
    return view;
  },
};
