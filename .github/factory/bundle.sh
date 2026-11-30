#!/usr/bin/env bash
# Bundles a build run's new commits for the publish job: bundle.sh OUT_DIR BRANCH BASE FILE...
# Writes OUT_DIR/commits.bundle with the commits on BRANCH that BASE doesn't have. Each FILE (a
# name in OUT_DIR) is one the run must have written. Run it in the build's checkout.
#
# Fails when a FILE is missing, the run left changes uncommitted, or it made no commits.
#
# A hand-back (the run wrote OUT_DIR/blocked.md) fails for none of those. Its commits are saved in
# the run's artifact, in the bundle, but not pushed. With no commits or no BRANCH, there is no bundle.
# Uncommitted changes only get a warning: they aren't in the bundle.
set -euo pipefail

out=$1
branch=$2
base=$3
shift 3

# --porcelain, because --short follows the git config.
changes=$(git status --porcelain)

if [ -f "$out/blocked.md" ]; then
  if [ -n "$changes" ]; then
    echo "::warning::The run left changes uncommitted. They aren't in the bundle:"
    echo "$changes"
  fi
  # A failure here would lose blocked.md, because the artifact is uploaded after this script.
  if ! git show-ref --verify --quiet "refs/heads/$branch"; then
    echo "::warning::There is no branch $branch, so no commits are bundled."
    exit 0
  fi
  [ "$(git rev-list --count "$base..$branch")" != 0 ] || exit 0
else
  for file in "$@"; do
    if [ ! -f "$out/$file" ]; then
      echo "::error::The run wrote neither $file nor blocked.md."
      exit 1
    fi
  done
  if [ -n "$changes" ]; then
    echo "::error::The run left changes uncommitted:"
    echo "$changes"
    exit 1
  fi
  if [ "$(git rev-list --count "$base..$branch")" = 0 ]; then
    echo "::error::The run made no commits."
    exit 1
  fi
fi
git bundle create "$out/commits.bundle" "$branch" "^$base"
