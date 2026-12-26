"""Hint pictures for the prompts of the site: one invented, drawn person in one place, dressed for every prompt and shot by the real film engine.
They are drawings, not results of ChatGPT, Gemini or Flow, and the page says so. A real result laid into site/assets/prompts/<id>.webp replaces its drawing.
Usage: python3 scripts/make-prompt-pictures.py   (needs playwright with Chrome, node and Pillow)"""
import base64, io, json, pathlib, subprocess
from PIL import Image, ImageDraw, ImageFilter
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
W, H, COLS = 240, 300, 10
FILM = {'silver': 'dag-45', 'sepia': 'album-85', 'auto': 'auto-10', 'bw': 'noir-400', 'noir': 'silent-20', 'slide': 'slide-64', 'pastel': 'f-pastel', 'faded': 'album-72', 'flash': 'disposable', 'green': 'orwo-72', 'neon': 'neon-84', 'digi': 'ccd-2000', 'tint': 'hand-20', 'clean': 'clean', 'vhs': 'vhs-80', 'sun': 'golden-77', 'cine': 'block-35', 'cool': 'f-cool', 'broken': 'clean'}
OWN = {'e1935': 'studio-35', 'e1943': 'news-55', 'l1': 'polaroid', 'l3': 'film-8', 'l11': 'phone-03', 'l10': 'film-8', 'e2003': 'ccd-2000', 'r3': 'noir-47', 'f1': 'f-bw'}
items = json.loads((ROOT / 'src/data/prompts.json').read_text())['items']
data = json.loads(subprocess.check_output(['node', '-e', '''
const fs=require('fs'),R=process.argv[1]+'/',ts=require(R+'node_modules/typescript');
const src=ts.transpile(fs.readFileSync(R+'src/cameras/catalog.ts','utf8'),{module:1,target:7});const m={};new Function('exports','require',src)(m,()=>({}));
const g=require(R+'scripts/generate-shaders.cjs');
const f=g.glsl.replace(/vec3 tex\\(vec2 uv\\).*/,'vec3 tex(vec2 uv){return texture2D(uTexSampler,clamp(uv,0.0,1.0)).rgb;}');
console.log(JSON.stringify({f,v:g.vertex,cams:Object.fromEntries(m.cameras.map(c=>[c.id,g.parameters.map(p=>['u'+p[0][0].toUpperCase()+p[0].slice(1),c.filterConfig[p[0]]??p[1]])]))}))
''', str(ROOT)], text=True))
JS = r'''async d=>{
const X=240,HAIR={dark:['#1c120d','#4a3021'],brown:['#3a2214','#7d5233'],red:['#5a2412','#a8532a'],pink:['#a01858','#ff5aa8']};
const g=(id,x1,y1,x2,y2,...c)=>`<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${c.map((k,i)=>`<stop offset="${i/(c.length-1)}" stop-color="${k}"/>`).join('')}</linearGradient>`;
const strands=(path,col,n,seed)=>{let o='',r=seed;const q=()=>(r=(r*16807)%2147483647)/2147483647;for(let i=0;i<n;i++){const [x,y,dx,dy,b]=path(i/(n-1),q);o+=`<path d="M${x} ${y}q${b} ${dy/2} ${dx} ${dy}" stroke="${q()>.5?col[1]:col[0]}" stroke-width="${1+q()*2.2}" opacity="${.25+q()*.4}" fill="none" stroke-linecap="round"/>`}return o};
const TOP='M158 232C150 170 170 122 240 118C312 122 330 172 322 232C314 206 306 190 288 180C262 192 206 192 184 184C170 194 164 210 158 232Z';
const hair=(k,c)=>{const H=`url(#h)`,s=(p,n=26,sd=7)=>strands(p,c,n,sd),over=(d,ex='')=>`<path d="${d}" fill="${H}"/>${ex}`;
 const crown=s((t,q)=>[165+t*150,140+Math.abs(t-.5)*70+q()*10,(t-.5)*30,34+q()*12,(t-.5)*30],30);
 const side=over('M160 226C154 160 180 116 236 114C300 112 330 156 321 226C316 206 312 196 306 188C296 176 270 158 206 172C184 178 168 196 160 226Z',s((t,q)=>[196+t*110,150+q()*24-t*8,40-t*10,-10+t*30,20],34)+'<path d="M204 172C196 150 200 134 212 122" stroke="#0004" stroke-width="3" fill="none"/>');
 return({
 '=':['<path d="M150 250C140 150 176 104 240 104C306 104 342 150 330 250C334 300 326 330 316 344L164 344C154 330 146 300 150 250Z" fill="url(#h)"/>',over(TOP,crown)],
 plain:null,
 side:['',side],short:['',over('M160 222C154 160 182 122 240 120C300 122 328 160 320 222C314 200 310 186 300 176C270 164 208 164 182 176C170 188 166 204 160 222Z',s((t,q)=>[176+t*130,134+q()*28,6-q()*12,16,2],46))],
 quiff:['',over('M160 222C156 178 166 150 186 140C184 104 226 78 280 88C316 94 330 122 318 146C326 170 324 200 320 222C314 200 310 186 302 176C270 158 210 158 182 176C170 188 166 204 160 222Z',s((t,q)=>[192+t*110,150-q()*10,24-t*16,-46+q()*10,-14],40))],
 spike:['',over('M160 220C156 180 160 160 168 148L160 122L184 132L188 100L210 124L226 92L242 120L264 94L270 124L296 106L294 134L318 128L310 150C322 170 324 200 320 220C314 200 310 186 300 176C270 166 208 166 182 176C170 188 166 204 160 220Z',s((t,q)=>[176+t*126,160-q()*10,(t-.5)*24,-34+q()*8,0],36))],
 bun:['<ellipse cx="240" cy="98" rx="46" ry="36" fill="url(#h)"/>'+s((t,q)=>[204+t*72,90+q()*14,10-t*20,18,6],16,3),over(TOP,crown)],
 bob:['<path d="M146 246C136 150 176 108 240 108C306 108 344 150 334 246C334 288 330 306 318 318C300 322 296 300 296 270L184 270C184 300 180 322 162 318C150 306 146 288 146 246Z" fill="url(#h)"/>',over('M156 262C146 170 176 118 240 116C306 118 334 170 324 262C320 236 316 216 304 204C270 208 210 208 176 204C164 216 160 236 156 262Z',s((t,q)=>[172+t*136,136+Math.abs(t-.5)*60,(t-.5)*18,62+q()*8,0],44))],
 wave:['<path d="M144 250C132 150 176 106 240 106C308 106 348 150 336 250C346 286 330 300 340 330C320 344 304 330 298 300L182 300C176 330 160 344 140 330C150 300 134 286 144 250Z" fill="url(#h)"/>',over('M158 236C146 160 180 112 246 112C310 114 334 164 322 240C322 214 300 206 296 186C270 192 226 184 206 160C200 184 170 196 158 236Z',s((t,q)=>[170+t*130,130+Math.abs(t-.5)*44,(t-.5)*26,46,24*Math.sin(t*19)],44))],
 roll:['<path d="M146 250C140 160 180 112 240 112C304 112 340 160 334 250C348 300 334 340 318 350L162 350C146 340 132 300 146 250Z" fill="url(#h)"/>'+s((t,q)=>[150+t*180,270+q()*20,0,66,12*Math.sin(t*22)],26,5),over(TOP,crown)+'<ellipse cx="196" cy="134" rx="36" ry="26" transform="rotate(-24 196 134)" fill="url(#h)"/><ellipse cx="286" cy="134" rx="36" ry="26" transform="rotate(24 286 134)" fill="url(#h)"/><ellipse cx="196" cy="136" rx="15" ry="9" transform="rotate(-24 196 136)" fill="#0006"/><ellipse cx="286" cy="136" rx="15" ry="9" transform="rotate(24 286 136)" fill="#0006"/>'],
 long:['<path d="M142 250C132 150 176 106 240 106C306 106 348 150 338 250C346 330 350 400 336 460L144 460C130 400 134 330 142 250Z" fill="url(#h)"/>'+s((t,q)=>[146+t*190,240+q()*30,(t-.5)*10,190,(t-.5)*14],54,5),over('M158 246C148 164 180 118 240 116C304 118 332 164 322 246C318 200 290 176 240 128C190 176 162 200 158 246Z',s((t,q)=>[238+(t-.5)*8,122+q()*6,(t-.5)*150,90,(t-.5)*90],36))],
 shag:['<path d="M144 250C132 150 176 104 240 104C308 104 350 150 336 250C344 290 340 326 330 344L302 330L290 350L190 350L178 330L150 344C140 326 136 290 144 250Z" fill="url(#h)"/>',over('M154 252C140 160 178 110 240 110C306 110 338 160 326 252C318 222 318 206 300 190C286 200 270 176 250 188C232 172 214 200 196 186C176 200 162 222 154 252Z',s((t,q)=>[164+t*152,130+Math.abs(t-.5)*60,(t-.5)*40,70,(t-.5)*8],46))],
 big:['<path d="M118 260C90 150 150 66 240 66C334 66 392 150 362 260C376 320 350 372 326 384L154 384C130 372 104 320 118 260Z" fill="url(#h)"/>'+s((t,q)=>[120+t*240,110+Math.abs(t-.5)*150+q()*120,(t-.5)*50,46,q()*30-15],90,5),over('M156 236C146 160 180 112 240 112C304 112 334 160 324 236C320 208 306 198 298 184C284 196 268 180 254 192C240 180 222 196 208 182C196 198 166 204 156 236Z',s((t,q)=>[176+t*128,130+q()*14,q()*14-7,48,6],46))],
 afro:['<path d="M110 220C96 120 160 58 240 58C322 58 386 120 370 220C376 290 340 330 312 334L168 334C140 330 104 290 110 220Z" fill="url(#h)"/>'+Array.from({length:150},(_,i)=>{const a=i*2.399,r=Math.sqrt(i/150);return `<circle cx="${240+Math.cos(a)*r*126}" cy="${186+Math.sin(a)*r*124}" r="${11+i%4*2}" fill="none" stroke="${c[i%2]}" stroke-width="3.2" opacity=".55"/>`}).join(''),over('M160 226C156 170 186 132 240 130C296 132 326 170 320 226C312 196 300 186 288 180C262 186 214 186 192 180C176 186 168 196 160 226Z',Array.from({length:16},(_,i)=>`<circle cx="${174+i*9}" cy="${160-Math.sin(i/15*3.14)*20+i%2*12}" r="10" fill="none" stroke="${c[i%2]}" stroke-width="3" opacity=".6"/>`).join(''))],
 mullet:['<path d="M150 250C146 200 160 180 180 180L300 180C320 180 334 200 330 250C342 330 340 380 330 410L150 410C140 380 138 330 150 250Z" fill="url(#h)"/>'+s((t,q)=>[154+t*174,260,(t-.5)*14,140,8],40,5),over('M160 222C154 156 184 110 240 108C298 110 328 156 320 222C314 200 306 190 298 180C280 190 268 174 250 184C232 172 214 190 188 180C172 190 166 204 160 222Z',s((t,q)=>[176+t*130,124+q()*20,(t-.5)*20,44,4],44))],
 mohawk:['',over('M206 170C196 110 210 52 240 34C272 52 284 110 274 170C262 160 218 160 206 170Z',s((t,q)=>[212+t*56,158,(t-.5)*16,-96+Math.abs(t-.5)*60,0],30))+'<path d="M162 214C158 176 176 142 206 130L208 166C184 176 170 190 162 214ZM318 214C322 176 304 142 274 130L272 166C296 176 310 190 318 214Z" fill="'+c[0]+'" opacity=".45"/>']
 })[k]};
const BODY='M60 610C62 500 84 452 150 428C180 418 196 410 202 396L278 396C284 410 300 418 330 428C396 452 418 500 420 610Z',lap=(a,b)=>`<path d="M202 398L240 520L196 610L150 610L158 424Z" fill="${a}"/><path d="M278 398L240 520L284 610L330 610L322 424Z" fill="${b||a}"/><path d="M202 398L240 520L278 398" fill="none" stroke="#0005" stroke-width="3"/>`,buttons=(n,c='#d8b45a',y=530)=>Array.from({length:n},(_,i)=>`<circle cx="240" cy="${y+i*30}" r="5" fill="${c}"/>`).join('');
const V=(a,b=52)=>`<path d="M202 396L240 ${396+b*2}L278 396Z" fill="${a}"/>`,tie=c=>`<path d="M230 446L250 446L246 462L254 560L240 580L226 560L234 462Z" fill="${c}"/>`,shirt=(c='#f4f0e6')=>`<path d="M196 400L240 540L284 400Z" fill="${c}"/><path d="M200 396L232 448L214 462L188 412Z" fill="${c}"/><path d="M280 396L248 448L266 462L292 412Z" fill="${c}"/><path d="M200 396L240 448L280 396" stroke="#0003" stroke-width="2" fill="none"/>`,base=(c,m='')=>`<path d="${BODY}" fill="${c}"/>${m}`;
const dots=(c,n=70)=>Array.from({length:n},(_,i)=>`<circle cx="${80+(i%12)*28+(Math.floor(i/12)%2)*14}" cy="${440+Math.floor(i/12)*28}" r="6" fill="${c}" clip-path="url(#b)"/>`).join(''),lines=(c,w,s,x=0)=>`<g clip-path="url(#b)">${Array.from({length:Math.ceil(400/s)},(_,i)=>`<path d="M${50+i*s} 390V610" stroke="${c}" stroke-width="${w}"/>`).join('')}${x?Array.from({length:Math.ceil(230/x)},(_,i)=>`<path d="M50 ${392+i*x}H430" stroke="${c}" stroke-width="${w}" opacity=".8"/>`).join(''):''}</g>`;
const wear={plain:base('#4f7f9a',V('#e9b48f',26)+'<path d="M202 396Q240 470 278 396" fill="none" stroke="#3b647c" stroke-width="9"/>'),
 high:base('#2e2531','<path d="M200 366L280 366L290 420L190 420Z" fill="#e9e0cf"/><path d="M194 412Q240 440 286 412L280 440Q240 462 200 440Z" fill="#f4eddf"/><ellipse cx="240" cy="432" rx="13" ry="10" fill="#c79b4a"/><ellipse cx="240" cy="432" rx="8" ry="6" fill="#5b2a2a"/>'+buttons(6,'#0008',470)),
 coat:base('#4a4038',shirt()+lap('#3b322b')+tie('#5a1f1f')+buttons(3,'#1d1712',540)),
 deco:base('#1d2430',V('#e9b48f',48)+'<path d="M202 396L240 500L278 396" stroke="#e8d9a8" stroke-width="5" fill="none"/>'+'<path d="M208 392Q240 470 272 392M206 392Q240 500 274 392" stroke="#f6f2e8" stroke-width="5" stroke-dasharray="1 9" stroke-linecap="round" fill="none"/>'+lines('#e8d9a8',1.5,18)),
 polka:base('#b3252b',V('#e9b48f',34)+dots('#fff')+'<path d="M200 392Q240 440 280 392L272 420Q240 446 208 420Z" fill="#2aa5a0"/>'),
 leather:base('#17171a','<path d="M202 396L240 610L278 396Z" fill="#f1f0ec"/>'+lap('#222226')+'<path d="M176 440L170 610M304 440L310 610" stroke="#8a8f98" stroke-width="3" stroke-dasharray="4 3"/><path d="M100 480Q120 450 150 446" stroke="#fff3" stroke-width="8" fill="none"/><path d="M380 480Q360 450 330 446" stroke="#fff2" stroke-width="8" fill="none"/>'),
 mod:base('#f2b632','<path d="M200 398Q240 432 280 398L276 430Q240 452 204 430Z" fill="#fff"/><path d="M60 520H420V560H60Z" fill="#d9472b" clip-path="url(#b)"/><path d="M60 560H420V610H60Z" fill="#fff" clip-path="url(#b)"/>'),
 boho:base('#efe3c8',V('#e9b48f',42)+'<path d="M202 396L240 482L278 396" stroke="#b0432a" stroke-width="12" stroke-dasharray="7 5" fill="none"/><path d="M204 402Q240 540 276 402" stroke="#3f7f78" stroke-width="7" stroke-dasharray="1 11" stroke-linecap="round" fill="none"/>'),
 turtle:base('#b5652a','<path d="M198 358H282L290 420Q240 440 190 420Z" fill="#c9762f"/><path d="M200 376H282M198 392H285M194 408H288" stroke="#0002" stroke-width="3"/>'+'<path d="M60 610C62 500 84 452 150 428L186 610Z" fill="#6d4526"/><path d="M420 610C418 500 396 452 330 428L294 610Z" fill="#6d4526"/>'),
 disco:base('#7b2fa0',V('#e9b48f',60)+'<path d="M200 394L240 516L176 470L160 424Z" fill="#a452c8"/><path d="M280 394L240 516L304 470L320 424Z" fill="#a452c8"/>'+Array.from({length:60},(_,i)=>`<circle cx="${90+i*53%300}" cy="${450+i*37%150}" r="${2+i%3}" fill="#fff" opacity=".7" clip-path="url(#b)"/>`).join('')),
 track:base('#1c4fa0','<path d="M196 390L284 390L290 430L190 430Z" fill="#1c4fa0" stroke="#fff" stroke-width="4"/><path d="M240 430V610" stroke="#dfe6f2" stroke-width="5"/><path d="M100 610C104 520 116 480 146 452M120 610C122 530 134 490 160 462M380 610C376 520 364 480 334 452M360 610C358 530 346 490 320 462" stroke="#fff" stroke-width="7" fill="none"/>'),
 denim:base('#5d86b5','<path d="M202 396L240 610L278 396Z" fill="#fff3a8"/>'+lap('#6c97c8','#6c97c8')+'<path d="M96 600L112 480M384 600L368 480" stroke="#e9b84e" stroke-width="2.5" stroke-dasharray="7 4"/><rect x="120" y="500" width="52" height="50" fill="#5078a6" stroke="#e9b84e" stroke-width="2"/><rect x="308" y="500" width="52" height="50" fill="#5078a6" stroke="#e9b84e" stroke-width="2"/>')+'<circle cx="160" cy="296" r="12" fill="none" stroke="#ff4fa0" stroke-width="6"/><circle cx="320" cy="296" r="12" fill="none" stroke="#ff4fa0" stroke-width="6"/>',
 sweater:base('#2f6b52','<path d="M200 394L240 440L280 394L292 414L240 464L188 414Z" fill="#fff"/><g clip-path="url(#b)">'+[480,530,580].map(y=>`<path d="M40 ${y}${'l12 -14l12 14'.repeat(17)}" stroke="#f1d9a0" stroke-width="5" fill="none"/>`).join('')+'</g>'),
 flannel:base('#a6302b','<path d="M202 396L240 610L278 396Z" fill="#e9e6df"/>'+lines('#1d1d28',10,44,44)+'<path d="M202 396L240 610L278 396Z" fill="#e9e6df"/><path d="M200 392L226 440L196 470L172 420ZM280 392L254 440L284 470L308 420Z" fill="#8f2622"/>'),
 tee:base('#e8e8ea',V('#e9b48f',18)+'<path d="M202 396Q240 446 278 396" fill="none" stroke="#c3305d" stroke-width="8"/><path d="M190 520L240 470L290 520L270 575H210Z" fill="#3fa7d6"/><circle cx="240" cy="526" r="20" fill="#ffd23f"/>'),
 vest:base('#d9cba8',shirt('#e4d8b8')+'<path d="M150 428L202 404L240 520V610H130Z" fill="#6a4326"/><path d="M330 428L278 404L240 520V610H350Z" fill="#6a4326"/><path d="M186 398Q240 440 294 398L262 470L240 490L218 470Z" fill="#b8322a"/>'),
 stripe:base('#262a33',shirt()+lap('#262a33')+tie('#8b1e2b')+lines('#fff5',1.4,16)+'<path d="M318 500l12 -20l10 18l12 -16l2 24z" fill="#fff"/>'),
 trench:base('#b59a6c','<path d="M150 428L176 372L222 440L240 540L196 520Z" fill="#c4a97a"/><path d="M330 428L304 372L258 440L240 540L284 520Z" fill="#a88c5e"/><path d="M212 420L240 500L268 420Z" fill="#fff"/>'+tie('#222')+'<path d="M196 520L240 540L284 520" stroke="#0004" stroke-width="3" fill="none"/>'),
 sailor:base('#f4f5f7','<path d="M196 392L240 500L284 392L330 430L300 480L240 500L180 480L150 430Z" fill="#1d3a6e"/><path d="M160 434L186 470L240 490L294 470L320 434" stroke="#fff" stroke-width="4" fill="none"/><path d="M228 494h24l8 60l-20 -14l-20 14z" fill="#111827"/>'),
 space:base('#e8702a','<ellipse cx="240" cy="412" rx="84" ry="34" fill="#8d949c"/><ellipse cx="240" cy="406" rx="70" ry="26" fill="#2b2f36"/><ellipse cx="240" cy="412" rx="84" ry="34" fill="none" stroke="#d6dbe0" stroke-width="6"/><path d="M130 480L150 610M350 480L330 610" stroke="#0003" stroke-width="4"/><rect x="206" y="500" width="68" height="44" rx="6" fill="#d6dbe0"/><circle cx="224" cy="522" r="8" fill="#b3252b"/><circle cx="254" cy="522" r="8" fill="#2f5fa8"/>'),
 overall:base('#dfe4ea','<path d="M200 394L240 450L280 394L296 420L240 476L184 420Z" fill="#fff"/><path d="M240 470V610" stroke="#8793a3" stroke-width="5" stroke-dasharray="4 3"/><path d="M60 610C62 500 84 452 150 428L160 610ZM420 610C418 500 396 452 330 428L320 610Z" fill="#3d6ba0"/>'),
 velvet:base('#5a1230',V('#e9b48f',40)+'<path d="M196 392L240 482L284 392" stroke="#d8b45a" stroke-width="9" fill="none"/><path d="M206 390Q240 450 274 390" stroke="#fbf8f0" stroke-width="10" stroke-dasharray="1 12" stroke-linecap="round" fill="none"/><path d="M96 480H384" stroke="#d8b45a" stroke-width="4" stroke-dasharray="14 7" clip-path="url(#b)"/>'),
 safari:base('#cdb98a',shirt('#e8dcb8')+'<rect x="116" y="490" width="66" height="60" fill="#bfa974" stroke="#0003" stroke-width="2"/><rect x="298" y="490" width="66" height="60" fill="#bfa974" stroke="#0003" stroke-width="2"/>'+buttons(3,'#6a4326',555)),
 diner:base('#f7f4ee','<path d="M196 392L240 470L284 392L306 420L240 500L174 420Z" fill="#e4405f"/>'+buttons(4,'#e4405f',520)+'<rect x="130" y="500" width="54" height="34" rx="4" fill="#5cc3c0"/>'),
 lace:base('#fbf7ef','<path d="M200 380H280L286 420Q240 444 194 420Z" fill="#fff"/>'+dots('#e4dccb',84)+'<path d="M196 404Q240 436 284 404" stroke="#d8cdb8" stroke-width="7" stroke-dasharray="2 8" stroke-linecap="round" fill="none"/>')};
const hat={none:'',cowboy:'<path d="M96 160C140 196 340 196 384 160C376 196 330 206 240 206C150 206 104 196 96 160Z" fill="#6b4526"/><path d="M164 182C158 110 176 84 206 88C222 90 230 100 240 100C250 100 258 90 274 88C304 84 322 110 316 182C280 194 200 194 164 182Z" fill="#7d5230"/><path d="M163 168C210 184 270 184 317 168V184C270 198 210 198 163 184Z" fill="#2c1a0e"/>',
 fedora:'<path d="M126 176C170 200 310 200 354 176C346 204 300 212 240 212C180 212 134 204 126 176Z" fill="#33302f"/><path d="M168 186C164 120 186 92 214 98C228 101 234 108 240 108C246 108 252 101 266 98C294 92 316 120 312 186C280 198 200 198 168 186Z" fill="#403c3a"/><path d="M167 170C210 186 270 186 313 170V188C270 202 210 202 167 188Z" fill="#111"/>',
 cap:'<path d="M158 188C150 130 190 104 244 104C300 104 332 134 322 188C280 176 200 176 158 188Z" fill="#4b4a48"/><path d="M166 188C210 172 286 172 318 190C300 212 190 214 166 188Z" fill="#2c2b2a"/>',
 boater:'<ellipse cx="240" cy="176" rx="116" ry="22" fill="#e6cf92"/><path d="M168 172V116H312V172C280 184 200 184 168 172Z" fill="#edd9a2"/><path d="M168 146H312V172C280 184 200 184 168 172Z" fill="#23365e"/>',
 pilot:'<path d="M154 250C140 160 176 104 240 104C306 104 340 160 326 250L316 316L300 300L306 230C300 190 270 176 240 176C210 176 180 190 174 230L180 300L164 316Z" fill="#4e2f1a"/><rect x="172" y="146" width="62" height="40" rx="18" fill="#9fb7c4" stroke="#c79b4a" stroke-width="6"/><rect x="246" y="146" width="62" height="40" rx="18" fill="#9fb7c4" stroke="#c79b4a" stroke-width="6"/>',
 sailorcap:'<path d="M168 170C164 116 200 100 244 100C290 100 318 118 312 170C280 160 200 160 168 170Z" fill="#fff"/><path d="M164 152C210 134 272 134 316 152V178C272 162 210 162 164 178Z" fill="#eef0f4" stroke="#0002" stroke-width="2"/>',
 tophat:'<ellipse cx="240" cy="172" rx="112" ry="20" fill="#121214"/><path d="M176 170L168 34H312L304 170C280 182 200 182 176 170Z" fill="#1c1c20"/><path d="M175 142C210 154 270 154 305 142L304 170C280 182 200 182 176 170Z" fill="#57565c"/><path d="M188 40L196 150" stroke="#fff3" stroke-width="10"/>',
 beret:'<path d="M150 166C140 112 200 82 262 88C330 94 350 134 330 168C290 176 200 184 150 166Z" fill="#2a2a34"/><path d="M168 172C210 180 280 180 318 166" stroke="#111" stroke-width="7" fill="none"/><path d="M250 90l4 -14" stroke="#2a2a34" stroke-width="6"/>',
 band:'<path d="M160 190C200 168 280 168 320 190L320 206C280 184 200 184 160 206Z" fill="#c2412d"/><circle cx="304" cy="190" r="12" fill="#e9c05a"/>',
 veil:'<path d="M160 150C120 230 100 380 96 520L160 500C150 380 154 250 180 160ZM320 150C360 230 380 380 384 520L320 500C330 380 326 250 300 160Z" fill="#fff" opacity=".55"/><path d="M164 168C200 138 280 138 316 168" stroke="#fff" stroke-width="12" stroke-dasharray="3 12" stroke-linecap="round" fill="none"/>'};
const man=new Set(['side','short','quiff','spike','mullet','mohawk']);
const face=(m,b)=>`<path d="M204 330L200 400Q240 446 280 400L276 330Z" fill="url(#n)"/><path d="M204 352Q240 392 276 346L278 372Q240 404 203 378Z" fill="#7a3f22" opacity=".35" filter="url(#s4)"/>
<ellipse cx="160" cy="256" rx="12" ry="23" fill="#d9946c"/><ellipse cx="320" cy="256" rx="12" ry="23" fill="#c98058"/>
<path d="${m?'M164 226C164 168 200 146 240 146C280 146 316 168 316 226C318 282 306 320 282 344C266 360 214 360 198 344C174 320 162 282 164 226Z':'M164 226C164 168 200 146 240 146C280 146 316 168 316 226C318 280 296 318 270 344C254 358 226 358 210 344C184 318 162 280 164 226Z'}" fill="url(#f)"/>
<g filter="url(#s8)"><ellipse cx="190" cy="290" rx="19" ry="13" fill="#e8745a" opacity=".38"/><ellipse cx="290" cy="290" rx="19" ry="13" fill="#d9604a" opacity=".38"/><path d="M300 180C324 230 314 300 270 350C300 300 304 240 300 180Z" fill="#6b321a" opacity=".5"/><ellipse cx="206" cy="196" rx="34" ry="20" fill="#fff" opacity=".28"/></g>
${[205,275].map((x,i)=>`<ellipse cx="${x}" cy="240" rx="23" ry="13" fill="#9c5a3a" opacity=".32" filter="url(#s4)"/><path d="M${x-19} 244Q${x} 226 ${x+19} 243Q${x} 257 ${x-19} 244Z" fill="#fbf7f2"/><circle cx="${x+(i?-1:1)}" cy="242" r="8.6" fill="#5a7a5e"/><circle cx="${x+(i?-1:1)}" cy="242" r="4.4" fill="#120d0b"/><circle cx="${x-2}" cy="239" r="2.2" fill="#fff"/><path d="M${x-20} 244Q${x} 224 ${x+20} 242" stroke="#24140d" stroke-width="${m?3.4:5}" fill="none" stroke-linecap="round"/><path d="M${x-17} 230Q${x} 222 ${x+17} 231" stroke="#7a4326" stroke-width="1.6" fill="none" opacity=".6"/>`).join('')}
<path d="M180 ${m?218:216}Q202 ${m?207:203} 226 ${m?219:216}" stroke="${b}" stroke-width="${m?8:5}" fill="none" stroke-linecap="round" opacity=".88"/><path d="M254 ${m?219:216}Q278 ${m?207:203} 300 ${m?218:216}" stroke="${b}" stroke-width="${m?8:5}" fill="none" stroke-linecap="round" opacity=".88"/>
<path d="M246 236C250 262 262 276 258 286C250 292 232 292 224 285" stroke="#a45c3c" stroke-width="3.4" fill="none" opacity=".7" stroke-linecap="round"/><path d="M238 236Q234 262 236 278" stroke="#fff" stroke-width="7" opacity=".35" filter="url(#s4)" fill="none"/><path d="M228 287q6 4 9 0M246 287q5 4 9 -1" stroke="#6b2f1c" stroke-width="3" fill="none"/>
<path d="M214 314Q228 306 240 311Q252 306 266 314Q240 322 214 314Z" fill="${m?'#a9553f':'#b8303a'}"/><path d="M214 314Q240 338 266 314Q240 321 214 314Z" fill="${m?'#c06a52':'#d2484e'}"/><path d="M212 314Q240 323 268 313" stroke="#5b1d17" stroke-width="2.4" fill="none"/><ellipse cx="238" cy="325" rx="10" ry="2.6" fill="#fff" opacity=".35"/>
${m?'<path d="M178 300C186 340 214 362 240 362C266 362 296 340 302 300C296 326 272 338 262 334Q240 346 218 334C206 338 186 326 178 300Z" fill="#3a2214" opacity=".16" filter="url(#s4)"/>':''}`;
const svg=(it)=>{const [h,w,k]=it.pic,m=man.has(h),c=h==='mohawk'?HAIR.pink:m?HAIR.dark:h==='shag'||h==='long'?HAIR.red:HAIR.brown,[back,front]=hair(h,c);
 return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="600" viewBox="0 0 480 600"><defs>${g('h',0,0,1,1,c[1],c[0],c[0])}${g('f',0,0,1,1,'#ffdcc0','#efb48f','#c47f58')}${g('n',0,0,1,1,'#dc9a74','#b06c49')}${g('sh',0,0,1,.6,'#ffffff44','#ffffff00','#00000066')}<filter id="s4" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter><filter id="s8" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter><clipPath id="b"><path d="${BODY}"/></clipPath></defs>
 <g transform="translate(0 6)"><ellipse cx="256" cy="420" rx="190" ry="150" fill="#000" opacity=".28" filter="url(#s8)"/>${back}${['high','turtle','space','lace'].includes(w)?face(m,c[0])+wear[w]+`<path d="${BODY}" fill="url(#sh)"/>`:wear[w]+`<path d="${BODY}" fill="url(#sh)"/>`+face(m,c[0])}${['pilot','tophat','cowboy','fedora','cap','sailorcap','boater','beret'].includes(k)&&['big','afro'].includes(h)?'':front}${hat[k]}</g></svg>`};
const load=s=>new Promise((y,n)=>{const i=new Image();i.onload=()=>y(i);i.onerror=()=>n(Error('picture'));i.src=s});
const bg=await load(d.bg),G=document.createElement('canvas');G.width=480;G.height=600;const gl=G.getContext('webgl',{preserveDrawingBuffer:true});
const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(o));return o};
const P=gl.createProgram();gl.attachShader(P,sh(gl.VERTEX_SHADER,d.v));gl.attachShader(P,sh(gl.FRAGMENT_SHADER,d.f));gl.linkProgram(P);gl.useProgram(P);
gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,0,1,1,-1,0,1,-1,1,0,1,1,1,0,1]),gl.STATIC_DRAW);const a=gl.getAttribLocation(P,'aFramePosition');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,4,gl.FLOAT,false,0,0);
const U=n=>gl.getUniformLocation(P,n),out={},t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);for(const[q,v]of[[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],[gl.TEXTURE_MIN_FILTER,gl.LINEAR]])gl.texParameteri(gl.TEXTURE_2D,q,v);
for(const it of d.items){const C=document.createElement('canvas');C.width=480;C.height=600;const x=C.getContext('2d'),r=bg.width/bg.height,bw=600*r;
 x.filter='blur(5px) brightness(.92)';x.drawImage(bg,(480-bw)*.62-20,-20,bw+40,640);x.filter='none';x.drawImage(await load('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg(it))),0,0);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,C);gl.uniform2f(U('uCanvas'),480,600);gl.uniform1f(U('uTime'),3.37);for(const[k,v]of d.cams[it.film])gl.uniform1f(U(k),v);gl.viewport(0,0,480,600);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);out[it.id]=G.toDataURL('image/png');}
return out}'''
todo = [{'id': i['id'], 'pic': i['pic'], 'film': OWN.get(i['id'], FILM[i['pic'][3]])} for i in items]
todo += [{'id': 'before', 'pic': ['=', 'plain', 'none', 'clean'], 'film': 'clean'}]
bg = 'data:image/jpeg;base64,' + base64.b64encode((ROOT / 'assets/samples/canal.jpg').read_bytes()).decode()
with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    page = browser.new_page(); page.goto('about:blank')
    made = page.evaluate(JS, {**data, 'items': todo, 'bg': bg}); browser.close()
