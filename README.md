# Moi: a Herdr layout for working with coding agents

A dark, quiet [Herdr](https://herdr.dev) layout for spending the day talking to coding agents. Spaces and agents
on the left, the agent's terminal in the middle, and a side panel with Files, Changes, Pull requests and
Actions on the right. Files open in a real editor, in their own tab or beside the agent.

![Moi](preview.png)

*The picture is a drawing with made-up projects.*

## Install

    git clone https://github.com/IlhamBachtiarIrfani/herdr-moi-layout
    sh herdr-moi-layout/install.sh

Then pick **Moi** in Herdr's Settings > Look (`ctrl-shift-l` switches back). Start Herdr once before installing,
so it has written its own `keys.json`. The script is safe to run again. It:

- copies `layouts/` and `mods/` into `~/.config/herdr-app`, first backing up any mod of yours with the same name
  into `backup-moi-<time>/`;
- adds the pack's keys (`tools/keys.json`) you don't have yet, and lists the ones where you already use the key;
- installs `usagebar` for the usage meters, [senna-lang/herdr-agent-usage](https://github.com/senna-lang/herdr-agent-usage)
  v0.5.32, checked against its published SHA256 (an existing `~/.local/bin/usagebar` is kept);
- builds the pull request helper from the Go source in `mods/branch-pr/helper` (needs Go 1.23+; the panel also
  needs `gh auth login`);
- builds file icons from Flow Icons if you own it and have it in VS Code or Cursor (`tools/flow-icons.py`);
  otherwise the panels draw their own;
- runs `herdr-app check` on every mod.

The layout brings its own look: Graphite, 12 px terminal text, a 336 px sidebar and a 440 px side panel.

## What's in it

- `better-sidebar-estro`: spaces (with their tabs and branches) and agents. Spaces fold from a chevron on each
  row, and one in the tab bar folds them all. A space with a blocked agent never stays folded.
- `agent-usage`: Claude, Codex and agy usage meters at the bottom of the sidebar.
- `better-tabs`: the top bar, with buttons for the side panel. By default tabs live only in the sidebar and the bar
  shows "space / tab"; the layout's Tabs option (Settings > Look) brings the tab row back.
- `better-changes`: the pane header: file name, folder and the pane's +/- changes.
- `better-files`: the Files tree, with a short VS Code style right-click menu (open beside, rename, delete,
  new file, copy path, send to agent).
- `source-control`: a VS Code style Changes panel for every repo under the space's folder, worktrees under their
  repo, with a Graph tab (`git-graph`) and diffs (`git-diff`).
- `branch-pr`: open pull requests, grouped by repo in a folder of repos.
- `quick-actions`: the Actions tab: scripts, Makefile targets and commands.
- `status-branch`: the status bar. Click the branch to switch (`branch-switch`).
- `file-editor`: the editor. Markdown opens rendered; images, PDFs, SVG and HTML show as previews. Unsaved
  text survives closing and restarting. Save, Preview and History buttons.
- `editor-links`: Cmd-click a path in a terminal (`src/x.js:10`) to open it at that line.
- `remote-links`: Cmd-click a `localhost` link in another machine's terminal to open it here through an ssh
  tunnel; the bottom bar shows open forwards, and its list closes them.
- `better-config`: the settings dialog (the sliders button in the sidebar footer).
- `git-graph` and `git-diff`: the graph button on each repo in Changes, and the diffs it opens.

## What the mods can do on your machine

Mods are trusted code. Before installing, know that:

- Almost every mod runs programs: `git` for the panels, `gh` for pull requests, `find` for
  file lists, `open`/`osascript` (`gio` on Linux) to reveal and trash files, a browser for HTML previews.
- `agent-usage` runs `usagebar`, which reads your agents' local session files and asks their providers for your
  usage limits with your signed-in accounts.
- `branch-pr` reaches GitHub (through `gh`).
- The editor and Files read and write files in your projects, and the editor's previews run ImageMagick,
  `sips`, Poppler and a headless browser on the files you open.

## Credits and licenses

Most of this pack is other people's work, changed for it. Every mod below was modified for this pack; the
originals are at the links. Their licenses are in `LICENSES/` and in the mod folders.

- [munza/herdr-mods](https://github.com/munza/herdr-mods) (Tawsif Aqib, Apache-2.0): the Estro layout this one
  started from, `better-sidebar-estro`, `better-tabs`, `better-changes`, `better-files`,
  `better-config`, `branch-pr`, and the Go helper in `branch-pr/helper` (copied unchanged from commit `cb75c44`).
- [stefanoginella/herdr-powertools](https://github.com/stefanoginella/herdr-powertools) (Stefano Ginella,
  Apache-2.0): `file-editor`, `editor-links`, `git-diff`, `git-graph` (from `git-panel`).
- [dougcunha/herdr-mods](https://github.com/dougcunha/herdr-mods) (Douglas Cunha, MIT): `quick-actions`.
- [senna-lang/herdr-agent-usage](https://github.com/senna-lang/herdr-agent-usage) (senna, MIT): `agent-usage`.
- [Herdr](https://herdr.dev) (Apache-2.0): `status-branch` is a changed copy of Herdr's `workspace-status`, and
  several mods adapt Herdr's shipped mods.
- `source-control` and `branch-switch` were written for this pack.
