"use strict";
/* Finds the facts in a text: numbers with their units, dates, codes such as COVID-19, links and quotations.
   Each fact is { kind, key, soft, raw, line, at, end, before, after }.
   key:   what must stay the same. "1,200", "1 200" and "1200" share one key; so do "$5 million" and "$5,000,000".
   soft:  a unit such as "month". It may disappear in a rewrite, but it may not turn into another unit.
   before / after: the nearest words, used to tell a moved fact from a swapped one. */

const UNITS = {
  ms: "ms millisecond milliseconds", s: "s sec secs second seconds", min: "min mins minute minutes",
  hour: "h hr hrs hour hours", day: "day days", week: "week weeks", month: "month months", year: "year years yr yrs",
  decade: "decade decades", century: "century centuries",
  mm: "mm", cm: "cm", m: "m metre metres meter meters", kmh: "km/h kph kmh", mph: "mph", ha: "ha hectare hectares", acre: "acre acres",
  km: "km kilometre kilometres kilometer kilometers",
  mile: "mi mile miles", ft: "ft foot feet", inch: "inch inches",
  mg: "mg", g: "g gram grams", kg: "kg kilogram kilograms", ton: "ton tons tonne tonnes", lb: "lb lbs pound pounds", oz: "oz",
  ml: "ml", l: "l litre litres liter liters",
  kb: "kb", mb: "mb", gb: "gb", tb: "tb", px: "px",
  w: "w watt watts", kw: "kw", mw: "mw", kwh: "kwh", hz: "hz", khz: "khz", mhz: "mhz", ghz: "ghz",
  "°c": "°c", "°f": "°f", times: "x × times"
};
const UNIT_OF = new Map(Object.entries(UNITS).flatMap(([k, v]) => v.split(" ").map((w) => [w, k])));
const SCALE = { thousand: 1e3, k: 1e3, million: 1e6, mn: 1e6, mln: 1e6, billion: 1e9, bn: 1e9, trillion: 1e12, tn: 1e12 };
const MONEY = {
  $: "$", usd: "$", dollar: "$", dollars: "$", "€": "€", eur: "€", euro: "€", euros: "€", "£": "£", gbp: "£",
  "¥": "¥", jpy: "¥", yen: "¥", "₹": "₹", inr: "₹", "₽": "₽", rub: "₽", "₩": "₩", krw: "₩", chf: "chf", cny: "cny"
};
const MONTHS = "january february march april may june july august september october november december".split(" ");
const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const monthNo = (w) => String(MONTHS.findIndex((m) => m.startsWith(w.toLowerCase().slice(0, 3))) + 1).padStart(2, "0");
const two = (d) => String(d).padStart(2, "0");

const L = "[\\p{L}\\p{N}_]"; // a character that belongs to a word
const NOT_IN_WORD = `(?<!${L})(?<!\\p{N}[.,])`;

