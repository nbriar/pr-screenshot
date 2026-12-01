// Playwright from the project under test if it has one (its pinned browsers), else the
// copy install.sh put next to these scripts.
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const roots = [process.env.PRS_ROOT, path.join(here, '..')].filter(Boolean);

export function loadPlaywright() {
  for (const root of roots) {
    const require = createRequire(path.join(root, 'package.json'));
    for (const name of ['@playwright/test', 'playwright']) {
      try { return require(name); } catch { /* try the next */ }
    }
  }
  console.error('Playwright not found: run install.sh, or add @playwright/test to the project');
  process.exit(4);
}

export async function launch(chromium) {
  // The system Chrome renders fonts like a real user's browser; fall back to bundled Chromium
  try { return await chromium.launch({ channel: 'chrome' }); }
  catch { return await chromium.launch(); }
}
