import assert from "node:assert/strict";
import { parseWorktrees, parseGlance } from "../git/parse.js";
assert.deepEqual(
  parseWorktrees("worktree /a\0HEAD 1\0branch refs/heads/main\0\0worktree /a/.worktrees/dev\0HEAD 2\0branch refs/heads/dev\0\0worktree /gone\0HEAD 3\0prunable gitdir file points to non-existent location\0\0"),
  ["/a", "/a/.worktrees/dev"]);
assert.deepEqual(
  parseGlance("# branch.oid abc\0# branch.head main\0# branch.upstream origin/main\0# branch.ab +2 -3\0" + "1 .M N... 100644 100644 100644 x y a.js\0? new.md\0u UU N... 1 1 1 1 a b c c.js\0"),
  { branch: "main", upstream: "origin/main", ahead: 2, behind: 3, count: 3 });
assert.deepEqual(parseGlance("# branch.oid (initial)\0# branch.head (detached)\0"), { branch: "detached", upstream: null, ahead: 0, behind: 0, count: 0 });
console.log("parse ok");

import { linkedWorktrees } from "../git/parse.js";
{
  const t = "worktree /r\0HEAD a\0branch refs/heads/main\0\0worktree /r/wt\0HEAD b\0branch refs/heads/x\0\0";
  assert.deepEqual(linkedWorktrees(t), ["/r/wt"]);
  assert.deepEqual(linkedWorktrees("worktree /bare\0bare\0\0worktree /wt\0HEAD b\0\0"), ["/wt"]);
  console.log("linked ok");
}

import { orderRepos } from "../git/parse.js";
{
  // A linked worktree found by the folder scan sorts before its main repo by name; it must still
  // be listed right after its main repo.
  const bases = ["/p/ml-ecs", "/p/sarana-ml", "/p/sarana-other"];
  const lists = [
    { all: ["/p/sarana-ml", "/p/ml-ecs"], linked: ["/p/ml-ecs"] },
    { all: ["/p/sarana-ml", "/p/ml-ecs"], linked: ["/p/ml-ecs"] },
    { all: ["/p/sarana-other"], linked: [] },
  ];
  assert.deepEqual(orderRepos(bases, lists).repos, ["/p/sarana-ml", "/p/ml-ecs", "/p/sarana-other"]);
  // A worktree whose main repo wasn't found keeps its place.
  assert.deepEqual(orderRepos(["/x/wt"], [{ all: ["/elsewhere/main", "/x/wt"], linked: ["/x/wt"] }]).repos, ["/elsewhere/main", "/x/wt"]);
  console.log("order ok");
}
