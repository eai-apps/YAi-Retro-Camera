"""Small pictures for the filter picker: every camera on a free photo, drawn by the real film engine in a browser.
Usage: python3 scripts/make-looks.py   (needs playwright with Chromium, node and Pillow)
Photos are public domain or CC0, see assets/LICENSES.md."""
import base64, io, json, pathlib, subprocess
from PIL import Image
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
W, H = 300, 375
PHOTO = {'Кино': 'dawn', 'Старые снимки': 'canal', 'Плёнка': 'canal', 'Кассета и цифра': 'dawn', 'Старые телефоны': 'dawn', 'Необычные': 'canal', 'Фильтры': 'canal', 'Без эффектов': 'canal', 'Фотосессия': 'canal'}
# Lamps show what night films are made for; a cup shows food.
OWN = {'push-78': 'night', 'news-93': 'night', 'night-800': 'night', 'neon-84': 'night', 'anam-79': 'night', 'block-35': 'night', 'noir-47': 'night', 'night-91': 'night', 'cam-94': 'night', 'f-night': 'night', 'f-food': 'cup'}
data = json.loads(subprocess.check_output(['node', '-e', '''
const fs=require('fs'),R=process.argv[1]+'/',ts=require(R+'node_modules/typescript');
const src=ts.transpile(fs.readFileSync(R+'src/cameras/catalog.ts','utf8'),{module:1,target:7});const m={};new Function('exports','require',src)(m,()=>({}));
const g=require(R+'scripts/generate-shaders.cjs');
const f=g.glsl.replace(/vec3 tex\\(vec2 uv\\).*/,'uniform vec4 uC; vec3 tex(vec2 uv){uv=uC.xy+clamp(uv,0.0,1.0)*uC.zw;return texture2D(uTexSampler,uv).rgb;}');
console.log(JSON.stringify({f,v:g.vertex,cams:m.cameras.map(c=>({id:c.id,group:c.group,u:g.parameters.map(p=>['u'+p[0][0].toUpperCase()+p[0].slice(1),c.filterConfig[p[0]]??p[1]])}))}))
''', str(ROOT)], text=True))
photos = {n: 'data:image/jpeg;base64,' + base64.b64encode((ROOT / f'assets/samples/{n}.jpg').read_bytes()).decode() for n in {*PHOTO.values(), *OWN.values()}}
JS = '''async d=>{const G=document.createElement('canvas');G.width=d.W*2;G.height=d.H*2;const g=G.getContext('webgl',{preserveDrawingBuffer:true});
const sh=(t,s)=>{const o=g.createShader(t);g.shaderSource(o,s);g.compileShader(o);if(!g.getShaderParameter(o,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(o));return o};
const P=g.createProgram();g.attachShader(P,sh(g.VERTEX_SHADER,d.v));g.attachShader(P,sh(g.FRAGMENT_SHADER,d.f));g.linkProgram(P);g.useProgram(P);
g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,0,1,1,-1,0,1,-1,1,0,1,1,1,0,1]),g.STATIC_DRAW);const a=g.getAttribLocation(P,'aFramePosition');g.enableVertexAttribArray(a);g.vertexAttribPointer(a,4,g.FLOAT,false,0,0);
const U=n=>g.getUniformLocation(P,n),tex={},out={};
for(const [n,s] of Object.entries(d.photos)){const im=new Image();im.src=s;await im.decode();const t=g.createTexture();g.bindTexture(g.TEXTURE_2D,t);g.texImage2D(g.TEXTURE_2D,0,g.RGB,g.RGB,g.UNSIGNED_BYTE,im);for(const[q,v]of[[g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE],[g.TEXTURE_MIN_FILTER,g.LINEAR]])g.texParameteri(g.TEXTURE_2D,q,v);tex[n]={t,q:im.width/im.height};}
for(const c of d.cams){const {t,q}=tex[d.own[c.id]??d.photo[c.group]],r=d.W/d.H;let w=1,h=1;if(q>r)w=r/q;else h=q/r;g.bindTexture(g.TEXTURE_2D,t);g.uniform2f(U('uCanvas'),d.W*2,d.H*2);g.uniform4f(U('uC'),(1-w)/2,(1-h)/2,w,h);g.uniform1f(U('uTime'),3.37);for(const[k,v]of c.u)g.uniform1f(U(k),v);g.viewport(0,0,d.W*2,d.H*2);g.drawArrays(g.TRIANGLE_STRIP,0,4);out[c.id]=G.toDataURL('image/png');}
return out}'''
with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    page = browser.new_page(); page.goto('about:blank')
    made = page.evaluate(JS, {**data, 'photos': photos, 'photo': PHOTO, 'own': OWN, 'W': W, 'H': H})
    browser.close()
folder = ROOT / 'assets/looks'; folder.mkdir(exist_ok=True)
for name, url in made.items():
    Image.open(io.BytesIO(base64.b64decode(url.split(',')[1]))).convert('RGB').resize((W, H), Image.LANCZOS).save(folder / f'{name}.webp', quality=78, method=6)
lines = ["import { ImageSourcePropType } from 'react-native';", '/** Every camera on a free photo, made by scripts/make-looks.py. */', 'export const looks: Record<string, ImageSourcePropType> = {']
lines += [f"    '{n}': require('../../assets/looks/{n}.webp')," for n in made] + ['};', '']
(ROOT / 'src/ui/looks.ts').write_text('\n'.join(lines))
print(len(made), 'looks')
