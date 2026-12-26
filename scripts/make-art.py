#!/usr/bin/env python3
"""Original drawings of all cameras, body leather and app icon. Vector source -> PNG/WebP through Chrome."""
import base64, io, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets/cameras'

def grad(i, stops, x2=0, y2=1):
    return f'<linearGradient id="{i}" x1="0" y1="0" x2="{x2}" y2="{y2}">' + ''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in stops) + '</linearGradient>'
DEFS = ''.join([
    grad('silver', [(0, '#F6F3EC'), (.12, '#DAD6CB'), (.5, '#C4BFB3'), (.92, '#A19C90'), (1, '#7E7A70')]),
    grad('steel', [(0, '#C9D2D6'), (.15, '#9AA6AC'), (.6, '#77848A'), (1, '#4B555A')]),
    grad('black', [(0, '#5A5958'), (.1, '#333231'), (.6, '#222121'), (1, '#121111')]),
    grad('brass', [(0, '#F1D79C'), (.3, '#C99F57'), (.7, '#9C7434'), (1, '#6A4B1D')]),
    grad('cream', [(0, '#FFFCF3'), (.4, '#EEE8D9'), (1, '#C5BCA6')]),
    grad('bluep', [(0, '#6FA3D4'), (.3, '#3E6FA3'), (1, '#1F3E61')]),
    grad('yellow', [(0, '#FFE27C'), (.3, '#F3C53A'), (1, '#CF8F12')]),
    grad('pink', [(0, '#EC6E93'), (.35, '#B9355D'), (1, '#741935')]),
    grad('pearl', [(0, '#FFFFFF'), (.35, '#DDE1E6'), (.8, '#AAB1BA'), (1, '#7E858F')]),
    grad('wood', [(0, '#A66E42'), (.3, '#865230'), (1, '#4C2B17')]),
    grad('orange', [(0, '#FFB163'), (.35, '#EE7F1F'), (1, '#A84D08')]),
    grad('olive', [(0, '#7E8B66'), (.3, '#556245'), (1, '#2C3524')]),
    grad('red', [(0, '#D9534A'), (.35, '#A32D26'), (1, '#5E1512')]),
    grad('charcoal', [(0, '#63666C'), (.12, '#3B3D42'), (.7, '#25272A'), (1, '#131416')]),
    '<radialGradient id="glass" cx=".38" cy=".3" r=".85"><stop offset="0" stop-color="#7FA0B8"/><stop offset=".22" stop-color="#2B3D52"/><stop offset=".55" stop-color="#0D1118"/><stop offset="1" stop-color="#020203"/></radialGradient>',
    '<radialGradient id="coat" cx=".68" cy=".72" r=".5"><stop offset="0" stop-color="#A45CC9" stop-opacity=".75"/><stop offset=".5" stop-color="#3B62B8" stop-opacity=".28"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>',
    '<linearGradient id="flash" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#D7DEE4"/><stop offset="1" stop-color="#8E99A3"/></linearGradient>',
    '<linearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#777573"/><stop offset=".4" stop-color="#1b1b1b"/><stop offset=".75" stop-color="#3c3b3a"/><stop offset="1" stop-color="#0b0b0b"/></linearGradient>',
    '<linearGradient id="ringS" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".4" stop-color="#8f8b82"/><stop offset=".7" stop-color="#dcd8ce"/><stop offset="1" stop-color="#5f5c55"/></linearGradient>',
    '<linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>',
    '<filter id="leather" x="0" y="0" width="1" height="1"><feTurbulence type="turbulence" baseFrequency=".32" numOctaves="3" seed="4" result="n"/><feDiffuseLighting in="n" surfaceScale="1.6" lighting-color="#fff" result="l"><feDistantLight azimuth="235" elevation="52"/></feDiffuseLighting><feComposite in="l" in2="SourceGraphic" operator="arithmetic" k1="1.15" k2="0" k3="0" k4="0"/><feComposite in2="SourceGraphic" operator="in"/></filter>',
    '<filter id="soft" x="-.3" y="-.3" width="1.6" height="1.6"><feGaussianBlur stdDeviation="9"/></filter>',
    '<filter id="lift" x="-.2" y="-.2" width="1.4" height="1.5"><feDropShadow dx="0" dy="5" stdDeviation="5" flood-color="#000" flood-opacity=".55"/></filter>',
])
def box(x, y, w, h, r, fill, extra=''):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" {extra}/>'
def body(x, y, w, h, r, fill):
    return box(x, y, w, h, r, f'url(#{fill})') + box(x + 1.5, y + 1.5, w - 3, h - 3, max(r - 1.5, 0), 'none', 'stroke="#fff" stroke-opacity=".28" stroke-width="2"') + box(x, y, w, h, r, 'none', 'stroke="#000" stroke-opacity=".45" stroke-width="1.5"')
def leather(x, y, w, h, r, color):
    return box(x, y, w, h, r, color, 'filter="url(#leather)"') + box(x, y, w, h, r, 'none', 'stroke="#000" stroke-opacity=".5" stroke-width="2"')
def lens(cx, cy, r, ring='ring', bezels=3, text='', tint='url(#coat)'):
    s = f'<ellipse cx="{cx+4}" cy="{cy+12}" rx="{r*1.05}" ry="{r*1.04}" fill="#000" opacity=".5" filter="url(#soft)"/>'
    for i in range(bezels):
        k = r * (1 - i * .115)
        s += f'<circle cx="{cx}" cy="{cy}" r="{k:.1f}" fill="url(#{ring})" stroke="#000" stroke-opacity=".6" stroke-width="1.5"' + (f' transform="rotate({180*(i%2)} {cx} {cy})"' if i % 2 else '') + '/>'
    k = r * (1 - bezels * .115)
    if ring == 'ring' and r > 60:
        s += ''.join(f'<rect x="{cx-1.2}" y="{cy-r+1}" width="2.4" height="{r*.09:.1f}" fill="#000" opacity=".55" transform="rotate({a} {cx} {cy})"/>' for a in range(0, 360, 6))
    if text:
        s += f'<path id="t{cx}{cy}" d="M {cx-k+7} {cy} A {k-7} {k-7} 0 0 1 {cx+k-7} {cy}" fill="none"/>'
        s += f'<circle cx="{cx}" cy="{cy}" r="{k}" fill="#0c0c0d"/><text font-family="Sofia" font-size="{max(9,r*.105):.0f}" letter-spacing="2" fill="#E9E4D8" opacity=".85"><textPath href="#t{cx}{cy}" startOffset="50%" text-anchor="middle">{text}</textPath></text>'
        k -= r * .15
    s += f'<circle cx="{cx}" cy="{cy}" r="{k:.1f}" fill="#060607"/><circle cx="{cx}" cy="{cy}" r="{k*.9:.1f}" fill="url(#glass)"/><circle cx="{cx}" cy="{cy}" r="{k*.9:.1f}" fill="{tint}"/>'
    s += f'<circle cx="{cx}" cy="{cy}" r="{k*.46:.1f}" fill="#000" opacity=".5"/>'
    s += f'<ellipse cx="{cx-k*.34}" cy="{cy-k*.42}" rx="{k*.3:.1f}" ry="{k*.17:.1f}" fill="#fff" opacity=".72" transform="rotate(-38 {cx-k*.34} {cy-k*.42})"/><circle cx="{cx+k*.36}" cy="{cy+k*.42}" r="{k*.08:.1f}" fill="#fff" opacity=".4"/>'
    return s
