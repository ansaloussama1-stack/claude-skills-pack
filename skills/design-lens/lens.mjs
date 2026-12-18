#!/usr/bin/env node
// design-lens: see a design clearly before describing it, copying it or calling it done.
//
//   node lens.mjs <https://site | file.html | file.png|jpg|webp> [options]
//
// Website (http/https URL, or a local .html with --site):
//   scrolls the page so lazy content loads, then for each viewport (default 390x844 and 1440x900)
//   writes a full-page screenshot plus screen-height tiles you can read one by one, checks text for
//   overlap / sideways overflow / clipping / contrast, and writes styles.json: the computed design
//   system (colours as hex, fonts, type sizes, spacing, radius, shadows, CSS variables).
// Local .html (default, the original behaviour): one fixed canvas (--w 1080 --h 1350), text checks
//   inside the canvas, screenshot, then quarter crops + 3x3 grid. Image: crops only.
//
// Options: --out <dir>  --w <px> --h <px>  --q "a=1"  --site  --viewports 390x844,1440x900  --no-open
//          --max-tiles <n> (default 12 per viewport)  --timeout <ms> (default 45000)
// Exit code: 0 = no blocking issue, 1 = a check failed, 2 = usage / load error.
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const BOOL = new Set(['no-open', 'site', 'help'])
const args = process.argv.slice(2)
const flags = {}, pos = []
for (let i = 0; i < args.length; i++) {
  const a = args[i]
  if (a.startsWith('--')) { const k = a.slice(2); if (BOOL.has(k)) flags[k] = true; else flags[k] = args[++i] } else pos.push(a)
}
const usage = 'usage: node lens.mjs <https://site | file.html | image> [--site] [--viewports 390x844,1440x900] [--w 1080 --h 1350] [--q "a=1"] [--out dir]'
if (flags.help || !pos.length) { console.log(usage); process.exit(pos.length ? 0 : 2) }

// Playwright: from the skill's own node_modules first, then the current folder.
function loadChromium() {
  for (const base of [HERE, process.cwd()]) for (const mod of ['playwright', '@playwright/test']) {
    try { return createRequire(join(base, 'noop.js'))(mod).chromium } catch { /* try next */ }
  }
  console.error(`lens: Playwright not found. Run once:\n  cd "${HERE}" && npm install && npx playwright install chromium`)
  process.exit(2)
}

const target = pos[0]
const isUrl = /^https?:\/\//i.test(target)
const file = isUrl ? null : resolve(target)
if (!isUrl && !existsSync(file)) { console.error('lens: file not found', file); process.exit(2) }
const isHtml = !isUrl && /\.html?$/i.test(file)
const siteMode = isUrl || (isHtml && flags.site)
const slug = isUrl ? new URL(target).hostname.replace(/^www\./, '') + (new URL(target).pathname.replace(/[^a-z0-9]+/gi, '-').replace(/-+$/, '') || '') : null
const out = resolve(flags.out || (isUrl ? join(process.cwd(), slug + '.lens') : file + '.lens'))
mkdirSync(out, { recursive: true })
const pageUrl = isUrl ? target : pathToFileURL(file).href + (flags.q ? '?' + flags.q : '')
const TIMEOUT = +(flags.timeout || 45000)

const chromium = loadChromium()
let browser
try { browser = await chromium.launch() } catch (e) {
  console.error(`lens: Chromium could not start (${e.message.split('\n')[0]}).\nRun once:  cd "${HERE}" && npx playwright install chromium`)
  process.exit(2)
}
let fail = 0

