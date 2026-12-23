// The commands behind New File, New Folder, Rename and Delete, each { program, args }.
// File names only ever arrive as arguments ($1, $2, argv), never inside a script.
// The sh ones run on any POSIX machine, this one or another; exit 3 means "already there".
export const EXISTS = 3;

const sh = (script, ...paths) => ({ program: "sh", args: ["-c", script, "sh", ...paths] });
const taken = `{ [ -e "$1" ] || [ -L "$1" ]; } && exit ${EXISTS}`;

export const newFile = (path) => sh(`${taken}; mkdir -p -- "$(dirname -- "$1")" && : > "$1"`, path);
export const newFolder = (path) => sh(`${taken}; mkdir -p -- "$1"`, path);
// A name that differs only in case is the same file on macOS, and is allowed.
export const rename = (from, to) =>
  sh(`{ [ -e "$2" ] || [ -L "$2" ]; } && ! [ "$1" -ef "$2" ] && exit ${EXISTS}; mv -- "$1" "$2"`, from, to);
// This computer: to the Trash, through gio on Linux and Finder on macOS. A disk without a
// Trash is an error the dialog shows, never a permanent delete.
export const trash = (path, platform) => platform === "linux" ? { program: "gio", args: ["trash", "--", path] } : ({
  program: "osascript",
  args: ["-e", "on run argv", "-e", "set f to POSIX file (item 1 of argv)", "-e", 'tell application "Finder" to delete f', "-e", "end run", path],
});
// Another machine: there is no Trash to go to.
export const remove = (path) => ({ program: "rm", args: ["-rf", "--", path] });
