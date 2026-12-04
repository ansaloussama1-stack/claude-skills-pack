---
name: duplicate-file-check
description: Use before any deploy, release, packaging, or "why isn't my change showing" debugging — checks that no duplicate copy of a file exists that could be picked up instead.
---

# Single Source of Truth: Duplicate File Check

File-location confusion is common: a fix lands in the wrong copy. The disease is that nothing prevents a duplicate copy from existing.

## Before deploying, run the check
PowerShell:
```
Get-ChildItem -Path . -Recurse -File | Where-Object FullName -notmatch 'node_modules|\.git' | Group-Object Name | Where-Object Count -gt 1
```
bash:
```
find . -type f -not -path '*/node_modules/*' -not -path '*/.git/*' -printf '%f\n' | sort | uniq -d
```
If anything shows up outside a declared list of expected duplicates (index.html in separate apps, `__init__.py`), stop and resolve it before deploying.