// ------------------------------------------------------------------ in-page text checks
// mode 'canvas': every edge of the W x H canvas counts. mode 'site': only sideways overflow counts,
// text below the fold is normal on a website.
async function textChecks({ W, H, mode }) {
  // normalise any CSS colour (rgb, lch, oklch, color-mix…) to rgba through a 1px canvas
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true })
  const toRgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0,0,0,0)'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return `rgba(${d[0]}, ${d[1]}, ${d[2]}, ${(d[3] / 255).toFixed(3)})` }
  const lum = (c0) => { const c = toRgba(c0); const m = c.match(/[\d.]+/g); if (!m) return null; const [r, g, b] = m.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return { L: 0.2126 * r + 0.7152 * g + 0.0722 * b, a: m[3] === undefined ? 1 : +m[3] } }
  const bgOf = (el) => {
    if (mode === 'site') {
      // websites stack layers: look at what is painted under the text's centre, not only at ancestors
      const r = el.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return null
      const stack = document.elementsFromPoint(x, y); const i = stack.indexOf(el)
      for (const e of (i >= 0 ? stack.slice(i) : stack)) {
        const s = getComputedStyle(e)
        if (s.backgroundImage !== 'none' || /^(IMG|VIDEO|CANVAS|PICTURE|SVG|IFRAME)$/i.test(e.tagName)) return null
        const l = lum(s.backgroundColor); if (l && l.a > 0.9) return l.L
        if (l && l.a > 0.02) return null // translucent layer: can't be sure, judge by eye
      }
      return null
    }
    for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage !== 'none') return null; const l = lum(s.backgroundColor); if (l && l.a > 0.9) return l.L } return null
  }
  const fixed = (el) => { for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') return true } return false }
  const name = (el) => (el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/)[0] : '')) + ' "' + el.textContent.trim().replace(/\s+/g, ' ').slice(0, 28) + '"'
  // collapsed menus, accordions, faded layers: present in the DOM, not on screen
  const hiddenByAncestor = (el, r) => {
    let op = 1
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
      const s = getComputedStyle(p); op *= +s.opacity
      if (op < 0.05 || s.visibility === 'hidden') return true
      if (p !== el && s.overflow !== 'visible') {
        const q = p.getBoundingClientRect()
        const ix = Math.min(r.right, q.right) - Math.max(r.left, q.left), iy = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top)
        if (ix <= 0 || iy <= 0 || ix * iy < 0.5 * r.width * r.height) return true
      }
    }
    return false
  }
  const sx = scrollX, sy = scrollY
  const texts = []
  document.querySelectorAll('body *').forEach((el) => {
    if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|OPTION)$/.test(el.tagName)) return
    const s = getComputedStyle(el)
    if (s.visibility === 'hidden' || +s.opacity === 0 || s.display === 'none') return
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
    if (!own) return
    const range = document.createRange(); range.selectNodeContents(el)
    const r = range.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return
    // screen-reader-only text is invisible on purpose
    if (/rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)/.test(s.clip) || /inset\(50%/.test(s.clipPath) || (r.width <= 1.5 && r.height <= 1.5)) return
    if (mode === 'site' && hiddenByAncestor(el, r)) return
    const b = { left: r.left + sx, right: r.right + sx, top: r.top + sy, bottom: r.bottom + sy }
    texts.push({ el, b, s, fx: mode === 'site' && fixed(el) })
  })
  const issues = []
  const docW = document.documentElement.clientWidth
  for (const { el, b } of texts) {
    if (mode === 'canvas') {
      if (b.left < -1 || b.top < -1 || b.right > W + 1 || b.bottom > H + 1) issues.push(`OFF-CANVAS ${name(el)} [${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.right)},${Math.round(b.bottom)}]`)
    } else if (b.left < -1 || b.right > docW + 1) {
      // sideways only, and not when an ancestor clips or scrolls it on purpose (carousels, marquees)
      let clipped = false
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/hidden|clip|auto|scroll/.test(getComputedStyle(p).overflowX)) { clipped = true; break }
      if (!clipped) issues.push(`OFF-SCREEN-X ${name(el)} [${Math.round(b.left)}→${Math.round(b.right)}px, screen ${docW}px]`)
    }
    const cut = mode === 'canvas' ? getComputedStyle(el).overflow !== 'visible' : /hidden|clip/.test(getComputedStyle(el).overflowX) && getComputedStyle(el).textOverflow !== 'ellipsis'
    if (el.scrollWidth > el.clientWidth + 2 && cut) issues.push(`CLIPPED ${name(el)} (${el.scrollWidth} > ${el.clientWidth}px)`)
  }
  const flow = texts.filter((t) => !t.fx)
  for (let i = 0; i < flow.length && i < 1500; i++) for (let j = i + 1; j < flow.length && j < 1500; j++) {
    const a = flow[i], c = flow[j]
    if (a.el.contains(c.el) || c.el.contains(a.el)) continue
    let A = a.b, C = c.b
    if (mode === 'site') {
      // compare the ink, not the line box: tight display leading makes line boxes touch without the letters touching
      const ink = (q) => { const h = q.bottom - q.top, d = h * 0.16; return { left: q.left, right: q.right, top: q.top + d, bottom: q.bottom - d } }
      A = ink(A); C = ink(C)
    }
    const x = Math.min(A.right, C.right) - Math.max(A.left, C.left), y = Math.min(A.bottom, C.bottom) - Math.max(A.top, C.top)
    const smaller = Math.min((A.right - A.left) * (A.bottom - A.top), (C.right - C.left) * (C.bottom - C.top))
    if (x > 3 && y > 3 && (mode === 'canvas' || x * y > 0.15 * smaller)) issues.push(`OVERLAP ${name(a.el)}  ×  ${name(c.el)} (${Math.round(x)}×${Math.round(y)}px)`)
  }
  const contrast = []
  const checkContrast = ({ el, s }) => {
    if (s.webkitTextFillColor === 'rgba(0, 0, 0, 0)' || s.color === 'rgba(0, 0, 0, 0)') return
    const fg = lum(s.color), bg = bgOf(el)
    if (!fg || bg === null || fg.a < 0.9) return // translucent text: blend unknown, judge in the tiles
    const ratio = (Math.max(fg.L, bg) + 0.05) / (Math.min(fg.L, bg) + 0.05)
    const big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.6 && +s.fontWeight >= 700)
    if (ratio < (big ? 3 : 4.5)) contrast.push(`LOW-CONTRAST ${ratio.toFixed(2)}:1 ${name(el)}`)
  }
  if (mode === 'canvas') texts.forEach(checkContrast)
  else {
    // what is under a text depends on scroll position (sticky layers, parallax): check each text while it is on screen
    const done = new Set(), wait = (ms) => new Promise((r) => setTimeout(r, ms))
    const docH = document.documentElement.scrollHeight
    for (let y = 0, k = 0; y < docH && k < 40; y += Math.round(innerHeight * 0.85), k++) {
      window.scrollTo(0, y); await wait(80)
      for (const t of texts) {
        if (done.has(t)) continue
        const r = t.el.getBoundingClientRect()
        if (r.top >= 0 && r.bottom <= innerHeight) { done.add(t); checkContrast(t) }
      }
    }
    window.scrollTo(0, 0)
  }
  const sideways = document.documentElement.scrollWidth > docW + 1 ? `PAGE-SCROLLS-SIDEWAYS ${document.documentElement.scrollWidth}px of content in a ${docW}px screen` : null
  return { issues: [...new Set(issues)].slice(0, 40), contrast: [...new Set(contrast)].slice(0, 25), count: texts.length, sideways: mode === 'site' ? sideways : null }
}

