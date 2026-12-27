"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { extract } = require("../src/extract.js");
const keys = (s, file) => extract(s, file).filter((f) => f.kind !== "word").map((f) => f.key + (f.soft ? `~${f.soft}` : ""));
const is = (s, want, file) => assert.deepEqual(keys(s, file), want, s);

test("one value, many spellings", () => {
  for (const s of ["1,200 cars", "1200 cars", "1 200 cars", "1\u00a0200 cars", "1'200 cars", "1200.0 cars"]) is(s, ["1200"]);
  for (const s of ["$5 million", "$5,000,000", "$5M", "5 million dollars", "US$5m", "USD 5 million", "5 million US dollars"]) is(s, ["5000000 $"]);
  for (const s of ["12%", "12 %", "12 percent", "12 per cent"]) is(s, ["12 %"]);
  for (const s of ["July 5, 2024", "5 July 2024", "5th of July 2024", "2024-07-05", "Jul. 5, 2024"]) is(s, ["2024-07-05"]);
  is("3,5 l", ["3.5~l"]);
  is("1.234.567", ["1234567"]);
  is("**36** months", ["36~month"]);
  is("a 36-month loan", ["36~month"]);
});
test("different values stay different", () => {
  is("12 percentage points", ["12 pp"]);
  is("$5 billion", ["5000000000 $"]);
  is("0.125 and 0,125", ["0.125", "0.125"]);
  is("-5 °C, −5 °C, 5 °C", ["-5~°c", "-5~°c", "5~°c"]);
  is("12345678901234567890", ["12345678901234567890"]);
  is("1.5 million", ["1500000"]);
});
test("ranges, versions, times, codes", () => {
  is("30-50% in 2019–2021", ["30", "50 %", "2019", "2021"]);
  is("v1.2.3 at 14:30", ["1.2.3", "14:30"]);
  is("COVID-19, GPT-4o, B12", ["COVID-19", "GPT-4o", "B12"]);
  is("mid-2024", ["2024"]);
  is("In 2024 150 cars", ["2024", "150"]);
  is("36-oy, 2024-yil", ["36", "2024"]);
});
test("links and quotations", () => {
  is("see https://a.org/x_(y), or (https://b.org/1).", ["https://a.org/x_(y)", "https://b.org/1"]);
  is("“The price  will not fall.”", ["the price will not fall"]);
  is('He is "very nice".', []);
  assert.equal(extract('x = "one two three four"', "a.py").filter((f) => f.kind === "quote").length, 0);
  assert.equal(extract('{"a": "one two three four"}', "a.json").filter((f) => f.kind === "quote").length, 0);
});
test("what is not content is not a fact", () => {
  is("1. first\n2. second", []);
  is('<div class="col-6"><h2>36</h2><img width="80" alt="8 cars"></div><script>var a = 7</script>', ["36", "8"], "a.html");
  is("<!-- 5 --> 6", ["6"]);
  is("7 ai-fact-change-checker-ignore\n8", ["8"]);
});
test("line numbers survive the masking", () => {
  const f = extract("<!-- a\nb -->\n\n5 cars\r\n6 cars");
  assert.deepEqual(f.map((x) => x.line), [4, 5]);
});
