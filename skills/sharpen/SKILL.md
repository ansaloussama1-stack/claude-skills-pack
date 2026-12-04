---
name: sharpen
description: Use as the first step on a terse task request (build, design, write, decide, fix, plan) or when the user types /sharpen. Silently rewrites the compressed input into a sharp prompt, shows it in one line, then answers it.
---

# Sharpen

Terse messages are a seed (a conclusion), not the full ask. Before answering, expand it into the prompt the user would write with unlimited time, then answer THAT prompt. Run it straight away; never ask permission to sharpen.

## Cost rules (the point is a better answer, not a longer one)

- Do the lens pass silently in your thinking. Never narrate lenses in the reply.
- Output the sharpened prompt as ONE line, 60 words maximum, at the top of the reply.
- Use only the lenses that change the answer. Most messages need 3 or 4.
- Skip the skill entirely (no Sharpened line) for: greetings, thanks, a yes/no or a one-fact question, "ok"/"go" confirmations of a plan already stated, and anything emotional or personal.
- Never open extra files or run searches just for the sharpening. Use what the conversation, memory and project already give you.

## Lenses (run in order, keep the ones that bite)

1. **Intent.** What result does the user want in the world, and why now? Treat their conclusion as the seed; fill the middle they left out.
2. **Altitude.** "give me" = build or code first; "why" = depth; "stuck" = diagnose; ambiguous = answer first, depth only as far as the question reaches.
3. **Context fill.** Which project, which earlier decisions, which files or tools this touches. Fill from the conversation and memory, not from guessing.
4. **Done.** One observable finish line: what exists, where, and how it is checked (rendered, run, tested).
5. **Constraints.** The user's standing rules (from memory, CLAUDE.md or the conversation), such as honesty over flattery, confirmation before heavy work, never claiming done without seeing it, and the hard limits of the current project.
6. **Residue.** Does anything in the ask contradict an earlier decision, the facts, or itself? Name it in a few words as a flag. Do not argue minor details that don't serve the goal.
7. **Cheapest path.** The smallest set of steps that meets Done. Prefer reuse over rebuild.

## Output

First line of the reply:

> **Sharpened:** <goal> · done when <finish line> · <key constraint> · ⚑ <residue, only if any>

Then answer the sharpened prompt directly, at the altitude chosen. If the sharpened prompt reveals heavy work (a doc, a build, a large redesign), the answer is the short plan plus a request for confirmation before starting, if the user has such a standing rule.

## Example

User writes: "add renewals export"

> **Sharpened:** Add a CSV export of the renewal queue to the admin board and the build spec · done when the board shows an Export button and the spec lists the export with a test · same design tokens, no new components · ⚑ none

Then the work, or the plan plus a confirmation request if it is heavy.