// ------------------------------------------------------------------ computed design system
function extractStyles() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1
  const cx = cv.getContext('2d', { willReadFrequently: true })
  const hexMemo = new Map()
  const hex = (c) => {
    if (hexMemo.has(c)) return hexMemo.get(c)
    cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0,0,0,0)'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1)
    const d = cx.getImageData(0, 0, 1, 1).data
    const h = d[3] === 0 ? null : '#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('') + (d[3] < 255 ? d[3].toString(16).padStart(2, '0') : '')
    hexMemo.set(c, h); return h
  }
  const tally = () => new Map()
  const bump = (m, k, n = 1) => { if (k === null || k === undefined || k === '') return; m.set(k, (m.get(k) || 0) + n) }
  const top = (m, n = 24) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([value, count]) => ({ value, count }))
  const text = tally(), bg = tally(), border = tally(), fam = tally(), sizes = tally(), weights = tally(), space = tally(), radius = tally(), shadow = tally(), tshadow = tally(), lh = tally(), ls = tally(), combos = new Map()
  const els = [document.documentElement, document.body, ...document.body.querySelectorAll('*')].slice(0, 6000)
  let seen = 0
  for (const el of els) {
    if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|META|LINK|BR)$/.test(el.tagName)) continue
    const s = getComputedStyle(el)
    if (s.display === 'none' || s.visibility === 'hidden') continue
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue
    seen++
    const area = Math.min(50, Math.max(1, Math.round((r.width * r.height) / 20000)))
    const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1)
    if (ownText) {
      const chars = Math.min(400, el.textContent.trim().length)
      bump(text, hex(s.color), chars)
      const f = s.fontFamily.split(',')[0].replace(/["']/g, '').trim()
      bump(fam, f, chars); bump(sizes, s.fontSize, chars); bump(weights, s.fontWeight, chars)
      bump(lh, s.lineHeight === 'normal' ? 'normal' : (parseFloat(s.lineHeight) / parseFloat(s.fontSize)).toFixed(2), chars)
      if (s.letterSpacing !== 'normal' && parseFloat(s.letterSpacing) !== 0) bump(ls, s.letterSpacing, chars)
      if (s.textShadow !== 'none') bump(tshadow, s.textShadow)
      const tag = /^H[1-6]$/.test(el.tagName) ? el.tagName.toLowerCase() : el.closest('button,[role=button]') ? 'button' : el.closest('a') ? 'link' : el.closest('nav') ? 'nav' : el.tagName === 'P' ? 'p' : 'text'
      const key = `${tag}|${f}|${s.fontSize}|${s.fontWeight}|${s.lineHeight}|${s.letterSpacing}|${s.textTransform}`
      const c = combos.get(key) || { role: tag, family: f, size: s.fontSize, weight: s.fontWeight, lineHeight: s.lineHeight, letterSpacing: s.letterSpacing, transform: s.textTransform, color: hex(s.color), count: 0, sample: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40) }
      c.count += chars; combos.set(key, c)
    }
    if (s.backgroundImage !== 'none' && /gradient/.test(s.backgroundImage)) bump(bg, 'gradient: ' + s.backgroundImage.slice(0, 140), area)
    bump(bg, hex(s.backgroundColor), area)
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) if (parseFloat(s['border' + side + 'Width']) > 0 && s['border' + side + 'Style'] !== 'none') { bump(border, `${s['border' + side + 'Width']} ${s['border' + side + 'Style']} ${hex(s['border' + side + 'Color'])}`); break }
    for (const p of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'marginTop', 'marginBottom', 'rowGap', 'columnGap']) { const v = parseFloat(s[p]); if (v > 0) bump(space, Math.round(v) + 'px') }
    if (s.borderRadius !== '0px') bump(radius, s.borderRadius)
    if (s.boxShadow !== 'none') bump(shadow, s.boxShadow)
  }
  // CSS custom properties declared on :root / html (same-origin sheets only)
  const vars = {}
  const rs = getComputedStyle(document.documentElement)
  let crossOrigin = 0
  const walk = (rules) => { for (const r of rules) { if (r.cssRules) walk(r.cssRules); if (r.selectorText && /(^|,)\s*(:root|html)\s*(,|$)/.test(r.selectorText)) for (const p of r.style) if (p.startsWith('--') && Object.keys(vars).length < 120) vars[p] = rs.getPropertyValue(p).trim() } }
  for (const sh of document.styleSheets) { try { walk(sh.cssRules) } catch { crossOrigin++ } }
  const faces = [...document.fonts].map((f) => ({ family: f.family.replace(/["']/g, ''), weight: f.weight, style: f.style, status: f.status }))
  const loadedFaces = faces.filter((f) => f.status === 'loaded')
  const byPx = (a, b) => parseFloat(b.value) - parseFloat(a.value)
  return {
    page: { title: document.title, url: location.href, width: document.documentElement.clientWidth, height: document.documentElement.scrollHeight, bodyBackground: hex(getComputedStyle(document.body).backgroundColor) || hex(rs.backgroundColor), elementsSampled: seen },
    colors: { text: top(text, 16), background: top(bg, 16), border: top(border, 12), note: 'counts: text = characters set in that colour, background = area-weighted' },
    fonts: { families: top(fam, 10), weights: top(weights, 10), webFontsLoaded: [...new Map(loadedFaces.map((f) => [f.family + f.weight + f.style, f])).values()].slice(0, 30), webFontsNotLoaded: faces.filter((f) => f.status !== 'loaded').length },
    type: { sizes: top(sizes, 20).sort(byPx), lineHeightRatios: top(lh, 10), letterSpacing: top(ls, 10), styles: [...combos.values()].sort((a, b) => b.count - a.count).slice(0, 24) },
    spacing: { mostUsed: top(space, 10), scale: top(space, 20).filter((v) => v.count > 1).sort(byPx).reverse().map((v) => v.value), note: 'padding, margin and gap values in px' },
    radius: top(radius, 12),
    shadows: { box: top(shadow, 10), text: top(tshadow, 6) },
    cssVariables: vars,
    limits: crossOrigin ? `${crossOrigin} cross-origin stylesheet(s) could not be read for CSS variables; computed values above still include them` : null,
  }
}

// ------------------------------------------------------------------ helpers
async function settle(page) {
  // load lazy content: make lazy images eager, then scroll down in screen steps and back to the top
  await page.evaluate(() => document.querySelectorAll('img[loading=lazy],iframe[loading=lazy]').forEach((e) => { e.loading = 'eager' })).catch(() => {})
  await page.evaluate(async () => {
    const step = Math.max(200, Math.round(innerHeight * 0.8)); const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    let y = 0, guard = 0
    while (y < document.documentElement.scrollHeight && guard++ < 80) { window.scrollTo(0, y); await wait(160); y += step }
    window.scrollTo(0, document.documentElement.scrollHeight); await wait(400)
    window.scrollTo(0, 0); await wait(300)
  }).catch(() => {})
  await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {})
  await page.evaluate(async () => { await document.fonts?.ready; await Promise.all([...document.images].filter((i) => !i.complete).map((i) => new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 4000) }))) }).catch(() => {})
  await page.waitForTimeout(400)
}