const URL_RE = /\b(?:https?:\/\/|doi:|www\.)[^\s<>"'`\\|]+/giu;
const ISO_RE = new RegExp(`${NOT_IN_WORD}\\d{4}-\\d{2}-\\d{2}(?!${L}*-?\\d)`, "gu");
const MDY_RE = new RegExp(`(?<!${L})${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})(?!${L})`, "giu");
const DMY_RE = new RegExp(`${NOT_IN_WORD}(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE},?\\s+(\\d{4})(?!${L})`, "giu");
const MD_RE = new RegExp(`(?<!${L})${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!${L}|[.,:]\\d)`, "giu");
const DM_RE = new RegExp(`${NOT_IN_WORD}(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}(?!${L})`, "giu");
const MAIL_RE = /(?<![\w.+-])[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,5}/gu;
const CLOCK_RE = new RegExp(`${NOT_IN_WORD}(\\d{1,2})(?::(\\d{2}))?[ \u00a0]?([ap])(?:m|\\.m\\.?)(?!${L})`, "giu");
const SLASH_RE = new RegExp(`${NOT_IN_WORD}\\d{1,4}[/.]\\d{1,2}[/.]\\d{2,4}(?!${L}|[/.]\\d)`, "gu");
const TIME_RE = new RegExp(`${NOT_IN_WORD}\\d{1,2}:\\d{2}(?::\\d{2})?(?!${L})`, "gu");
const VERSION_RE = new RegExp(`(?<!${L}{2})(?<![\\p{N}.,])v?\\d+(?:\\.\\d+){2,}(?:-[a-z][\\w.]*)?(?!${L})`, "giu");
/* COVID-19, GPT-4o, B12, 4x4, 3f2a9c1: letters and digits that make one name. */
const CODE_RE = new RegExp(`(?<!${L})(?:\\p{Lu}[\\p{L}]*-\\d${L}*|\\p{L}+\\d${L}*|\\d+\\p{L}+\\d${L}*)`, "gu");
const MONEY_PRE = "(?:(?:US|A|C|HK|S)?\\$|[€£¥₹₽₩]|(?<!\\p{L})(?:USD|EUR|GBP|JPY|INR|RUB|KRW|CHF|CNY)\\s?)";
const DIGITS = "\\d{1,3}(?:\\.\\d{3})+,\\d+|\\d{1,3}(?:,\\d{3})+(?!\\d)(?:\\.\\d+)?|\\d{1,3}(?:\\.\\d{3}){2,}|[1-9]\\d{0,2}(?:[ \\u00a0\\u202f'’]\\d{3})+(?:[.,]\\d+)?|\\d+\\.\\d+|(?<!\\d,)\\d+,\\d+(?![.,]\\d)|\\.\\d+|\\d+";
const NUM_RE = new RegExp(
  `(?<!${L}|\\p{N}\\.(?=\\d))(?<sign>(?<![\\p{L}\\p{N})\\]%])[-−+])?(?<pre>${MONEY_PRE})?\\s?(?<n>${DIGITS})(?!\\d)`, "gu");
// blanked markup counts as space: **36** months, <b>36</b> months
// one line break may stand between a number and its unit, also inside a "> " quotation
const AFTER_RE = /^(?<gap>[ \u00a0\u202f]{0,24}(?:\n[ \t>]{0,12})?|-)(?<w>%|‰|°[CF]|×|km\/h|[€£$¥₹₽₩](?!\s?\d)|\p{L}+)/u;

function plain(digits) {
  let s = digits.replace(/[ \u00a0\u202f'’]/g, "");
  if (/^\d{1,3}((\.\d{3})+,\d+|(\.\d{3}){2,})$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(s) || /^\d{1,3}(,\d{3}){2,}/.test(s)) s = s.replace(/,/g, "");
  else s = s.replace(",", ".");
  if (s.startsWith(".")) s = "0" + s;
  return s.replace(/^0+(?=\d)/, "");
}
/* 3.50 stays apart from 3.5 only in its spelling, not in its value. Long digit strings are never rounded. */
const trim = (s) => (s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s);
function scaled(s, by) {
  if (by === 1) return trim(s);
  const zeros = Math.round(Math.log10(by)), [a, b = ""] = s.split(".");
  const moved = a + b.padEnd(zeros, "0").slice(0, zeros) + (b.length > zeros ? "." + b.slice(zeros) : "");
  return trim(moved.replace(/^0+(?=\d)/, ""));
}

/* "three" is not reported by itself, but it explains where a 3 went (see compare.js). English only. */
const WORDS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
const WORD_RE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${WORDS.join("|")})(?![\\p{L}\\p{N}])`, "giu");

const blank = (s) => s.replace(/[^\n]/g, " ");
const HTML = /\.(html?|xhtml|svg|vue|svelte)$/i, MD = /\.(md|mdx|markdown|rst|adoc|txt)$/i, CODE = /\.(m?[jt]sx?|cjs|py|rb|go|rs|java|kt|swift|php|c|h|cc|cpp|cs|sh|css|scss|lua|r|jl|ipynb)$/i, TABLE = /\.(json|jsonl|csv|tsv|ya?ml|toml)$/i;

const ENTITY = { quot: '"', "#34": '"', ldquo: "“", "#8220": "“", rdquo: "”", "#8221": "”", laquo: "«", raquo: "»", percnt: "%", euro: "€", pound: "£", yen: "¥" };
/* ٣٦ and ३६ are 36. Digits of one script stand in a row, zero first. */
function asciiDigit(c) {
  if (c.length > 1) return c;
  const n = c.charCodeAt(0);
  let zero = n;
  while (n - zero < 9 && /\p{Nd}/u.test(String.fromCharCode(zero - 1))) zero--;
  return String(n - zero);
}
/* Blanks everything from `open` to `close`. An opening without an end is left as it is. */
function cut(t, open, close) {
  const low = t.toLowerCase(), out = [];
  let pos = 0;
  for (let a = low.indexOf(open); a >= 0; a = low.indexOf(open, pos)) {
    const b = low.indexOf(close, a + open.length);
    if (b < 0) break;
    out.push(t.slice(pos, a), blank(t.slice(a, b + close.length)));
    pos = b + close.length;
  }
  return out.join("") + t.slice(pos);
}
/* 1. 2. 3. of a list are not facts. "36." at the start of a wrapped line is one: only a list may start there. */
function listNumbers(t) {
  let list = false, prev = "";
  return t.split("\n").map((l) => {
    const m = /^([ \t>]*)(\d{1,3})[.)](?=[ \t])/.exec(l), free = !/\S/.test(prev) || /^\s*#/.test(prev);
    if (/\S/.test(l) && free && !m && !/^\s/.test(l)) list = false;
    const item = m && (list || free || m[2] === "1");
    if (item) list = true;
    prev = l;
    return item ? m[1] + " ".repeat(m[0].length - m[1].length) + l.slice(m[0].length) : l;
  }).join("\n");
}
/* In CSV and JSON a comma outside of "..." ends a value: 1,200 is two numbers there. */
function separate(t, file) {
  const head = t.slice(0, (t + "\n").indexOf("\n"));
  if (/csv$/i.test(file) && head.split(";").length > head.split(",").length) return t; // 3,5;4,1
  const out = t.split("");
  for (let i = 0, inside = false; i < out.length; i++) {
    if (out[i] === '"') inside = !inside;
    else if (out[i] === "\\" && inside && !/csv$/i.test(file)) i++;
    else if (out[i] === "," && !inside) out[i] = "\u0001";
  }
  return out.join("");
}

/* Hides what is not content. Every character keeps its place, so line numbers stay right. */
function visible(text, file) {
  let t = text.replace(/\r/g, " ").replace(/(?![0-9])\p{Nd}/gu, asciiDigit);
  if (HTML.test(file)) {
    t = cut(cut(cut(t, "<!--", "-->"), "<script", "</script"), "<style", "</style")
      .replace(/<\/?[a-z][^<>]*>/gi, (tag) => {
        // of a tag, only what a reader meets: link targets and texts for people
        let out = blank(tag);
        if (tag.length < 20000) for (const m of tag.matchAll(/\s(?:href|alt|title|content|aria-label|placeholder)\s*=\s*("[^"]*"|'[^']*')/gi)) {
          const start = m.index + m[0].length - m[1].length + 1, value = m[1].slice(1, -1);
          out = out.slice(0, start) + value + out.slice(start + value.length);
        }
        return out;
      })
      .replace(/&(?:nbsp|thinsp|#160|#8239);/g, (e) => "\u00a0".padStart(e.length, "\u2060"))
      .replace(/&(quot|ldquo|rdquo|laquo|raquo|percnt|euro|pound|yen|#8220|#8221|#34);/g, (e, n) => ENTITY[n].padStart(e.length, "\u2060"))
      .replace(/&#?\w{1,12};/g, blank);
  }
  if (MD.test(file)) {
    t = listNumbers(cut(t, "<!--", "-->"))
      .replace(/\*\*|__|`/g, (m) => "\u2060".repeat(m.length)); // **36** is 36
  }
  if (/\.json|\.csv$/i.test(file)) t = separate(t, file);
  t = t.split("\n").map((l) => (l.includes("ai-fact-change-checker-ignore") ? blank(l) : l)).join("\n");
  return t;
}