def window(x, y, w, h, r=5, fill='url(#glass)'):
    return box(x - 4, y - 4, w + 8, h + 8, r + 3, '#0b0b0c') + box(x, y, w, h, r, fill) + f'<path d="M {x+3} {y+h-3} L {x+w*.45} {y+3} L {x+w*.7} {y+3} L {x+w*.3} {y+h-3} Z" fill="#fff" opacity=".22"/>'
def flash(x, y, w, h):
    lines = ''.join(f'<line x1="{x+i}" y1="{y+3}" x2="{x+i}" y2="{y+h-3}" stroke="#7d8790" stroke-width="1" opacity=".45"/>' for i in range(6, int(w), 7))
    return box(x - 4, y - 4, w + 8, h + 8, 7, '#101011') + box(x, y, w, h, 4, 'url(#flash)') + lines
def txt(x, y, s, size, fill='#222', anchor='middle', extra=''):
    return f'<text x="{x}" y="{y}" font-family="Sofia" font-weight="700" font-size="{size}" fill="{fill}" text-anchor="{anchor}" letter-spacing="1.5" {extra}>{s}</text>'
def dial(cx, cy, w, h, fill='silver'):
    ribs = ''.join(f'<line x1="{cx-w/2+i}" y1="{cy+3}" x2="{cx-w/2+i}" y2="{cy+h-2}" stroke="#000" opacity=".28" stroke-width="1.5"/>' for i in range(4, int(w), 5))
    return box(cx - w / 2, cy, w, h, 4, f'url(#{fill})', 'stroke="#000" stroke-opacity=".4"') + ribs
def dot(cx, cy, r, c):
    return f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{c}" stroke="#000" stroke-opacity=".45"/><circle cx="{cx-r*.3}" cy="{cy-r*.35}" r="{r*.28}" fill="#fff" opacity=".6"/>'
def reel(cx, cy, r, fill='steel'):
    s = f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#{fill})" stroke="#000" stroke-opacity=".6" stroke-width="2"/><circle cx="{cx}" cy="{cy}" r="{r*.86}" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="2"/>'
    import math
    for a in range(0, 360, 72):
        s += f'<circle cx="{cx+math.cos(math.radians(a-90))*r*.55:.1f}" cy="{cy+math.sin(math.radians(a-90))*r*.55:.1f}" r="{r*.2:.1f}" fill="#141516"/>'
    return s + f'<circle cx="{cx}" cy="{cy}" r="{r*.13}" fill="#141516"/>'

