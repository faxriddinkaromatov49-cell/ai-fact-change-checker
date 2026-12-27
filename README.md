# AI Fact Change Checker: did AI change the facts in your text?

[![test](https://github.com/faxriddinkaromatov49-cell/ai-fact-change-checker/actions/workflows/test.yml/badge.svg)](https://github.com/faxriddinkaromatov49-cell/ai-fact-change-checker/actions/workflows/test.yml)

**Stop AI from changing facts when it edits your text.** This free checker compares the text before and after an AI rewrite and lists the numbers, dates, links and quotes that ChatGPT, Claude Code, Codex or Cursor silently changed. Use it as a Claude Code skill and plugin, a command line tool or a GitHub Action.

![A text is rewritten by an AI. Two durations are swapped and 1.4 million becomes 1.4 billion. ai-fact-change-checker lists both.](assets/demo.gif)

You ask for a livelier paragraph and get one. Somewhere in it `$1.4 million` has become `$1.4 billion`, and it reads just as well as before. In a benchmark of 19 models, even the best ones damaged about a quarter of the content over long editing jobs ([Laban et al., 2026](https://arxiv.org/abs/2604.15597)).

A normal diff does not help much, because after a rewrite every line is different. ai-fact-change-checker ignores the words and compares only the facts.

- **No AI inside.** Same input, same answer, no API key, nothing leaves your machine.
- **No dependencies.** Node 18 or later.
- **Quiet about style.** `$5 million` is `$5,000,000`, `12%` is `12 percent`, `July 5, 2024` is `2024-07-05`, `3` is `three`. Paragraphs may move, also to another file.

## Try it

In any git repository with uncommitted edits:

```
npx github:faxriddinkaromatov49-cell/ai-fact-change-checker
```

Or on two files, without git:

```
npx github:faxriddinkaromatov49-cell/ai-fact-change-checker old.md new.md
```

This is the output for the [two](demo/before.md) [files](demo/after.md) in `demo/`:

```
demo/after.md
  swapped  line 3    36 days ⇄ 58 days
                     channel and stayed for ▢
  changed  line 5    $1.4 million → $1.4 billion
                     the city spent ▢ on … icebreakers
  changed  line 5    "We did not lose a single ferry day," → "We did not lose a ferry day,"

✗ 3 no longer say what they said (8 facts in 1 changed file)
```

Exit code 0 means every old fact is still there, 1 means some are not, 2 means something could not be checked.

## Use it with Claude Code

```
/plugin marketplace add faxriddinkaromatov49-cell/ai-fact-change-checker
/plugin install ai-fact-change-checker@ai-fact-change-checker
```

The plugin remembers the facts as they were when the session started, including edits you had not committed. When Claude is about to finish, it compares. If facts changed, Claude is sent back with the list: keep what you asked for, restore the rest, and tell you what changed. That happens at most once per turn and never twice for the same change. Commits made during the session do not hide anything.

## Use it with Codex, Cursor and other agents

Put this into `AGENTS.md` or your rules file:

```
After editing text or data, run: npx github:faxriddinkaromatov49-cell/ai-fact-change-checker
If it lists a fact I did not ask you to change, restore the old value. Tell me about the rest.
```

## Use it in pull requests

```yaml
on: pull_request
jobs:
  facts:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - uses: faxriddinkaromatov49-cell/ai-fact-change-checker@main
        with: { fail: "false" }   # only show. Leave it out to block the merge
```

Changed facts appear as notes on their lines (GitHub shows the first ten), and all of them in the job summary. There is a [pre-commit](https://pre-commit.com) hook too, with the id `ai-fact-change-checker`.

## What it looks at

| Fact | Caught | Not reported |
|---|---|---|
| Number | `36` → `38`, `$5 million` → `$5 billion`, `5%` → `5 percentage points` | `1,200` → `1200`, `3` → `three` |
| Common unit | `36 months` → `36 years`, `60 km/h` → `60 mph` | `36 months` → `36` |
| Place | `A 36, B 8` → `A 8, B 36` | the same sentences in another order |
| Date, time | `5 July 2024` → `6 July 2024`, `3 PM` → `3 AM` | `5 July 2024` → `2024-07-05`, `3 PM` → `15:00` |
| Web or email address | any change in it | a slash at the end |
| Quotation in running text, three words or more | any changed word | curly or straight quotation marks |
| Code | `COVID-19`, `v1.2.3`, `B12` | |

Facts that are only in the new text are listed as `new`. They do not fail the check unless you add `--strict`.

By default it reads Markdown, text, reStructuredText, AsciiDoc, LaTeX, HTML, CSV and JSON. For anything else name the paths: `ai-fact-change-checker -- src/data.js 'locales/*.yml'`. `package.json`, `manifest.json` and similar settings, and the folders `node_modules`, `vendor`, `dist` and `build` are left out unless you name them. A line that contains `ai-fact-change-checker-ignore` is skipped. All options: `--help`.

## How well does it work?

`bench/bench.js` damages real files at random and counts what is noticed. The damage is plain text surgery that knows nothing about how the tool finds facts. Result on 44 READMEs and changelogs from npm packages, two random seeds together:

| Edit | Reported |
|---|---|
| One digit changed | 1047 of 1056 (99.1%) |
| One number deleted | 804 of 804 (100%) |
| Two numbers of one line swapped | 168 of 168 (100%) |
| One link altered | 1030 of 1032 (99.8%) |
| Two paragraphs change places | 0 of 709 (0%) |
| Lines wrapped at 60 | 0 of 651 (0%) |
| A filler sentence added | 0 of 1056 (0%) |
| Thousands regrouped | 0 of 120 (0%) |

Run it on your own texts: `node bench/bench.js path/to/folder`.

These edits touch one thing and leave the sentence around it alone. In a heavily reworded text, changed values are still seen, but a swap can be missed (see below).

## What it cannot do

- It does not know whether a fact is **true**, only whether it is still the same.
- It does not read meaning. `sales rose 5%` → `sales fell 5%` passes. So does swapping the names instead of the numbers.
- A swap is recognised by the words around it. If those were rewritten as well, it can be missed.
- Number words are understood only in English, from zero to twenty, and only to explain where a digit went. `three` → `four` is not reported. Month names are English too. Digits work in every script.
- Relative links such as `docs/a.md` and image files are not compared. Units are known in English only.
- Quotations inside CSV, JSON and code, and very long ones, are not compared as a whole. The numbers in them are.
- If two columns of a table change places together with their headers, it may report a swap.
- If you rewrite a quotation on purpose, it will tell you. That is what it is for.

## Questions

**How do I stop ChatGPT or Claude from changing numbers when it rewrites text?**
Asking for it in the prompt helps, but nothing checks the result. Save the original, save the answer, and run `ai-fact-change-checker old.md new.md`.

**Is this a fact checker or a hallucination detector?**
Neither. It compares two versions of a text. New numbers are listed, so you can ask for their source.

**Where does it come from?**
From a two-language research site that was redesigned by AI agents several times. A small script made sure that none of its published figures changed on the way. This is that script, rebuilt for any text.

**What was it called before?**
`ai-edit-guard`. Old GitHub links still lead here. The command, the plugin and the ignore marker now use the new name.

## License

[MIT](LICENSE)
