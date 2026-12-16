// Parsing Git's output for discovery, with no Herdr calls, so tests can run it.

// Every worktree of the repository at `root`, its own folder included. Prunable ones are left out.
export function parseWorktrees(text) {
  const out = [];
  for (const record of text.split("\0\0")) {
    const fields = record.split("\0").filter(Boolean);
    const path = fields.find((f) => f.startsWith("worktree "))?.slice(9);
    if (path && !fields.some((f) => f.startsWith("prunable") || f === "bare")) out.push(path);
  }
  return out;
}

// The linked worktrees: every listed folder but the first, which is the main working tree.
export function linkedWorktrees(text) {
  const first = text.split("\0\0")[0].split("\0").find((f) => f.startsWith("worktree "))?.slice(9);
  return parseWorktrees(text).filter((p) => p !== first);
}

// How a repository stands: branch, ahead, behind and how many files changed.
export function parseGlance(text) {
  const out = { branch: null, upstream: null, ahead: 0, behind: 0, count: 0 };
  for (const rec of text.split("\0")) {
    if (rec.startsWith("# branch.head ")) out.branch = rec.slice(14);
    else if (rec.startsWith("# branch.upstream ")) out.upstream = rec.slice(18);
    else if (rec.startsWith("# branch.ab ")) {
      const [a, b] = rec.slice(12).split(" ");
      out.ahead = Math.abs(Number(a)) || 0;
      out.behind = Math.abs(Number(b)) || 0;
    } else if (/^[12u?] /.test(rec)) out.count++;
  }
  if (out.branch === "(detached)") out.branch = "detached";
  return out;
}


// The panel's list: each found repo with its worktrees right after it. A linked worktree found by
// the folder scan stands in for its main repo (the first in its worktree list), so it never sorts
// ahead of its main repo on its own.
export function orderRepos(bases, lists) {
  const repos = [], linked = new Set();
  bases.forEach((root, i) => {
    const all = lists[i].all.length ? lists[i].all : [root];
    for (const r of all) if (!repos.includes(r)) repos.push(r);
    if (!all.includes(root) && !repos.includes(root)) repos.push(root);
    for (const r of lists[i].linked) linked.add(r);
  });
  return { repos, linked };
}