ART = {
 'film-8': body(150, 105, 330, 175, 20, 'silver') + leather(166, 150, 298, 112, 8, '#6E4633') + body(300, 262, 84, 178, 18, 'black') + ''.join(box(308, 300 + i * 12, 68, 5, 2, '#000', 'opacity=".45"') for i in range(10))
   + box(384, 276, 26, 44, 8, 'url(#silver)') + window(392, 116, 60, 26) + txt(318, 138, 'SUPER · 8', 20, '#2A2724') + lens(226, 222, 82, 'ring', 3, 'YAI ZOOM 1:1.8  8–40') + dot(446, 236, 9, '#E0482F') + box(330, 88, 90, 20, 6, 'url(#black)'),
 'cine-16': reel(228, 126, 66) + reel(386, 116, 76) + body(150, 180, 320, 190, 14, 'steel') + leather(164, 232, 292, 124, 6, '#333D43') + lens(236, 286, 80, 'ring', 3, 'YAI KINO 25 mm') + lens(378, 262, 38, 'ringS', 2) + lens(378, 328, 24, 'ringS', 2) + window(404, 192, 48, 28) + txt(344, 218, 'KINO 16', 20, '#14191C') + body(276, 370, 70, 62, 8, 'black'),
 'silent-20': body(170, 120, 290, 270, 8, 'brass') + leather(184, 134, 262, 242, 4, '#5B3A22') + ''.join(dot(x, y, 5, '#C99F57') for x in (196, 434) for y in (146, 364)) + lens(300, 262, 82, 'ringS', 3, 'YAI PATHÉSCOPE 1924'.replace('PATHÉSCOPE', 'CINÉMA')) + box(452, 262, 54, 12, 5, 'url(#brass)') + f'<g transform="rotate(28 500 268)">{box(490, 262, 14, 84, 6, "url(#brass)")}{box(480, 338, 34, 46, 12, "#5a2d16")}</g>' + box(262, 88, 96, 34, 6, 'url(#brass)') + window(278, 96, 64, 18, 3) + '<path d="M 230 390 L 170 470 M 315 390 L 315 470 M 400 390 L 460 470" stroke="#4a2f1b" stroke-width="15" stroke-linecap="round"/>',
 'night-800': body(130, 175, 360, 210, 16, 'black') + leather(130, 215, 360, 130, 2, '#22344A') + '<path d="M 230 175 L 256 122 Q 260 114 270 114 L 350 114 Q 360 114 364 122 L 390 175 Z" fill="url(#black)" stroke="#000" stroke-opacity=".5"/>' + txt(310, 160, 'NOCTIS', 22, '#E8E4DA') + dial(172, 156, 54, 22, 'black') + dial(442, 152, 62, 26, 'black') + lens(310, 284, 108, 'ring', 3, 'YAI NOCTIS 50 mm 1:1.2') + dot(156, 198, 7, '#FF5A3C') + '<circle cx="310" cy="284" r="103" fill="none" stroke="#FF5A3C" stroke-width="2.5" opacity=".85"/>',
 'warm-film': body(120, 170, 390, 210, 34, 'charcoal') + box(134, 184, 362, 60, 22, 'url(#sheen)', 'opacity=".25"') + flash(388, 190, 92, 40) + window(262, 194, 66, 30) + lens(300, 298, 80, 'ring', 3, 'YAI ZOOM 35–70 mm') + txt(150, 222, 'FOTO 96', 23, '#ECE9E1', 'start') + txt(150, 356, 'AF · DATE', 15, '#FF8A2B', 'start') + box(420, 156, 54, 18, 8, 'url(#charcoal)') + dot(364, 208, 6, '#C92B2B'),
 'disposable': body(130, 165, 370, 230, 10, 'yellow') + '<path d="M 130 270 Q 220 210 330 262 T 500 236 L 500 385 Q 500 395 490 395 L 140 395 Q 130 395 130 385 Z" fill="#1F6B4A"/><path d="M 130 300 Q 220 240 330 292 T 500 266" fill="none" stroke="#fff" stroke-width="9" opacity=".9"/>' + flash(400, 184, 76, 54) + window(284, 182, 54, 32) + lens(308, 312, 60, 'ring', 2) + txt(150, 214, '27', 46, '#1F3A2C', 'start') + txt(212, 214, 'кадров', 20, '#1F3A2C', 'start') + txt(152, 372, 'ФОТО + ВСПЫШКА', 17, '#FFF3CF', 'start') + dial(172, 150, 60, 20, 'black'),
 'album-72': body(120, 170, 390, 210, 26, 'silver') + leather(120, 226, 390, 112, 2, '#93403A') + window(270, 184, 40, 26) + window(400, 182, 66, 30) + lens(296, 284, 84, 'ringS', 3, 'YAI COLOR 40 mm 1:1.7') + dial(182, 152, 58, 22) + dial(450, 150, 44, 24) + txt(148, 208, 'Альбом', 24, '#2A2724', 'start') + flash(332, 186, 40, 22),
 'slide-64': body(120, 180, 390, 205, 14, 'black') + leather(120, 226, 390, 120, 2, '#343230') + '<path d="M 236 180 L 262 120 Q 266 112 276 112 L 354 112 Q 364 112 368 120 L 394 180 Z" fill="url(#silver)" stroke="#000" stroke-opacity=".5"/>' + txt(315, 162, 'DIA·64', 25, '#1d1c1b') + dial(172, 158, 66, 26) + dial(456, 158, 54, 26) + lens(315, 288, 106, 'ring', 3, 'YAI MACRO 55 mm 1:2.8') + dot(158, 206, 6, '#E2413A'),
 'noir-400': body(120, 178, 390, 200, 30, 'silver') + leather(120, 232, 390, 104, 2, '#2B2A28') + window(158, 192, 42, 26) + window(398, 190, 74, 30) + window(288, 194, 34, 20) + lens(306, 288, 80, 'ringS', 4) + dial(178, 158, 52, 24) + dial(404, 160, 48, 22) + dial(462, 156, 36, 26) + txt(232, 214, 'R·61', 21, '#1D1C1B') ,
 'toy-120': body(120, 190, 390, 200, 12, 'bluep') + leather(136, 236, 358, 140, 6, '#28303A') + '<path d="M 224 190 L 240 128 L 390 128 L 406 190 Z" fill="url(#bluep)" stroke="#000" stroke-opacity=".5"/>' + window(274, 142, 82, 32) + lens(315, 298, 90, 'ring', 3, 'YAI OPTICAL LENS 60 mm') + txt(152, 222, 'TOY', 24, '#F3EFE4', 'start') + txt(478, 222, '120', 24, '#F3EFE4', 'end') + box(408, 316, 26, 12, 4, 'url(#silver)') + dial(164, 172, 50, 20, 'black'),
 'polaroid': '<path d="M 156 230 L 190 96 Q 194 82 210 82 L 420 82 Q 436 82 440 96 L 474 230 Z" fill="url(#cream)" stroke="#000" stroke-opacity=".4"/>' + body(136, 226, 358, 190, 18, 'cream') + box(148, 356, 334, 40, 6, '#211F1D') + box(166, 370, 298, 10, 3, '#000') + ''.join(box(420 - i * 14 + 30, 300, 14, 40, 0, c) for i, c in enumerate(['#4C8FD0', '#53B27C', '#F2C230', '#F0862F', '#E4483C'])) + lens(286, 236, 86, 'ring', 3, 'YAI INSTANT 1978') + flash(216, 100, 120, 44) + window(372, 104, 44, 40, 5) + dot(424, 262, 19, '#F05A47') + txt(158, 338, 'МОМЕНТ', 20, '#2B2723', 'start'),
 'vhs-80': body(190, 130, 300, 210, 12, 'charcoal') + box(206, 148, 268, 104, 6, '#17181a', 'stroke="#000"') + ''.join(f'<circle cx="{x}" cy="200" r="30" fill="#0b0b0c" stroke="#5d6067" stroke-width="3"/><circle cx="{x}" cy="200" r="10" fill="#d9d9d6"/>' for x in (270, 400)) + box(206, 262, 150, 30, 4, '#0f1011') + txt(216, 284, 'VIDEO 88', 20, '#DDE2E6', 'start') + body(110, 150, 96, 130, 14, 'black') + lens(150, 214, 62, 'ring', 3) + body(236, 92, 170, 40, 10, 'black') + box(396, 82, 76, 58, 12, 'url(#charcoal)') + box(240, 78, 120, 14, 6, 'url(#black)') + dot(452, 278, 11, '#E23B3B') + body(300, 338, 150, 74, 16, 'black') + ''.join(box(376 + i * 12, 268, 7, 20, 2, '#50545b') for i in range(4)),
 'dv-01': body(150, 160, 290, 200, 46, 'pearl') + body(424, 176, 104, 160, 10, 'charcoal') + box(436, 190, 82, 122, 4, 'url(#glass)') + '<path d="M 440 306 L 486 194 L 508 194 L 460 306 Z" fill="#fff" opacity=".18"/>' + box(240, 178, 170, 74, 20, 'url(#charcoal)') + txt(262, 226, 'mini DV', 27, '#EEF3F6', 'start') + lens(196, 262, 70, 'ring', 3, 'YAI 10× OPTICAL') + dot(380, 306, 13, '#E23B3B') + '<path d="M 262 360 Q 330 410 420 352" fill="none" stroke="#2A3036" stroke-width="22" stroke-linecap="round"/>' + flash(300, 272, 44, 22) + txt(262, 332, '3CCD', 17, '#23272C', 'start'),
 'ccd-2000': body(140, 180, 350, 200, 26, 'pink') + box(152, 190, 326, 70, 18, 'url(#sheen)', 'opacity=".55"') + lens(256, 282, 78, 'ringS', 3, 'YAI 3× ZOOM 5.1 MEGA') + flash(396, 204, 66, 30) + txt(368, 340, '5.1', 40, '#FFEAF1', 'start') + txt(436, 340, 'MP', 18, '#FFEAF1', 'start') + dot(368, 218, 8, '#ffe9a8') + box(396, 166, 60, 18, 8, 'url(#pearl)') + box(480, 236, 16, 52, 6, 'url(#pearl)'),
 'golden-77': reel(250, 122, 62, 'brass') + reel(382, 122, 62, 'brass') + body(140, 176, 340, 196, 18, 'brass') + leather(156, 222, 308, 132, 8, '#4B3222') + lens(286, 288, 88, 'ring', 4, 'YAI SOLAR 25 mm') + window(396, 188, 56, 24) + dot(420, 300, 13, '#F2B04C') + txt(152, 204, 'СОЛНЦЕ', 16, '#3A270E', 'start') + box(478, 246, 34, 20, 6, 'url(#silver)'),
 'techni-55': reel(230, 112, 58, 'silver') + reel(400, 112, 58, 'silver') + body(130, 166, 370, 214, 10, 'red') + box(130, 214, 370, 10, 0, 'url(#brass)') + leather(148, 236, 334, 128, 4, '#22302D') + lens(238, 300, 56, 'ringS', 3) + lens(340, 300, 56, 'ringS', 3) + lens(436, 300, 40, 'ringS', 2) + txt(315, 202, 'ЦВЕТНОЕ КИНО', 24, '#FFE9C9'),
 'cyan-1890': body(150, 120, 330, 270, 6, 'wood') + box(166, 136, 298, 238, 3, '#3B2413') + ''.join(box(180 + i * 7, 150 + i * 7, 270 - i * 14, 210 - i * 14, 3, ('#1F4B6B', '#173A55')[i % 2], 'stroke="#0a1c2a"') for i in range(6)) + box(238, 196, 154, 120, 4, 'url(#wood)', 'stroke="#000" stroke-opacity=".5"') + lens(315, 256, 52, 'ringS', 3) + ''.join(dot(x, y, 6, '#C99F57') for x in (160, 470) for y in (130, 380)) + body(132, 388, 366, 18, 4, 'wood') + box(300, 104, 30, 20, 5, 'url(#brass)'),
 'infra-69': body(120, 176, 390, 204, 26, 'silver') + leather(120, 230, 390, 108, 2, '#8E2F5E') + window(156, 190, 40, 26) + window(400, 188, 72, 30) + lens(304, 290, 82, 'ring', 3, 'YAI INFRARED 720', '#FF2E7E44') + dial(230, 158, 52, 20) + dial(452, 158, 46, 20) + dot(150, 256, 8, '#FF4F92'),
 'fish-85': body(150, 170, 330, 216, 40, 'orange') + box(166, 184, 298, 60, 26, 'url(#sheen)', 'opacity=".4"') + lens(315, 290, 104, 'ring', 2) + '<ellipse cx="315" cy="284" rx="76" ry="74" fill="url(#glass)"/><ellipse cx="315" cy="284" rx="76" ry="74" fill="url(#coat)"/><path d="M 262 250 Q 300 214 352 228 Q 306 234 276 270 Z" fill="#fff" opacity=".75"/>' + window(270, 140, 90, 34, 8) + txt(212, 206, '170°', 24, '#3A1C03') + dial(430, 152, 44, 22, 'black'),
 'half-63': body(140, 168, 350, 216, 40, 'silver') + leather(140, 222, 350, 116, 2, '#2F5D62') + ''.join(f'<circle cx="{250+62*__import__("math").cos(a*0.3142):.1f}" cy="{284+62*__import__("math").sin(a*0.3142):.1f}" r="5" fill="#EFEDE6" stroke="#777"/>' for a in range(20)) + lens(250, 284, 50, 'ringS', 2) + window(386, 184, 30, 40) + dial(196, 150, 44, 20) + dot(440, 200, 8, '#F2C45A') + txt(424, 326, '1/2', 34, '#E7F3F1'),
 'tv-79': '<path d="M 262 118 L 214 48 M 322 118 L 386 40" stroke="url(#silver)" stroke-width="6" stroke-linecap="round"/>' + dot(214, 48, 6, '#DDD') + dot(386, 40, 6, '#DDD') + body(120, 116, 390, 276, 22, 'wood') + box(138, 134, 268, 240, 30, '#15110E') + '<path d="M 158 168 Q 272 140 386 168 Q 398 254 386 340 Q 272 366 158 340 Q 146 254 158 168 Z" fill="#7FA59B"/>' + ''.join(box(152, 162 + i * 9, 240, 3, 0, '#1C2E2A', 'opacity=".35"') for i in range(21)) + '<path d="M 172 180 Q 230 164 280 164 Q 210 214 186 286 Q 170 230 172 180 Z" fill="#fff" opacity=".3"/>' + dial(458, 156, 44, 44, 'silver') + dial(458, 220, 44, 44, 'silver') + ''.join(box(430, 290 + i * 11, 58, 5, 2, '#1b120b') for i in range(7)) + box(170, 390, 26, 18, 3, '#1b120b') + box(434, 390, 26, 18, 3, '#1b120b'),
 'cctv-94': body(420, 96, 26, 150, 6, 'steel') + body(394, 84, 80, 22, 6, 'steel') + '<g transform="rotate(9 300 270)">' + body(150, 206, 310, 120, 16, 'pearl') + box(140, 196, 330, 26, 8, 'url(#steel)') + lens(196, 272, 58, 'ring', 3) + txt(350, 288, 'КАМЕРА 04', 24, '#333A37') + dot(434, 300, 7, '#E5352B') + '</g>',
 'web-02': body(190, 338, 250, 46, 22, 'pearl') + box(292, 292, 46, 56, 10, 'url(#steel)') + '<circle cx="315" cy="206" r="112" fill="url(#pearl)" stroke="#000" stroke-opacity=".4" stroke-width="2"/><ellipse cx="282" cy="140" rx="50" ry="24" fill="#fff" opacity=".6" transform="rotate(-28 282 140)"/>' + lens(315, 210, 66, 'ring', 3) + dot(315, 118, 7, '#53C94F') + txt(315, 370, 'YAI WEB', 22, '#3B4A63'),
 'phone-06': body(204, 62, 222, 176, 26, 'pink') + box(222, 80, 186, 140, 10, '#141416') + '<path d="M 230 88 H 400 V 212 H 230 Z" fill="#6B4C78"/><path d="M 230 212 L 280 150 L 312 184 L 350 130 L 400 212 Z" fill="#2B2340"/><circle cx="372" cy="118" r="13" fill="#FFD9A0"/>' + box(210, 232, 210, 20, 9, 'url(#steel)') + body(204, 246, 222, 178, 26, 'pink') + box(276, 262, 78, 40, 18, 'url(#silver)') + ''.join(box(226 + c * 64, 312 + r * 25, 52, 18, 7, 'url(#pearl)', 'stroke="#000" stroke-opacity=".3"') for r in range(4) for c in range(3)),
 'night-91': body(150, 190, 330, 130, 30, 'olive') + body(120, 196, 80, 118, 20, 'black') + lens(166, 256, 68, 'ring', 3, '', '#4DFF7A40') + body(440, 212, 74, 86, 22, 'black') + box(250, 170, 110, 26, 8, 'url(#black)') + dial(284, 154, 40, 20, 'black') + txt(330, 268, 'НОЧЬ', 30, '#C9D8B4') + dot(420, 226, 8, '#6CF08C') + box(270, 318, 80, 74, 14, 'url(#black)') + ''.join(box(278, 332 + i * 12, 64, 5, 2, '#000', 'opacity=".5"') for i in range(5)),
 'heat-88': body(170, 130, 290, 170, 18, 'charcoal') + body(236, 284, 88, 140, 20, 'black') + box(204, 288, 40, 34, 8, 'url(#orange)') + lens(256, 214, 72, 'ring', 3, '', '#FF7A2E55') + box(352, 152, 90, 80, 6, '#0B0B0C') + '<defs><linearGradient id="ht" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#2A0A52"/><stop offset=".5" stop-color="#D2365E"/><stop offset="1" stop-color="#FFE066"/></linearGradient></defs>' + box(358, 158, 78, 68, 3, 'url(#ht)') + txt(398, 266, 'ТЕПЛО', 22, '#FFB27A') + box(170, 130, 290, 14, 7, 'url(#orange)'),
 'studio': body(130, 176, 370, 214, 28, 'cream') + '<path d="M 232 176 L 256 124 Q 260 116 270 116 L 360 116 Q 370 116 374 124 L 398 176 Z" fill="url(#cream)" stroke="#000" stroke-opacity=".35"/>' + leather(130, 226, 370, 120, 2, '#3A3733') + lens(315, 284, 90, 'ring', 4, 'YAI STUDIO 50 mm') + window(284, 132, 62, 26) + dial(178, 156, 54, 22) + dial(452, 156, 48, 22) + dot(420, 164, 9, '#E7C9A0'),
 'portrait-pro': body(120, 180, 390, 205, 20, 'black') + '<path d="M 236 180 L 262 122 Q 266 114 276 114 L 354 114 Q 364 114 368 122 L 394 180 Z" fill="url(#black)" stroke="#000" stroke-opacity=".5"/>' + leather(120, 226, 390, 120, 2, '#6B4A3C') + lens(315, 282, 100, 'ring', 4, 'YAI PORTRAIT 85 mm 1:1.4') + window(286, 130, 58, 28) + dial(170, 160, 54, 22, 'black') + dial(462, 160, 46, 22, 'black') + txt(456, 218, 'P', 24, '#F0B79A'),
 'clean': body(214, 66, 202, 350, 34, 'charcoal') + box(226, 78, 178, 326, 26, '#23262D') + box(238, 90, 104, 108, 28, '#101216', 'stroke="#fff" stroke-opacity=".14"') + ''.join(f'<circle cx="{x}" cy="{y}" r="22" fill="#050608" stroke="#8A919C" stroke-width="4"/><circle cx="{x}" cy="{y}" r="11" fill="#1B3A5C"/><circle cx="{x-5}" cy="{y-6}" r="4" fill="#fff" opacity=".8"/>' for x, y in ((266, 120), (314, 144), (266, 168))) + dot(318, 106, 7, '#FFF3D0') + txt(315, 372, 'YAI', 26, '#C9CFD8') + '<path d="M 226 104 Q 226 78 252 78 L 330 78 L 226 330 Z" fill="#fff" opacity=".07"/>',
 'block-35': reel(250, 112, 58, 'black') + reel(372, 104, 66, 'black') + body(176, 168, 290, 176, 14, 'black') + leather(190, 224, 262, 106, 6, '#1E2C32') + txt(320, 202, 'КИНО 2.39', 24, '#D9EEF2') + body(92, 196, 112, 132, 10, 'charcoal') + '<ellipse cx="138" cy="262" rx="34" ry="54" fill="url(#glass)"/><ellipse cx="138" cy="262" rx="34" ry="54" fill="url(#coat)"/><rect x="84" y="259" width="110" height="4" rx="2" fill="#6FB6FF" opacity=".9"/>' + body(300, 344, 60, 78, 8, 'black') + dot(430, 196, 8, '#FF9D4D') + box(452, 232, 48, 18, 6, 'url(#steel)'),
 'neon-84': body(130, 175, 360, 206, 22, 'black') + leather(130, 226, 360, 116, 2, '#2B1D47') + box(138, 183, 344, 190, 18, 'none', 'stroke="#FF5FC4" stroke-width="4"') + box(146, 191, 328, 174, 14, 'none', 'stroke="#5CE1FF" stroke-width="2" opacity=".8"') + lens(300, 286, 90, 'ring', 3, 'YAI NEON 35 mm 1:1.4', '#FF5FC450') + window(400, 190, 64, 28) + dial(180, 158, 54, 20, 'black') + txt(158, 216, 'НЕОН', 24, '#FF9FDC', 'start'),
 'noir-47': body(186, 116, 250, 270, 10, 'steel') + leather(200, 130, 222, 242, 4, '#1C1D1F') + ''.join(box(212, 146 + i * 14, 198, 5, 1, '#C9CACC', 'opacity=".28"') for i in range(4)) + lens(306, 274, 80, 'ringS', 3, 'YAI NOIR 50 mm 1947') + box(428, 236, 56, 14, 5, 'url(#silver)') + box(470, 236, 14, 80, 6, 'url(#silver)') + box(460, 306, 34, 40, 10, '#17181a') + body(248, 386, 126, 24, 6, 'black'),
 'cam-94': body(186, 156, 292, 176, 26, 'charcoal') + box(262, 176, 196, 100, 12, '#17181a', 'stroke="#000"') + box(276, 188, 168, 76, 6, 'url(#glass)') + txt(290, 306, 'VIDEO Hi 94', 24, '#EEF1F4', 'start') + lens(170, 246, 66, 'ring', 3, 'YAI 12× ZOOM') + body(300, 112, 150, 44, 14, 'black') + body(446, 122, 58, 60, 12, 'black') + dot(452, 304, 10, '#FF5548') + '<path d="M 240 340 Q 330 400 440 340" fill="none" stroke="#17181a" stroke-width="22" stroke-linecap="round"/>' + body(190, 100, 74, 30, 12, 'black'),
 'worn-86': body(120, 160, 390, 230, 12, 'charcoal') + box(144, 182, 342, 92, 6, '#EADFC6') + txt(160, 214, 'Лето 86', 30, '#5A3A22', 'start') + ''.join(box(160, 226 + i * 14, 310, 2, 0, '#A9906A') for i in range(3)) + box(204, 292, 222, 74, 10, '#0f1011', 'stroke="#4b4e54" stroke-width="2"') + ''.join(f'<circle cx="{x}" cy="329" r="28" fill="#d9d9d6"/><circle cx="{x}" cy="329" r="14" fill="#141516"/>' + ''.join(f'<rect x="{x-3}" y="312" width="6" height="8" fill="#141516" transform="rotate({a} {x} 329)"/>' for a in range(0, 360, 60)) for x in (246, 384)) + '<path d="M 300 366 Q 270 430 340 424 T 420 452" fill="none" stroke="#3B2A1E" stroke-width="9"/><path d="M 130 176 L 210 390 M 440 164 L 500 300" stroke="#fff" stroke-width="2" opacity=".18"/>',
}
ICON = lambda bg: (box(0, 0, 1024, 1024, 0, '#38221A') + box(0, 0, 1024, 1024, 0, '#6E4633', 'filter="url(#leather)"') + box(0, 0, 1024, 250, 0, 'url(#silver)') + box(0, 246, 1024, 8, 0, '#000', 'opacity=".45"') if bg else '') + f'<g transform="translate(512 {560 if bg else 512}) scale({1 if bg else .72}) translate(-512 -512)">' + lens(512, 512, 350, 'ringS', 2) + lens(512, 512, 284, 'ring', 3) + '<circle cx="512" cy="512" r="150" fill="none" stroke="#F0A33A" stroke-width="10" opacity=".9"/></g>' + (dot(872, 126, 44, '#F05A47') + window(96, 82, 190, 88, 14) if bg else '')

