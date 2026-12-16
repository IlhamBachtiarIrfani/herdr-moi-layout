# My Herdr setup

`~/.config/herdr-app`, tracked: my layouts (`moi-layout`, based on munza's Estro, is the daily one), keys, settings, themes and
mods. Herdr's own files (shipped mods and layouts, window state, `data/`, type files) are ignored:
Herdr writes them on every start.

## Roll back

    git log --oneline            # find a good point
    git checkout <commit> -- .   # files change live; Herdr redraws within a second
    # or undo one file: git checkout -- layouts/moi-layout.json

Escape hatch if a layout breaks the window: `ctrl-alt-shift-escape`.

## Use on another device

1. Install Herdr and start it once (it writes its own files), then quit it.
2. In `~/.config/herdr-app`:

        git init -b main && git remote add origin git@github.com:IlhamBachtiarIrfani/herdr-moi-layout.git
        git fetch origin && git checkout -f -B main origin/main

3. Build the two helpers that aren't tracked (needs Go 1.23+ and `gh auth login`):

        git clone --depth 1 https://github.com/munza/herdr-mods /tmp/herdr-mods
        (cd /tmp/herdr-mods/branch-pr && go -C helper run ./install --update)
        (cd /tmp/herdr-mods/branch-issue && go -C helper run ./install --update)
        git checkout -- mods/branch-pr mods/branch-issue   # the installer overwrites local changes

4. Start Herdr and pick the `moi-layout` layout.

## What's in the pack

The pack is the `moi-layout` layout plus the mods it uses. `moi-layout` is based on munza's Estro. It has a sidebar
(spaces, agents, usage), tabs across the top, the terminal where the agent runs, a side panel with
Files / Changes / Pull requests / Actions, and a status bar.

### Opening files

- Click a file in Files: it opens in its own tab, in the editor, ready to type. Click it again and that tab is selected.
- Markdown opens rendered. Images, PDFs, SVG and HTML show as previews.
- Right-click a file, then Open beside: it opens in an editor pane to the right of the current tab, next to the agent's terminal.
- Cmd-click a file path in a terminal, for example `src/x.js:10`: the file's tab opens at that line.
- Search, Go to file and Project search open files the same way.
- Unsaved text survives closing the tab and restarting.
- A file opened beside keeps its own unsaved text, separate from the same file opened in its own tab.
- The editor's action row has Save, Preview and History buttons.

### Mods

Mods I changed from the original author's version say so below. Updating or reinstalling one overwrites my changes.

In the layout:

- `better-sidebar-estro`: the sidebar lists (spaces, tabs, agents) and footer. Changed: spaces fold from a chevron on each row, and one in the tab bar folds them all. A space with a blocked agent never stays folded.
- `better-tabs`: the tab bar at the top.
- `agent-usage`: usage meters for Claude, Codex and agy in the sidebar.
- `better-files`: the Files tree in the side panel.
- `source-control`: my own Changes panel (a VS Code style changes list, with a Graph tab).
- `better-changes`: the changes list in the main area.
- `branch-pr`: the Pull requests tab. Changed: no Branch view, just open PRs. In a folder of repos it groups PRs under each repo. In such a folder it also follows the repo chosen in Source Control.
- `quick-actions`: the Actions tab, and the Quick Actions dialog for scripts and commands.
- `status-branch`: the status bar. Changed: click the branch to open the branch picker.

Opened from the panels or the palette:

- `file-editor`: the editor, with Save, Preview and History.
- `editor-links`: makes Cmd-click on a file path in a terminal open the file.
- `go-to-file`: quick open by file name.
- `better-search`: search popup.
- `project-search`: search and replace across the project.
- `git-graph`: the Graph tab, a clone of Herdr's `git-panel`. Changed: the author's name shows beside the initials when the row is wide.
- `git-diff`: diff view.
- `branch-switch`: the branch picker (Cmd-Alt-B).
- `branch-issue`: GitHub issues for the branch. Changed: in a folder of repos it follows the repo chosen in Source Control.
- `new-project`: the dialog that adds a project.
- `open-vscode`: the Open in VS Code dialog.
- `better-config`: the settings dialog.
- `excalidraw`: Excalidraw drawing popup.
- `agent-usage-tabs`: a clone of Herdr's `tabs` mod, used by the usage meters.
- `file-icons`: the file icons (see File icons below).

## File icons (Flow Icons)

The Files/Changes/Search panels use Flow Icons (Dim), a paid VS Code pack, so the icons are not in this repo.
On a new device, install Flow Icons in VS Code or Cursor (with your license), then run:

    python3 tools/flow-icons.py dim
