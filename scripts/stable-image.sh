#!/usr/bin/env bash
#
# Moves the `stable` tag, which is the image the server runs: Watchtower there
# pulls whatever it points at within about five minutes.
#
#   stable-image.sh promote DIGEST COMMIT   the release: put a new image live
#   stable-image.sh roll-back [COMMIT]      the Roll back workflow: go back to
#                                           COMMIT, or to `previous` without one
#
# A release first saves the image it replaces as `previous`. Rolling back does
# not touch `previous`, so doing it twice does not bring the bad version back.
#
# Needs IMAGE_NAME and a Docker Hub login that can push. Both callers run in the
# `shiftsentry-production` concurrency group, so only one moves the tag at a time.
set -euo pipefail

: "${IMAGE_NAME:?}"
cd "$(dirname "${BASH_SOURCE[0]}")/.."

stop() {
  echo "::error::$1 Nothing was changed." >&2
  exit 1
}

say() {
  echo "$1"
  echo "$1" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
}

digest_of() {
  docker buildx imagetools inspect "$1" --format '{{.Manifest.Digest}}'
}

# The commit an image was built from: the GIT_SHA the release job bakes in, and
# what /api/health reports.
commit_of() {
  docker buildx imagetools inspect "$1" --format '{{json .Image}}' \
    | jq -r '(if .config then . else ."linux/amd64" end).config.Env[] | select(startswith("GIT_SHA=")) | ltrimstr("GIT_SHA=")'
}

point() {
  docker buildx imagetools create --tag "$IMAGE_NAME:$1" "$IMAGE_NAME@$2"
}

# Releasing the same commit again must not make `previous` that commit too.
save_live() {
  local digest live
  digest=$(digest_of "$IMAGE_NAME:stable") && live=$(commit_of "$IMAGE_NAME@$digest") || return 1
  [ "$live" = "$1" ] || point previous "$digest"
}

# The migrations have run by now, so the new image has to follow them. Failing to
# save the old one is worth a warning, not a stop.
promote() {
  local digest="$1" commit="$2"
  save_live "$commit" \
    || echo "::warning::The live image was not saved as \`previous\`. To roll this release back, type the commit to go back to."
  point stable "$digest"
  say "Released $commit."
}

roll_back() {
  local wanted="$1" commit digest live kept
  live=$(commit_of "$IMAGE_NAME:stable")

  if [ -n "$wanted" ]; then
    [[ "$wanted" =~ ^[0-9a-f]{7,40}$ ]] || stop "\"$wanted\" is not a commit. Copy it from the list of commits on main."
    commit=$(git rev-parse --verify --quiet "$wanted^{commit}") || stop "There is no commit $wanted."
    git merge-base --is-ancestor "$commit" origin/main || stop "Commit $commit is not on main."
    digest=$(digest_of "$IMAGE_NAME:sha-$commit") || stop "Commit $commit has no image. Only a commit that was released has one."
  else
    digest=$(digest_of "$IMAGE_NAME:previous") || stop "No earlier version is saved yet. Type the commit to go back to."
    commit=$(commit_of "$IMAGE_NAME@$digest")
  fi
  [ "$(commit_of "$IMAGE_NAME@$digest")" = "$commit" ] || stop "The image for $commit says it was built from another commit."

  if [ "$commit" = "$live" ]; then
    say "Nothing to do: $commit is already the live version. To go further back, type an older commit."
    return
  fi

  # Old images are started again before they go live: the tag was right once, but
  # the check costs seconds and this runs when something is already wrong.
  docker pull --quiet --platform linux/amd64 "$IMAGE_NAME@$digest"
  bash scripts/check-image.sh "$IMAGE_NAME@$digest" "$commit" || stop "The image for $commit does not start."

  point stable "$digest"
  say "Now live: $commit. Before: $live. The server picks it up within about five minutes, and then /api/health shows the new commit."
  # Typing a newer commit goes forward again, and then there is nothing to add.
  if git merge-base --is-ancestor "$live" "$commit" 2>/dev/null; then return; fi

  say ""
  say "The change that went wrong is still on main, so the next release ships it again. Revert it there before merging anything else."
  kept=$(git diff --name-only --diff-filter=A "$commit" "$live" -- supabase/migrations 2>/dev/null) || true
  if [ -n "$kept" ]; then
    say ""
    say "Rolling back does not undo database changes. These stay in place:"
    say ""
    while read -r file; do say "- $file"; done <<<"$kept"
  fi
}

case "${1:-}" in
  promote) promote "${2:?digest}" "${3:?commit}" ;;
  roll-back) roll_back "${2:-}" ;;
  *) echo "Usage: stable-image.sh promote DIGEST COMMIT | roll-back [COMMIT]" >&2; exit 2 ;;
esac
