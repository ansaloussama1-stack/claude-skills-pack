// design-lens: see a design clearly before calling it done.
// Usage (from a folder whose node_modules has @playwright/test):
//   node ~/.claude/skills/design-lens/lens.mjs <file.html|file.png|file.jpg> [--w 1080 --h 1350] [--q "a=1"] [--out dir]
// HTML: loads it (waits for window.__ready if set), checks the DOM, screenshots it, then crops.
// Image: crops only. Crops = 4 quadrants at full resolution + a 3x3 overview, written to --out
// (default: <file>.lens/). Prints a report; exit code 1 when a check fails.
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { basename, extname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const args = process.argv.slice(2)
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d }
const file = resolve(args.find((a) => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.startsWith('--')) || '')
if (!existsSync(file)) { console.error('lens: file not found', file); process.exit(2) }
const req = createRequire(join(process.cwd(), 'noop.js'))
const { chromium } = req('@playwright/test')
const out = resolve(opt('out', file + '.lens'))
mkdirSync(out, { recursive: true })
const isHtml = /\.html?$/i.test(file)
const browser = await chromium.launch()
let shot = file
let fail = 0
if (isHtml) {
  const W = +opt('w', 1080), H = +opt('h', 1350)
  const page = await browser.newPage({ viewport: { width: W, height: H } })
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message))
  await page.goto(pathToFileURL(file).href + (opt('q') ? '?' + opt('q') : ''))
  await page.evaluate(() => window.__ready)
  await page.waitForTimeout(150)
  const r = await page.evaluate(({ W, H }) => {
    const lum = (c) => { const m = c.match(/[\d.]+/g); if (!m) return null; const [r, g, b] = m.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return { L: 0.2126 * r + 0.7152 * g + 0.0722 * b, a: m[3] === undefined ? 1 : +m[3] } }
    const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage !== 'none') return null; const l = lum(s.backgroundColor); if (l && l.a > 0.9) return l.L } return null }
    const name = (el) => (el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : '')) + ' "' + el.textContent.trim().slice(0, 28) + '"'
    const texts = []
    document.querySelectorAll('body *').forEach((el) => {
      const s = getComputedStyle(el)
      if (s.visibility === 'hidden' || +s.opacity === 0 || s.display === 'none') return
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
      if (!own) return
      const range = document.createRange(); range.selectNodeContents(el)
      const b = range.getBoundingClientRect()
      if (b.width < 2 || b.height < 2) return
      texts.push({ el, b, s })
    })
    const issues = []
    for (const { el, b } of texts) {
      if (b.left < -1 || b.top < -1 || b.right > W + 1 || b.bottom > H + 1) issues.push(`OFF-CANVAS ${name(el)} [${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.right)},${Math.round(b.bottom)}]`)
      if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== 'visible') issues.push(`CLIPPED ${name(el)} (${el.scrollWidth} > ${el.clientWidth}px)`)
    }
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i], c = texts[j]
      if (a.el.contains(c.el) || c.el.contains(a.el)) continue
      const x = Math.min(a.b.right, c.b.right) - Math.max(a.b.left, c.b.left), y = Math.min(a.b.bottom, c.b.bottom) - Math.max(a.b.top, c.b.top)
      if (x > 3 && y > 3) issues.push(`OVERLAP ${name(a.el)}  ×  ${name(c.el)} (${Math.round(x)}×${Math.round(y)}px)`)
    }
    const contrast = []
    for (const { el, s } of texts) {
      if (s.webkitTextFillColor === 'rgba(0, 0, 0, 0)' || s.color === 'rgba(0, 0, 0, 0)') continue
      const fg = lum(s.color), bg = bgOf(el)
      if (!fg || bg === null) continue
      const ratio = (Math.max(fg.L, bg) + 0.05) / (Math.min(fg.L, bg) + 0.05)
      const big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.6 && +s.fontWeight >= 700)
      if (ratio < (big ? 3 : 4.5)) contrast.push(`LOW-CONTRAST ${ratio.toFixed(2)}:1 ${name(el)}`)
    }
    return { issues, contrast, count: texts.length }
  }, { W, H })
  shot = join(out, basename(file, extname(file)) + '.png')
  await page.screenshot({ path: shot })
  console.log(`lens: ${r.count} text elements checked in ${basename(file)}`)
  for (const e of errs) { console.log('PAGE-ERROR ' + e); fail++ }
  for (const i of r.issues) { console.log(i); fail++ }
  for (const c of r.contrast) console.log(c + '  (on a solid background; text over photos is not measured)')
  if (!r.issues.length && !errs.length) console.log('lens: no overlap, off-canvas or clipped text')
}
// crops: quadrants at full resolution + 3x3 overview with grid labels
const page = await browser.newPage()
const mime = /\.png$/i.test(shot) ? 'image/png' : /\.webp$/i.test(shot) ? 'image/webp' : 'image/jpeg'
const src = `data:${mime};base64,${readFileSync(shot).toString('base64')}`
await page.setContent(`<img src="${src}">`)
const dims = await page.evaluate(async () => { const i = document.images[0]; await i.decode(); return [i.naturalWidth, i.naturalHeight] })
const [IW, IH] = dims
await page.setViewportSize({ width: IW, height: IH })
await page.setContent(`<body style="margin:0"><img src="${src}" style="display:block"></body>`)
await page.evaluate(() => document.images[0].decode())
const q = [['tl', 0, 0], ['tr', 1, 0], ['bl', 0, 1], ['br', 1, 1]]
for (const [n, cx, cy] of q) await page.screenshot({ path: join(out, `q-${n}.png`), clip: { x: cx * IW / 2, y: cy * IH / 2, width: IW / 2, height: IH / 2 } })
await page.setContent(`<body style="margin:0;position:relative"><img src="${src}" style="display:block">${[1, 2].map((k) => `<div style="position:absolute;left:${k * 33.333}%;top:0;bottom:0;border-left:2px dashed #f0f"></div><div style="position:absolute;top:${k * 33.333}%;left:0;right:0;border-top:2px dashed #f0f"></div>`).join('')}</body>`)
await page.evaluate(() => document.images[0].decode())
await page.screenshot({ path: join(out, 'grid.png') })
await browser.close()
console.log(`lens: crops in ${out} -> q-tl/q-tr/q-bl/q-br.png (full resolution), grid.png (${IW}x${IH})`)
process.exit(fail ? 1 : 0)
