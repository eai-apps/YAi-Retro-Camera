#!/usr/bin/env python3
"""Drives the installed APK through its real interface."""
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

OUT = Path('smoke-output')

def adb(*args):
    return subprocess.check_output(['adb', *args], timeout=40)

def window():
    for _ in range(5):
        try:
            result=adb('shell','am','instrument','-w','-e','class',
                       'expo.modules.retroexport.FastDumpTest',
                       'expo.modules.retroexport.test/androidx.test.runner.AndroidJUnitRunner').decode('utf-8')
            match=re.search(r'INSTRUMENTATION_STATUS: xml=(.*?)(?:\r?\nINSTRUMENTATION_|\Z)',result,re.S)
            if not match:
                raise ValueError('No UI snapshot returned by Android test helper')
            screen = ET.fromstring(match.group(1).strip())
            # The emulator's own launcher sometimes hangs and puts its window over the app. Only that window is closed:
            # the same message about our app stays and fails the test.
            if any('Pixel Launcher' in (n.get('text') or '') for n in screen.iter('node')):
                button = next((n for n in screen.iter('node') if n.get('text') == 'Wait'), None)
                if button is not None:
                    x1, y1, x2, y2 = map(int, re.findall(r'-?\d+', button.get('bounds', '')))
                    adb('shell', 'input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2))
                    time.sleep(1)
                    continue
            return screen
        except (ET.ParseError, subprocess.SubprocessError, ValueError):
            time.sleep(1)
    raise AssertionError('Cannot inspect Android UI')

def nodes(label):
    return [n for n in window().iter('node') if matches(n, label)]

def matches(node, label):
    # Android's native AlertDialog applies all-caps to button labels.
    return label.casefold() in ((node.get('text') or '').casefold(), (node.get('content-desc') or '').casefold())

def wait_text(label, timeout=40, contains=False):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        root = window()
        if any(label.casefold() in n.get('text', '').casefold() if contains else matches(n, label) for n in root.iter('node')):
            return
        time.sleep(1)
    raise AssertionError(f'Missing UI: {label}')

def tap(label, last=False, begins=False):
    for _ in range(8):
        found = [n for n in (window().iter('node') if begins else nodes(label)) if n.get('enabled') == 'true' and (not begins or (n.get('content-desc') or '').startswith(label))]
        for n in reversed(found) if last else found:
            coords = list(map(int, re.findall(r'-?\d+', n.get('bounds', ''))))
            if len(coords) == 4 and coords[2] > coords[0] and coords[3] > coords[1]:
                adb('shell', 'input', 'tap', str((coords[0]+coords[2])//2), str((coords[1]+coords[3])//2))
                time.sleep(1)
                return
        time.sleep(1.5)
    raise AssertionError(f'No enabled control: {label}')

def begin():
    """First start: the emulator speaks English, the robot reads Russian."""
    wait_text('Русский', timeout=90)
    tap('Русский')
    wait_text('Начать')

def scroll():
    size = [int(x) for x in adb('shell', 'wm', 'size').decode().split()[-1].split('x')]
    adb('shell', 'input', 'swipe', str(size[0] // 2), str(size[1] * 3 // 4), str(size[0] // 2), str(size[1] // 2), '600')
    time.sleep(1)

def find(label):
    """Scrolls the open panel down to the control and taps it."""
    for _ in range(9):
        if nodes(label):
            tap(label)
            return
        scroll()
    raise AssertionError(f'Not found after scrolling: {label}')

def on_screen(screen, name, width):
    """Middle of the control if a finger could really press it: a row also reports controls that lie behind its edge."""
    for n in screen.iter('node'):
        coords = list(map(int, re.findall(r'-?\d+', n.get('bounds', ''))))
        if not matches(n, name) or n.get('enabled') != 'true' or len(coords) != 4:
            continue
        x0, y0, x1, y1 = coords
        if x1 - x0 >= width // 18 and y1 > y0 and x0 >= 0 and x1 <= width:
            return (x0 + x1) // 2, (y0 + y1) // 2
    return None

def aside(label, row):
    """Moves a row sideways, first forward, then back, until the control is on the screen and taps it; [row] names controls of that row."""
    width = int(adb('shell', 'wm', 'size').decode().split()[-1].split('x')[0])
    lost = 0
    for step in range(16):
        screen = window()
        place = on_screen(screen, label, width)
        if place:
            adb('shell', 'input', 'tap', str(place[0]), str(place[1]))
            time.sleep(1)
            return
        anchor = next((p for p in (on_screen(screen, name, width) for name in row) if p), None)
        if not anchor:
            # On a stuttering emulator a swipe may arrive as a press and open the page of the tool under it; Back closes that page.
            lost += 1
            if lost == 2:
                adb('shell', 'input', 'keyevent', 'BACK')
                lost = 0
            time.sleep(1.5)
            continue
        lost = 0
        ends = (width * 7 // 10, width // 4) if step < 6 else (width // 4, width * 7 // 10)
        adb('shell', 'input', 'swipe', str(ends[0]), str(anchor[1]), str(ends[1]), str(anchor[1]), '800')
        time.sleep(1)
    raise AssertionError(f'Not found in the row: {label}')

def shot(name):
    print(f'APK UI checkpoint: {name}', flush=True)
    (OUT / f'{name}.png').write_bytes(adb('exec-out', 'screencap', '-p'))
    ET.ElementTree(window()).write(OUT / f'{name}.xml', encoding='utf-8')

def permission_buttons():
    return [n for n in window().iter('node') if n.get('enabled') == 'true' and n.get('resource-id', '').split('/')[-1]
            in ('permission_allow_foreground_only_button', 'permission_allow_button')]

def grant_permission(label):
    """The dialog slides in, so an early tap can miss it: repeat until it is gone."""
    seen = False
    for _ in range(24):
        buttons = permission_buttons()
        if buttons:
            seen = True
            time.sleep(1.2)
            buttons = permission_buttons()
        if not buttons:
            if seen:
                return
            time.sleep(.5)
            continue
        c = list(map(int, re.findall(r'-?\d+', buttons[0].get('bounds', ''))))
        assert len(c) == 4, f'{label} permission control has no bounds'
        adb('shell', 'input', 'tap', str((c[0] + c[2]) // 2), str((c[1] + c[3]) // 2))
        time.sleep(1.5)
    raise AssertionError(f'Android permission dialog not granted: {label}')
