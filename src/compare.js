"use strict";
/* Compares the facts of an old and a new text. Works on whole sets of files, so a paragraph that moves to
   another file is not a loss. Result: a list of findings
     { type: "changed" | "swapped" | "lost" | "new", old, now }   (old and now are facts with a .file)
   "new" is a notice; the other three mean that something the old text said is no longer there. */

const WEIGHT = [1, 0.6, 0.4, 0.25, 0.15];
function side(a, b) {
  const n = Math.max(a.length, b.length);
  if (!n) return null;
  let hit = 0, all = 0;
  const longer = a.length >= b.length ? a : b, other = longer === a ? b : a;
  longer.forEach((w, i) => {
    all += WEIGHT[i];
    const j = other.indexOf(w);
    if (j >= 0) hit += Math.min(WEIGHT[i], WEIGHT[j]);
  });
  return hit / all;
}
/* How alike are the places of two facts? 0 to 1. A fact alone on its line says nothing about its place: null. */
function place(a, b) {
  const x = side(a.before, b.before), y = side(a.after, b.after);
  if (x === null && y === null) return null;
  if (x === null) return y;
  if (y === null) return x;
  return (x + y) / 2;
}

/* The two nearest words are the same on this side. */
const anchored = (a, b) => a.length > 1 && b.length > 1 && a[0] === b[0] && a[1] === b[1] && (a[0] !== "#" || a[1] !== "#");
/* A clause that moved keeps the words on one side; the fact that now stands in the old place does not have them. */
const movedAlong = (o, n, rival) => ["before", "after"].some((s) => anchored(o[s], n[s]) && !anchored(o[s], rival[s]));

const groupBy = (list, f) => {
  const m = new Map();
  for (const x of list) { const k = f(x); if (m.has(k)) m.get(k).push(x); else m.set(k, [x]); }
  return m;
};
const id = (f) => f.kind + "\0" + f.key;
const sameUnit = (a, b) => !a.soft || !b.soft || a.soft === b.soft;

const isFact = (f) => f.kind !== "word";
const hardUnit = (f) => (f.kind === "number" ? f.key.split(" ")[1] || "" : f.kind);
/* $1.4 million and $1.4 billion start with the same digits: a sign that one came from the other. */
const digitsAlike = (a, b) => { const d = (f) => f.raw.replace(/\D/g, ""); return d(a).length > 1 && d(a) === d(b) ? 0.2 : 0; };
/* Those of `gone` that the other text writes as a word, more often than this text did. */
function spelled(gone, here, there) {
  const count = (list, k) => list.filter((f) => f.kind === "word" && f.key === k).length, left = new Map();
  return gone.filter((f) => {
    if (f.kind !== "number" || !/^\d{1,2}$/.test(f.key)) return false;
    if (!left.has(f.key)) left.set(f.key, count(there, f.key) - count(here, f.key));
    const n = left.get(f.key);
    left.set(f.key, n - 1);
    return n > 0;
  });
}

/* Pairs old with new facts, best score first. Very large sets (big tables) are paired in reading order. */
function pair(olds, news, score, min) {
  const out = [];
  if (olds.length * news.length > 250000) return out;
  const all = [];
  olds.forEach((o, i) => news.forEach((n, j) => { const s = score(o, n); if (s >= min) all.push([s, i, j]); }));
  all.sort((a, b) => b[0] - a[0] || Math.abs(a[1] - a[2]) - Math.abs(b[1] - b[2]) || a[1] - b[1]);
  const usedO = new Set(), usedN = new Set();
  for (const [, i, j] of all) if (!usedO.has(i) && !usedN.has(j)) { usedO.add(i); usedN.add(j); out.push([olds[i], news[j]]); }
  return out;
}

