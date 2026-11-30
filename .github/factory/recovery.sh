#!/usr/bin/env bash
# Prints the end of a hand-back's comment: how the owner recovers the run's commits from its
# artifact. recovery.sh OUT_DIR BRANCH
# Prints nothing when OUT_DIR has no commits.bundle. It never opens the bundle.
# The fetch into handback/issue-<n> has no `+` or --force, so it can't overwrite existing work.
# Needs GH_REPO and GITHUB_RUN_ID.
set -euo pipefail

out=$1
branch=$2
[ -f "$out/commits.bundle" ] || exit 0

cat <<MARKDOWN


## To recover the commits

Nothing was pushed. This run's commits are in its \`outcome\` artifact, which expires. To fetch them into a local branch, run this in a clone of this repo:

\`\`\`sh
git fetch origin
dir=\$(mktemp -d)
gh run download $GITHUB_RUN_ID --repo $GH_REPO --name outcome --dir "\$dir"
git fetch "\$dir/commits.bundle" 'refs/heads/$branch:refs/heads/handback/${branch#agent/}'
\`\`\`

The commits haven't been reviewed. Review them before you check out the branch or run anything from it. If the last command fails with \`non-fast-forward\`, \`handback/${branch#agent/}\` already has other work: change that name and run the command again.
MARKDOWN
