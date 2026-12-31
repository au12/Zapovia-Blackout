D=/home/claude/zb/cast3/hi; cd /home/claude/zb/cast3
(cd dist && exec python3 -m http.server 5247 --bind 127.0.0.1 >/dev/null 2>&1) & S=$!; sleep 0.5
timeout 85 node keys.mjs $D/k_side.jpg "at(0.3,0);n(60);cam([2.6,1.5,0.1],[0.3,1.0,0])" $D/k_walk.jpg "at(0.3,0.4);n(20);key('keydown','KeyA');n(30);key('keyup','KeyA');n(24);key('keydown','KeyD');n(20);const p=c.hero.pelvis();cam([p[0]+2.1,1.5,p[2]+1.3],[p[0],1.0,p[2]])" $D/k_reach.jpg "key('keyup','KeyD');at(0.1,-1.3);n(20);key('keydown','KeyE');key('keydown','KeyQ');n(70);const p=c.hero.pelvis();cam([p[0]+1.6,1.7,p[2]+1.3],[p[0],1.2,p[2]-.2])" $D/k_body.jpg "c.state.camera='bodycam';n(20)"
kill $S
