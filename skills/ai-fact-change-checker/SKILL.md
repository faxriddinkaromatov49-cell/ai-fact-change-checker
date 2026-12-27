---
name: ai-fact-change-checker
description: Check that an edit, rewrite, translation or redesign kept every number, date, link and quotation. Use after changing existing prose, data tables or page text, and when the user asks whether the facts are still the same.
---

Run it in the repository (Node 18 or later, no install):

    node "${CLAUDE_PLUGIN_ROOT}/bin/ai-fact-change-checker.js"                      # against the last commit
    node "${CLAUDE_PLUGIN_ROOT}/bin/ai-fact-change-checker.js" --from main          # against a branch
    node "${CLAUDE_PLUGIN_ROOT}/bin/ai-fact-change-checker.js" old.md new.md        # two files
    node "${CLAUDE_PLUGIN_ROOT}/bin/ai-fact-change-checker.js" -- 'src/data.js'     # files it skips by default, such as code

Read each finding in the file itself, then:

- `changed`, `swapped`, `lost`: keep it if the user asked for it. Otherwise restore the old value. Never pick the value that merely looks more plausible.
- `new`: say where it comes from. A new number without a source is a guess: remove it or mark it.

End with a short list for the user: which facts changed and why. If none did, say so in one line.
It compares facts with the old version. It does not know whether the old version was right.