function extract(text, file = "x.md") {
  const src = visible(text, file);
  let t = src;
  const facts = [];
  const lineAt = lineFinder(src);
  const add = (kind, key, at, end, soft = null) =>
    facts.push({ kind, key, soft, raw: src.slice(at, end).replace(/\u2060/g, "").replace(/\s+/g, " ").trim(), at, end, line: lineAt(at) });
  const take = (re, fn) => {
    t = t.replace(re, (...a) => {
      const m = a[0], at = a.find((x, i) => i > 0 && typeof x === "number");
      const used = fn(m, at, a);
      return used === false ? m : blank(m);
    });
  };

  if (!TABLE.test(file)) quotes(src, CODE.test(file)).forEach((q) => add("quote", q.key, q.at, q.end));
  take(URL_RE, (m, at) => {
    const u = linkEnd(m);
    add("link", u.replace(/\/$/, ""), at, at + u.length);
  });
  take(MAIL_RE, (m, at) => add("link", m.toLowerCase(), at, at + m.length));
  take(ISO_RE, (m, at) => add("date", m, at, at + m.length));
  take(MDY_RE, (m, at, a) => add("date", `${a[3]}-${monthNo(a[1])}-${two(a[2])}`, at, at + m.length));
  take(DMY_RE, (m, at, a) => add("date", `${a[3]}-${monthNo(a[2])}-${two(a[1])}`, at, at + m.length));
  take(VERSION_RE, (m, at) => (/^\d{1,3}(\.\d{3}){2,}$/.test(m) || /^\d{1,2}\.\d{1,2}\.\d{4}$/.test(m) ? false : add("code", m.replace(/^v/i, ""), at, at + m.length)));
  take(SLASH_RE, (m, at) => (/^\d{1,3}(\.\d{3}){2,}$/.test(m) ? false : add("date", m, at, at + m.length)));
  const named = (month, day, m, at) => (/^\p{Lu}/u.test(month) && +day > 0 && +day < 32 ? add("date", `${monthNo(month)}-${two(day)}`, at, at + m.length) : false);
  take(MD_RE, (m, at, a) => named(a[1], a[2], m, at));
  take(DM_RE, (m, at, a) => named(a[2], a[1], m, at));
  take(CLOCK_RE, (m, at, a) => (+a[1] > 12 ? false : add("time", `${(+a[1] % 12) + (a[3].toLowerCase() === "p" ? 12 : 0)}:${a[2] || "00"}`, at, at + m.length)));
  take(TIME_RE, (m, at) => add("time", m.replace(/^0(?=\d:)/, ""), at, at + m.length));
  take(CODE_RE, (m, at) => add("code", m, at, at + m.length));

  t = t.replace(/\u2060/g, " ");
  for (const m of t.matchAll(NUM_RE)) {
    const g = m.groups, lead = m[0].length - m[0].trimStart().length;
    let at = m.index + lead, end = m.index + m[0].length, by = 1, hard = "", soft = null;
    if (g.pre) hard = MONEY[g.pre.trim().toLowerCase().replace(/^us(?=\$)/, "")] || g.pre.trim().toLowerCase();
    // up to three words behind the number may belong to it: "5 million US dollars", "12 percentage points"
    for (let i = 0; i < 3; i++) {
      const rest = t.slice(end, end + 60), w = AFTER_RE.exec(rest);
      if (!w) break;
      if (w.groups.gap.includes("\n") && (TABLE.test(file) || (w.groups.w !== "%" && w.groups.w.length < 3))) break;
      const word = w.groups.w, low = word.toLowerCase(), glued = !w.groups.gap, next = end + w[0].length;
      if (word === "%" || low === "percent" || low === "pct") {
        hard = "%"; end = next;
        const pp = /^[\s-]points?\b/i.exec(t.slice(end, end + 10));
        if (pp) { hard = "pp"; end += pp[0].length; }
        break;
      }
      const pre = /^\s(?:per\scent|percentage\spoints?)\b/i.exec(rest);
      if (pre) { hard = /cent$/i.test(pre[0]) ? "%" : "pp"; end += pre[0].length; break; }
      if (low === "pp") { hard = "pp"; end = next; break; }
      if (by === 1 && !soft && w.groups.gap !== "-" && Object.hasOwn(SCALE, low)) { by = SCALE[low]; end = next; continue; }
      if (by === 1 && glued && (word === "M" || word === "B" || word === "T" || (hard && low === "m"))) {
        by = { m: 1e6, b: 1e9, t: 1e12 }[low]; end = next; continue;
      }
      if (by === 1 && /^[ -]million|^[ -]billion|^[ -]trillion/i.test(rest)) { by = SCALE[low]; end = next; continue; }
      if (!hard && low === "us" && /^\sus\sdollars?\b/i.test(rest)) { hard = "$"; end += /^\sus\sdollars?/i.exec(rest)[0].length; break; }
      if (!hard && Object.hasOwn(MONEY, low)) { hard = MONEY[low]; end = next; break; }
      if (!hard && UNIT_OF.has(low) && !(low === "x" && !glued)) { soft = UNIT_OF.get(low); end = next; }
      break;
    }
    if (!g.pre && !g.sign) at = m.index + m[0].length - g.n.length;
    const sign = g.sign && g.sign !== "+" ? "-" : "";
    add("number", `${sign}${scaled(plain(g.n), by)}${hard && " " + hard}`, at, end, soft);
  }

  for (const m of t.matchAll(WORD_RE)) add("word", String(WORDS.indexOf(m[0].toLowerCase())), m.index, m.index + m[0].length);

  facts.sort((a, b) => a.at - b.at || b.end - a.end);
  context(src, facts, MD.test(file) || HTML.test(file));
  return facts;
}

