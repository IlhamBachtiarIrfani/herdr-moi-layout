// Pure logic of the Agent Usage panel: report data in, display data out.
// No herdr or gpui imports, so `node --test` can run it (model.test.js).
// main.js holds the view and the herdr calls.

// The program and arguments that run usagebar with the panel's config dir.
// herdr-app's exec() takes no environment, so a POSIX host sets
// HERDR_PLUGIN_CONFIG_DIR through /usr/bin/env. Windows has no /usr/bin/env:
// a .exe binary gets usagebar's leading --config-dir flag instead.
export function usagebarCommand(paths, args) {
  const { binary, configDir } = paths;
  if (/\.exe$/i.test(binary)) return { command: binary, args: ["--config-dir", configDir, ...args] };
  return { command: "/usr/bin/env", args: [`HERDR_PLUGIN_CONFIG_DIR=${configDir}`, binary, ...args] };
}

// Provider families as usagebar names them; icons from herdr-app's program table.
export const FAMILIES = {
  claude: { name: "Claude", icon: "icons/claude.svg", tint: false },
  codex: { name: "Codex", icon: "icons/codex.svg", tint: false },
  opencode: { name: "OpenCode", icon: "icons/opencode.svg", tint: true },
  grok: { name: "Grok", icon: "icons/grok.svg", tint: true },
  agy: { name: "Antigravity", icon: "icons/antigravity.svg", tint: false },
  kilo: { name: "Kilo Code", icon: "mods/agent-usage/usage.svg", tint: true },
  devin: { name: "Devin", icon: "mods/agent-usage/usage.svg", tint: true },
};
// herdr-app program keys that differ from usagebar's agent ids.
export const AGENT_IDS = { antigravity: "agy", "cursor-agent": "cursor" };

// Bar colours by the report's colour band.
export const bandColors = (t) => ({ high: t.ansi2, mid: t.ansi3, low: t.ansi1 });

// A bar's fill as a width; the report's fraction is clamped to 0-100%.
export const fillWidth = (w) => `${Math.round(Math.max(0, Math.min(1, w.barFill)) * 1000) / 10}%`;

// The report's empty-list wording ("(no agent panes open)") as a title.
export const emptyTitle = (message) => message.replace(/^\((.*)\)$/, "$1").replace(/^./, (c) => c.toUpperCase());

export const clock = (ms) => new Date(ms).toTimeString().slice(0, 5);
export const tilde = (path, homeDir) => (path && homeDir && path.startsWith(homeDir) ? "~" + path.slice(homeDir.length) : path ?? "");
export const sourceText = (source, homeDir) => (!source || source === "none" ? "no source" : tilde(source, homeDir));

export function ago(ms, now) {
  const min = Math.max(0, Math.round((now - ms) / 60000));
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  return h < 48 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
}

// The open agent panes, in the shape `--panes` takes. `agents` and `panes`
// are herdr-app's agents() and panes() lists.
export function openPanes(agents, panes) {
  const byPane = new Map(panes.map((p) => [p.pane, p]));
  return agents.map((a) => {
    const key = a.program?.key ?? a.app ?? "";
    // The pane share names a pane by its tab (or space and tab number when
    // the tab is unnamed); usagebar adds the short terminal address only to
    // tell two panes of one tab apart.
    const label = /^\d+$/.test(a.tab_name ?? "") ? `${a.space_name} ${a.tab_name}` : a.tab_name || a.space_name;
    return { paneId: a.address, agent: AGENT_IDS[key] ?? key, label, cwd: byPane.get(a.pane)?.cwd ?? null };
  }).filter((p) => p.agent);
}

// Other machines' reports joined to this one's: each provider tagged with its
// machine, its percentages turned to this report's used/left wording, and
// placed beside this machine's providers of the same family.
export function mergeReports(local, remotes) {
  const used = local?.limitPercent === "used";
  const extra = remotes.flatMap(({ machine, report }) => (report?.providers ?? []).map((p) => ({
    ...p, machine,
    providerId: `${machine}/${p.providerId}`,
    sameAccountAs: p.sameAccountAs && `${machine}/${p.sameAccountAs}`,
    windows: report.limitPercent === local?.limitPercent ? p.windows : (p.windows ?? []).map((w) => {
      const pct = used ? w.usedPercentage : 100 - w.usedPercentage;
      return { ...w, displayPercent: pct, barFill: pct / 100 };
    }),
  })));
  if (!local || !extra.length) return local;
  const all = [...(local.providers ?? []), ...extra];
  const families = [...new Set(all.map((p) => p.family))];
  return { ...local, providers: families.flatMap((f) => all.filter((p) => p.family === f)) };
}