async function crops(shot) {
  const page = await browser.newPage()
  const mime = /\.png$/i.test(shot) ? 'image/png' : /\.webp$/i.test(shot) ? 'image/webp' : 'image/jpeg'
  const src = `data:${mime};base64,${readFileSync(shot).toString('base64')}`
  await page.setContent(`<img src="${src}">`)
  const [IW, IH] = await page.evaluate(async () => { const i = document.images[0]; await i.decode(); return [i.naturalWidth, i.naturalHeight] })
  await page.setViewportSize({ width: IW, height: IH })
  await page.setContent(`<body style="margin:0"><img src="${src}" style="display:block"></body>`)
  await page.evaluate(() => document.images[0].decode())
  for (const [n, cx, cy] of [['tl', 0, 0], ['tr', 1, 0], ['bl', 0, 1], ['br', 1, 1]]) await page.screenshot({ path: join(out, `q-${n}.png`), clip: { x: cx * IW / 2, y: cy * IH / 2, width: IW / 2, height: IH / 2 } })
  await page.setContent(`<body style="margin:0;position:relative"><img src="${src}" style="display:block">${[1, 2].map((k) => `<div style="position:absolute;left:${k * 33.333}%;top:0;bottom:0;border-left:2px dashed #f0f"></div><div style="position:absolute;top:${k * 33.333}%;left:0;right:0;border-top:2px dashed #f0f"></div>`).join('')}</body>`)
  await page.evaluate(() => document.images[0].decode())
  await page.screenshot({ path: join(out, 'grid.png') })
  await page.close()
  console.log(`lens: crops in ${out} -> q-tl/q-tr/q-bl/q-br.png (full resolution), grid.png (${IW}x${IH})`)
}

