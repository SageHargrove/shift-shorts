#!/bin/sh
# Builds the site and puts it on the gh-pages branch, which GitHub serves. Run from the project folder.
set -e
npm run -s build
touch dist/.nojekyll
work=$(mktemp -d)
git worktree add -q --detach "$work"
trap 'git worktree remove --force "$work"' EXIT
cd "$work"
git checkout -q --orphan pages-build
git rm -rfq . >/dev/null 2>&1 || true
cp -R "$OLDPWD"/dist/. .
git add -A
git commit -q -m "Publish the site"
git push -q --force origin pages-build:gh-pages
cd "$OLDPWD"
git branch -D pages-build -q 2>/dev/null || true
echo "Published. GitHub takes about a minute to show it."
