# Shared by pr-screenshot and pr-screenshot-check. Sourced, not run.
# Works on bash 3.2 (macOS's /bin/bash), so no mapfile or associative arrays.

PRS_HOME=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)

# Per-project settings: .pr-screenshot.env at the repo root is sourced as shell, so
# only keep it in repos you trust. Environment variables set by the caller win.
prs_load_config() {
  local root=$1 file="$1/.pr-screenshot.env"
  [[ -f $file ]] || return 0
  local saved
  saved=$(env | grep -E '^PRS_' || true)
  set -a
  # shellcheck disable=SC1090
  . "$file"
  set +a
  # Re-apply anything the caller exported, so `PRS_X=y pr-screenshot` overrides the file
  # A for loop, not `while read`: bash 3.2 fires the ERR trap when read hits EOF in a function
  local line IFS=$'\n'
  for line in $saved; do export "$line"; done
}

# The branch PRs target: PRS_BASE_BRANCH, else origin's default branch, else main/master
prs_base_ref() {
  if [[ -n ${PRS_BASE_BRANCH:-} ]]; then echo "$PRS_BASE_BRANCH"; return; fi
  local r
  r=$(git symbolic-ref -q --short refs/remotes/origin/HEAD 2>/dev/null) && { echo "$r"; return; }
  for r in origin/main origin/master main master; do
    git rev-parse -q --verify "$r^{commit}" >/dev/null && { echo "$r"; return; }
  done
  return 1
}

# Files that change what a page looks like. Override with an extended regex.
PRS_UI_PATTERN_DEFAULT='^(app/(views|components|helpers|presenters|assets|javascript|frontend)|src|components|pages|styles|public)/|\.(css|scss|sass|less|html|erb|haml|slim|jsx|tsx|vue|svelte)$'

# Changed UI files between the merge base and HEAD, one per line (deletions excluded)
prs_ui_files() {
  local mb=$1
  git diff --name-only --diff-filter=d "$mb" HEAD \
    | grep -E "${PRS_UI_PATTERN:-$PRS_UI_PATTERN_DEFAULT}" || true
}

prs_sha256() {
  if command -v sha256sum >/dev/null; then sha256sum | cut -d' ' -f1; else shasum -a 256 | cut -d' ' -f1; fi
}

prs_mtime() { stat -c %Y "$1" 2>/dev/null || stat -f %m "$1"; }