# --- version 1.5: bodies for the old processes, home reels and phones
def view(front, frame, plate, cap='', tripod=True):
    """Studio view camera with bellows, seen from the front."""
    legs = ''.join(f'<path d="M {x} 392 L {x2} 452 L {x2+16} 452 L {x+18} 392 Z" fill="url(#{frame})" stroke="#000" stroke-opacity=".5"/>' for x, x2 in ((196, 168), (416, 446), (306, 306))) if tripod else ''
    bellows = ''.join(box(176 + i * 9, 132 + i * 9, 278 - i * 18, 238 - i * 18, 4, front if i % 2 else '#0f0d0c', 'stroke="#000" stroke-opacity=".6"') for i in range(6))
    return legs + body(156, 112, 318, 278, 8, frame) + bellows + body(240, 190, 150, 124, 6, frame) + lens(315, 252, 54, 'ringS', 3) + ''.join(dot(x, y, 5, '#E9CB82') for x in (170, 460) for y in (126, 376)) + (body(268, 82, 94, 28, 4, 'brass') + txt(315, 102, plate, 17, '#3A2508') if plate else '') + cap
def rangefinder(top, skin2, word, ink='#2A2724', ring='ringS', accent='#E0482F', tint='url(#coat)'):
    return body(120, 170, 390, 210, 28, top) + leather(120, 228, 390, 110, 2, skin2) + window(160, 188, 44, 26) + window(396, 186, 74, 30) + window(286, 188, 38, 24) + lens(308, 286, 82, ring, 4, '', tint) + dial(186, 150, 54, 24, top) + dial(440, 152, 46, 22, top) + dot(474, 352, 7, accent) + txt(150, 362, word, 19, ink, 'start')
