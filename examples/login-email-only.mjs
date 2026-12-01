// Sign-in hook for apps whose development sign-in takes only an email (a magic-link or
// one-time-code flow that the dev environment lets through). Point PRS_LOGIN_HOOK at a
// copy of this file and adjust it.
//
// A hook is a module whose default export signs `user` in on `context`. pr-screenshot
// then opens "/" and fails if the browser is still on PRS_LOGIN_PATH.
export default async function login({ page, context, baseURL, user, env }) {
  const loginPath = env.PRS_LOGIN_PATH || '/sign-in';
  await page.goto(baseURL + loginPath, { waitUntil: 'domcontentloaded', timeout: 120000 });

  // Rails-style CSRF: the layout's meta tag, else the form's hidden field
  const token =
    await page.locator('meta[name="csrf-token"]').getAttribute('content', { timeout: 2000 }).catch(() => null) ||
    await page.locator('input[name="authenticity_token"]').first().getAttribute('value', { timeout: 2000 }).catch(() => null);

  // Posting through the context's request API shares its cookie jar with the page
  const res = await context.request.post(baseURL + loginPath, {
    form: { email: user, ...(token ? { authenticity_token: token } : {}) },
    headers: token ? { 'X-CSRF-Token': token } : {},
    maxRedirects: 5,
  });
  if (!res.ok()) console.error(`POST ${loginPath} -> ${res.status()}`);
}