pictures = {n: Image.open(io.BytesIO(base64.b64decode(u.split(',')[1]))).convert('RGB') for n, u in made.items()}
import random
def broken(im, seed, half):
    """The left half stays as the old damaged print, the right half is what the prompt asks for."""
    r = random.Random(seed); old = Image.blend(im.convert('L').convert('RGB'), Image.new('RGB', im.size, '#b98f5a'), .32).filter(ImageFilter.GaussianBlur(2.2)); d = ImageDraw.Draw(old)
    for _ in range(9):
        x, y = r.randrange(480), r.randrange(600); pts = [(x, y)]
        for _ in range(9): x += r.randint(-26, 26); y += r.randint(10, 44); pts.append((x, y))
        d.line(pts, fill='#efe2c4', width=r.choice((1, 2, 3)))
    for _ in range(90): x, y, s = r.randrange(480), r.randrange(600), r.choice((1, 2, 2, 4)); d.ellipse((x, y, x + s, y + s), fill=r.choice(('#efe2c4', '#4a3218')))
    d.polygon([(0, 0), (120, 0), (70, 40), (34, 92), (0, 128)], fill='#e9dcc0'); y = r.randint(200, 420); d.line([(0, y), (130, y + 12), (250, y - 6), (480, y + 18)], fill='#f3e8d0', width=6)
    out = im.copy(); out.paste(old.crop((0, 0, half, 600)), (0, 0)); ImageDraw.Draw(out).rectangle((half - 2, 0, half + 2, 600), fill='#fff')
    return out
