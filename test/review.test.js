"use strict";
/* Cases found by a review that tried to break the tool. */
const test = require("node:test"), assert = require("node:assert/strict");
const { extract } = require("../src/extract.js"), { compare } = require("../src/compare.js"), report = require("../src/report.js");
const f = (s, file) => extract(s, file).map((x) => ({ ...x, file }));
const n = (a, b, file = "a.md") => compare(f(a, file), f(b, file)).length;
const same = (a, b, file) => assert.equal(n(a, b, file), 0, `${a} => ${b}`), differs = (a, b, file) => assert.ok(n(a, b, file) > 0, `${a} => ${b}`);

test("CSV and JSON separators", () => {
  differs("city,pop\nOslo,700\nBergen,280", "city,pop\nOslo,999\nBergen,280", "a.csv");
  differs("x,2019,500", "x,2019,600", "a.csv");
  same('Oslo,"1,200"', "Oslo,1200", "a.csv");
  same("a;3,5;4", "a;3.5;4", "a.csv");
  same("[5,6,700]", "[5, 6, 700]", "a.json");
  same('{"a":1,"b":[1,2,3]}', '{\n "a": 1,\n "b": [1, 2, 3]}', "a.json");
  differs("In Oslo,36 people", "In Oslo,38 people");
  same("1,2,3", "1, 2, 3");
  same("€1.234,56", "€1,234.56");
});
test("line breaks inside a fact", () => {
  same("about $5 million over", "about $5\nmillion over");
  same("> up 12 percent", "> up 12\n> percent");
  differs("takes 36\nmonths", "takes 36\nyears");
  same('"we did it now ok"', '"we did it\nnow ok"');
  differs('He said "we never\ndid it" ok', 'He said "we always\ndid it" ok');
  same("counted\n36. That was", "counted 36. That was");
  differs("counted\n36. That was", "counted\n38. That was");
});
test("currency behind, entities, other scripts, short dates, clock", () => {
  differs("It cost 5 €.", "It cost 5 $.");
  same("1200 €", "€1200");
  same("5 €", "5 EUR");
  differs("&ldquo;we never did it&rdquo;", "&ldquo;we always did it&rdquo;", "a.html");
  differs("٣٦ x", "٣٨ x");
  same("३६ x", "36 x");
  differs("on July 5 we", "on June 5 we");
  same("on July 5 we", "on 5 July we");
  differs("at 3 PM", "at 3 AM");
  same("at 3 PM", "at 15:00");
  differs("60 km/h", "60 mph");
  differs("mail a@b.com", "mail c@b.com");
});
test("sentences in another order", () => {
  same("The first group has 36 people. The second group has 8 people.", "The second group has 8 people. The first group has 36 people.");
});
test("hostile or large input is quick", () => {
  for (const [s, file] of [["w 12 ".repeat(200000), "a.md"], ["https://a" + ")".repeat(50000), "a.md"], ["https://a" + "*".repeat(100000) + "x", "a.md"],
    ["<!--".repeat(250000), "a.md"], ["<a ".repeat(330000), "a.html"], ["<script>".repeat(125000), "a.html"], ['"'.repeat(200000), "a.md"], ["a@".repeat(100000), "a.md"],
    ["1,".repeat(200000), "a.md"], ["1.".repeat(200000), "a.md"], ["12 ".repeat(200000), "a.md"], [" ".repeat(300000), "a.md"], ["1" + "\n".repeat(200000), "a.md"], ["-".repeat(200000), "a.md"], ["A".repeat(200000), "a.md"], ["0".repeat(200000), "a.md"], ["A-".repeat(100000), "a.md"]]) {
    const t = Date.now();
    extract(s, file);
    // these take 1 to 2 s here and up to 6 s on a busy CI machine; quadratic work would take minutes
    assert.ok(Date.now() - t < 20000, `${s.slice(0, 12)} ${Date.now() - t} ms`);
  }
});
test("file names cannot give orders to the GitHub runner", () => {
  const r = { files: ["x"], skipped: ["\n::error::x"], facts: 1, findings: compare(f("It is 5 now", "::warning::a\n::error::b.md"), f("It is 6 now", "::warning::a\n::error::b.md")) };
  const out = report.github(r) + "\n" + report.text(r);
  assert.equal(out.split("\n").filter((l) => l.trim().startsWith("::")).length, 1);
});