def reflex(top, skin2, word, ink, accent, prism=None, tint='url(#coat)'):
    return body(120, 182, 390, 204, 16, top) + leather(120, 230, 390, 116, 2, skin2) + f'<path d="M 234 182 L 260 122 Q 264 114 274 114 L 356 114 Q 366 114 370 122 L 396 182 Z" fill="url(#{prism or top})" stroke="#000" stroke-opacity=".5"/>' + txt(315, 160, word, 24, ink) + lens(315, 290, 90, 'ring', 4, '', tint) + dial(176, 160, 56, 26, 'silver') + dial(456, 162, 48, 24, 'silver') + dot(150, 204, 6, accent)
def pocket(top, word, ink, accent, flashx=390, tint='url(#coat)'):
    return body(130, 192, 370, 176, 30, top) + box(144, 204, 342, 50, 20, 'url(#sheen)', 'opacity=".3"') + flash(flashx, 212, 86, 38) + window(290, 216, 62, 28) + lens(240, 292, 66, 'ring', 3, '', tint) + txt(474, 344, word, 25, ink, 'end') + dot(364, 232, 6, accent) + dial(430, 176, 52, 16, 'silver')
def cine(top, skin2, word, ink, reels='steel', two=True, accent='#F0A33A'):
    return (reel(238, 122, 62, reels) + reel(376, 114, 70, reels) if two else reel(310, 116, 74, reels)) + body(150, 178, 326, 190, 16, top) + leather(164, 226, 298, 128, 6, skin2) + lens(262, 288, 84, 'ring', 4) + window(386, 190, 60, 24) + txt(168, 212, word, 22, ink, 'start') + dot(420, 322, 11, accent) + body(286, 366, 60, 84, 12, 'black')
