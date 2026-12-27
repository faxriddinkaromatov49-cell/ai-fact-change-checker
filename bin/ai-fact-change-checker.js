#!/usr/bin/env node
"use strict";
const fs = require("fs");
const { checkGit, checkFiles, UserError } = require("../src/git.js"), report = require("../src/report.js");

const HELP = `ai-fact-change-checker: did the edit change a number, a date, a link or a quotation?

  ai-fact-change-checker                      working tree against the last commit
  ai-fact-change-checker --from main          against a branch, tag or commit
  ai-fact-change-checker --from v1 --to v2    one commit against another
  ai-fact-change-checker old.md new.md        two files, no git needed
  ai-fact-change-checker -- 'docs/*.md' app.js   only these paths (git pathspecs, any text file)

  --strict       new facts fail too
  --no-new       do not list new facts
  --json         for programs
  --github       annotations for a pull request
  --version, --help

Exit code: 0 all old facts are there, 1 some are not, 2 could not check.
A line that contains "ai-fact-change-checker-ignore" is skipped.`;

function parse(argv) {
  const o = { paths: [], files: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { o.paths = argv.slice(i + 1); break; }
    else if (a === "--from" || a === "--to") { if (!argv[i + 1] || argv[i + 1].startsWith("-")) throw new UserError(`${a} needs a commit, branch or tag`); o[a.slice(2)] = argv[++i]; }
    else if (a === "-h" || a === "--help") o.help = true;
    else if (["--strict", "--no-new", "--json", "--github", "--version"].includes(a)) o[a.slice(2)] = true;
    else if (a.startsWith("-")) throw new UserError(`unknown option ${a}. See ai-fact-change-checker --help`);
    else o.files.push(a);
  }
  return o;
}
function main() {
  if (process.argv[2] === "hook") {
    try {
      const out = require("../src/hook.js").hook(JSON.parse(fs.readFileSync(0, "utf8")));
      if (out) console.log(JSON.stringify(out));
    } catch (e) { if (process.env.AI_FACT_CHANGE_CHECKER_DEBUG) console.error(e); }
    return 0;
  }
  const o = parse(process.argv.slice(2));
  if (o.help) return console.log(HELP), 0;
  if (o.version) return console.log(require("../package.json").version), 0;
  if (o.files.length && (o.files.length !== 2 || o.from || o.to)) throw new UserError("give two files (old, new), or put paths behind --");
  const r = o.files.length ? checkFiles(...o.files) : checkGit({ cwd: process.cwd(), from: o.from, to: o.to, paths: o.paths });
  if (o.json) console.log(report.json(r));
  else {
    const color = !process.env.NO_COLOR && (process.stdout.isTTY || !!process.env.FORCE_COLOR);
    if (o.github && r.findings.length) console.log(report.github(r));
    console.log(report.text(r, { color, quietNew: o["no-new"] }));
  }
  return r.findings.some((x) => o.strict || report.isBad(x)) ? 1 : r.skipped.length ? 2 : 0;
}
try { process.exitCode = main(); }
catch (e) { console.error("ai-fact-change-checker: " + (e instanceof UserError ? e.message : e.stack)); process.exitCode = 2; }
