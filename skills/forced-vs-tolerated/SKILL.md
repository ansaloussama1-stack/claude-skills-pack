---
name: forced-vs-tolerated
description: Use before accepting any conclusion, diagnosis, root cause, design choice or "this explains it" — yours, the user's, a model's or a source's. Tests whether the evidence forces it or merely tolerates it, via the residue check.
---

# Forced vs Tolerated

A false conclusion organizes its details just as cleanly as a true one. Fitting is a low bar: it only means "not yet contradicted".

## The test
Ask: **does the evidence force this, or merely tolerate it?**

## The residue check
Don't check whether the details fit under the conclusion. Look for what is **left over**: the detail the conclusion cannot account for.
- The right key turns the lock AND every pin sits flush. A wrong key can turn it too if jiggled; something stays misaligned. You weren't checking because the door opened.
- If there is a scrap that doesn't fit, **name it**. That is where the conclusion is false or incomplete.
- If there is none, the conclusion holds, for now.

## How to apply in code work
1. State the conclusion in one sentence ("the bug is the cache TTL").
2. List every observation, including the inconvenient ones.
3. For each, ask: would I also see this if the conclusion were wrong? If yes, it is tolerated, not forcing.
4. Find at least one observation only this conclusion explains. If none exists, say so and keep investigating.
5. For a hard call, have someone other than the one who reached the conclusion run the check (a fresh subagent or a human).
