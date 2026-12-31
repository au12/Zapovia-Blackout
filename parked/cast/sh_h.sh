D=/home/claude/zb/cast3/hi; cd /home/claude/zb/cast3
./game.sh $D/h_stand.jpg "at(0.3,0);go({},60)" $D/h_walk.jpg "go({aim:[0,.2]},5);go({legL:true},26);go({},12);go({legR:true},22)" $D/h_reach.jpg "at(0.1,-1.3);go({},20);go({handL:true,handR:true,aim:[0.05,0.2]},70)" $D/h_front.jpg "at(0.3,0,0.4);go({},30);cam([1.1,1.55,1.9],[0.3,1.2,0])" \
 $D/h_b1.jpg "at(0.3,0);c.state.camera='bodycam';go({aim:[0,-.6]},60)" $D/h_b2.jpg "at(0.1,-1.35);go({},20);go({handL:true,handR:true,aim:[0,0]},70)" $D/h_b3.jpg "at(0.3,0.3);go({},10);go({legL:true,aim:[0,-.5]},24)"
