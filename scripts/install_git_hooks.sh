#!/bin/sh
# Use the tracked hooks in .githooks so every clone keeps the changelog snapshot current.
set -eu
repo="$(git rev-parse --show-toplevel)"
cd "$repo"
git config core.hooksPath .githooks
chmod +x .githooks/post-commit .githooks/pre-push
echo "git hooks installed from .githooks (core.hooksPath)"
