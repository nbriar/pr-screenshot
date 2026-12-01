// Signs in (optionally), then screenshots each page at each viewport.
// Input comes from PRS_* environment variables set by pr-screenshot; writes PNGs and
// manifest.json to PRS_OUT_DIR.
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { loadPlaywright, launch } from './playwright.mjs';

const env = process.env;
const base = env.PRS_CAPTURE_BASE, out = env.PRS_OUT_DIR, user = env.PRS_USER || '';
const pages = JSON.parse(env.PRS_PAGES);
const settle = parseInt(env.PRS_WAIT_MS || '1000', 10);
const clicks = JSON.parse(env.PRS_CLICKS || '[]');
const loginPath = env.PRS_LOGIN_PATH || '/login';
const widths = (env.PRS_WIDTHS || '').split(',').filter(Boolean).map(Number);
const viewports = widths.length
  ? widths.map(w => ({ tag: `w${w}`, width: w, height: 900 }))
  : [{ tag: 'desktop', width: 1440, height: 900 }];
if (env.PRS_MOBILE === '1') viewports.push({ tag: 'mobile', width: 390, height: 844, isMobile: true });

const onLoginPage = url => new URL(url).pathname.replace(/\/$/, '') === loginPath.replace(/\/$/, '');

// Default sign-in: fill the login form's user field (and password, if given) and submit.
// Apps with another flow supply PRS_LOGIN_HOOK, a module whose default export does it.
async function formLogin({ page, baseURL, user }) {
  await page.goto(baseURL + loginPath, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator(env.PRS_LOGIN_USER_SELECTOR ||
    'input[type=email], input[name*=email i], input[name*=user i], input[name*=login i]').first().fill(user);
  if (env.PRS_PASSWORD) {
    await page.locator(env.PRS_LOGIN_PASSWORD_SELECTOR || 'input[type=password]').first().fill(env.PRS_PASSWORD);
  }
  await page.locator(env.PRS_LOGIN_SUBMIT_SELECTOR || 'form button[type=submit], form input[type=submit]').first().click();
  await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
}

let login = formLogin;
if (env.PRS_LOGIN_HOOK) {
  login = (await import(pathToFileURL(path.resolve(env.PRS_ROOT, env.PRS_LOGIN_HOOK)).href)).default;
}

const { chromium } = loadPlaywright();
const browser = await launch(chromium);
const results = [];
for (const vp of viewports) {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height },
    isMobile: !!vp.isMobile, hasTouch: !!vp.isMobile, deviceScaleFactor: vp.isMobile ? 2 : 1 });
  const page = await context.newPage();
  if (user) {
    try { await login({ page, context, baseURL: base, user, env }); }
    catch (e) { console.error(`sign-in as ${user} failed: ${e.message.split('\n')[0]}`); process.exit(3); }
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    if (onLoginPage(page.url())) { console.error(`sign-in as ${user} failed: still on ${loginPath}`); process.exit(3); }
  }
  for (const [i, p] of pages.entries()) {
    const file = `${String(i + 1).padStart(2, '0')}-${p.slug}-${vp.tag}.png`;
    let status = null;
    try {
      const resp = await page.goto(base + p.path, { waitUntil: 'networkidle', timeout: 45000 });
      status = resp ? resp.status() : null;
    } catch { status = 'timeout'; }
    await page.waitForTimeout(settle);
    for (const sel of clicks) {
      const target = page.locator(sel).first();
      if (await target.count() === 0) { console.error(`--click ${sel}: nothing matched on ${p.path}`); continue; }
      await target.scrollIntoViewIfNeeded().catch(() => {});
      await target.click({ timeout: 10000 }).catch(e => console.error(`--click ${sel}: ${e.message.split('\n')[0]}`));
      await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(settle);
    }
    await page.screenshot({ path: path.join(out, file), fullPage: true });
    results.push({ file, path: p.path, label: p.label, viewport: vp.tag, status,
      final: page.url().replace(base, ''), login_redirect: !!user && onLoginPage(page.url()) });
  }
  await context.close();
}
await browser.close();
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(results, null, 2));
