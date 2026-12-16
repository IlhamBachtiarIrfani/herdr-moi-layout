#!/usr/bin/env python3
"""Build mods/better-icons (the file-icon pack the Files/Changes/Search mods read) from the
Flow Icons VS Code extension you have installed. Flow Icons is a paid pack, so the result is
not committed: run this again on each machine.

    python3 tools/flow-icons.py [dim|deep|dawn|you]      (default: dim)
"""
import glob, json, os, shutil, sys

theme = sys.argv[1] if len(sys.argv) > 1 else "dim"
found = sorted(glob.glob(os.path.expanduser("~/.*/extensions/thang-nm.flow-icons-*")))
if not found:
    sys.exit("Flow Icons extension not found under ~/.vscode or ~/.cursor")
ext = found[-1]
src = json.load(open(f"{ext}/{theme}.json"))
out = os.path.join(os.environ.get("HERDR_APP_HOME") or os.path.expanduser("~/.config/herdr-app"), "mods/better-icons")
shutil.rmtree(out, ignore_errors=True)
os.makedirs(f"{out}/icons")

defs = src["iconDefinitions"]
used = set()

def use(i):
    used.add(i)
    return i

# Flow maps some files only by VS Code language: give those extensions their language's icon.
LANG_EXT = {"typescript": ["ts", "mts", "cts"], "typescriptreact": ["tsx"], "javascript": ["js", "mjs", "cjs"],
            "javascriptreact": ["jsx"], "python": ["py"], "go": ["go"], "rust": ["rs"], "json": ["json"],
            "jsonc": ["jsonc"], "markdown": ["md"], "yaml": ["yml", "yaml"], "shellscript": ["sh", "bash", "zsh"],
            "html": ["html", "htm"], "css": ["css"], "scss": ["scss"], "java": ["java"], "ruby": ["rb"],
            "php": ["php"], "sql": ["sql"], "xml": ["xml"], "dockerfile": [], "terraform": ["tf", "tfvars"],
            "toml": ["toml"], "c": ["c", "h"], "cpp": ["cpp", "hpp", "cc"], "csharp": ["cs"], "swift": ["swift"],
            "kotlin": ["kt"], "lua": ["lua"], "vue": ["vue"], "svelte": ["svelte"], "dart": ["dart"]}

def section(s):
    exts = {k.lower(): use(v) for k, v in s.get("fileExtensions", {}).items()}
    for lang, icon in s.get("languageIds", {}).items():
        for e in LANG_EXT.get(lang, []):
            exts.setdefault(e, use(icon))
    names = {k.lower(): use(v) for k, v in s.get("fileNames", {}).items()}
    folders = {k.lower(): use(v) for k, v in s.get("folderNames", {}).items()}
    opened = {}
    for k, v in s.get("folderNamesExpanded", {}).items():
        if k.lower() in folders:
            opened[folders[k.lower()]] = use(v)
    if s.get("folder") and s.get("folderExpanded"):
        opened[use(s["folder"])] = use(s["folderExpanded"])
    if s.get("file"):
        use(s["file"])
    return {"file": s.get("file"), "folder": s.get("folder"), "fileExtensions": exts,
            "fileNames": names, "folderNames": folders, "open": opened}

table = section(src)
light = section(src.get("light", {}))
table["light"] = {k: light[k] for k in ("fileExtensions", "fileNames", "folderNames")}
table["open"].update(light["open"])

for i in used:
    path = defs.get(i, {}).get("iconPath")
    if path:
        shutil.copy(os.path.join(ext, path), f"{out}/icons/{i}.svg")
json.dump(table, open(f"{out}/icons.json", "w"))
json.dump({"title": "Better Icons (Flow " + theme.capitalize() + ")", "place": "none"}, open(f"{out}/mod.json", "w"))
print(f"{len(used)} icons from {os.path.basename(ext)} ({theme}) -> {out}")