// Details: craft points a template misses (see lens.mjs in client-demos/tools for the same rules)
function detailsAudit({ mobile }) {
  const out = [], count = {}, lang = (document.documentElement.lang || '').slice(0, 2).toLowerCase();
  const push = (level, rule, msg, el, cap = 3) => { count[rule] = (count[rule] || 0) + 1; if (count[rule] <= cap) out.push({ level, rule, msg, el }); };
  const name = (e) => { let d = e.tagName.toLowerCase() + (e.id ? '#' + e.id : ''); const t = (e.innerText || e.alt || '').trim().replace(/\s+/g, ' ').slice(0, 44); return t ? d + ` "${t}"` : d; };
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }); };
  const SKIP = 'script,style,noscript,code,pre,kbd,samp,textarea,input,select,option,svg,[contenteditable],[aria-hidden=true],.sr,.sr-only,.visually-hidden';
  // 1. text: punctuation and spaces, read from every visible text node
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.data.trim() && n.parentElement && !n.parentElement.closest(SKIP) && shown(n.parentElement) ? 1 : 2 });
  const snip = (t, i) => '…' + t.slice(Math.max(0, i - 18), i + 18).replace(/\s+/g, ' ').trim() + '…';
  const RULES = [
    ['quotes', /(^|[\s(\[«])["'](?=\p{L})|\p{L}["'](?=[\s.,;:!?)»]|$)/u, 'Straight quote: use typographic quotes (“ ” ‘ ’ or « »)'],
    ['quotes', /\p{L}'\p{L}/u, 'Straight apostrophe: use ’'],
    ['dash', /\p{L} - \p{L}/u, 'Spaced hyphen used as a dash: use an en dash (–) or em dash (—)'],
    ['ellipsis', /\.\.\./, 'Three dots: use the ellipsis character (…)'],
    ['nbsp', /\d \d{3}(?!\d)/, 'Thousands separated by a normal space: the number can break across two lines (use a non-breaking or narrow space)'],
    ['nbsp', /\d (km|kg|ch|cv|ko|mo|go|kb|mb|gb|dh|mad|€|\$|%|h|min|mm|cm|m|l|kw|nm)(?![\p{L}\d])/iu, 'Number and unit joined by a normal space: they can land on two lines'],
  ];
  if (lang === 'fr') RULES.push(['fr-space', /\p{L}( [:;!?»]|« )/u, 'French punctuation after a normal space: « : ; ! ? » can be pushed alone onto the next line (use a non-breaking space)'], ['fr-space', /\p{L}[;!?](\s|$)/u, 'French punctuation needs a (non-breaking) space before ; ! ?']);
  for (let n; (n = tw.nextNode());) for (const [rule, re, msg] of RULES) { const m = re.exec(n.data); if (m) push('warn', rule, `${msg}: ${snip(n.data, m.index + 1)}`, name(n.parentElement)); }
  // 2. typography of blocks
  const blocks = [...document.querySelectorAll('h1,h2,h3,h4,p,li,blockquote,figcaption,dd,.lede')].filter(shown);
  for (const e of blocks) {
    const cs = getComputedStyle(e), fs = parseFloat(cs.fontSize), lh = cs.lineHeight === 'normal' ? fs * 1.2 : parseFloat(cs.lineHeight), ls = cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing);
    const text = (e.innerText || '').trim(), lines = Math.round(e.getBoundingClientRect().height / lh);
    if (!text) continue;
    if (fs >= 44 && ls >= 0 && text.length > 3 && !/^\d+$/.test(text)) push('warn', 'display-tracking', `${Math.round(fs)}px headline at default letter-spacing: large type looks loose (tighten to about −0.02em)`, name(e));
    if (fs >= 44 && lh / fs > 1.3 && lines > 1) push('warn', 'display-leading', `${Math.round(fs)}px headline with line-height ${(lh / fs).toFixed(2)}: big type wants about 0.95–1.15`, name(e));
    if (fs <= 20 && lines >= 3 && lh / fs < 1.3 && /^(P|LI|BLOCKQUOTE|DD)$/.test(e.tagName)) push('warn', 'body-leading', `Body text with line-height ${(lh / fs).toFixed(2)}: reading text wants 1.4–1.7`, name(e));
    if (/^(P|LI|BLOCKQUOTE|DD)$/.test(e.tagName) && fs <= 24 && lines >= 3 && !e.querySelector('br')) { const cpl = text.length / lines; if (cpl > 95) push('warn', 'measure', `About ${Math.round(cpl)} characters per line: hard to read (aim for 45–80, e.g. max-width: 68ch)`, name(e)); }
    // a lone last word on a headline or a lede (only one word on the final line)
    if ((/^H[1-3]$/.test(e.tagName) || fs >= 22) && lines >= 2 && text.split(/\s+/).length >= 4) {
      const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let last = null; for (let n; (n = w.nextNode());) if (n.data.trim()) last = n;
      if (last) {
        const t = last.data.replace(/\s+$/, ''), end = t.length, sp = t.search(/\s\S+$/);
        if (sp > 0) {
          const r1 = document.createRange(); r1.setStart(last, sp + 1); r1.setEnd(last, end);
          const prev = t.slice(0, sp).search(/\S+\s*$/), r0 = document.createRange(); r0.setStart(last, Math.max(0, prev)); r0.setEnd(last, sp);
          const a = r0.getClientRects(), b = r1.getClientRects();
          if (a.length && b.length && b[b.length - 1].top - a[a.length - 1].top > lh * .5 && t.slice(sp + 1).length < 14) push('warn', 'widow', `Last line holds one word ("${t.slice(sp + 1)}"): use text-wrap: balance / pretty, or a non-breaking space`, name(e));
        }
      }
    }
  }
  // small capitals labels need air
  for (const e of [...document.querySelectorAll('p,span,small,a,button,label,dt,th,li,div')].filter((x) => x.childElementCount === 0 && shown(x))) {
    const cs = getComputedStyle(e), t = (e.textContent || '').trim(), fs = parseFloat(cs.fontSize), ls = cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing);
    if (t.length >= 4 && fs <= 16 && (cs.textTransform === 'uppercase' || cs.fontVariantCaps.includes('caps')) && /\p{L}{3}/u.test(t) && ls < fs * 0.04) push('warn', 'caps-tracking', 'Small capitals without letter-spacing: open them up (about 0.08–0.16em)', name(e));
  }
  // 3. photos stretched out of shape
  for (const im of [...document.querySelectorAll('img')].filter(shown)) {
    if (!im.naturalWidth || !im.naturalHeight || /\.svg($|\?)|^data:image\/svg/.test(im.currentSrc || im.src)) continue;
    const r = im.getBoundingClientRect(), fit = getComputedStyle(im).objectFit;
    if (fit === 'fill' && r.width > 40 && r.height > 40 && Math.abs(r.width / r.height / (im.naturalWidth / im.naturalHeight) - 1) > .03) push('fail', 'img-distort', `Photo stretched out of shape (${Math.round(r.width)}×${Math.round(r.height)} for a ${im.naturalWidth}×${im.naturalHeight} file): use object-fit: cover or the right ratio`, name(im));
  }
  // 4. corner radii that do not agree (controls and framed blocks)
  const radii = new Map();
  for (const e of [...document.querySelectorAll('button,input,select,textarea,.btn,[class*=card],a[class],figure,img,dialog,[role=dialog]')].filter(shown)) {
    const v = getComputedStyle(e).borderTopLeftRadius; const px = parseFloat(v); if (!px || px >= 999 || v.includes('%') || px * 2 >= Math.min(e.offsetWidth, e.offsetHeight) - 1) continue;
    radii.set(Math.round(px), (radii.get(Math.round(px)) || 0) + 1);
  }
  if (radii.size > 4) push('warn', 'radius-mix', `${radii.size} different corner radii on controls and frames (${[...radii.keys()].sort((a, b) => a - b).join(', ')} px): pick two or three and reuse them`, 'page');
  // 5. links inside reading text that look like the text around them
  for (const a of [...document.querySelectorAll('p a[href], li a[href], dd a[href]')].filter(shown).slice(0, 200)) {
    const p = a.parentElement, ca = getComputedStyle(a), cp = getComputedStyle(p);
    const own = (p.innerText || '').trim().length, links = [...p.querySelectorAll('a')].reduce((n, x) => n + (x.innerText || '').trim().length, 0);
    if (own <= (a.innerText || '').trim().length + 12 || links >= own * .7) continue;   // a row of links, not a link inside reading text
    const after = getComputedStyle(a, '::after'), before = getComputedStyle(a, '::before');
    if ([after, before].some(x => x.content !== 'none' && parseFloat(x.height) > 0 && parseFloat(x.height) <= 4)) continue;   // underline drawn with a pseudo-element
    if (!ca.textDecorationLine.includes('underline') && ca.color === cp.color && ca.fontWeight === cp.fontWeight && ca.borderBottomStyle === 'none' && ca.backgroundImage === 'none') push('warn', 'link-hidden', 'Link inside text looks like the text around it: underline it or set it apart', name(a));
  }
  for (const k of Object.keys(count)) if (count[k] > 3) out.push({ level: 'warn', rule: k, msg: `… and ${count[k] - 3} more of the same`, el: 'page' });
  return out;
}

// Opened states: a resting screenshot never shows a dropdown list, a date picker, a window or a photo viewer.
// Each one is opened for real and photographed. A browser's stock list or picker is drawn outside the page,
// so it never appears in any screenshot: that absence is reported as the finding.
async function openStates(page, W, tag) {
  const mobile = W < 600, lines = []
  const targets = await page.evaluate(() => {
    const seen = new Set(), out = [], vis = (e) => { const r = e.getBoundingClientRect(); return e.checkVisibility() && r.width > 4 && r.height > 4 }
    const nm = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + ((e.getAttribute('aria-label') || (e.labels && e.labels[0] && e.labels[0].textContent) || e.textContent || '').trim() ? ` "${(e.getAttribute('aria-label') || (e.labels && e.labels[0] && e.labels[0].textContent) || e.textContent).trim().replace(/\s+/g, ' ').slice(0, 30)}"` : '')
    const add = (e, kind) => { const k = kind + (e.id || e.name || e.className || out.length); if (seen.has(k) || out.length >= 14) return; seen.add(k); e.dataset.lensOpen = out.length; out.push({ i: out.length, kind, d: nm(e) }) }
    // A native <select> that is hidden and replaced by a custom combobox is tested through that combobox.
    const combos = [...document.querySelectorAll('[role=combobox],[aria-haspopup=listbox]')].filter(vis)
    document.querySelectorAll('select:not([multiple])').forEach((e) => {
      if (!e.checkVisibility() && combos.some((c) => c.parentElement && c.parentElement.contains(e))) return
      if (vis(e.closest('.pk,label,div') || e)) add(e, 'list')
    })
    combos.forEach((e) => add(e, 'combo'))
    document.querySelectorAll('input[type=date],input[type=time],input[type=datetime-local],input[type=month]').forEach((e) => vis(e.parentElement) && add(e, 'picker'))
    document.querySelectorAll('[aria-haspopup=dialog],[aria-haspopup=true]:not(select)').forEach((e) => vis(e) && add(e, 'window'))
    // Small components a resting screenshot never shows: accordions and toggles (menus, filters, disclosures)
    ;[...document.querySelectorAll('details:not([open]) > summary')].filter(vis).slice(0, 2).forEach((e) => add(e, 'disclosure'))
    ;[...document.querySelectorAll('button[aria-expanded=false],[role=button][aria-expanded=false]')].filter((e) => vis(e) && !e.matches('[role=combobox]')).slice(0, 4).forEach((e) => add(e, 'toggle'))
    const ph = [...document.querySelectorAll('main img, article img')].find((im) => { const r = im.getBoundingClientRect(); return r.width >= 280 && r.height >= 180 && !im.closest('a,button') })
    if (ph) add(ph, 'photo')
    return out
  })
  for (const t of targets) {
    const box = await page.evaluate((i) => {
      document.querySelectorAll('dialog[open]').forEach((d) => d.close())
      const e = document.querySelector(`[data-lens-open="${i}"]`); if (!e) return null
      e.scrollIntoView({ block: 'center', behavior: 'instant' })
      const host = e.matches('select,input') && e.getBoundingClientRect().width < 8 ? e.parentElement : e
      host.scrollIntoView({ block: 'center', behavior: 'instant' })
      const r = host.getBoundingClientRect()
      window.__lensOpenBefore = new Set([...document.querySelectorAll('[role=listbox],[role=menu],[role=grid],[role=dialog],dialog[open],:popover-open')].filter((x) => x.checkVisibility()))
      const x = r.left + Math.min(r.width / 2, 60), y = r.top + r.height / 2, under = document.elementFromPoint(x, y)
      const hit = under && under !== host && !host.contains(under) ? (under.tagName.toLowerCase() + (under.className && typeof under.className === 'string' ? '.' + under.className.trim().split(/\s+/)[0] : '')) : ''
      return { x, y, href: location.href, hit }
    }, t.i)
    if (!box) continue
    await page.waitForTimeout(250)
    try { if (mobile) await page.touchscreen.tap(box.x, box.y); else await page.mouse.click(box.x, box.y) } catch { continue }
    await page.waitForTimeout(800)
    const got = await page.evaluate(([href, i]) => {
      if (location.href.split('#')[0] !== href.split('#')[0]) return 'left'
      const t = document.querySelector('[data-lens-open="' + i + '"]')
      if (t && t.matches('summary')) return t.parentElement.open ? 'panel' : 'none'
      if (t && t.getAttribute('aria-expanded') === 'true' && !t.matches('[role=combobox]')) return 'panel'
      const p = [...document.querySelectorAll('[role=listbox],[role=menu],[role=grid],[role=dialog],dialog[open],:popover-open')].find((x) => x.checkVisibility() && !window.__lensOpenBefore.has(x) && x.getBoundingClientRect().height > 30)
      return p ? 'panel' : 'none'
    }, [box.href, t.i])
    if (got === 'left') { lines.push(`  OPEN ${t.d}: clicking it leaves the page (not photographed)`); await page.goBack().catch(() => {}); await settle(page); continue }
    const file = `open-${tag}-${String(t.i + 1).padStart(2, '0')}.png`
    if (got === 'panel') { await page.screenshot({ path: join(out, file) }); lines.push(`  OPEN ${t.kind} ${t.d}: designed ${t.kind === 'photo' ? 'viewer' : t.kind === 'window' ? 'window' : t.kind === 'disclosure' || t.kind === 'toggle' ? 'opened state' : 'panel'} -> ${file}`) }
    else if (box.hit) lines.push(`  COVERED ${t.d}: the click landed on ${box.hit} on top of it, so nothing could open`)
    else if (t.kind === 'combo') lines.push(`  BROKEN-LIST ${t.d}: custom dropdown, but clicking it opened no list`)
    else if (t.kind === 'disclosure' || t.kind === 'toggle') lines.push(`  NO-OPEN ${t.kind} ${t.d}: clicking it did not open anything`)
    else if (t.kind === 'list') lines.push(`  STOCK-LIST ${t.d}: opens the browser's own grey list (drawn outside the page, so no screenshot can show it)`)
    else if (t.kind === 'picker') lines.push(`  STOCK-PICKER ${t.d}: opens the browser's own calendar/picker (drawn outside the page)`)
    else if (t.kind === 'photo') lines.push(`  NO-ZOOM ${t.d}: content photo, clicking does nothing`)
    else lines.push(`  OPEN ${t.d}: says it opens a window, but nothing appeared`)
    await page.keyboard.press('Escape').catch(() => {}); await page.waitForTimeout(300)
  }
  return lines
}

// ------------------------------------------------------------------ website mode
if (siteMode) {
  const vps = (flags.viewports || '390x844,1440x900').split(',').map((v) => v.trim().split('x').map(Number)).filter(([w, h]) => w > 0 && h > 0)
  const maxTiles = +(flags['max-tiles'] || 12)
  const styles = { source: target, capturedAt: new Date().toISOString(), viewports: {} }
  console.log(`lens: website ${pageUrl}`)
  for (const [W, H] of vps) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, isMobile: W < 600, hasTouch: W < 600, userAgent: W < 600 ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' : undefined })
    const page = await ctx.newPage()
    const errs = [], failed = []
    page.on('pageerror', (e) => errs.push(e.message.split('\n')[0]))
    page.on('requestfailed', (r) => { if (!/favicon|analytics|doubleclick|googletagmanager|facebook/.test(r.url())) failed.push(`${r.failure()?.errorText || 'failed'} ${r.url().slice(0, 100)}`) })
    let resp
    try { resp = await page.goto(pageUrl, { waitUntil: 'load', timeout: TIMEOUT }) } catch (e) {
      try { resp = await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: TIMEOUT }) } catch (e2) { console.error(`lens: could not load ${pageUrl} at ${W}px: ${e2.message.split('\n')[0]}`); await browser.close(); process.exit(2) }
    }
    if (resp && resp.status() >= 400) console.log(`HTTP-${resp.status()} the server answered ${resp.status()} at ${W}px (bot wall or error page: look at the screenshot before trusting anything)`)
    await settle(page)
    const docH = await page.evaluate(() => document.documentElement.scrollHeight)
    const tag = `${W}`
    const CAP = 16000
    const fullH = Math.min(docH, CAP)
    await page.screenshot({ path: join(out, `full-${tag}.png`), fullPage: true, clip: { x: 0, y: 0, width: W, height: fullH } })
    const n = Math.min(maxTiles, Math.ceil(fullH / H))
    const tiles = []
    for (let i = 0; i < n; i++) {
      const y = i * H, h = Math.min(H, fullH - y); if (h < 40) break
      const p = join(out, `tile-${tag}-${String(i + 1).padStart(2, '0')}.png`)
      await page.screenshot({ path: p, fullPage: true, clip: { x: 0, y, width: W, height: h } })
      tiles.push(basename(p))
    }
    const r = await page.evaluate(textChecks, { W, H, mode: 'site' })
    styles.viewports[tag] = await page.evaluate(extractStyles)
    const details = await page.evaluate(detailsAudit, { mobile: W < 600 })
    const opened = flags['no-open'] ? [] : await openStates(page, W, tag)
    console.log(`\n[${W}x${H}] page ${docH}px tall, ${r.count} text elements checked`)
    console.log(`  full-${tag}.png${docH > CAP ? ` (cut at ${CAP}px of ${docH}px)` : ''}; ${tiles.length} tiles: ${tiles[0]} … ${tiles[tiles.length - 1]}${Math.ceil(fullH / H) > tiles.length ? ` (stopped at --max-tiles ${maxTiles}; rest is in full-${tag}.png)` : ''}`)
    if (r.sideways) { console.log('  ' + r.sideways); fail++ }
    for (const e of errs.slice(0, 8)) console.log('  PAGE-ERROR ' + e)
    for (const f of failed.slice(0, 8)) console.log('  REQUEST-FAILED ' + f)
    for (const i of r.issues) { console.log('  ' + i); fail++ }
    for (const c of r.contrast) console.log('  ' + c + '  (solid backgrounds only)')
    if (!r.issues.length && !r.sideways) console.log('  no overlap, sideways overflow or clipped text')
    if (details.length) { console.log('  details (typography, punctuation, photos, radii):'); for (const x of details) console.log(`  ${x.level === 'fail' ? 'FAIL' : 'DETAIL'} ${x.rule}: ${x.msg} [${x.el}]`) } else console.log('  details: none flagged')
    if (opened.length) { console.log('  opened states (lists, pickers, windows, photos):'); for (const l of opened) console.log('  ' + l) } else if (!flags['no-open']) console.log('  opened states: nothing to open on this page')
    await ctx.close()
  }
  writeFileSync(join(out, 'styles.json'), JSON.stringify(styles, null, 2))
  const d = styles.viewports[Object.keys(styles.viewports).pop()]
  console.log(`\nlens: styles.json -> ${d.fonts.families.slice(0, 3).map((f) => f.value).join(', ')} | text ${d.colors.text.slice(0, 3).map((c) => c.value).join(' ')} | bg ${d.colors.background.slice(0, 3).map((c) => c.value).join(' ')}`)
  console.log(`lens: output in ${out}`)
  await browser.close()
  process.exit(fail ? 1 : 0)
}

