"use strict";
/* How much does ai-fact-change-checker catch, and how often does it cry wolf?
   node bench/bench.js DIR [seed]     DIR: any folder with .md files
   Every trial damages (or only rearranges) one real file and asks ai-fact-change-checker about it. Damage is done with plain
   string surgery that knows nothing about how ai-fact-change-checker finds facts, so its blind spots count against it. */
const fs = require("fs"), path = require("path");
const { extract } = require("../src/extract.js"), { compare } = require("../src/compare.js");

let seed = Number(process.argv[3] || 1);
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const files = fs.readdirSync(process.argv[2], { recursive: true }).map((f) => path.join(process.argv[2], f)).filter((f) => /\.md$/i.test(f) && fs.statSync(f).isFile()).sort();
const texts = files.map((f) => fs.readFileSync(f, "utf8")).filter((s) => (s.match(/\d/g) || []).length > 20)
  .map((s) => { if (s.length <= 40000) return s; const i = Math.floor(rnd() * (s.length - 40000)); return s.slice(s.indexOf("\n", i) + 1, i + 40000); }); // a 40 kB window of long files

const splice = (s, at, len, by) => s.slice(0, at) + by + s.slice(at + len);
const bad = (a, b) => {
  const f = (s) => extract(s, "a.md").map((x) => ({ ...x, file: "a.md" }));
  return compare(f(a), f(b)).filter((x) => x.type !== "new");
};
const all = (s, re) => [...s.matchAll(re)];
const DAMAGE = {
  "one digit changed": (s) => { const m = pick(all(s, /\d/g)); return splice(s, m.index, 1, String((+m[0] + 1 + Math.floor(rnd() * 9)) % 10)); },
  "one number deleted": (s) => { const m = pick(all(s, /(?<= )\d[\d.,]*(?= )/g)); return m && splice(s, m.index, m[0].length, ""); },
  "two numbers of one line swapped": (s) => {
    const m = pick(all(s, /(?<= )(\d+)( [^\d\n]*[a-z][^\d\n]* )(\d+)(?= )/g).filter((m) => m[1] !== m[3]));
    return m && splice(s, m.index, m[0].length, m[3] + m[2] + m[1]);
  },
  "one link altered": (s) => { const m = pick(all(s, /https?:\/\/[^\s<>()"'`\]]*[a-z]{4}/g)); return m && splice(s, m.index + m[0].length - 1, 1, m[0].endsWith("x") ? "y" : "x"); }
};
const blocks = (s) => s.split(/\n{2,}/);
const HARMLESS = {
  "two paragraphs change places": (s) => { const b = blocks(s), i = Math.floor(rnd() * b.length), j = Math.floor(rnd() * b.length); if (/```/.test(b[i] + b[j])) return null; [b[i], b[j]] = [b[j], b[i]]; return b.join("\n\n"); },
  "lines wrapped at 60": (s) => { const b = blocks(s), i = b.findIndex((x, k) => k >= rnd() * b.length && /^[A-Z][^|`]{120,}$/.test(x)); if (i < 0) return null; b[i] = b[i].replace(/\s+/g, " ").replace(/(.{40,60}) /g, "$1\n"); return b.join("\n\n"); },
  "a filler sentence added": (s) => { const b = blocks(s); b.splice(Math.floor(rnd() * b.length), 0, "This part is explained in more detail further below."); return b.join("\n\n"); },
  "thousands regrouped": (s) => { const t = s.replace(/(?<![\w.,/#-])([1-9]\d{1,2})(\d{3})(?![\w.,/#-])/, "$1,$2"); return t === s ? null : t; }
};
const N = Number(process.env.N || 15);
console.log(`${texts.length} files, ${texts.reduce((n, s) => n + s.length, 0)} characters, seed ${process.argv[3] || 1}\n`);
for (const [title, set, word] of [["Damage", DAMAGE, "caught"], ["Harmless edits", HARMLESS, "false alarms"]]) {
  console.log(title);
  for (const [name, fn] of Object.entries(set)) {
    let n = 0, hit = 0; const show = [];
    for (const s of texts) for (let i = 0; i < N; i++) {
      const t = fn(s);
      if (t == null || t === s) continue;
      n++;
      const f = bad(s, t);
      if (f.length) hit++;
      if (process.env.SHOW === name && !!f.length === (set === HARMLESS) && show.length < 12) {
        let k = 0; while (s[k] === t[k]) k++;
        show.push("    " + JSON.stringify(s.slice(Math.max(0, k - 40), k + 40)) + " => " + JSON.stringify(t.slice(k, k + 20)) + " " + f.slice(0, 2).map((x) => `${x.type}:${x.old.raw}/${x.now?.raw}`).join(","));
      }
    }
    console.log(`  ${name.padEnd(34)} ${String(hit).padStart(4)} of ${String(n).padEnd(5)} ${word}  ${n ? ((100 * hit) / n).toFixed(1) : "-"}%`);
    if (show.length) console.log(show.join("\n"));
  }
}
