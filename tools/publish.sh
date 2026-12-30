#!/bin/sh
# Builds the site and puts it on the gh-pages branch, which GitHub serves. Run from the project folder.
set -e
npm run -s build
touch dist/.nojekyll
here=$PWD
work=$(mktemp -d)
clean() {
  cd "$here"
  git worktree remove --force "$work" 2>/dev/null || true
  git branch -D pages-build >/dev/null 2>&1 || true
}
clean
trap clean EXIT
git worktree add -q --detach "$work"
cd "$work"
git checkout -q --orphan pages-build
git rm -rfq . >/dev/null 2>&1 || true
cp -R "$here"/dist/. .
# A page that is open right now still asks for the files of the version before this one.
ls assets > assets/files.txt
if git fetch -q origin gh-pages 2>/dev/null; then
  git show FETCH_HEAD:assets/files.txt 2>/dev/null | grep -E '\.(js|css)$' | while read -r f; do
    [ -e "assets/$f" ] || git show "FETCH_HEAD:assets/$f" > "assets/$f"
  done
fi
git add -A
git commit -q -m "Publish the site"
git push -q --force origin pages-build:gh-pages
echo "Published. GitHub takes about a minute to show it."