// ------------------------------------------------------------------ canvas mode (local .html) and images
let shot = file
if (isHtml) {
  const W = +(flags.w || 1080), H = +(flags.h || 1350)
  const page = await browser.newPage({ viewport: { width: W, height: H } })
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message))
  await page.goto(pageUrl)
  await page.evaluate(() => window.__ready)
  await page.waitForTimeout(150)
  const r = await page.evaluate(textChecks, { W, H, mode: 'canvas' })
  writeFileSync(join(out, 'styles.json'), JSON.stringify({ source: file, capturedAt: new Date().toISOString(), viewports: { [`${W}`]: await page.evaluate(extractStyles) } }, null, 2))
  shot = join(out, basename(file, extname(file)) + '.png')
  await page.screenshot({ path: shot })
  console.log(`lens: ${r.count} text elements checked in ${basename(file)}`)
  for (const e of errs) { console.log('PAGE-ERROR ' + e); fail++ }
  for (const i of r.issues) { console.log(i); fail++ }
  for (const c of r.contrast) console.log(c + '  (on a solid background; text over photos is not measured)')
  if (!r.issues.length && !errs.length) console.log('lens: no overlap, off-canvas or clipped text')
  await page.close()
}
await crops(shot)
await browser.close()
process.exit(fail ? 1 : 0)
