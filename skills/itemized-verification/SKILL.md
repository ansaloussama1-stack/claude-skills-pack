---
name: itemized-verification
description: Use whenever reporting status, writing a log entry, a commit message, a PR description, or saying anything is done, working, fixed or verified. One claim per line, each with what was actually observed.
---

# Itemized Verification: Don't Let One Claim Cover Many

Failure it prevents: a timeout fix was summarized as "confirmed working". That was true for the normal path and never tested for the abort path. The blanket sentence let the untested claim ride inside the tested one.

## Rule
A change with more than one path gets more than one verification line. Never one blanket sentence.

```
- ✅ Normal request path: ran `curl /api/x` -> 200 in 6s, correct body
- ⚠️ Timeout/abort path: NOT reproduced. Code exists, no real 25s hang watched
```

## Checklist before saying "done"
1. List every path or claim the change implies.
2. For each: what did I **watch** happen (command, output, file)? Quote it.
3. Anything not watched is ⚠️ with the reason. "Should work" is never a status.
4. Does any sentence borrow confidence from the one path that was tested? Split it.
5. For high-stakes work, have a separate reviewer (a fresh subagent or a human) check the claim list independently, without trusting your summary.
