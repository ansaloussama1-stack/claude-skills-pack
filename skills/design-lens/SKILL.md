---
name: design-lens
description: Use before calling any visual work done (ad, post, carousel, slide, generated photo, screenshot) to see it clearly - automatic checks for overlapping, off-canvas, clipped and low-contrast text in HTML designs, plus full-resolution close-up crops of any image so details (hands, faces, small text, artifacts) are inspected, not guessed from a thumbnail.
---

# design-lens

A thumbnail hides defects. Before saying a design is done:

1. Run the lens from a folder whose `node_modules` has `@playwright/test`:
   `node ~/.claude/skills/design-lens/lens.mjs <file.html|.png|.jpg> [--w 1080 --h 1350] [--q "p=2"]`
   - HTML: checks every text element for OVERLAP, OFF-CANVAS, CLIPPED (and PAGE-ERROR), lists LOW-CONTRAST text on solid backgrounds, screenshots it. Exit code 1 = a check failed.
   - Image: no DOM checks, crops only.
2. Read the crops it writes to `<file>.lens/`: `q-tl.png q-tr.png q-bl.png q-br.png` (each quarter at full resolution) and `grid.png` (3x3 overview).
3. For a generated photo, look at faces, hands, fingers, text on objects, logos, and edges in the quarter crops. Regenerate or crop away anything wrong.
4. Fix, run again, and report what the lens printed (paste its lines) when stating the design is done.

Limits: contrast is measured only on solid backgrounds (not text over photos or gradients: judge those in the crops); overlap counts text boxes, not images.
