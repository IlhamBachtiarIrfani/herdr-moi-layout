// Makefile targets of the target terminal's folder, as read-only actions (not saved in the list).
// Found from git's index, not by walking folders: in a repo, its tracked Makefiles under the folder;
// in a folder of repos (sapa), the tracked Makefiles of each direct subfolder that is a repo, plus
// the folder's own. Untracked Makefiles are not shown. ponytail: depth 4 and 60 files are fixed.

import { exec } from "herdr";
import { shq } from "./vars.js";

const SH = String.raw`mk() { git -C "$1" ls-files -- Makefile makefile GNUmakefile '*/Makefile' '*/makefile' '*/GNUmakefile' 2>/dev/null | awk -F/ 'NF <= 4'; }
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then mk .
else
  for f in Makefile makefile GNUmakefile; do [ -f "$f" ] && echo "$f"; done
  for d in */; do [ -e "$d.git" ] && mk "$d" | sed "s|^|$d|"; done
fi | awk -F/ '{ print NF "\t" $0 }' | LC_ALL=C sort -k1,1n -k2 | cut -f2- | head -n 60 | while IFS= read -r f; do grep -E '^[A-Za-z0-9][A-Za-z0-9_./-]*([[:space:]]+[A-Za-z0-9][A-Za-z0-9_./-]*)*[[:space:]]*::?([^=]|$)' "$f" | sed "s|^|$f	|"; done
exit 0`;

/** Parses "dir/Makefile<TAB>a b: deps" lines into [{ dir, target }], in file order, each once. */
export function parseTargets(text) {
  const out = [], seen = new Set();
  for (const line of String(text ?? "").split("\n")) {
    const tab = line.indexOf("\t");
    if (tab < 0) continue;
    const file = line.slice(0, tab), dir = file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : "";
    for (const target of line.slice(tab + 1).split(":")[0].trim().split(/\s+/)) {
      const k = `${dir}\0${target}`;
      if (!target || seen.has(k)) continue;
      seen.add(k);
      out.push({ dir, target });
    }
  }
  return out;
}

/**
 * The actions of the Makefile targets for a target terminal: [] on Windows, without a Makefile, or in a
 * folder too wide to scan (the home folder or /, as the Changes panel does).
 */
export async function makeActions(target, ctx) {
  const plain = (p) => String(p ?? "").replace(/\/+$/, "");
  if (!target?.folder || ctx.windows || plain(target.folder) === "" || plain(target.folder) === plain(ctx.values.home)) return [];
  const r = await exec("sh", ["-c", SH], { cwd: target.folder, on: target.machine ?? undefined, timeout: 8000 }).catch(() => null);
  if (!r || r.code !== 0) return [];
  return parseTargets(r.stdout).map(({ dir, target: t }) => ({
    id: `make:${dir}:${t}`,
    name: dir ? `${dir}/${t}` : `make ${t}`,
    icon: "play",
    source: "inline",
    script: dir ? `make -C ${shq(dir)} ${shq(t)}` : `make ${shq(t)}`,
    file: "",
    where: "tab",
    confirm: false,
    filter: "",
    pinned: false,
    shell: "auto",
    make: true,
    dir,
    target: t,
  }));
}