def slab(front, screen, word, ink, keys=True, cam=True):
    """Phone of the first touch years or with a keypad."""
    x, w = 222, 186
    grid = ''.join(box(x + 22 + c * 50, 300 + r * 29, 42, 20, 7, 'url(#pearl)', 'stroke="#000" stroke-opacity=".35"') for r in range(4) for c in range(3)) if keys else dot(x + w / 2, 414, 13, '#2A2C30')
    return body(x, 54, w, 388, 30 if keys else 38, front) + box(x + 18, 96, w - 36, 152 if keys else 286, 8, '#0a0b0d') + box(x + 24, 102, w - 48, 140 if keys else 274, 5, screen) + (body(x + w / 2 - 26, 258, 52, 30, 12, 'pearl') if keys else '') + grid + (lens(x + w / 2, 76, 11, 'ringS', 1) if cam else '') + txt(x + w / 2, 230 if keys else 360, word, 19, ink)
SKY = '<linearGradient id="%s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="%s"/><stop offset="1" stop-color="%s"/></linearGradient>'
def scr(i, a, b): return '<defs>' + SKY % (i, a, b) + '</defs>'
ART.update({
 'dag-45': view('#3A1C14', 'brass', '1845'),
 'tin-63': view('#26211D', 'steel', '1863', tripod=False) + ''.join(lens(x, y, 24, 'ringS', 2) for x, y in ((206, 160), (424, 160), (206, 344), (424, 344))),
 'album-85': view('#6B1F1C', 'wood', '1885'),
 'auto-10': view('#1D2E22', 'wood', '') + ''.join(dot(258 + i * 57, 96, 15, c) for i, c in enumerate(('#E2622E', '#58A03F', '#6C4BC0'))),
 'hand-20': body(168, 112, 290, 276, 10, 'black') + leather(182, 126, 262, 248, 4, '#57302A') + lens(313, 250, 84, 'ringS', 4) + '<g transform="rotate(38 440 150)">' + box(432, 52, 14, 190, 6, 'url(#wood)') + box(430, 214, 18, 26, 2, 'url(#brass)') + '<path d="M 430 240 Q 439 292 448 240 Z" fill="#E0567A"/></g>',
 'studio-35': body(170, 150, 260, 220, 8, 'black') + leather(182, 162, 236, 196, 4, '#201E1D') + lens(300, 260, 84, 'ringS', 4) + '<circle cx="452" cy="128" r="66" fill="url(#silver)" stroke="#000" stroke-opacity=".5" stroke-width="2"/><circle cx="452" cy="128" r="50" fill="#FFF7DF"/><circle cx="452" cy="128" r="20" fill="#FFFFFF"/>' + box(446, 194, 12, 190, 4, 'url(#steel)') + body(262, 372, 76, 70, 6, 'black'),
 'slide-42': rangefinder('silver', '#1F2023', 'CHROME 42', accent='#E2523A') + box(120, 222, 390, 5, 0, '#C2382E'),
 'box-48': body(190, 106, 250, 290, 8, 'black') + leather(202, 118, 226, 266, 4, '#23211F') + window(222, 134, 40, 28) + window(368, 134, 40, 28) + lens(315, 264, 62, 'ringS', 3) + txt(315, 362, 'BOX SIX', 24, '#D9CDB4') + '<path d="M 232 106 Q 315 58 398 106" fill="none" stroke="#3A332C" stroke-width="13"/>',
 'news-55': reflex('silver', '#6B1F1A', 'PRESS', '#2A2724', '#E8553A') + '<circle cx="146" cy="150" r="58" fill="url(#silver)" stroke="#000" stroke-opacity=".5" stroke-width="2"/><circle cx="146" cy="150" r="16" fill="#FFF9E2"/>' + box(138, 206, 16, 178, 4, 'url(#black)'),
 'print-63': rangefinder('silver', '#7A5A2E', 'COLOR 63', accent='#F0C06A'),
 'pack-65': '<path d="M 200 208 L 252 112 L 412 112 L 432 208 Z" fill="url(#silver)" stroke="#000" stroke-opacity=".5"/>' + body(130, 204, 370, 196, 10, 'silver') + leather(130, 250, 370, 104, 2, '#26241F') + lens(300, 296, 78, 'ringS', 4) + window(278, 128, 90, 34) + '<path d="M 500 300 L 556 284 L 556 392 L 500 376 Z" fill="#F4EFE4" stroke="#8d8578"/>' + txt(150, 236, 'PACK', 24, '#1C1A18', 'start'),
 'square-69': pocket('silver', '126', '#22303F', '#F2A35C') + ''.join(box(224 + i * 34, 150, 28, 40, 4, 'url(#flash)', 'stroke="#555"') for i in range(4)),
 'orwo-72': reflex('silver', '#1E3A4C', 'NC 72', '#24262A', '#7FC1C9'),
 'insta-74': '<path d="M 170 214 L 214 92 L 400 92 L 452 214 Z" fill="url(#wood)" stroke="#000" stroke-opacity=".5"/>' + body(134, 210, 362, 110, 10, 'brass') + leather(150, 222, 330, 84, 4, '#5B4027') + lens(262, 262, 46, 'ringS', 3) + window(368, 238, 80, 44) + '<path d="M 176 320 H 454 V 420 H 176 Z" fill="#F7F0DD" stroke="#A89B7C"/><path d="M 194 320 H 436 V 396 H 194 Z" fill="#8FB0A2"/><path d="M 194 396 L 268 344 L 330 382 L 376 352 L 436 396 Z" fill="#B98A3E"/>',
 'pink-76': pocket('silver', 'COLOR 76', '#6E2F3A', '#FF8F8A', tint='#FF7F9A40'),
 'kin-75': cine('steel', '#4A2424', 'KINO 75', '#14191C', 'steel', True, '#FF7F62'),
 'anam-79': cine('black', '#1A242E', 'SCOPE', '#DDE8F0', 'charcoal', True, '#6FB4FF') + '<rect x="110" y="276" width="300" height="5" fill="#6FB4FF" opacity=".75"/>',
 'silk-81': pocket('black', 'AF 81', '#F6E9D6', '#F0953C'),
 'gone-89': reflex('black', '#3B2450', 'EXP 89', '#E9E3EC', '#B78BFF', tint='#B78BFF44'),
 'cross-97': reflex('black', '#5A6B12', 'X-PRO', '#E8F0D8', '#D8F04A', tint='#D8F04A33'),
 'lab-03': pocket('pearl', 'LAB 400', '#1F5C3E', '#7BD69A'),
 'chrome-86': reflex('black', '#1C1C1E', 'F-86', '#F0E6E6', '#FF4D4D'),
 'reel-62': cine('olive', '#3A2F22', '8 MM', '#F1E4D0', 'silver', False),
 'beach-71': cine('cream', '#1D5F7A', 'HOLIDAY', '#23303A', 'steel', False, '#FF7A4D'),
 'family-59': cine('charcoal', '#26282A', 'FAMILY', '#E9EAEA', 'silver', True, '#D8DADB'),
 'cam-89': body(170, 150, 330, 176, 14, 'charcoal') + box(190, 168, 210, 96, 6, '#101113') + txt(295, 226, 'VIDEO', 40, '#E9EDF0') + body(120, 186, 76, 100, 10, 'black') + lens(138, 238, 58, 'ring', 4) + body(236, 100, 150, 40, 12, 'black') + body(420, 96, 96, 62, 14, 'charcoal') + body(250, 322, 170, 44, 16, 'black') + dot(462, 210, 10, '#E23B3B') + txt(462, 252, 'REC', 20, '#E9EDF0'),
 'phone-03': scr('s1', '#9FD0E8', '#3F7BA0') + slab('steel', 'url(#s1)', 'VGA', '#0E2433'),
 'phone-05': scr('s2', '#F6B0A0', '#7B2230') + slab('red', 'url(#s2)', '1.3', '#FFF0F2'),
 'smart-07': scr('s3', '#BFD6E6', '#4E6A80') + slab('black', 'url(#s3)', '2007', '#FFFFFF', False),
 'smart-09': scr('s4', '#C8E9C9', '#3E7A5C') + slab('pearl', 'url(#s4)', '2009', '#FFFFFF', False),
 'smart-10': scr('s5', '#FBE0A0', '#B8702A') + slab('silver', 'url(#s5)', '2010', '#FFFFFF', False),
 'smart-12': scr('s6', '#B9A8F2', '#273A78') + slab('charcoal', 'url(#s6)', '2012', '#FFFFFF', False),
})

