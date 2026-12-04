# claude-skills-pack

A small set of [Claude Code](https://claude.com/claude-code) skills by Oussama Ansal. Each skill is a `SKILL.md` prompt that steers Claude toward a specific working habit: verifying before claiming done, testing conclusions, checking designs up close, and similar.

## Skills

| Skill | What it does | Triggers when |
|---|---|---|
| `design-lens` | Runs DOM checks (overlap, off-canvas, clipped, low-contrast text) on an HTML design and writes full-resolution quadrant crops of any image. Bundles `lens.mjs`. | Before calling visual work done |
| `sharpen` | Expands a terse request into a one-line sharpened prompt, then answers it | A short task request, or `/sharpen` |
| `itemized-verification` | One claim per line, each with what was actually observed | Reporting status, commits, PRs, "done" |
| `forced-vs-tolerated` | Asks whether evidence forces a conclusion or only tolerates it, using a residue check | Before accepting a diagnosis or design choice |
| `smallest-fix` | Build redundancy into extracted data, detect contradictions, find the smallest consistent fix, send ambiguity to a human | Verifying OCR, PDF tables, imports |
| `verify-competition-claims` | Check "zero competition" and benchmark claims directly | A source claims a market gap |
| `hardest-point-first` | Hard and rigorous in the build, easiest path in distribution | Prioritising what to build or how to reach first users |
| `one-open-thread` | Finish or park open items before starting a new idea | New idea while work is unverified |
| `passing-tests-not-the-bar` | Check the build solves the real problem, not just the literal task | Before marking a task complete |
| `realizations` | Short lessons: open files before describing, never bend numbers, show real screens | Before designing a demo or claiming results |
| `duplicate-file-check` | Look for duplicate files that could be picked up instead | Before deploy, or when a change does not show |
| `start-end-one-point` | Goal and finish line are the same point; label claims known/estimate/guess | Planning, specs, task drift |

## Install

Copy the folders you want:

```
cp -r skills/<name> ~/.claude/skills/            # all projects
cp -r skills/<name> <project>/.claude/skills/    # one project
```

On Windows, copy the folder into `%USERPROFILE%\.claude\skills\`.

`design-lens` needs Node.js and a folder whose `node_modules` contains `@playwright/test` (with a Chromium browser installed). Run it from that folder:

```
node ~/.claude/skills/design-lens/lens.mjs <file.html|.png|.jpg>
```

## Limits

- These are prompts that steer Claude. They do not guarantee behaviour; Claude can still skip or misapply them.
- They have not been benchmarked. The figures inside `smallest-fix` come from the author's own small synthetic experiments and were not independently reproduced.
- `design-lens` contrast checks only cover solid backgrounds; judge text over photos in the crops.
- `sharpen` is generic: it relies on your own memory or CLAUDE.md for "standing rules".

## Author

Oussama Ansal. MIT licensed.
