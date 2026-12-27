"use strict";
/* File names and texts may hold control characters or start like a command for the GitHub runner. */
const safe = (s) => s.replace(/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu, "\ufffd");
const fileName = (f) => (/^[\p{L}\p{N}_./]/u.test(f) ? "" : "./") + safe(f);
const clip = (s, n = 70) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const where = (f) => `${fileName(f.file)}:${f.line}`;
const near = (f) => {
  const w = [...f.before.slice(0, 4)].reverse().join(" ") + " ▢ " + f.after.slice(0, 4).join(" ");
  return f.before.length + f.after.length ? clip(w.trim().replace(/#/g, "…"), 60) : "";
};
const isBad = (x) => x.type !== "new";

/* Two long texts: show the place where they part, not their equal beginnings. */
function parting(a, b) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const from = a.lastIndexOf(" ", Math.max(0, i - 20)) + 1;
  return from > 0 && Math.max(a.length, b.length) > 70 ? [a, b].map((s) => clip("…" + s.slice(from))) : [clip(a), clip(b)];
}
function lineOf(x) {
  const [o, n] = x.old && x.now ? parting(safe(x.old.raw), safe(x.now.raw)) : [x.old && clip(safe(x.old.raw)), x.now && clip(safe(x.now.raw))];
  return { changed: `${o} → ${n}`, swapped: `${o} ⇄ ${n}`, lost: `${o}`, new: `${n}` }[x.type];
}

function text(result, { color = false, quietNew = false } = {}) {
  const c = (code, s) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
  const paint = { changed: "31", swapped: "35", lost: "33", new: "36" };
  const bad = result.findings.filter(isBad), fresh = result.findings.filter((x) => !isBad(x)), out = [];
  let last = "";
  for (const x of quietNew ? bad : result.findings) {
    const f = x.old || x.now, at = x.now && x.type !== "swapped" ? x.now : f;
    if (f.file !== last) { out.push((last ? "\n" : "") + c("1", fileName(f.file))); last = f.file; }
    out.push(`  ${c(paint[x.type], x.type.padEnd(8))} ${c("2", ("line " + at.line).padEnd(9))} ${lineOf(x)}`);
    if (f.kind !== "quote" && f.kind !== "link" && near(f)) out.push(" ".repeat(21) + c("2", near(f)));
  }
  if (out.length) out.push("");
  const total = result.facts, files = result.files.length;
  const count = `${total} fact${total === 1 ? "" : "s"} in ${files} changed file${files === 1 ? "" : "s"}`;
  if (bad.length) out.push(c("31;1", `✗ ${bad.length} no longer say${bad.length === 1 ? "s" : ""} what ${bad.length === 1 ? "it" : "they"} said`) + ` (${count})`);
  else out.push(c("32;1", result.skipped.length ? "every old fact is still there in what could be read" : "✓ every old fact is still there") + ` (${count})`);
  if (fresh.length) out.push(c("36", `  ${fresh.length} new: check where ${fresh.length === 1 ? "it comes" : "they come"} from`));
  if (result.skipped.length) out.push(c("33", `  not checked (binary or over 5 MB): ${result.skipped.map(fileName).join(", ")}`));
  return out.join("\n");
}

const slim = (f) => f && { file: f.file, line: f.line, kind: f.kind, text: f.raw };
const json = (r) => JSON.stringify({ ok: !r.findings.some(isBad), files: r.files, skipped: r.skipped, facts: r.facts, findings: r.findings.map((x) => ({ type: x.type, old: slim(x.old), now: slim(x.now) })) }, null, 2);

/* Annotations in a pull request. Text from files is escaped, so a file cannot write commands of its own. */
const esc = (s) => s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A"), escP = (s) => esc(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
const github = (r) => r.findings.map((x) => {
  const f = x.now || x.old;
  return `::${isBad(x) ? "error" : "notice"} file=${escP(f.file)}${x.now ? `,line=${f.line}` : ""},title=${escP("ai-fact-change-checker: " + x.type)}::${esc(lineOf(x))}`;
}).join("\n");

module.exports = { text, json, github, isBad, lineOf, where };
