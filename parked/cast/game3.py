from PIL import Image
D='/home/claude/zb/cast3/hi/';r=Image.new('RGB',(1950,750))
for i,n in enumerate(['h_stand','h_walk','h_reach']):
    a=Image.open(D+n+'.jpg');w,h=a.size;a=a.crop((int(w*.3),int(h*.1),int(w*.7),int(h*.92)));r.paste(a.resize((650,int(650*a.height/a.width))),(i*650,0))
r.save('/home/claude/zb/cast3/game3.jpg',quality=90)