/* Where a link ends: without the full stop of the sentence, and without a bracket it did not open. */
function linkEnd(m) {
  const open = { ")": 0, "]": 0 };
  for (const c of m) { if (c === "(") open[")"]++; else if (c === ")") open[")"]--; else if (c === "[") open["]"]++; else if (c === "]") open["]"]--; }
  let end = m.length;
  for (; end > 0; end--) {
    const c = m[end - 1];
    if (c in open) { if (open[c] >= 0) break; open[c]++; } else if (!".,;:!?*_\u2060".includes(c)) break;
  }
  return m.slice(0, end);
}
function lineFinder(text) {
  const starts = [0];
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
  return (at) => {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= at) lo = mid; else hi = mid - 1; }
    return lo + 1;
  };
}

/* Quotations of three words or more, inside one paragraph. Shorter ones are mostly names and scare quotes. */
function quotes(src, code) {
  const out = [];
  // in program code "..." is a string, not somebody's words
  for (const re of [/“([^“”]{8,600})”/gu, /«([^«»]{8,600})»/gu, /„([^„“”]{8,600})[“”]/gu, /(?<![\p{L}\p{N}=])"(?=\S)([^"]{8,600})(?<=\S)"(?![\p{L}\p{N}])/gu].slice(0, code ? 3 : 4))
    for (const m of src.matchAll(re)) {
      if (/\n\s*\n/.test(m[1])) continue;
      const key = m[1].replace(/\u2060/g, "").replace(/\n[ \t>]*/g, " ").replace(/[‘’]/g, "'").replace(/[\s\u00a0]+/g, " ").trim().replace(/[.,;:]$/, "").replace(/(?<=\d),(?=\d{3}(?!\d))/g, "").toLowerCase();
      if (key.split(" ").length < 3 || out.some((q) => m.index < q.end && m.index + m[0].length > q.at)) continue;
      out.push({ key, at: m.index, end: m.index + m[0].length });
    }
  return out;
}

/* The five nearest words on each side in the same sentence or table row. Other facts count as "#", so columns of a table differ. */
function context(src, facts, prose) {
  let masked = src;
  const inner = facts.filter((f) => f.kind !== "quote" && f.kind !== "word");
  const parts = [];
  let pos = 0;
  for (const f of inner) {
    if (f.at < pos) continue;
    parts.push(src.slice(pos, f.at), "#".padEnd(f.end - f.at, " "));
    pos = f.end;
  }
  parts.push(src.slice(pos));
  masked = parts.join("");
  const words = (s) => s.toLowerCase().replace(/\u2060/g, "").match(/#|[\p{L}][\p{L}'’]*/gu) || [];
  for (const f of facts) {
    const stop = prose ? /[.!?;](?=[\s\u2060])|\n\s*(?=[\n|#+*-])/u : /\n/;
    const left = masked.slice(Math.max(0, f.at - 160), f.at).split(stop).pop(), right = masked.slice(f.end, f.end + 160).split(stop, 1)[0];
    f.before = words(left).reverse().slice(0, 5);
    f.after = words(right).slice(0, 5);
  }
}

module.exports = { extract };
