"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { extract } = require("../src/extract.js"), { compare } = require("../src/compare.js");
const facts = (o) => Object.entries(typeof o === "string" ? { "a.md": o } : o).flatMap(([file, s]) => extract(s, file).map((f) => ({ ...f, file })));
const diff = (a, b) => compare(facts(a), facts(b)).map((x) => [x.type, x.old?.raw, x.now?.raw].filter(Boolean).join(" "));
const is = (a, b, want) => assert.deepEqual(diff(a, b), want);

test("a rewrite that keeps the facts is silent", () => {
  is("Sales rose 12% to $5 million in 2024.", "In 2024, sales grew by 12 percent and reached $5,000,000.", []);
  is("It takes 36 months.", "It takes 36.", []);
  is("One 5.\n\nTwo 6.", "Two 6.\n\nOne 5.", []);
});
test("changed", () => {
  is("It takes 36 months of income.", "It takes 38 months of income.", ["changed 36 months 38 months"]);
  is("It takes 36 months of income.", "It takes 36 years of income.", ["changed 36 months 36 years"]);
  is("Rose by 5% there.", "Rose by 5 percentage points there.", ["changed 5% 5 percentage points"]);
  is('He said "it will not fall at all".', 'He said "it will fall at all".', ['changed "it will not fall at all" "it will fall at all"']);
  is("See https://a.org/b/c now.", "See https://a.org/b/d now.", ["changed https://a.org/b/c https://a.org/b/d"]);
});
test("swapped", () => {
  is("Norway needs 36 months of income, Peru needs 8 months.", "Norway needs 8 months of income, Peru needs 36 months.", ["swapped 36 months 8 months"]);
  is("| UZ | 36 | 8 |", "| UZ | 8 | 36 |", ["swapped 36 8"]);
  is("Team A made 36 points this year. Team B made 8 points this year.", "Team A made 8 points this year. Team B made 36 points this year.", ["swapped 36 8"]);
});
test("moved is not swapped", () => {
  is("Revenue was 12 in March, 15 in April and 19 in May.", "Revenue was 19 in May, 15 in April and 12 in March.", []);
  is("Norway needs 36 months. Peru needs 8 months.", "Peru needs 8 months. Norway needs 36 months.", []);
  is({ "a.md": "Price 36 here.", "b.md": "Other 7." }, { "a.md": "", "b.md": "Other 7. Price 36 here." }, []);
});
test("lost and new", () => {
  is("We sold 40 cars.\n\nThe end.", "The end.", ["lost 40"]);
  is("The end.", "The end. We sold 40 cars.", ["new 40"]);
  is("5 and 5 and 5", "5 and 5", ["lost 5"]);
});
test("numbers written as words", () => {
  is("We have 3 ships.", "We have three ships.", []);
  is("We have three ships.", "We have 3 ships.", []);
  is("We have 3 ships and three cars.", "We have some ships and three cars.", ["lost 3"]);
  is("We have 3 ships.", "We have four ships.", ["lost 3"]);
});
test("money is paired with money", () => {
  is("The city spent $1.4 million on 3 ships.", "Three ships cost the city $1.4 billion.", ["changed $1.4 million $1.4 billion"]);
});
test("a number in a changed quotation is told once", () => {
  assert.equal(diff('"We sold 40 cars last year"', '"We sold 50 cars last year"').length, 1);
});
test("big tables do not take long", () => {
  const rows = (k) => Array.from({ length: 20000 }, (_, i) => `row,${i % 7},${i * k}`).join("\n"), t = Date.now();
  compare(facts({ "a.csv": rows(1) }), facts({ "a.csv": rows(1).replace("row,1,1\n", "row,1,99999999\n") }));
  assert.ok(Date.now() - t < 10000, `${Date.now() - t} ms`);
});
