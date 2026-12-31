#!/bin/bash
# game.sh <out.jpg> <js to pose> : one picture of a build at High from the game's own camera
cd /home/claude/zapovia-blackout/game; D=/home/claude/zb/cast3/dist
npx vite build --outDir $D --emptyOutDir > /home/claude/zb/cast3/build.log 2>&1 || tail -5 /home/claude/zb/cast3/build.log
(cd $D && exec python3 -m http.server 5247 --bind 127.0.0.1 > /dev/null 2>&1) & S=$!; sleep 1
timeout 215 node /home/claude/zb/cast3/game.mjs "$@"; echo "exit $?"; kill $S
