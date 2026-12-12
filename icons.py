from PIL import Image, ImageDraw
from pathlib import Path
for size in (16,32,48,128):
    img=Image.new("RGBA",(512,512))
    d=ImageDraw.Draw(img)
    d.rounded_rectangle((0,0,511,511),118,fill='#613597')
    d.polygon([(75,122),(183,134),(236,165),(236,399),(180,368),(75,355)],fill='white')
    d.polygon([(276,165),(335,134),(437,122),(437,355),(329,368),(276,399)],fill='#dfcafa')
    d.line([(310,249),(353,288),(455,183)],fill='#613597',width=38,joint='curve')
    img.resize((size,size), Image.Resampling.LANCZOS).save(Path(__file__).parent / "extension" / f"icon{size}.png")
