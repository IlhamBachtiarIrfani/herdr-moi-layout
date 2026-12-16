// The POSIX commands macOS uses as they are, and other POSIX platforms can share:
// directory listing. Each returns { program, args }.

// --- Directory listing ---
// Wire contract (every platform): NUL-delimited kind/name pairs, .git skipped,
// UTF-8, at most perFolder + 1 entries (one past the cap, so overflow is visible). Missing folder → non-zero exit + stderr.

function listingSh(perFolder) {
  return `n=0; for p in "$1"/* "$1"/.[!.]* "$1"/..?*; do [ -e "$p" ] || [ -L "$p" ] || continue; name=\${p##*/}; [ "$name" = .git ] && continue; if [ -d "$p" ]; then kind=d; else kind=f; fi; printf "%s\\0%s\\0" "$kind" "$name"; n=$((n+1)); [ "$n" -gt ${perFolder} ] && break; done; test -d "$1"`;
}

export const posix = {
  listing: (path, perFolder) => ({ program: "sh", args: ["-c", listingSh(perFolder), "files", path] }),
};
