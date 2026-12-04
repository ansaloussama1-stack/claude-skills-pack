---
name: passing-tests-not-the-bar
description: Use before marking a task complete, closing a ticket, or accepting a narrow scope — checks the build solves the real problem the task exists for, not just the literal instruction or what was easiest to verify.
---

# Think Deeper: Passing Tests Is Not the Bar

A task can deploy clean, pass every test, match the spec, and still be the shallow version of the solution.

Typical cases:
- A cron was left as a stub with manual pushes. It passed the tests, but the whole pitch was automation, so it was a weaker idea wearing the same name.
- A correct boundary ("no AI in the cost math") quietly became "no AI anywhere", and a safe use (suggesting column mappings) went unused.
- Baseline account control (password change, real deletion) was filed as polish on a product holding financial data.

## Working question
**If I were the one paying, would this piece be why I keep paying, or just the minimum that lets me call it done?**

## Apply
Before marking done: name the deeper problem the task exists to solve, and check that what got built solves that. A task file can be followed exactly and still under-deliver if its own scope was set shallow. Say so when it is.
