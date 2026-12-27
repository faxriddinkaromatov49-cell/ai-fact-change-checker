"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("fs"), os = require("os"), path = require("path");
const { spawnSync, execFileSync } = require("child_process");
const BIN = path.join(__dirname, "../bin/ai-fact-change-checker.js");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "ff-data-"));

function repo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ff-"));
  const git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.org", "-c", "commit.gpgsign=false", ...a], { cwd: dir, encoding: "utf8" });
  const write = (f, s) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); };
  const save = (m) => { git("add", "-A"); git("commit", "-qm", m); };
  git("init", "-q", "-b", "main");
  for (const [f, s] of Object.entries(files)) write(f, s);
  save("one");
  const run = (args = [], input, cwd = dir) => { const r = spawnSync(process.execPath, [BIN, ...args], { cwd, input, encoding: "utf8", env: { ...process.env, NO_COLOR: "1", CLAUDE_PLUGIN_DATA: data } }); return { code: r.status, out: r.stdout, err: r.stderr }; };
  const hook = (hook_event_name, session_id, more) => { const r = run(["hook"], JSON.stringify({ hook_event_name, session_id, cwd: dir, ...more })); assert.equal(r.code, 0); return r.out ? JSON.parse(r.out) : null; };
  return { dir, git, write, save, run, hook };
}

test("working tree, commits, exit codes", () => {
  const r = repo({ "a.md": "It costs 36 months.\n", "docs/ünï b.md": "Eight: 8 cars.\n", "app.js": "const a = 5;\n" });
  assert.equal(r.run().code, 0);
  r.write("a.md", "It costs 38 months.\n");
  r.write("docs/ünï b.md", "Eight: 9 cars.\n");
  r.write("app.js", "const a = 6;\n");
  const x = r.run();
  assert.equal(x.code, 1);
  assert.match(x.out, /36 months → 38 months/);
  assert.match(x.out, /docs\/ünï b\.md/);
  assert.doesNotMatch(x.out, /app\.js/);
  assert.match(r.run(["--", "app.js"]).out, /5 → 6/);
  assert.equal(r.run([], "", path.join(r.dir, "docs")).out.match(/→/g).length, 2, "from a subfolder the whole repository is checked");
  r.save("two");
  assert.equal(r.run().code, 0);
  assert.equal(r.run(["--from", "HEAD~1", "--to", "HEAD"]).code, 1);
  assert.equal(r.run(["--from", "nope"]).code, 2);
  assert.equal(r.run(["--from", "--output=x"]).code, 2);
  assert.equal(r.run(["--bogus"]).code, 2);
});
test("renamed, deleted and new files", () => {
  const r = repo({ "a.md": "It costs 36 months.\n", "b.md": "There are 8 cars.\n" });
  r.git("mv", "a.md", "c.md");
  assert.equal(r.run().code, 0);
  fs.rmSync(path.join(r.dir, "b.md"));
  assert.match(r.run().out, /lost .*8/);
  r.write("b.md", "There are 8 cars.\n");
  r.write("new.md", "Now 77 more.\n");
  assert.equal(r.run().code, 0);
  assert.equal(r.run(["--strict"]).code, 1);
});
test("two files, json, annotations", () => {
  const r = repo({ "a.md": "It costs 36 months.\n", "b.md": "It costs 38 months.\n" });
  assert.equal(r.run(["a.md", "b.md"]).code, 1);
  const j = JSON.parse(r.run(["a.md", "b.md", "--json"]).out);
  assert.equal(j.ok, false);
  assert.deepEqual(j.findings[0].old, { file: "b.md", line: 1, kind: "number", text: "36 months" });
  assert.match(r.run(["a.md", "b.md", "--github"]).out, /^::error file=b\.md,line=1,title=ai-fact-change-checker%3A changed::36 months → 38 months/);
});
test("hook: speaks once, also after a commit, and not about what was there before", () => {
  const r = repo({ "a.md": "It costs 36 months.\nThere are 8 cars.\n" });
  r.write("a.md", "It costs 37 months.\nThere are 8 cars.\n");
  assert.equal(r.hook("SessionStart", "s1"), null);
  assert.equal(r.hook("Stop", "s1"), null);
  r.write("a.md", "It costs 37 months.\nThere are 9 cars.\n");
  r.save("the agent commits");
  const h = r.hook("Stop", "s1");
  assert.equal(h.decision, "block");
  assert.match(h.reason, /8 → 9/);
  assert.doesNotMatch(h.reason, /36/);
  assert.equal(r.hook("Stop", "s1"), null);
  assert.match(r.hook("Stop", "other") ? "spoke" : "silent", /silent/);
});
test("hook: the start is what the files said, not what the commit said", () => {
  const r = repo({ "a.md": "It took 78 days.\n", "b.md": "x\n" });
  r.write("a.md", "It took 80 days.\n");
  r.write("new.md", "We saw 500 birds.\n");
  r.hook("SessionStart", "d1");
  r.write("a.md", "It took 81 days.\n");
  r.write("new.md", "We saw 900 birds.\n");
  const h = r.hook("Stop", "d1");
  assert.match(h.reason, /80 days → 81 days/);
  assert.match(h.reason, /500 → 900/);
  r.hook("SessionStart", "d2");
  r.write("a.md", "It took 78 days.\n");
  assert.match(r.hook("Stop", "d2").reason, /81 days → 78 days/, "back to the commit is a change too");
});
test("hook: amend, one look per turn, repository without commits", () => {
  const r = repo({ "a.md": "It took 77 days.\n" });
  r.hook("SessionStart", "e1");
  r.write("a.md", "It took 78 days.\n");
  r.git("commit", "-qa", "--amend", "-m", "x");
  assert.equal(r.hook("Stop", "e1", { stop_hook_active: true }), null);
  assert.match(r.hook("Stop", "e1").reason, /77 days → 78 days/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ff-empty-"));
  execFileSync("git", ["init", "-q"], { cwd: dir });
  fs.writeFileSync(path.join(dir, "a.md"), "5 cats\n");
  assert.equal(spawnSync(process.execPath, [BIN], { cwd: dir }).status, 0);
});
test("what cannot be read is not called fine", () => {
  const r = repo({ "a.md": "5 cats\n" });
  r.write("a.md", "5 cats\0\n");
  assert.equal(r.run().code, 2);
  assert.equal(r.run(["--", "nonexist*"]).code, 2);
  assert.equal(r.run(["a.md", "a.md"]).code, 2);
});
test("hook: never in the way", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ff-nogit-"));
  for (const input of [JSON.stringify({ hook_event_name: "Stop", session_id: "x", cwd: dir }), "not json", ""]) {
    const r = spawnSync(process.execPath, [BIN, "hook"], { cwd: dir, input, encoding: "utf8" });
    assert.equal(r.status, 0);
    assert.equal(r.stdout, "");
  }
});
