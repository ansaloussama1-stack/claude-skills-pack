---
name: smallest-fix
description: Use when building verification for extracted or computed data (OCR, PDF tables, invoices, spreadsheets, imports) — build redundancy into the data, detect contradictions, locate the error with the smallest consistent fix, and route ambiguity to a human.
---

# Smallest Fix: Make the Data Check Itself

From the author's own experiments. A checker that only says "something is wrong" is half a product. The value is saying **what** is wrong and **what it should be**, with proof.

## 1. Build the arithmetic. Rank redundancy by independence from the model
1. **Arithmetic**: row maths (qty × price = total), column sums vs stated totals, tax = base × rate.
2. **Format/domain rules**: check digits, dates, allowed tax rates, ID formats.
3. **History**: the same supplier's or source's earlier documents.
4. **Cross-document**: invoice vs order vs delivery note.
5. **Round-trip**: re-render from the data and compare to the source.
6. **Grounded quote**: the value appears verbatim at a known location.
7. **Model agreement**: weakest. Two models can share a mistake.

Rungs 1–4 don't depend on any model. Prefer them.

## 2. Use structure, not labels
Column roles can be inferred from arithmetic, without headers: find the columns where a × b = c on most rows. On synthetic 2-page invoices with the header missing, shifted and swapped on page 2, header-position mapping got 51/200 invoices fully right and arithmetic roles got 200/200. That data was synthetic and clean, so treat this as a direction, not a guarantee.

## 3. Locate with the smallest consistent fix
When checks fail, search for the smallest change to the extracted values that satisfies **all** constraints:
- Cost 1: common confusions (5↔6, 1↔7, 0↔8, 3↔8, 2↔7, 4↔9) and adjacent-digit transpositions (540 ↔ 450).
- Cost 2: any single-digit substitution.
- Restrict the search to cells inside the violated constraints.
- **One** minimal fix means suggest it with the source crop. **Several** tied means ambiguous, send it to a human. Never pick one silently.

Measured on synthetic data (author's experiments, not independently reproduced): 1 injected error, 400/400 located and correct. 2 errors, 120/120. 1 arbitrary digit, 599/600 correct and 1 ambiguous. 0 confident-wrong fixes. Caveat: the first 2-error run used the same confusion table to inject and to fix, so it was circular. Always test with errors outside your own prior.

## 4. Limits to state, never hide
- Consistent errors pass (a wrong decimal separator applied everywhere).
- Consistency ≠ truth. Fields with no constraint stay **unverified**, so label them that way.
- qty vs unit price is symmetric under multiplication. A magnitude heuristic is a guess.
- Too many flags kill trust. Optimize precision of flags over recall.
- Sell flags with proof, never guarantees.