// "1d 6h", "3h 36m", "12m": time until a reset, as usagebar writes it.
export function untilText(ms) {
  const m = Math.max(0, Math.round(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m % 60}m` : `${m}m`;
}

// One account across refreshes: its provider (with its machine) and its login.
export const accountKey = (p) => (p.identity?.includes("@") ? `${p.family}|${p.identity.toLowerCase()}` : `${p.providerId}|${p.identity ?? ""}`);

// Every open Claude session writes its own last reading to one shared file, so an idle
// session can put back old numbers: a lower percent, or no 5h window. Use within a window
// only grows until it resets, so per account and window the latest reset wins, then the
// highest use; a window a reading leaves out stays until it resets. memory: kept by the caller.
const live = (w, now) => !w.resetsAt || w.resetsAt * 1000 > now;
// Of two readings of one window, a is the truer one: still running, a later reset, else more used.
const truer = (a, b, now) =>
  live(a, now) && (!live(b, now) || (a.resetsAt ?? 0) > (b.resetsAt ?? 0) ||
    (a.resetsAt === b.resetsAt && a.usedPercentage > b.usedPercentage));

export function steadyReport(report, memory, now) {
  if (!report?.providers) return report;
  const better = (old, w) => truer(old, w, now);
  const providers = report.providers.map((p) => {
    const key = accountKey(p);
    const kept = memory.get(key) ?? {};
    const out = {};
    for (const w of p.windows ?? []) {
      const old = kept[w.tag];
      out[w.tag] = old && better(old, w) ? { ...old, resetIn: old.resetsAt ? untilText(old.resetsAt * 1000 - now) : w.resetIn } : w;
    }
    for (const [tag, old] of Object.entries(kept))
      if (!out[tag] && old.resetsAt && live(old, now)) out[tag] = { ...old, resetIn: untilText(old.resetsAt * 1000 - now) };
    memory.set(key, out);
    return { ...p, windows: Object.values(out).sort((a, b) => (a.windowMinutes ?? 0) - (b.windowMinutes ?? 0)) };
  });
  return { ...report, providers };
}

// One login signed in on two machines (or read twice) is one account: one card, each window
// its truest reading. Only logins that are emails join; folders (~/.codex) stay apart.
export function joinAccounts(report, now) {
  if (!report?.providers) return report;
  const byLogin = new Map(), out = [];
  for (const p of report.providers) {
    const login = p.identity?.includes("@") ? `${p.family}|${p.identity.toLowerCase()}` : null;
    const first = login && byLogin.get(login);
    if (!first) {
      const row = { ...p, windows: [...(p.windows ?? [])] };
      if (login) byLogin.set(login, row);
      out.push(row);
      continue;
    }
    for (const w of p.windows ?? []) {
      const i = first.windows.findIndex((x) => x.tag === w.tag);
      if (i === -1) first.windows.push(w);
      else if (truer(w, first.windows[i], now)) first.windows[i] = w;
    }
    first.windows.sort((a, b) => (a.windowMinutes ?? 0) - (b.windowMinutes ?? 0));
    if (p.status === "ok" || first.status === "no-data") first.status = p.status;
    first.fetchedAtMs = Math.max(first.fetchedAtMs ?? 0, p.fetchedAtMs ?? 0);
    first.inUse = first.inUse !== false || p.inUse !== false;
  }
  return { ...report, providers: out };
}

// Entries shown as rows (a second dir signed into an account already
// listed folds into that row), each account a card of its own.
export function groupAccounts(report) {
  // Providers with nothing on this machine (usagebar's inUse) never show.
  const providers = (report?.providers ?? []).filter((p) => p.inUse !== false);
  const alsoIn = new Map();
  for (const p of providers) {
    if (!p.sameAccountAs) continue;
    alsoIn.set(p.sameAccountAs, [...(alsoIn.get(p.sameAccountAs) ?? []), p.profileLabel || p.label]);
  }
  return providers.filter((p) => !p.sameAccountAs)
    .map((p) => ({ family: p.family, members: [{ ...p, alsoIn: alsoIn.get(p.providerId) ?? [] }] }));
}

// A lone account is headed by its provider (a profile label such as
// "codex" is just the account's name and adds nothing on its own).
export function groupName(g) {
  const first = g.members[0];
  return g.members.length > 1 ? first.groupLabel || FAMILIES[g.family]?.name || first.label : FAMILIES[g.family]?.name ?? first.label;
}

export const accountTitle = (p) => p.profileLabel || p.accountLabel || p.label;

// The line right of an account: its login or home, and the dirs sharing it.
export function hint(p, homeDir) {
  const identity = p.family === "claude" || p.identity?.includes("@") ? p.identity : tilde(p.identity, homeDir);
  return [identity, ...p.alsoIn.map((label) => `also ${label}`)].filter(Boolean).join(" · ");
}

export const percentWord = (report) => (report?.limitPercent === "used" ? "used" : "left");

// The per-pane token split line, or null when there is nothing to show.
export function shareLine(p, enabled) {
  const share = enabled ? (p.paneActivity?.panes ?? []) : [];
  if (!share.length) return null;
  return { tag: `${p.paneActivity.tag} share`, text: share.map((s) => `${s.label} ${Math.round(s.sharePercent)}%`).join(" · ") };
}

// Nothing recorded yet is a normal state, not a problem: say when it fills in.
export function noDataText(p, homeDir) {
  const agent = FAMILIES[p.family]?.name ?? p.label;
  return p.home ? `No usage yet · updates when ${agent} runs in ${tilde(p.home, homeDir)}` : "No usage yet";
}

// The source / freshness line under an account.
export function metaText(p, now, homeDir) {
  const stale = p.status === "stale";
  const parts = stale
    ? [`stale ~${p.staleMinutes}m ago`, sourceText(p.source, homeDir)]
    : p.windows.length ? [sourceText(p.source, homeDir), `updated ${ago(p.fetchedAtMs, now)}`] : [sourceText(p.source, homeDir)];
  return parts.join(" · ");
}

// A note split into text and `code` parts: odd entries are code.
export const calloutParts = (note) => note.split("`");

// The heading's warning badge: a limit of a day or longer (a 5h one resets soon anyway) that runs
// out before its reset at the current pace; the longest such window wins, then the soonest.
// { tag, short, minutes, resetIn }, or null. Full windows already say "full".
const WARN_MIN_WINDOW = 24 * 60;
export function earliestRunOut(members) {
  let best = null;
  for (const p of members) {
    if (p.status === "stale") continue;
    for (const w of p.windows ?? []) {
      const r = w.runOut;
      if (!r?.emptyBeforeReset || w.usedPercentage >= 100 || !(r.minutesToEmpty > 0)) continue;
      if (!(w.windowMinutes >= WARN_MIN_WINDOW)) continue;
      if (best && (best.window > w.windowMinutes || (best.window === w.windowMinutes && best.minutes <= r.minutesToEmpty))) continue;
      best = { tag: w.tag, short: r.text.replace(/^empty in\s*~?/i, ""), minutes: r.minutesToEmpty, resetIn: w.resetIn, window: w.windowMinutes };
    }
  }
  return best;
}

// The one-line account name in the compact view.
export function compactName(p, g) {
  const family = FAMILIES[g.family]?.name ?? p.label;
  return g.members.length > 1 ? `${family} ${accountTitle(p)}` : p.planType ? `${p.label} ${p.planType}` : p.label;
}

// What the compact view says for an account with no window.
export const compactPlaceholder = (p) => (p.status === "needs-login" ? `run ${p.action}` : p.status === "no-data" ? "no usage yet" : "no data");

export const lowCacheText = (report) =>
  "⚠ low cache performance: " + (report?.lowCachePanes ?? []).map((p) => `${p.label} ${p.hitPercent.toFixed(1)}%`).join(", ");

// The title of the empty state.
export function emptyStateTitle(report, error, all) {
  if (!report) return error ? "No data" : "Loading…";
  if (report.emptyMessage) return emptyTitle(report.emptyMessage);
  return all ? "No usage data yet" : "No agent panes open";
}

export function footerText(updatedAt, busy, everyMs) {
  return updatedAt ? `Updated ${clock(updatedAt)} · every ${everyMs / 1000}s` : busy ? "Loading…" : "";
}

// Claude Code on AWS Bedrock (bedrock_usage.py's report): no limit, so tokens and an estimated cost.
export const tokensText = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}`);
export const costText = (c) => `~$${c >= 100 ? Math.round(c) : c.toFixed(2)}`;
export const showAws = (b) => (b?.week?.tokens ?? 0) > 0;
export function awsRows(b) {
  return [["day", "Today, since midnight", b.today], ["7d", "The last 7 days", b.week]].map(([tag, when, x]) => ({
    tag, tokens: `${tokensText(x.tokens)} tokens`, cost: costText(x.cost),
    hover: `${when}: in ${tokensText(x.input)} · out ${tokensText(x.output)} · cache write ${tokensText(x.cacheWrite)} · cache read ${tokensText(x.cacheRead)}`,
  }));
}
export function awsAbout(b, now) {
  const n = b.sessions;
  return [`${n} session${n === 1 ? "" : "s"} on AWS Bedrock in 7 days${b.lastAtMs ? `, last ${ago(b.lastAtMs, now)}` : ""}`,
    "Cost at Anthropic list prices: an estimate, not the AWS bill"].join("\n");
}

// A failed usagebar run as a one-line message.
export function errorText(message, binary, homeDir) {
  return String(message).includes("No such file")
    ? `usagebar not found at ${tilde(binary, homeDir)}: run scripts/herdr-app-install.sh`
    : String(message);
}