# --- version 1.6
ART.update({
 'twin-55': body(206, 84, 218, 330, 12, 'black') + leather(216, 128, 198, 276, 4, '#2F2D2B') + body(200, 74, 230, 40, 8, 'silver') + txt(315, 101, 'TWIN 6×6', 20, '#2A2724') + lens(315, 180, 58, 'ringS', 3) + lens(315, 312, 70, 'ringS', 4, 'YAI ANASTIGMAT 80 mm') + dial(446, 210, 30, 44, 'silver') + dial(446, 300, 26, 34, 'silver') + dot(238, 246, 7, '#D9C08A') + dot(392, 246, 7, '#D9C08A'),
 'strip-65': body(140, 176, 330, 190, 20, 'cream') + leather(156, 262, 298, 90, 8, '#7A3A22') + lens(214, 256, 66, 'ringS', 4) + reel(392, 122, 50, 'brass') + ''.join(box(300 + i * 26, 190, 20, 50, 2, c, 'stroke="#2A1D10" stroke-width="3"') for i, c in enumerate(['#E8A54C', '#7FB5A0', '#D9694A', '#F0D27A', '#6E8FB8'])) + txt(446, 326, 'ДИАФИЛЬМ', 26, '#FBE9CB', 'end') + body(190, 366, 60, 30, 6, 'wood') + body(380, 366, 60, 30, 6, 'wood'),
 'push-78': reflex('black', '#1F1F21', '3200', '#F2F2F0', '#FF6B4A') + box(150, 356, 86, 20, 5, '#FF6B4A') + txt(193, 372, 'PUSH +3', 15, '#1A0A05'),
 'silver-98': cine('steel', '#2C3235', 'SILVER', '#14181A', 'silver', True, '#C9D2D6'),
 'red-84': pocket('red', 'НАИЗНАНКУ', '#FFE9DC', '#FF8A3C', tint='#FF4A1E50') + '<path d="M 146 344 h 96 m -14 -10 l 14 10 l -14 10" fill="none" stroke="#FFE9DC" stroke-width="5"/>',
 'violet-14': '<defs><linearGradient id="vio" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B493E6"/><stop offset=".35" stop-color="#7F5BC0"/><stop offset="1" stop-color="#432A74"/></linearGradient></defs>' + body(120, 190, 390, 200, 16, 'vio') + leather(136, 240, 358, 134, 6, '#2B2140') + '<path d="M 224 190 L 240 128 L 390 128 L 406 190 Z" fill="url(#vio)" stroke="#000" stroke-opacity=".5"/>' + window(274, 142, 82, 32) + lens(315, 300, 88, 'ring', 3, 'YAI VIOLET 38 mm', '#B45CFF45') + txt(152, 224, 'VIOLET', 23, '#F4ECFF', 'start'),
 'mini-99': '<defs><linearGradient id="mint" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#DDF4F8"/><stop offset=".4" stop-color="#A9D6E0"/><stop offset="1" stop-color="#6A9DAB"/></linearGradient></defs>' + body(180, 96, 270, 312, 62, 'mint') + box(196, 110, 238, 90, 44, 'url(#sheen)', 'opacity=".5"') + flash(340, 128, 74, 40) + window(222, 132, 50, 32) + lens(315, 292, 78, 'ringS', 3) + box(222, 384, 186, 10, 4, '#1c2b30') + txt(315, 204, 'mini', 30, '#17333B') + dot(410, 214, 9, '#FF7FA6'),
 'wed-91': body(180, 150, 306, 196, 24, 'cream') + box(262, 172, 200, 104, 12, '#2A241C', 'stroke="#000"') + ''.join(f'<circle cx="{x}" cy="224" r="28" fill="#17140f" stroke="#8a7c66" stroke-width="3"/><circle cx="{x}" cy="224" r="9" fill="#EFE6D4"/>' for x in (314, 410)) + body(104, 172, 96, 124, 14, 'black') + lens(150, 234, 56, 'ringS', 3, '', '#FFD9C045') + body(214, 92, 96, 54, 12, 'black') + box(224, 100, 76, 38, 6, '#FFF2CC') + '<path d="M 330 322 c -10 -14 -32 -4 -24 14 c 4 10 16 16 24 24 c 8 -8 20 -14 24 -24 c 8 -18 -14 -28 -24 -14 Z" fill="#F2A0C8" stroke="#000" stroke-opacity=".3"/>' + txt(470, 326, '1991', 24, '#3A3022', 'end'),
 'news-93': body(170, 160, 330, 176, 14, 'steel') + box(280, 180, 200, 92, 8, '#15181c', 'stroke="#000"') + txt(380, 238, 'НОВОСТИ', 32, '#4DA3FF') + body(92, 184, 100, 128, 12, 'black') + lens(138, 248, 62, 'ring', 4) + body(250, 108, 150, 46, 12, 'black') + '<path d="M 402 130 L 462 130 L 462 108" fill="none" stroke="#17191c" stroke-width="9"/>' + body(430, 70, 64, 44, 18, 'charcoal') + body(478, 196, 44, 110, 8, 'black') + dot(210, 186, 8, '#E23B3B') + body(300, 336, 60, 70, 12, 'black'),
 'action-06': body(168, 150, 290, 210, 44, 'yellow') + box(184, 164, 258, 66, 30, 'url(#sheen)', 'opacity=".45"') + lens(272, 262, 86, 'ring', 3) + box(382, 236, 58, 48, 8, '#101215', 'stroke="#000"') + txt(411, 268, '00', 28, '#FFD23C') + dot(410, 200, 14, '#E23B3B') + body(236, 360, 150, 28, 8, 'charcoal') + body(280, 386, 62, 40, 8, 'black') + txt(432, 336, 'GO', 34, '#2A1E04', 'end'),
})
def main():
    OUT.mkdir(parents=True, exist_ok=True)
    font = base64.b64encode((ROOT / 'assets/fonts/FiraSansExtraCondensed_600SemiBold.ttf').read_bytes()).decode()
    style = f'<style>@font-face{{font-family:Sofia;src:url(data:font/ttf;base64,{font})}}body{{margin:0;background:transparent}}</style>'
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chrome')
        page = b.new_page(viewport={'width': 1100, 'height': 1100})
        def shot(svg, w, h, vb):
            page.set_content(f'{style}<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="{vb}"><defs>{DEFS}</defs>{svg}</svg>')
            page.evaluate('document.fonts.ready')
            return Image.open(io.BytesIO(page.screenshot(clip={'x': 0, 'y': 0, 'width': w, 'height': h}, omit_background=True)))
        only = set(sys.argv[1:])
        for name, svg in ART.items():
            if only and name not in only: continue
            image = shot(svg, 800, 720, '80 36 480 432')
            image = image.crop(image.getbbox()); side = Image.new('RGBA', (560, 480)); image.thumbnail((540, 452), Image.LANCZOS)
            shadow = Image.new('L', (560, 480)); ImageDraw.Draw(shadow).ellipse((280 - image.width * .47, 450, 280 + image.width * .47, 472), fill=150)
            side.putalpha(shadow.filter(ImageFilter.GaussianBlur(7)))
            side.alpha_composite(image, ((560 - image.width) // 2, 462 - image.height)); side.save(OUT / f'{name}.webp', quality=88, method=6)
        if only: b.close(); return
        shot(ICON(True), 1024, 1024, '0 0 1024 1024').convert('RGB').save(ROOT / 'assets/brand/icon.png', optimize=True)
        shot(ICON(False), 1024, 1024, '0 0 1024 1024').save(ROOT / 'assets/brand/adaptive.png')
        b.close()
    # Leather grain: neutral grey, laid over the camera's own colour; tiles without a seam.
    n = 384; rng = np.random.default_rng(8)
    pts = np.stack(np.meshgrid(np.arange(32), np.arange(32)), -1).reshape(-1, 2) * 12 + rng.uniform(.5, 11.5, (1024, 2))
    yy, xx = np.mgrid[0:n, 0:n]; d1 = np.full((n, n), 1e9); d2 = d1.copy()
    for x, y in pts:
        dx = np.abs(xx - x); dy = np.abs(yy - y); d = np.hypot(np.minimum(dx, n - dx), np.minimum(dy, n - dy))
        d2 = np.where(d < d1, d1, np.minimum(d2, d)); d1 = np.minimum(d1, d)
    bump = np.clip((d2 - d1) / 4.5, 0, 1); gx = np.roll(bump, -1, 1) - np.roll(bump, 1, 1); gy = np.roll(bump, -1, 0) - np.roll(bump, 1, 0)
    light = -(gx + gy) * .9; crease = 1 - bump
    a = np.clip(np.abs(light) * 105 + crease * 80, 0, 170); v = np.where(light > crease * .6, 255, 0)
    Image.fromarray(np.stack([v, v, v, a], -1).astype('uint8')).save(ROOT / 'assets/brand/leather@3x.png', optimize=True)
    for name, side in (('leather', 128), ('leather@2x', 256)): Image.open(ROOT / 'assets/brand/leather@3x.png').resize((side, side), Image.LANCZOS).save(ROOT / f'assets/brand/{name}.png', optimize=True)
if __name__ == '__main__':
    main()
