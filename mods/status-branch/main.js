import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, agents, machines, theme, run, window, keys, shared, openOverlay, checking } from "herdr";
import { shareTunnels } from "./forwards.js";

// A machine's own colour, the same in the sidebar and the status bar (a copy of better-sidebar-estro's):
// this computer blue, the others by name order violet, teal, amber, red, green. Fixed colours, not the
// theme's ANSI ones: muted themes make those too close to tell apart.
const MACHINE_COLORS = ["#c678dd", "#2bc4b4", "#e5a50a", "#ef6f6f", "#5fbf6a"];
function machineColor(name) {
  if (!name) return "#4f9cf9";
  const names = [...new Set(machines().map((m) => m.name).filter(Boolean))].sort();
  return MACHINE_COLORS[Math.max(0, names.indexOf(name)) % MACHINE_COLORS.length];
}

function formatShortcut(keys, mac) {
  const labels = mac
    ? { control: "⌃", alt: "⌥", shift: "⇧", platform: "⌘", function: "Fn" }
    : { control: "Ctrl", alt: "Alt", shift: "⇧", platform: "Super", function: "Fn" };
  const modifier = new Map([
    ["ctrl", "control"], ["alt", "alt"], ["shift", "shift"], ["fn", "function"],
    ["cmd", "platform"], ["super", "platform"], ["win", "platform"],
    ["secondary", mac ? "platform" : "control"],
  ]);
  const keyLabels = new Map([...Object.entries(labels), ["escape", "Esc"], ["pageup", "Page Up"], ["pagedown", "Page Down"]]);
  const lowerAscii = text => text.replace(/[A-Z]/g, letter => letter.toLowerCase());

  return (keys ?? "").split(/\p{White_Space}+/u).filter(Boolean).map(stroke => {
    const parts = stroke.split("-");
    const held = new Set();
    let key;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const lower = lowerAscii(part);
      const mod = modifier.get(lower);
      if (mod) {
        held.add(mod);
      } else if (i === parts.length - 1) {
        if (/^[A-Z]$/.test(part)) held.add("shift");
        key = lower;
      } else if (parts[i + 1] === "" && stroke.endsWith("-")) {
        key = "-";
        break;
      } else if (parts[i + 1].length > 1 && parts[i + 1].startsWith(">")) {
        key = part;
        i++;
      } else {
        return stroke;
      }
    }
    // A modifier-only stroke presses the first held key in GPUI's priority order.
    if (key === undefined) {
      key = ["shift", "control", "alt", "platform", "function"].find(mod => held.has(mod));
      if (key === undefined) return stroke;
      held.delete(key);
    }
    const first = [...key][0] ?? "";
    const label = keyLabels.get(key) ?? first.toUpperCase() + key.slice(first.length);
    return [...Object.keys(labels).filter(mod => held.has(mod)).map(mod => labels[mod]), label].join(mac ? "" : " ");
  }).join(", ");
}

export default class WorkspaceStatus extends View {
  init() {
    // Tunnels outlive the app: read them once at start, so the bar shows them.
    if (!checking()) shareTunnels().catch(() => {});
  }

  // Remote Links' open tunnels to other machines: which port from where, or how many.
  // Opens its list, to open or close them.
  forwards(t) {
    const list = shared("remote-links.tunnels") ?? [];
    if (!list.length) return null;
    const one = list[0];
    const text = list.length === 1 ? `localhost:${one.here} from ${one.machine}` : `${list.length} ports forwarded`;
    return h_flex().id("forwards").gap(6).items_center().px(4).rounded(4).cursor_pointer().text_color(t.accent)
      .hover(s => s.bg(t.hover))
      .tooltip(list.map(x => `localhost:${x.here} → ${x.machine}:${x.port}`).join("\n"))
      .on_click(() => openOverlay({ mod: "remote-links", kind: "popup", width: 340, height: 60 + 34 * list.length }))
      .child(svg("mods/remote-links/arrow-left-right.svg").size(13))
      .child(text);
  }

  // The palette key as actually bound, not a hardcoded one; without a
  // binding the hint stays useful ("commands") instead of lying.
  hint(t) {
    const b = keys().find((k) => k.section === "global" && k.action === "app.palette");
    const key = formatShortcut(b?.keys, window()?.platform === "macos");
    return key ? `${key}  commands` : "commands";
  }

  render() {
    const t = theme();
    const space = spaces().find(s => s.active);
    const list = agents();
    const needs = list.filter(a => a.status === "blocked").length;
    const label = (icon, text) => h_flex().gap(6).items_center().child(svg(`mods/workspace-chrome/${icon}.svg`).size(13)).child(text);
    return h_flex().size_full().px(14).gap(16).items_center().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.8).text_color(t.muted)
      // Which machine you're on, in its sidebar colour.
      .child(label(space?.machine ? "server" : "monitor", space?.machine ?? "This computer").text_color(machineColor(space?.machine)).font_medium())
      // Click the branch to switch it (the branch-switch picker); a folder of
      // repos has no single branch, so it offers the picker instead.
      .child(label("branch", space?.branch || "Switch branch").id("branch-switch").cursor_pointer().rounded(4).px(4)
        .hover(s => s.bg(t.hover).text_color(t.foreground)).on_click(() => run("mod.open", { name: "branch-switch" })))
      .child(h_flex().gap(6).items_center().child(div().size(6).rounded(3).bg(t.dim)).child(`${list.length} ${list.length === 1 ? "agent" : "agents"}`)
        .when(needs > 0, el => el.child(div().text_color(t.blocked).child(`· ${needs} ${needs === 1 ? "needs" : "need"} you`))))
      .child(this.forwards(t) ?? div())
      .child(div().flex_1())
      .child(div().id("palette").text_color(t.dim).on_click(() => run("app.palette")).child(this.hint(t)));
  }
}
