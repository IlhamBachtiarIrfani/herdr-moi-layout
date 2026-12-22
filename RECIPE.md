# Moi

A dark, quiet layout for spending the day talking to coding agents, used with the mouse. Spaces and agents sit in a
sidebar on the left, the agent's terminal fills the middle edge to edge, flat, and a side panel on the right switches
between Files, Changes, Pull requests and Actions. Files open in a real editor tab, or in a pane beside the agent, and
a status bar shows the branch.

![Moi](preview.png)

## What you see

Left to right, at zoom 1, in the layout's theme (Graphite: chrome `#101114`, panes `#17191d`,
borders `#ffffff18`, accent `#96b2d7`). The layout draws its own title bar; macOS window buttons sit at 12, 16.

- **Sidebar**, 336 px (240 to 480; it never folds: no fold button, no key), on `chrome`:
  - 46 px top strip: the Herdr mark and name, and a search button; draggable to move the window.
  - **Spaces**: one row per space with a color dot, its name and its branch on the right; its tabs listed under it.
    The shown space has the `selected` fill. Spaces fold from a chevron on each row.
  - **Agents**, with a count in the heading, grouped under Needs you, Done, Working and Idle: one row per agent with
    a status mark, its program, and its space and tab on the right.
  - **Usage**, 204 px: one line per limit (Claude 5 h, week, Codex, agy), a percentage and a 5 px bar.
  - 37 px footer: new space and settings.
