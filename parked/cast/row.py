import sys;from PIL import Image
o=sys.argv[1];im=[Image.open(p).convert('RGB') for p in sys.argv[2:]];h=max(i.height for i in im);W=sum(i.width for i in im);r=Image.new('RGB',(W,h));x=0
for i in im:r.paste(i,(x,0));x+=i.width
r.save(o,quality=90)
