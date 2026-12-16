# Moi: a Herdr layout for working with coding agents

A dark, quiet [Herdr](https://herdr.dev) layout for spending the day talking to coding agents. Spaces and agents
on the left, the agent's terminal in the middle, and a side panel with Files, Changes, Pull requests and
Actions on the right. Files open in a real editor, in their own tab or beside the agent.

![Moi](preview.png)

*The picture is a drawing with made-up projects.*

## Install

1. Copy `layouts/moi-layout.json` and `layouts/moi-layout.svg` into `~/.config/herdr-app/layouts/`, and every
   folder in `mods/` into `~/.config/herdr-app/mods/`. Don't overwrite mods of yours with the same name:
   rename the new one and its references instead.
2. Optional helpers (each panel works without them, minus that feature):
   - **Pull requests and issues** (`branch-pr`, `branch-issue`) need Go 1.23+ and `gh auth login`:

         git clone --depth 1 https://github.com/munza/herdr-mods /tmp/herdr-mods
         (cd /tmp/herdr-mods/branch-pr && go -C helper run ./install --update)
         (cd /tmp/herdr-mods/branch-issue && go -C helper run ./install --update)

     The installer also copies its own version of those two mods; copy this pack's `mods/branch-pr` and
     `mods/branch-issue` back afterwards.
   - **Usage meters** (`agent-usage`) need the `usagebar` program in `~/.local/bin`, built by
     [senna-lang/herdr-agent-usage](https://github.com/senna-lang/herdr-agent-usage)'s
     `scripts/herdr-app-install.sh install`. Then copy this pack's `mods/agent-usage` back over its own.
   - **File icons:** install munza's `better-icons` mod for Material icons. Without it the panels draw their own.
3. Merge these keys into your `~/.config/herdr-app/keys.json` (ask before replacing keys you already use):

```json
{
  "global": {
    "cmd-alt-b": "mod.open:branch-switch",
    "cmd-alt-p": "mod.open:better-search",
    "cmd-shift-f": "project-search.toggle",
    "f4": "project-search.next",
    "shift-f4": "project-search.prev",
    "cmd-o": "mod.open:go-to-file",
    "alt-q": "mod.open:quick-actions",
    "cmd-alt-,": "mod.open:better-config"
  },
  "mod:file-editor": {
    "cmd-shift-f": "file-editor.search-project",
    "cmd-s": "file-editor.save",
    "ctrl-w": "file-editor.close",
    "cmd-w": "file-editor.close",
    "cmd-f": "file-editor.find",
    "cmd-alt-f": "file-editor.replace",
    "cmd-g": "file-editor.find-next",
    "cmd-shift-g": "file-editor.find-prev",
    "escape": "file-editor.escape",
    "cmd-shift-v": "file-editor.preview",
    "ctrl-shift-v": "file-editor.preview",
    "cmd-b": "file-editor.bold",
    "cmd-i": "file-editor.italic",
    "cmd-e": "file-editor.code",
    "cmd-k": "file-editor.link",
    "cmd-shift-x": "file-editor.strike",
    "cmd-shift-8": "file-editor.bullets",
    "cmd-shift-7": "file-editor.numbers",
    "cmd-shift-9": "file-editor.tasks",
    "cmd-/": "file-editor.comment",
    "alt-up": "file-editor.line-up",
    "alt-down": "file-editor.line-down",
    "cmd-shift-d": "file-editor.duplicate",
    "cmd-d": "file-editor.next-same",
    "alt-f3": "file-editor.next-change",
    "alt-shift-f3": "file-editor.prev-change"
  },
  "mod:file-editor > Input": {
    "cmd-shift-f": "file-editor.search-project",
    "cmd-f": "file-editor.find",
    "ctrl-w": "file-editor.close",
    "cmd-w": "file-editor.close",
    "cmd-shift-v": "file-editor.preview",
    "ctrl-shift-v": "file-editor.preview"
  },
  "mod:project-search": {
    "alt-up": "project-search.older",
    "alt-down": "project-search.newer"
  },
  "mod:project-search > Input": {
    "cmd-shift-f": "project-search.toggle",
    "down": "project-search.list",
    "tab": "project-search.tab",
    "shift-tab": "project-search.back-tab"
  },
  "mod:go-to-file > Input": {
    "up": "go-to-file.up",
    "down": "go-to-file.down"
  }
}
```

4. Pick **Moi** in Settings > Look, or run `herdr-app do layout.switch '{"name":"moi-layout"}'`.
   `ctrl-shift-l` switches back to your own layout.

## What's in it

- `better-sidebar-estro`: spaces (with their tabs and branches) and agents. Spaces fold from a chevron on each
  row, and one in the tab bar folds them all. A space with a blocked agent never stays folded.
- `agent-usage`: Claude, Codex and agy usage meters at the bottom of the sidebar.
- `better-tabs`: the tab bar, with buttons for the side panel.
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
- `go-to-file`, `better-search`, `project-search`: quick open, search, and search and replace.
- `branch-issue`: GitHub and Linear issues for the branch. `better-config`: the settings dialog.
  `agent-usage-tabs`: used by the usage meters.

## What the mods can do on your machine

Mods are trusted code. Before installing, know that:

- Almost every mod runs programs: `git` for the panels, `gh` for pull requests and issues, `rg`/`find` for
  search, `open`/`osascript` to reveal and trash files, a browser for HTML previews.
- `agent-usage` runs `usagebar`, which reads your agents' local session files and asks their providers for your
  usage limits with your signed-in accounts.
- `branch-pr` and `branch-issue` reach GitHub (through `gh`) and Linear.
- The editor, Files and search read and write files in your projects, and the editor's previews run ImageMagick,
  `sips`, Poppler and a headless browser on the files you open.

## Credits and licenses

Most of this pack is other people's work, changed for it. Every mod below was modified for this pack; the
originals are at the links. Their licenses are in `LICENSES/` and in the mod folders.

- [munza/herdr-mods](https://github.com/munza/herdr-mods) (Tawsif Aqib, Apache-2.0): the Estro layout this one
  started from, `better-sidebar-estro`, `better-tabs`, `better-changes`, `better-files`, `better-search`,
  `better-config`, `branch-pr`, `branch-issue`.
- [stefanoginella/herdr-powertools](https://github.com/stefanoginella/herdr-powertools) (Stefano Ginella,
  Apache-2.0): `file-editor`, `editor-links`, `git-diff`, `git-graph` (from `git-panel`), `go-to-file`,
  `project-search`.
- [dougcunha/herdr-mods](https://github.com/dougcunha/herdr-mods) (Douglas Cunha, MIT): `quick-actions`.
- [senna-lang/herdr-agent-usage](https://github.com/senna-lang/herdr-agent-usage) (senna, MIT): `agent-usage`,
  `agent-usage-tabs`.
- [Herdr](https://herdr.dev) (Apache-2.0): `status-branch` is a changed copy of Herdr's `workspace-status`, and
  several mods adapt Herdr's shipped mods.
- `source-control` and `branch-switch` were written for this pack.
