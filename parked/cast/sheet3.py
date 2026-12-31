import sys;from PIL import Image
D='/home/claude/zb/cast3/hi/';n=sys.argv[2:];r=Image.new('RGB',(560*len(n),700))
for i,x in enumerate(n):
    a=Image.open(D+x+'.jpg');w,h=a.size;k=h/700;a=a.resize((int(w/k),700));r.paste(a.crop(((a.width-560)//2,0,(a.width+560)//2,700)),(i*560,0))
r.save(sys.argv[1],quality=90)
