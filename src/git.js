"use strict";
const { execFileSync } = require("child_process"), fs = require("fs"), path = require("path");
const { extract } = require("./extract.js"), { compare } = require("./compare.js");

const CONTENT = /\.(md|mdx|markdown|txt|rst|adoc|tex|html?|csv|tsv|json)$/i;
const NOT_CONTENT = /(^|\/)(node_modules|vendor|dist|build)\/|(^|\/)(package(-lock)?|composer|tsconfig[^/]*|jsconfig|manifest|\.[^/]*)\.json$|(^|\/)(requirements[^/]*|robots|CMakeLists)\.txt$|\.min\./i;
const MAX_BYTES = 5e6;

class UserError extends Error {}

const git = (cwd, args, opts = {}) =>
  execFileSync("git", ["-c", "core.quotepath=off", ...args], { cwd, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"], ...opts });

function root(cwd) {
  try { return git(cwd, ["rev-parse", "--show-toplevel"]).trim(); }
  catch (e) { throw new UserError(e.code === "ENOENT" ? "git was not found" : "this is not a git repository. To compare two files: ai-fact-change-checker old.md new.md"); }
}
function commit(cwd, ref) {
  try { return git(cwd, ["rev-parse", "--verify", "--quiet", "--end-of-options", ref + "^{commit}"]).trim(); }
  catch {
    if (ref === "HEAD") return git(cwd, ["hash-object", "-t", "tree", "--stdin"], { input: "", stdio: "pipe" }).trim(); // no commit yet: compare with nothing
    throw new UserError(`git does not know "${ref}"`);
  }
}

function decode(buf) {
  if (buf.length > MAX_BYTES) return null;
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.toString("utf16le");
  return buf.subarray(0, 8000).includes(0) ? null : buf.toString("utf8");
}

/* Facts of every content file that differs between a commit and the working tree (or a second commit).
   start: { file: facts } for files that already differed from the commit when a session began (hook.js). */
function gitFacts({ cwd, from = "HEAD", to = null, paths = [], start = {} }) {
  const top = root(cwd), a = commit(cwd, from), b = to ? commit(cwd, to) : null;
  const spec = paths.length ? ["--", ...paths] : [];
  const wanted = (f) => (paths.length ? true : CONTENT.test(f) && !NOT_CONTENT.test(f));
  const list = (s) => s.split("\0").filter(Boolean);
  const names = list(git(cwd, ["diff", "--name-only", "--no-renames", "--no-ext-diff", "-z", a, ...(b ? [b] : []), ...spec]));
  if (!b) names.push(...list(git(cwd, ["ls-files", "--others", "--exclude-standard", "--full-name", "-z", ...(spec.length ? spec : ["--", ":/"])])));
  if (paths.length && !names.length && !git(cwd, ["ls-files", "--cached", "--others", "--exclude-standard", ...spec]) && !git(cwd, ["ls-tree", "-r", "--name-only", "--full-tree", a]).split("\n").some((f) => paths.includes(f)))
    throw new UserError(`no file matches ${paths.join(" ")}`);
  const files = [...new Set([...names, ...Object.keys(start)])].filter(wanted).sort();
  const before = [], after = [], skipped = [];
  for (const f of files) {
    const show = (c) => { try { return git(top, ["show", `${c}:${f}`], { encoding: null }); } catch { return null; } };
    const disk = () => {
      const p = path.join(top, f);
      try { return fs.lstatSync(p).isFile() ? fs.readFileSync(p) : null; } catch { return null; }
    };
    const known = Object.hasOwn(start, f);
    if (known) for (const x of start[f]) before.push({ ...x, file: f });
    for (const [buf, into] of [[known ? null : show(a), before], [b ? show(b) : disk(), after]]) {
      if (!buf) continue;
      const s = decode(buf);
      if (s === null) { skipped.push(f); continue; }
      for (const x of extract(s, f)) into.push(Object.assign(x, { file: f }));
    }
  }
  return { files: files.filter((f) => !skipped.includes(f)), skipped: [...new Set(skipped)], before: before.filter((x) => !skipped.includes(x.file)), after: after.filter((x) => !skipped.includes(x.file)), from: a };
}
function checkGit(o) {
  const r = gitFacts(o);
  return result(r);
}
function checkFiles(oldFile, newFile) {
  const read = (f) => {
    let s = null;
    try { s = decode(fs.readFileSync(f)); } catch { throw new UserError(`cannot read ${f}`); }
    if (s === null) throw new UserError(`${f} is binary or over 5 MB`);
    return s;
  };
  const before = extract(read(oldFile), oldFile), after = extract(read(newFile), newFile);
  for (const x of [...before, ...after]) x.file = newFile;
  return result({ files: [newFile], skipped: [], before, after });
}
function result(r) {
  return { files: r.files, skipped: r.skipped, facts: r.before.filter((f) => f.kind !== "word").length, findings: compare(r.before, r.after) };
}
module.exports = { gitFacts, checkGit, checkFiles, commit, git, UserError };
