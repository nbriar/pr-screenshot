// Diffs before/after screenshot pairs pixel by pixel inside headless Chromium, so no
// image library is needed. For each changed pair it writes a diff PNG (the after page
// with each changed area boxed) and a one-line verdict to PRS_COMPARE_OUT.
import fs from 'fs';
import path from 'path';
import { loadPlaywright, launch } from './playwright.mjs';

const pairs = JSON.parse(process.env.PRS_PAIRS);
const { chromium } = loadPlaywright();
const browser = await launch(chromium);
const page = await browser.newPage();
const results = [];
for (const p of pairs) {
  const args = [fs.readFileSync(p.before).toString('base64'), fs.readFileSync(p.after).toString('base64')];
  const r = await page.evaluate(async ([a, b]) => {
    const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'data:image/png;base64,' + src; });
    const [imgA, imgB] = await Promise.all([load(a), load(b)]);
    const pixels = img => {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, img.width, img.height);
    };
    const A = pixels(imgA), B = pixels(imgB);
    const W = Math.max(A.width, B.width), H = Math.max(A.height, B.height);
    // Changes are gathered on a coarse grid, so nearby changed pixels merge into one box
    const CELL = 12, GW = Math.ceil(W / CELL), GH = Math.ceil(H / CELL), grid = new Uint8Array(GW * GH);
    let changed = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const inA = x < A.width && y < A.height, inB = x < B.width && y < B.height;
      const ia = (y * A.width + x) * 4, ib = (y * B.width + x) * 4;
      // A small per-channel tolerance ignores anti-aliasing noise
      const diff = !(inA && inB) || Math.max(Math.abs(A.data[ia] - B.data[ib]), Math.abs(A.data[ia + 1] - B.data[ib + 1]), Math.abs(A.data[ia + 2] - B.data[ib + 2])) > 24;
      if (diff) { changed++; grid[Math.floor(y / CELL) * GW + Math.floor(x / CELL)] = 1; }
    }
    // Connected groups of changed cells (8-neighbour, bridging one empty cell) become boxes
    const seen = new Uint8Array(GW * GH), boxes = [];
    for (let i = 0; i < grid.length; i++) {
      if (!grid[i] || seen[i]) continue;
      let x0 = GW, y0 = GH, x1 = -1, y1 = -1; const stack = [i]; seen[i] = 1;
      while (stack.length) {
        const c = stack.pop(), cx = c % GW, cy = (c - cx) / GW;
        x0 = Math.min(x0, cx); y0 = Math.min(y0, cy); x1 = Math.max(x1, cx); y1 = Math.max(y1, cy);
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const nx = cx + dx, ny = cy + dy, n = ny * GW + nx;
          if (nx >= 0 && ny >= 0 && nx < GW && ny < GH && grid[n] && !seen[n]) { seen[n] = 1; stack.push(n); }
        }
      }
      const pad = 4;
      boxes.push([Math.max(0, x0 * CELL - pad), Math.max(0, y0 * CELL - pad), Math.min(W, (x1 + 1) * CELL + pad), Math.min(H, (y1 + 1) * CELL + pad)]);
    }
    // Boxes within GAP px of each other merge, so a changed column or row reads as one area
    const GAP = 48;
    for (let merged = true; merged;) {
      merged = false;
      for (let i = 0; i < boxes.length && !merged; i++) for (let j = i + 1; j < boxes.length; j++) {
        const [a0, a1, a2, a3] = boxes[i], [b0, b1, b2, b3] = boxes[j];
        if (a0 - GAP <= b2 && b0 - GAP <= a2 && a1 - GAP <= b3 && b1 - GAP <= a3) {
          boxes[i] = [Math.min(a0, b0), Math.min(a1, b1), Math.max(a2, b2), Math.max(a3, b3)];
          boxes.splice(j, 1); merged = true; break;
        }
      }
    }
    boxes.sort((m, n) => m[1] - n[1] || m[0] - n[0]);
    let png = null;
    if (changed) {
      // Magenta rarely appears in app palettes, so the boxes never read as part of the UI
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(imgB, 0, 0);
      x.fillStyle = 'rgba(217, 0, 217, 0.14)'; x.strokeStyle = 'rgba(217, 0, 217, 0.9)'; x.lineWidth = 2;
      for (const [bx0, by0, bx1, by1] of boxes) {
        x.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
        x.strokeRect(bx0 + 1, by0 + 1, bx1 - bx0 - 2, by1 - by0 - 2);
      }
      png = c.toDataURL('image/png').split(',')[1];
    }
    return { changed, total: W * H, ha: A.height, hb: B.height, wa: A.width, wb: B.width, boxes, png };
  }, args);
  let summary = 'Identical: no pixel differences.';
  if (r.changed) {
    fs.writeFileSync(p.diff, Buffer.from(r.png, 'base64'));
    const pct = r.changed / r.total * 100, n = r.boxes.length;
    // Vertical extents of the areas, overlapping ones combined
    const spans = [];
    for (const [, y0, , y1] of [...r.boxes].sort((m, n) => m[1] - n[1])) {
      const last = spans[spans.length - 1];
      if (last && y0 <= last[1]) last[1] = Math.max(last[1], y1); else spans.push([y0, y1]);
    }
    const where = spans.slice(0, 3).map(([y0, y1]) => `${y0}–${y1}`).join(', ') + (spans.length > 3 ? ` and ${spans.length - 3} more` : '');
    summary = `Changed: ${pct < 0.1 ? '<0.1' : pct.toFixed(1)}% of pixels in ${n} area${n === 1 ? '' : 's'}, at y ${where} px`;
    if (r.ha !== r.hb || r.wa !== r.wb) summary += `; page size ${r.wa}×${r.ha} → ${r.wb}×${r.hb}, so content below a change shifts`;
    summary += '.';
  }
  results.push({ path: p.path, viewport: p.viewport, identical: !r.changed, summary, diff: r.changed ? path.basename(p.diff) : null });
}
await browser.close();
fs.writeFileSync(process.env.PRS_COMPARE_OUT, JSON.stringify(results, null, 2));