function compare(allBefore, allAfter) {
  const before = allBefore.filter(isFact), after = allAfter.filter(isFact);
  const kept = [], done = new Set();
  const keep = (o, n) => { kept.push([o, n]); done.add(o); done.add(n); };
  const newBy = groupBy(after, id);
  for (const [k, olds] of groupBy(before, id)) {
    const news = newBy.get(k) || [];
    if (olds.length * news.length > 250000) {
      // one value thousands of times: reading order is as good as any
      for (let i = 0; i < Math.min(olds.length, news.length); i++) if (sameUnit(olds[i], news[i])) keep(olds[i], news[i]);
      continue;
    }
    pair(olds, news, (o, n) => (!sameUnit(o, n) ? -1 : (place(o, n) ?? 0.5) + (o.file === n.file ? 0.3 : 0) + (o.soft === n.soft ? 0.05 : 0)), 0)
      .forEach(([o, n]) => keep(o, n));
  }

  const findings = [];
  const lost = before.filter((f) => !done.has(f)), fresh = after.filter((f) => !done.has(f));

  /* "3 ships" that became "three ships", or the other way round, is still 3. */
  spelled(lost, allBefore, allAfter).forEach((f) => done.add(f));
  spelled(fresh, allAfter, allBefore).forEach((f) => done.add(f));

  /* A lost fact and a new one in the same place are one change. */
  for (const [o, n] of pair(lost.filter((f) => !done.has(f)), fresh.filter((f) => !done.has(f)), (o, n) => {
    if (o.kind !== n.kind && (o.kind === "quote" || n.kind === "quote" || o.kind === "link" || n.kind === "link")) return -1;
    if (o.file !== n.file) return -1;
    if (o.kind === "quote" || o.kind === "link") return likeness(o.key, n.key);
    const like = o.kind === n.kind && hardUnit(o) === hardUnit(n) ? 0.2 : 0; // money became money, not a count of ships
    return (place(o, n) ?? (Math.abs(o.line - n.line) < 3 ? 0.5 : 0)) + like + (o.raw === n.raw ? 0 : digitsAlike(o, n));
  }, 0.45)) { findings.push({ type: "changed", old: o, now: n }); done.add(o); done.add(n); }

  /* The numbers are all there, but two of them stand in each other's place. */
  const near = groupBy(kept.filter(([o]) => o.kind !== "quote" && o.kind !== "link"), ([o]) => o.file);
  const told = new Set();
  for (const pairs of near.values()) {
    const byWord = new Map();
    pairs.forEach((p) => { for (const w of [p[1].before[0], p[1].after[0]]) if (w) { if (!byWord.has(w)) byWord.set(w, []); byWord.get(w).push(p); } });
    for (const p of pairs) {
      const [o, n] = p, here = place(o, n);
      if (here === null || here > 0.92) continue;
      let best = null, top = 0.8;
      for (const w of new Set([o.before[0], o.after[0]])) for (const q of (byWord.get(w) || []).slice(0, 200)) {
        if (q === p || q[1].file !== n.file || id(q[1]) === id(o)) continue;
        const s = place(o, q[1]);
        // the other fact must have left its own place too, otherwise it always looked like this
        if (s !== null && s >= top && s - here >= (s >= 0.95 ? 0.08 : 0.2) && !movedAlong(o, n, q[1]) && (place(q[0], q[1]) ?? 1) <= 0.92) { best = q; top = s; }
      }
      if (!best || told.has(p)) continue;
      told.add(p); told.add(best);
      findings.push({ type: "swapped", old: o, now: best[1] });
    }
  }

  for (const f of lost) if (!done.has(f)) findings.push({ type: "lost", old: f });
  for (const f of fresh) if (!done.has(f)) findings.push({ type: "new", now: f });
  return tidy(findings);
}

/* A number inside a quotation that is itself reported would be the same news twice. */
function tidy(findings) {
  const inside = (f, q) => f && q && f !== q && f.file === q.file && f.at >= q.at && f.end <= q.end;
  const oldQ = findings.filter((x) => x.old?.kind === "quote").map((x) => x.old), nowQ = findings.filter((x) => x.now?.kind === "quote").map((x) => x.now);
  const order = { changed: 0, swapped: 0, lost: 0, new: 1 };
  return findings
    .filter((x) => !((x.old && oldQ.some((q) => inside(x.old, q))) || (!x.old && nowQ.some((q) => inside(x.now, q)))))
    .sort((a, b) => order[a.type] - order[b.type] || cmp((a.old || a.now).file, (b.old || b.now).file) || (a.old || a.now).at - (b.old || b.now).at);
}
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/* Share of common word or path pieces, 0 to 1. */
function likeness(a, b) {
  const split = (s) => new Set(s.split(/[^\p{L}\p{N}]+/u).filter(Boolean)), A = split(a), B = split(b);
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return (2 * n) / (A.size + B.size || 1);
}

module.exports = { compare };
