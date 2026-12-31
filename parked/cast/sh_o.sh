D=/home/claude/zb/cast3/hi; cd /home/claude/zb/cast3
M="const w=c.npc.town,who=W,b=who==='officer'?w.officer:w.minds.find(m=>m.id===who||m.body.id===who).body;if(who==='officer'){w.officerHere=true;c.npc.police.step=(dt)=>b.step(dt,[])}else{for(const m of w.minds)m.step&&(m.step=()=>{})}at(-2.2,1.6,0);"
O=${M/W/\'officer\'}; V=${M/W/\'valya\'}
./game.sh $D/o_stand.jpg "$O b.reset([0.6,0,0],0.3);b.stand(0.3);go({},50);cam([1.2,1.5,2.4],[0.6,1.05,0])" $D/o_walk.jpg "$O b.reset([0.4,0,-0.8],0.5);b.move(1,0.5);go({},50);const p=b.pos;cam([p[0]+1.9,1.5,p[2]+1.4],[p[0],1.05,p[2]])" $D/o_reach.jpg "$O b.reset([0.6,0,0],2.6);b.stand(2.6);b.gesture('reach');go({},70);cam([-0.6,1.6,1.9],[0.6,1.15,0])"
