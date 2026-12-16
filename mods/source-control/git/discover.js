// Which repositories the panel lists for a folder, and how each one stands at a glance.
// Discovery is copied from Herdr's git-panel (ops.js `below` / `around`), plus every worktree
// of each repository found, wherever it lives.
import { exec, home } from "herdr";
import { sh } from "./sh.js";
import { parseWorktrees, linkedWorktrees, parseGlance, orderRepos } from "./parse.js";

const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
const DEPTH = 6;
// ponytail: caps the list; a folder with more repos shows the first ones only.
export const MOST = 40;

// Folders that hold a `.git`, up to $2 deep, skipping package and cache folders (git-panel's BELOW).
const BELOW = 'find -L "$1" -maxdepth "$2" \\( -name node_modules -o -name .venv -o -name venv -o -name target -o -name vendor -o -name uploads -o -name Library -o -name .cache -o -name .Trash \\) -prune -o -name .git -print -prune 2>/dev/null | head -n 80';
const plain = (p) => p.replace(/\\/g, "/").replace(/(.)\/+$/, "$1").toLowerCase();
// A home folder or the top of a disk is too much to search.
const tooWide = (dir) => {
  const d = plain(dir);
  return d === "/" || d === "/root" || d === plain(home() ?? "") || /^\/(users|home)\/[^/]+$/.test(d)
    || /^[a-z]:(\/users\/[^/]+)?$/.test(d) || /^\/\/[^/]+(\/[^/]+)?$/.test(d);
};

const git = (args, cwd, on) => exec("git", [...READ, ...args], { cwd, on, timeout: 10000 }).catch(() => null);

async function top(dir, on) {
  const r = await git(["rev-parse", "--show-toplevel"], dir, on);
  return r?.code === 0 ? r.stdout.trim() : null;
}

async function below(dir, on) {
  if (tooWide(dir)) return [];
  try {
    const r = await sh(["-c", BELOW, "source-control", dir, String(DEPTH)], { on, timeout: 10000 });
    return r.stdout.split("\n").filter((l) => l.endsWith("/.git")).map((l) => l.slice(0, -5)).filter((d) => d && d !== dir).sort();
  } catch { return []; }
}

// The repositories `root` is inside of, outermost first, at most three.
async function around(root, on) {
  const out = [];
  let dir = root;
  for (let i = 0; i < 3; i++) {
    const up = dir.slice(0, dir.lastIndexOf("/"));
    if (!up || tooWide(up)) break;
    const t = await top(up, on);
    if (!t || t === dir || out.includes(t)) break;
    out.unshift(t);
    dir = t;
  }
  return out;
}

async function worktrees(root, on) {
  const r = await git(["worktree", "list", "--porcelain", "-z"], root, on);
  return r?.code === 0 ? { all: parseWorktrees(r.stdout), linked: linkedWorktrees(r.stdout) } : { all: [], linked: [] };
}

// { here, repos: [root], linked: Set of worktree roots } for the folder: the repos around and below it, and each one's worktrees
// right after it. `here`: the repo the folder is in, or null.
export async function discover(cwd, on) {
  const here = await top(cwd, on);
  const [outside, inside] = await Promise.all([here ? around(here, on) : [], below(here ?? cwd, on)]);
  const bases = [...outside, ...(here ? [here] : []), ...inside].slice(0, MOST);
  const lists = [];
  for (let i = 0; i < bases.length; i += 4) lists.push(...(await Promise.all(bases.slice(i, i + 4).map((r) => worktrees(r, on)))));
  const { repos, linked } = orderRepos(bases, lists);
  return { here, repos: repos.slice(0, MOST), linked };
}

export async function glance(root, on) {
  const r = await git(["status", "--porcelain=v2", "--branch", "-z", "--no-renames", "--untracked-files=all"], root, on);
  return r?.code === 0 ? parseGlance(r.stdout) : null;
}
