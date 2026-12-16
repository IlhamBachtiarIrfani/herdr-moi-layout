// What the folder, Git and editors say, as plain data. No drawing and no side effects.
export const PER_FOLDER = 500;
export const TOTAL_ROWS = 5000;

// Editors found by app ID, for the header's Open this folder: a Nix or per-user install isn't in /Applications.
// bins: the editor's commands on Linux, first found wins. Arch names Zed's `zeditor`
// (with `zed` too), its own installer `zed`; Code - OSS builds name theirs `code-oss`.
export const EDITORS = [
  { name: "Zed", bundle: "dev.zed.Zed", exe: "Zed.exe", bins: ["zeditor", "zed"] },
  { name: "VS Code", bundle: "com.microsoft.VSCode", exe: "Code.exe", bins: ["code", "code-oss"] },
  { name: "Cursor", bundle: "com.todesktop.230313mzl4w4u92", exe: "Cursor.exe", bins: ["cursor"] },
  { name: "Windsurf", bundle: "com.exafunction.windsurf", exe: "Windsurf.exe", bins: ["windsurf"] },
  { name: "Sublime Text", bundle: "com.sublimetext.4", exe: "sublime_text.exe", bins: ["subl"] },
  // Nova is macOS-only, no Windows or Linux executable
  { name: "Nova", bundle: "com.panic.Nova" },
];

export const baseName = (path) => path.split("/").pop();
export const parentOf = (path) => path.slice(0, path.lastIndexOf("/")) || "/";

// Directories first, each kind by name, the way a file browser reads.
export function sortEntries(entries) {
  return [...entries].sort(
    (a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name),
  );
}

// `git status --porcelain=v1 -z`, keyed by absolute path. `staged` is true when the only
// change is in the index, which is where a diff of it has to look.
// How a path is compared: Git writes forward slashes and its own drive-letter case even on
// Windows, while the tree keeps the folder's own spelling, so marks are stored and looked up
// by this key. A POSIX path comes out unchanged unless its names hold a backslash.
export const markKey = (path) => path.replace(/\\/g, "/").replace(/^[A-Z]:/, (d) => d.toLowerCase());

export function parseStatus(stdout, top) {
  const marks = {};
  for (const entry of stdout.split("\0").filter(Boolean).slice(0, TOTAL_ROWS)) {
    const xy = entry.slice(0, 2);
    const untracked = xy === "??";
    marks[markKey(`${top}/${entry.slice(3)}`)] = {
      mark: untracked || xy.includes("A") ? "A" : xy.includes("U") ? "U" : xy.includes("D") ? "D" : "M",
      staged: !untracked && xy[0] !== " " && xy[1] === " ",
    };
  }
  return marks;
}

// A folder holds a change if any changed file is inside it.
export const holdsChange = (marks, folder) => {
  const prefix = `${markKey(folder)}/`;
  return Object.keys(marks).some((path) => path.startsWith(prefix));
};
