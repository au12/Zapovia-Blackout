#!/bin/bash
# the real build: smallest frame time the page ever passed on, then the orchestrator's check
cd /home/claude/zapovia-blackout/game; D=/home/claude/zb/cast3/dist
npx vite build --outDir $D --emptyOutDir > /home/claude/zb/cast3/build.log 2>&1
(cd $D && exec python3 -m http.server 5247 --bind 127.0.0.1 > /dev/null 2>&1) & S=$!; sleep 1
sed "s#^const out=#console.log('frame times',await p.evaluate(()=>window.__dts)); const out=#; s#^await p.goto#await p.addInitScript(()=>{let g;const q=[];window.__dts=q;Object.defineProperty(window,'__game',{get:()=>g,set:v=>{g=v;const f=v.frame.bind(v);v.frame=d=>{if(q.length<12)q.push(+d.toFixed(3));f(d)}}})});await p.goto#" /home/claude/zb/orc/block.mjs > /home/claude/zb/cast3/block.mjs
timeout 170 node /home/claude/zb/cast3/block.mjs "http://127.0.0.1:5247/?fast$1" /home/claude/zb/cast3/block.png; echo "exit $?"; kill $S