- **Work column**:
  - 42 px **top bar** on `chrome`. By default (layout option `tabs: "sidebar"`) it shows "space / tab" where the
    tabs would be, and tabs live under their space in the sidebar. With `tabs: "top"` it is a tab bar, browser style: the space's tabs in one row that scrolls sideways, each 220 px
    with no gap between them and a thin line between inactive ones. The shown tab is open at the bottom, in the
    panes' `background`, and sits right on the pane below. A status dot for agents, `+`, then Files, Changes, PRs
    and Actions buttons on the right and a panel toggle (36 px). Draggable to move the window.
  - **Body**, no padding and no rounded corners (only the tabs keep 8 px top corners): main and the side panel touch the tab bar, the window edges and
    each other, with a 1 px `border` line between them.
    - **Main**: the active tab's panes, square, `background` fill, no border or focus line; split panes are
      separated by a 1 px gap that shows the block's `border` background. A 30 px header on top (`better-changes`): the
      program's icon, the pane name or the open file's name, its folder in grey, and +/- counts.
    - **Side panel**, 440 px (280 to 900), a stack of four: Files (tree), Changes (VS Code style: commit box,
      Changes and Staged groups, one section per repo under the space's folder), Pull requests, Actions. Each
      panel is flat (`background`, no border or corners).
  - 28 px **status bar**: branch and ahead/behind on the left, space and folder on the right.

## How it behaves

- **Agent statuses**, in the sidebar, tab dots and pane headers: working = a spinning `working` ring (`#e5c07b` in the
  drawing), blocked = `blocked` red, under Needs you, done = `done` blue, idle = `idle` grey. A space with a blocked agent
  unfolds itself and won't stay folded.
- **Clicks**: a space or agent row shows it; a tab button shows that tab; the panel buttons switch the side panel
  (clicking the shown one hides the panel); the branch in the status bar opens the branch picker.
- **Files**: click a file to open it in its own tab (the tab is named after the file; clicking again selects it).
  Right-click for Open, Open Beside, Reveal in Finder, Send to Agent…, Show Diff (changed files), Copy Path,
  Copy Relative Path, Rename…, Delete; folders get New File…, New Folder… and Open in Terminal. Rename, new and delete
  ask in the panel's own small dialog. Delete moves to the Trash on macOS and Linux (`gio trash`).
- **Editor**: one file per pane. Markdown opens rendered; images, PDF, SVG, HTML and CSV preview. Save, Preview and
  History buttons. Unsaved text survives closing the tab and restarting; a file opened beside keeps its own text.
- **Cmd-click** a path in a terminal (`src/app.ts:42`) opens it at that line.
- **Changes**: lists edited and staged files only, as VS Code does; unpushed commits show as ↑N beside the branch.
  It refreshes when the repo changes and every 10 s, without flicker; a worktree is listed under its main repo.
  At most 200 files are drawn per group.
- **Keys** (optional, from the README): branch picker, search, project search, go to file, quick actions, settings,
  and the editor's save/find/format keys.

## Built from

- `layouts/moi-layout.json` (cloned from munza's Estro): root `row`, `titlebar: "none"`, `background: "canvas"`,
  `terminal_padding: [14, 12]`, `link_handlers: ["editor-links", "remote-links"]`.
  - `sidebar` column (`chrome`, not resizable): `brand` (`better-sidebar-estro`, `view: "brand"`), `sidebar-lists`
    (`better-sidebar-estro`, `view: "lists"`), `usage` (`agent-usage`, `providers: ["claude","codex","agy"]`),
    `sidebar-footer` (`better-sidebar-estro`, `view: "footer"`).
  - `work` column: `tabs-row` row with `tabs` (`better-tabs`, `buttons` whose actions show `panel-body` children)
    (no panel show/hide button); `work-body` row (1 px `border` divider, no padding) with `main`
    (`{ "tab": "active" }`, pane frame above, header mod `better-changes`) and `panel` column holding the
    `panel-body` stack (`better-files`, `source-control`, `branch-pr`, `quick-actions`); `status`
    (`status-branch`); `quick-actions-runner` (`quick-actions`, `part: "status"`, 0 px, runs actions).
- Opened by those: `file-editor` (editor pane or tab), `git-graph`, `git-diff`, `branch-switch`, `better-config`.
  Nothing in the pack is reached only by a key: every part opens from something you click.
- Every file opener goes through `mods/file-editor/open-file.js` (one copy per mod, kept identical). The editor finds
  its own pane by the tab's name or the `file-editor.shown` shared entry, since a mod pane can't read its pane id.
- Shared state: `file-editor.shown`, `file-editor.goto`, `pane-heads` (what pane headers show), `projects.location`.
- Commands: `tab.new {mod, props}`, `pane.split {mod, props}`, `tab.select`, `space.select`, `layout.toggle`,
  `layout.select`, `mod.open`.
- Programs: `git`, `gh`, `sh`, `open`, `osascript`, `sips`, `magick`, `pdftoppm`, a headless browser for
  HTML previews; `usagebar` for usage, the `herdr-pr` helper for pull requests.
- Art: `layouts/moi-layout.svg`, a drawing with made-up names; mod icons are in their folders.

## Watch out

- Needs Herdr 0.1.21 or later. Built and used on macOS; Trash, Reveal in Finder and image previews (`sips`) are
  macOS paths, with fallbacks elsewhere.
- `branch-pr` shows nothing useful until its Go helper is built from `helper/` into `bin/`
  (`install.sh` does it; `bin/` is not in the repo).
- `agent-usage` needs `~/.local/bin/usagebar` from senna-lang/herdr-agent-usage (`install.sh` fetches v0.5.32); a
  different path goes in `mods/agent-usage/local.json` (`binary`). Its config is always the mod's own
  `usagebar/config.toml`, so percentages show what is used.
- File icons come from a `mods/better-icons` pack when present; otherwise the panels draw their own.
- The Changes panel follows the focused pane's folder: a terminal that `cd`s into another project changes what it
  shows.
- HTML previews in the browser may load scripts, styles and fonts from the web but images, requests and frames only
  from the project; dotfiles and links to them are never served.
- The layout sets Graphite and 12 px terminal text. Defaults follow the author's setup: flat Changes list,
  side-by-side diffs, spaces sorted by name.

## Done when

- `herdr-app check` passes for every folder in `mods/`, and `layout.switch {name: "moi-layout"}` shows the layout
  with no `layout.error`.
- The sidebar lists spaces and agents; an agent that asks for input moves under Needs you with a red mark.
- The tab bar's Files, Changes, PRs and Actions buttons switch the side panel, and the panel toggle hides it.
- Clicking a file in Files opens it in a tab named after the file; Open Beside puts it in a pane next to the
  terminal; editing, closing and reopening keeps the unsaved text.
- Cmd-clicking `README.md:3` in a terminal opens the file at line 3.
- In a git repo with an edited file, Changes lists it with its +/- counts; after committing, it leaves the list and
  ↑1 shows beside the branch.
- Clicking the branch in the status bar opens the branch picker.
