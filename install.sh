#!/usr/bin/env bash
# Installs pr-screenshot for the current user:
#   - Playwright and its Chromium, next to these scripts
#   - pr-screenshot and pr-screenshot-check on your PATH (symlinked into ~/.local/bin)
#   - the Claude Code skill (symlinked into ~/.claude/skills/pr-screenshot)
# Re-run it after a `git pull` to pick up dependency changes. Nothing is installed globally.
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
BIN=${PRS_BIN_DIR:-$HOME/.local/bin}
SKILLS=${CLAUDE_SKILLS_DIR:-$HOME/.claude/skills}

missing=()
for tool in git node npm jq curl openssl; do command -v "$tool" >/dev/null || missing+=("$tool"); done
if (( ${#missing[@]} )); then
  echo "Missing: ${missing[*]}. Install them first (see README: Dependencies)." >&2
  exit 1
fi
node -e 'process.exit(+process.versions.node.split(".")[0] >= 18 ? 0 : 1)' \
  || { echo "Node 18 or newer is required (found $(node --version))." >&2; exit 1; }

echo "Installing Playwright..."
(cd "$HERE" && npm install --no-audit --no-fund --silent)
(cd "$HERE" && npx --yes playwright install chromium)

mkdir -p "$BIN"
chmod +x "$HERE/scripts/pr-screenshot" "$HERE/scripts/pr-screenshot-check"
ln -sf "$HERE/scripts/pr-screenshot" "$BIN/pr-screenshot"
ln -sf "$HERE/scripts/pr-screenshot-check" "$BIN/pr-screenshot-check"
echo "Linked pr-screenshot and pr-screenshot-check into $BIN"
case ":$PATH:" in *":$BIN:"*) ;; *) echo "Add $BIN to your PATH." ;; esac

# Skip when the repo was cloned straight into the skills folder
if [[ "$HERE" != "$SKILLS/pr-screenshot" ]]; then
  mkdir -p "$SKILLS"
  if [[ -e "$SKILLS/pr-screenshot" && ! -L "$SKILLS/pr-screenshot" ]]; then
    echo "$SKILLS/pr-screenshot exists and isn't a link; leaving it alone."
  else
    ln -sfn "$HERE" "$SKILLS/pr-screenshot"
    echo "Linked the Claude Code skill into $SKILLS/pr-screenshot"
  fi
fi

command -v gh >/dev/null || echo "Optional: install the GitHub CLI (gh) to find the PR and post a comment."
command -v aws >/dev/null || echo "Optional: install the AWS CLI to upload screenshots to S3."
echo "Done. Next: add a .pr-screenshot.env to your project (see examples/)."