GREY = {'s1', 's2', 's6', 's7', 's8', 's9', 's10'}
for n, i in enumerate(items):
    if i['pic'][3] == 'broken':
        im = pictures[i['id']]; im = Image.blend(im.convert('L').convert('RGB'), im, .06) if i['id'] in GREY else im
        pictures[i['id']] = broken(im, n, 240)
# An ordinary photo before and after: dull, dark, shaken.
from PIL import ImageEnhance
for n, spoil in {'b1': lambda i: ImageEnhance.Contrast(ImageEnhance.Color(i).enhance(.45)).enhance(.6), 'b2': lambda i: ImageEnhance.Brightness(i).enhance(.3), 'b3': lambda i: i.filter(ImageFilter.GaussianBlur(7))}.items():
    im = pictures[n]; im.paste(spoil(im).crop((0, 0, 240, 600)), (0, 0)); ImageDraw.Draw(im).rectangle((238, 0, 242, 600), fill='#fff')
# Two prompts ask for a sheet: it is laid out of the drawings themselves.
def grid(ids, cols):
    rows = -(-len(ids) // cols); s = Image.new('RGB', (480, 600), '#f4efe2'); w, h = (480 - 8 * (cols + 1)) // cols, (600 - 8 * (rows + 1)) // rows
    for k, n in enumerate(ids):
        im = pictures[n]; q = w / h; cw = min(480, int(600 * q)); ch = int(cw / q); im = im.crop(((480 - cw) // 2, max(0, 270 - ch // 2), (480 + cw) // 2, max(0, 270 - ch // 2) + ch)).resize((w, h), Image.LANCZOS); s.paste(im, (8 + k % cols * (w + 8), 8 + k // cols * (h + 8)))
    return s
pictures['f5'] = grid(['e1890', 'e1925', 'e1950', 'e1974', 'e1986', 'e2003'], 2)
pictures['f3'] = grid(['f3', 'f3'], 2); pictures['f4'] = grid(['f4'] * 4, 2); pictures['s12'] = grid(['s1', 's4'], 2)
rows = -(-len(items) // COLS); sheet = Image.new('RGB', (W * COLS, H * rows))
for n, i in enumerate(items): sheet.paste(pictures[i['id']].resize((W, H), Image.LANCZOS), (n % COLS * W, n // COLS * H))
sheet.save(ROOT / 'site/assets/prompts.webp', quality=74, method=6)
pictures['before'].save(ROOT / 'site/assets/prompt-before.webp', quality=82, method=6)
print(len(items), 'pictures', (ROOT / 'site/assets/prompts.webp').stat().st_size // 1024, 'KB')
