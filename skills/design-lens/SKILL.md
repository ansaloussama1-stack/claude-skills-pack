---
name: design-lens
description: Use whenever you need to actually SEE a design before talking about it - "look at this website", "see the design", "what does this site look like", "copy this style", "match this look", "take the colours/fonts from this site", "check my page/ad/post/slide before it ships". Works on a live URL, a local HTML file or an image. Gives full-page screenshots at phone and desktop width, screen-sized tiles you can read, the computed style system as styles.json (hex colours, fonts, type scale, spacing, radius, shadows, CSS variables), text checks (overlap, overflow, clipping, contrast) and full-resolution crops so details are inspected, not guessed.
---

# design-lens

A thumbnail or a guess from HTML source hides the real design. Before you describe, copy or approve any design, look at it with the lens.

## Run it

The script sits next to this SKILL.md (`lens.mjs`). It works from any folder.

```
node <this skill's folder>/lens.mjs <https://site | file.html | image.png|jpg|webp> [options]
```

Common skill folders: `~/.claude/skills/design-lens`, `~/.agents/skills/design-lens`, `%LOCALAPPDATA%\hermes\skills\design-lens` (Hermes).
First run on a new machine: if it prints "Playwright not found" or "Chromium could not start", run the command it prints once (`npm install` and `npx playwright install chromium` in the skill folder).

| Input | What you get (in `<site>.lens/` or `<file>.lens/`; change with `--out dir`) |
|---|---|
| `https://…` (website) | scrolls the page first so lazy content loads, then for 390x844 and 1440x900: `full-<w>.png` (whole page), `tile-<w>-01.png …` (one screen each, readable), `styles.json`, and text checks |
| `file.html` (ad, post, slide) | the original canvas check at `--w 1080 --h 1350`: overlap, off-canvas, clipped, low contrast, page errors; `<file>.png`, quarter crops `q-tl/q-tr/q-bl/q-br.png`, `grid.png`, plus `styles.json` |
| `file.html --site` | treat a local page as a website (same output as a URL) |
| image | quarter crops and `grid.png` only |

Websites also get two extra passes (in the console output):
- **Opened states**: every dropdown (native and custom `role=combobox`), date field, window trigger, the first two accordions (`<details>`), up to four toggles (`aria-expanded`, e.g. a menu button) and the first content photo is opened for real and photographed (`open-<w>-NN.png`). A resting screenshot never shows these. `STOCK-LIST` / `STOCK-PICKER` means the browser's own grey list or calendar opens: it is drawn outside the page, so no screenshot can show it, and that is the finding. `BROKEN-LIST`: a custom dropdown that opened no list. `NO-OPEN`: an accordion or toggle that did nothing. `COVERED`: the click landed on another element on top (an intro, a cookie bar, a sticky bar), named in the line, so nothing could open: judge whether that layer is meant to be there. `NO-ZOOM`: a content photo that cannot be enlarged. Skip with `--no-open`, but never skip it for a design check: it is the only pass that sees dropdowns and small components.
- **Details**: craft points a template misses: a lone last word on headlines, large type at default letter-spacing or loose leading, small capitals without tracking, lines over ~95 characters, straight quotes, spaced hyphens, `...`, French punctuation without a non-breaking space, numbers split from their unit, stretched photos, too many corner radii, links that look like plain text.

Options: `--viewports 390x844,1440x900,1920x1080`, `--no-open`, `--max-tiles 12`, `--q "p=2"` (query string for local HTML), `--timeout 45000`.
Exit code: 0 = no blocking issue, 1 = a check failed, 2 = could not load / usage.

## Then look before you speak

1. **Open the images.** For a website, read `tile-390-01.png` and `tile-1440-01.png` first, then the rest of the tiles in order. Do not describe a section you have not opened a tile for. For a canvas or image, read the four quarter crops.
2. **Read `styles.json`** before naming any colour, font, size or spacing. Quote its values (hex codes, font families, px sizes, radius, shadows, CSS variables) instead of guessing from the screenshot. `type.styles` lists the real text styles (role, family, size, weight, line-height, colour) ordered by how much text uses them.
3. **To copy a style**, build from `styles.json` (palette, type scale, spacing scale, radius, shadows) and check the result against the tiles. Copy the system, not the brand: logos, names, photos and text stay the owner's.
4. **For your own work**, fix what the lens printed, run it again, and paste its lines when you say the design is done.
5. For a generated photo, inspect faces, hands, fingers, text on objects, logos and edges in the crops.

## Limits (say them when they matter)

- Contrast is measured only on solid backgrounds. Text over photos, gradients or translucent layers is skipped: judge it in the tiles.
- On websites, the contrast background is what is painted under the text's centre while it is on screen. A sticky bar covering the text means that text is skipped.
- Overlap counts text against text, not text against images.
- Pages taller than 16000px: `full-<w>.png` is cut there, and tiles stop at `--max-tiles`.
- Cookie banners, bot walls and login pages are captured as they appear. If the first tile shows one, say so instead of describing the site behind it.
- `styles.json` reads computed CSS. CSS variables come only from same-origin stylesheets. Chromium only.
- For a full ship check (keyboard focus, tap targets, reduced motion, flows, five widths), use playwright-lens (github.com/ansaloussama1-stack/playwright-lens).
