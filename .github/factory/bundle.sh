#!/usr/bin/env bash
# Bundles a build run's new commits for the publish job: bundle.sh OUT_DIR BRANCH BASE FILE...
# Writes OUT_DIR/commits.bundle with the commits on BRANCH that BASE doesn't have. Each FILE (a
# name in OUT_DIR) is one the run must have written. Run it in the build's checkout.
#
# Fails when a FILE is missing, the run left changes uncommitted, or it made no commits.
#
# A hand-back (the run wrote OUT_DIR/blocked.md) fails for none of those. Its commits are saved in
# the run's artifact, in the bundle, but not pushed. With no commits, there is no bundle.
# Uncommitted changes only get a warning: they aren't in the bundle.
set -euo pipefail

out=$1
branch=$2
base=$3
shift 3

changes=$(git status --short)
commits=$(git rev-list --count "$base..$branch")

if [ -f "$out/blocked.md" ]; then
  if [ -n "$changes" ]; then
    echo "::warning::The run left changes uncommitted. They aren't in the bundle:"
    echo "$changes"
  fi
  [ "$commits" != 0 ] || exit 0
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
  if [ "$commits" = 0 ]; then
    echo "::error::The run made no commits."
    exit 1
  fi
fi
git bundle create "$out/commits.bundle" "$branch" "^$base"
