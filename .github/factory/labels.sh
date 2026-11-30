#!/usr/bin/env bash
# Creates the factory's labels, and updates the ones that exist. The one list of them: the `labels`
# workflow runs it when a change to it reaches master, and scripts/setup-factory.sh runs it too.
# scripts/factory-labels.test.ts checks that it has every label the workflows use.
# Needs GH_REPO, and GH_TOKEN or a signed-in gh.
set -euo pipefail

label() { gh label create "$1" --force --color "$2" --description "$3"; }

label ready-for-agent 0E8A16 "Fully specified, ready for an AFK agent"
label ready-for-human 1D76DB "Not for the factory: needs a local session or the owner"
label agent-working FBCA04 "A factory run is working on this ticket or PR"
label agent-fix-tried C5DEF5 "This PR had its fix run; remove to allow another"
label agent-review 1D76DB "Owner only: start an automated review of this PR"
label review-passed 0E8A16 "The latest automated review passed"
label review-failed D93F0B "The latest automated review failed"
