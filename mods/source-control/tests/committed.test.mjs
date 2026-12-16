import assert from "node:assert/strict";
import { readCommitted } from "../git/reads.js";

// A fake `git` answering the calls readCommitted makes, for a branch with no upstream.
const fake = (onRemotes) => async (args) => {
  const a = args.join(" ");
  const ok = (stdout) => ({ code: 0, stdout });
  if (a.includes("@{u}")) return { code: 128, stdout: "" };
  if (a.startsWith("symbolic-ref")) return ok("origin/main\n");
  if (a.startsWith("rev-list HEAD --not --remotes")) return ok(onRemotes ? "" : "c3\n");
  if (a.startsWith("rev-parse --verify c3^")) return ok("c2\n");
  if (a.startsWith("merge-base")) return ok("base\n");
  if (a.startsWith("rev-parse --verify HEAD")) return ok("c3\n");
  if (a.includes("--numstat")) return ok(a.includes("c2") ? "1\t0\tnew.js\0" : "1\t0\tnew.js\0" + "5\t1\told.js\0");
  if (a.includes("--name-status")) return ok(a.includes("c2") ? "A\0new.js\0" : "A\0new.js\0M\0old.js\0");
  if (a.startsWith("rev-list")) return ok(a.includes("c2") ? "c3\n" : "c3\nc1\n");
  return { code: 1, stdout: "" };
};

// Merged and pushed elsewhere (say into develop): nothing is unpushed, so no Committed list.
assert.equal(await readCommitted(fake(true), null, 200), null);
// One commit on no remote branch: only its file is listed, not everything since main.
const c = await readCommitted(fake(false), null, 200);
assert.deepEqual(c.files.map((f) => f.path), ["new.js"]);
assert.equal(c.total, 1);
console.log("committed ok");
