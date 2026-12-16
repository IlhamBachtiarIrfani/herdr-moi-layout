// Every mod that opens files carries a byte-identical copy of file-editor/open-file.js.
import assert from "node:assert";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const mods = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const canon = readFileSync(join(mods, "file-editor", "open-file.js"));
const openers = ["better-files", "better-search", "go-to-file", "project-search", "editor-links", "git-graph", "git-diff"];
for (const m of openers) {
  const p = join(mods, m, "open-file.js");
  assert(existsSync(p), `${m}: open-file.js missing`);
  assert(readFileSync(p).equals(canon), `${m}: open-file.js differs from file-editor's`);
}
// Nobody else drives the editor by hand: no `file-editor.open`, and no split/new tab of it without the helper.
function* js(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules") continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* js(p);
    else if (e.name.endsWith(".js")) yield p;
  }
}
for (const m of readdirSync(mods)) {
  if (m === "file-editor" || !existsSync(join(mods, m)) || !readdirSync(join(mods, m)).length) continue;
  const has = existsSync(join(mods, m, "open-file.js"));
  for (const f of js(join(mods, m))) {
    const t = readFileSync(f, "utf8");
    if (!f.endsWith("/open-file.js")) assert(!/file-editor\.open\b/.test(t), `${f}: file-editor.open`);
    if (!has && t.includes('"file-editor"') && /pane\.split|tab\.new/.test(t)) assert.fail(`${f}: opens file-editor without open-file.js`);
  }
}
console.log("copies ok");
