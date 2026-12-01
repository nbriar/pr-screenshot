# pr-screenshot

Screenshots for pull requests that change a web app's UI, taken by you or by a coding agent.

```bash
pr-screenshot /dashboard "/projects/12=Project detail"
```

It signs in, captures each page in headless Chrome, uploads the PNGs, and prints a
`### Screenshots` section to paste into the PR description. Take a "before" set from the
base branch's UI as well, and the section becomes a **Before | After | Comparison** table:
each pair is diffed pixel by pixel, and changed areas are boxed in magenta.

It ships as three things:

| Piece | What it's for |
| --- | --- |
| `scripts/pr-screenshot` | The capture, compare, upload and Markdown tool |
| `scripts/pr-screenshot-check` | A pre-push check that fails when UI files changed but the screenshots are missing or stale |
| `SKILL.md` | A [Claude Code skill](https://docs.claude.com/en/docs/claude-code/skills) that tells Claude when and how to use both, and what to look for when reviewing |

## Dependencies

Required:

- **bash** 3.2 or newer (macOS's built-in bash works)
- **git**
- **Node.js** 18 or newer, with **npm**
- **jq** 1.6 or newer
- **curl** and **openssl** (preinstalled on macOS and most Linux distributions)
- **Playwright** and Chromium. `install.sh` installs both next to the scripts. If your
  project already depends on `@playwright/test`, its copy is used instead. Google Chrome
  is used when it's installed, because its font rendering matches users' browsers.

Optional:

- **GitHub CLI (`gh`)**, logged in: finds the current branch's PR and posts or updates a
  Screenshots comment on it.
- **AWS CLI** with credentials that can write to your bucket: needed to upload images, so
  that they render on GitHub. Without a bucket, screenshots stay local.

macOS: `brew install jq node gh awscli`. Debian/Ubuntu: `sudo apt install jq nodejs npm`,
plus `gh` and `awscli` from their own install guides.

## Install

```bash
git clone https://github.com/nbriar/pr-screenshot.git ~/.claude/skills/pr-screenshot
~/.claude/skills/pr-screenshot/install.sh
```

The installer puts Playwright and Chromium in the clone, links `pr-screenshot` and
`pr-screenshot-check` into `~/.local/bin`, and links the skill into `~/.claude/skills` if
you cloned somewhere else. It installs nothing globally.

Then, in each project:

1. Add `tmp/screenshots/` to `.gitignore`.
2. Add a `.pr-screenshot.env` (see `examples/rails-vite.pr-screenshot.env`).
3. Optionally, install the pre-push check: `cp examples/pre-push .git/hooks/pre-push`.

## Usage

```
pr-screenshot [options] <path>[=Label] ...

  --as USER         sign in as this user (default $PRS_USER; neither = signed out)
  --no-login        capture signed-out pages
  --widths W,...    capture at these widths instead of 1440
  --mobile          also capture at 390x844
  --click SEL       click a CSS selector before capturing (repeatable): open a modal, tab, card
  --wait MS         settle time after load and after each click (default 1000)
  --subdomain SUB   capture on SUB.<host>, for multi-tenant apps
  --base URL        app URL
  --pr N            PR number (default: the current branch's, via gh)
  --before          this is the "before" set
  --dry-run         capture only
```

A path with a query string needs a label, because the label starts after the last `=`:
`"/search?q=shoes=Search results"`.

Output goes to `tmp/screenshots/`: the PNGs, `manifest.json`, `pr-body.md` (the section to
paste), and `sets/` with both the before and the after set.

### Before and after

Check out the base branch's versions of your UI files, take the before set, restore your
branch, and take the after set with the same paths and options. Either order works.

```bash
git checkout "$(git merge-base HEAD origin/main)" -- app/
pr-screenshot --before /dashboard
git checkout HEAD -- app/
pr-screenshot /dashboard
```

`--before` is detected on its own when the changed UI files on disk match the base.

## Configuration

Set these as environment variables, or in `.pr-screenshot.env` at the repo root. That file
is sourced as shell, so trust it like any script in the repo. Variables you set in the
environment override the file.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PRS_BASE_URL` | `http://localhost:$PORT`, else `:3000` | Where the app answers |
| `PRS_START_CMD` | none | Starts the app when nothing answers; stopped after the capture |
| `PRS_PREPARE_CMD` | none | Runs once before `PRS_START_CMD`, e.g. an asset build |
| `PRS_START_TIMEOUT` | `90` | Attempts, 2s apart, to wait for the app |
| `PRS_USER` | none | User to sign in as |
| `PRS_PASSWORD` | none | Password for the built-in form sign-in. Use a test account only |
| `PRS_LOGIN_PATH` | `/login` | Sign-in page; landing on it after sign-in means sign-in failed |
| `PRS_LOGIN_USER_SELECTOR` | email/user inputs | Field the user goes into |
| `PRS_LOGIN_PASSWORD_SELECTOR` | `input[type=password]` | Password field |
| `PRS_LOGIN_SUBMIT_SELECTOR` | the form's submit button | Submit button |
| `PRS_LOGIN_HOOK` | none | A `.mjs` module that signs in instead (see `examples/login-email-only.mjs`) |
| `PRS_S3_BUCKET` | none | Bucket to upload to; without it images stay local |
| `PRS_S3_REGION` | `us-east-1` | Bucket region |
| `PRS_S3_PREFIX` | `pr` | Key prefix |
| `PRS_PUBLIC_BASE_URL` | the bucket's S3 URL | Public URL for that bucket, e.g. a CDN in front of it |
| `PRS_COMMENT` | `1` | `0` to never comment on the PR |
| `PRS_BASE_BRANCH` | `origin/HEAD`, else `main`/`master` | Branch PRs target |
| `PRS_UI_PATTERN` | common view, component and style paths | Extended regex for files that count as UI changes |
| `PRS_OUT` | `tmp/screenshots` | Output directory, relative to the repo root |

## Hosting the images

GitHub only renders images it can fetch, so uploads need public URLs. Use a dedicated
bucket:

```bash
aws s3api create-bucket --bucket BUCKET_NAME --region us-west-2 \
  --create-bucket-configuration LocationConstraint=us-west-2
aws s3api put-public-access-block --bucket BUCKET_NAME --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=false,RestrictPublicBuckets=false
aws s3api put-bucket-policy --bucket BUCKET_NAME --policy file://examples/aws/bucket-policy.json
aws s3api put-bucket-lifecycle-configuration --bucket BUCKET_NAME \
  --lifecycle-configuration file://examples/aws/lifecycle.json
```

(Replace `BUCKET_NAME` in the JSON files too.)

- The policy allows anonymous `GetObject` on `pr/*` only and grants no listing. Each upload
  goes under a random 24-character key, so URLs can't be guessed or enumerated.
- The lifecycle rule deletes screenshots after 90 days.
- Give uploaders `examples/aws/uploader-policy.json` (PutObject on `pr/*` only). On a CI
  runner or build server, attach it to an instance role instead of storing keys.

**Anything you capture is public to anyone with the link.** Point the tool at development
or seeded data only, never at production or real customer data.

## Using it with coding agents

`SKILL.md` tells Claude Code to take screenshots for every UI change, open each PNG to check
it, paste the section unchanged, and take before/after sets for pages that change. It also
tells reviewers what to check. If your agents run unattended, wire `pr-screenshot-check`
into their pre-push step, so a missing or stale section comes back to the agent before the
push. If a run fails twice, an agent writes the error to `tmp/screenshots/SKIPPED`, which
the check accepts, so a broken environment doesn't block the push.

## License

MIT. See [LICENSE](LICENSE).
