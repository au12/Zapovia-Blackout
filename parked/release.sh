#!/bin/bash
# usage: release.sh "message" ; snapshot, build and test apart from the agents' tree, then publish
set -e; R=/home/claude/zapovia-blackout; W=/home/claude/zb/rel; cd $R
if [ -z "$COMMIT" ]; then git add -A . ':!docs/play' ':!game/tests/world/zz_*'; git diff --cached --quiet || git commit -qm "$1"; fi
rm -rf $W; mkdir -p $W; git archive ${COMMIT:-HEAD} | tar x -C $W; ln -s $R/game/node_modules $W/game/node_modules
cd $W/game; npx tsc --noEmit; npm run build 2>&1 | tail -1
test -s ../docs/play/version.json
for n in $(cat /home/claude/zb/hold.txt 2>/dev/null); do rm -f ../docs/play/models/hi/$n.glb; done  # people not cleared on High; the light ones stand in
(cd ../docs/play && python3 -m http.server 5197 --bind 127.0.0.1 >/dev/null 2>&1 & echo $! > /home/claude/zb/rel.pid); sleep 2
if ! timeout 400 node /home/claude/zb/orc/block.mjs "http://127.0.0.1:5197/?fast" /home/claude/zb/orc/release.png; then kill $(cat /home/claude/zb/rel.pid) 2>/dev/null; echo "BROWSER CHECK FAILED, NOT PUBLISHED"; exit 1; fi
if ! timeout 400 node /home/claude/zb/orc/high.mjs "http://127.0.0.1:5197/?quality=high" /home/claude/zb/orc/release-high.png; then kill $(cat /home/claude/zb/rel.pid) 2>/dev/null; echo "HIGH CHECK FAILED, NOT PUBLISHED"; exit 1; fi
kill $(cat /home/claude/zb/rel.pid) 2>/dev/null || true
[ -n "$CHECK_ONLY" ] && { echo "check only"; exit 0; }
cd $W/game; if ! timeout 560 npx vitest run tests/integration > /home/claude/zb/rel-win.log 2>&1; then tail -20 /home/claude/zb/rel-win.log; echo 'WIN TEST FAILED, NOT PUBLISHED'; exit 1; fi
cd $R; rm -rf docs/play; cp -r $W/docs/play docs/play; git add -A docs/play; git commit -qm "Build: $1" || true; git show HEAD:docs/play/version.json; git push 2>&1 | tail -1
gh workflow run pages.yml --ref main -f preview=${PREVIEW:-true}; sleep 8
for i in $(seq 40); do sleep 10; r=$(gh api repos/au12/Zapovia-Blackout/actions/runs --jq '.workflow_runs[0]|[.id,.status,.conclusion]|@tsv'); echo "$r" | grep -q completed && break; done; echo "$r"
curl -s "https://au12.github.io/Zapovia-Blackout/play/version.json?$(date +%s)"; date
