---
name: pr-screenshot
description: Screenshot the pages a UI change affects, and put a Screenshots section (or a Before | After | Comparison table with pixel diffs) in the pull request description. Use whenever a change touches views, components, templates, styles or front-end code and is headed for a PR; when asked for screenshots, before/after images or visual proof of a UI change; or when reviewing a UI PR that lacks them.
---

# pr-screenshot

`pr-screenshot` drives headless Chrome against the app running from this checkout. It
signs in if asked, captures each page, uploads the PNGs, and prints a Markdown
`### Screenshots` section, which it also saves to `tmp/screenshots/pr-body.md`. Screenshots
work in a headless session: you don't need a display, and a render test is not a substitute.

If `pr-screenshot --help` fails, the tool isn't installed: tell the user to run
`install.sh` from this skill's folder and stop.

## When you change UI

1. Make sure the app can run: either it is already up (on `$PRS_BASE_URL`, or
   `http://localhost:$PORT`), or the project's `.pr-screenshot.env` sets `PRS_START_CMD`.
2. Pick every page whose output your change affects, and a record that shows the change.
   An empty list, a 0-count, an error page or a page without your new element doesn't
   count. If the dev database has no such record, create one (seeds, factories, a console
   script kept out of the commit). "No matching data" is not a reason to skip.
3. Run it:

   ```bash
   pr-screenshot "/projects/12=Project detail" /settings
   ```

   - A path with a query string needs a label, because the label starts after the last `=`:
     `"/search?q=a=Search results"`.
   - `--as user@example.test` signs in as that user (default `$PRS_USER`); `--no-login`
     captures signed-out pages.
   - UI hidden until clicked (a collapsed card, modal, tab or drawer): `--click '<css>'`
     (repeatable; prefer `data-*` attribute selectors) and raise `--wait` to 3000–5000.
   - `--widths 640,1024,1440` for responsive work, `--mobile` for a phone viewport,
     `--subdomain acme` for a multi-tenant page on `acme.<host>`.
4. **Open every PNG** in `tmp/screenshots/` before relying on it. Each must show the real
   page with your change visible: not a login page, 404, error, collapsed or still-loading
   state. Retake with a different record, `--click` or `--wait` until it does.
5. Put the printed section, unchanged, at the end of the PR description, replacing any
   older Screenshots section. Never leave a bare link instead of the images.
6. Re-run after later UI edits so the section stays current. If the project uses
   `pr-screenshot-check` as a pre-push hook, a stale or missing section blocks the push.

Only if the script fails after one retry may you skip: write its error to
`tmp/screenshots/SKIPPED` and paste the same error into the PR description under
`### Screenshots`.

## Before and after

When a change alters an existing page, show both. Take the two sets with the same paths,
labels and options, in either order:

```bash
git checkout "$(git merge-base HEAD origin/main)" -- app/   # the base's UI files
pr-screenshot --before "/projects/12=Project detail"
git checkout HEAD -- app/                                     # back to your branch
pr-screenshot "/projects/12=Project detail"
```

(Use the project's base branch and UI directories.) The second run diffs each pair and
prints a `| Before | After | Comparison |` table. The Comparison cell says **Identical**,
or **Changed** with the share of pixels, the number of areas, where they are, and a diff
image with each changed area boxed in magenta.

- Paste the table unchanged. Never lay out before/after images yourself.
- Open each diff image. If a box covers more than the change you meant to make, fix the
  code or explain the extra difference in the PR description. A box over a spinner or
  a half-loaded value means the capture was mid-load: raise `--wait` and retake.

## When you review a UI PR

- No `### Screenshots` section with embedded images, only a bare link, or images that
  don't show the changed UI itself: ask for `pr-screenshot` runs, naming the pages, the
  user to sign in as and any `--click` selector needed.
- **Identical** means the page didn't change visually; it needs no visual check.
- **Changed** on a page the PR says keeps its look is a finding, unless the PR explains it.
  Dynamic content (relative times, charts, random data) can also show up as changes.

## Safety

Uploaded screenshots are public to anyone with the URL. Capture seeded or test data only,
never production data or real customer information.
