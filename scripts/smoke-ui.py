#!/usr/bin/env python3
"""Whole journey: permissions, photo, reprint, every camera, clips on two cameras, one film, front camera."""
import subprocess
import time
from smoke_lib import OUT, adb, grant_permission, nodes, shot, tap, wait_text

def ready(label, seconds=60):
    for _ in range(seconds):
        if any(n.get('enabled') == 'true' for n in nodes(label)):
            return
        time.sleep(1)
    raise AssertionError(f'Not ready: {label}')

def live_picture():
    """Middle of the viewfinder: average colour distance and brightness."""
    from PIL import Image
    image = Image.open(OUT / '06-noir.png').convert('RGB')
    w, h = image.size
    pixels = list(image.crop((w // 4, h * 2 // 10, w * 3 // 4, h * 6 // 10)).resize((60, 60)).getdata())
    return sum(max(p) - min(p) for p in pixels) / len(pixels), sum(map(sum, pixels)) / len(pixels) / 3

def pick(camera):
    tap('Полка камер')
    wait_text('Без эффектов')
    size = [int(x) for x in adb('shell', 'wm', 'size').decode().split()[-1].split('x')]
    for _ in range(18):
        if nodes(f'Камера {camera}'):
            tap(f'Камера {camera}')
            return
        if not nodes('Назад к камере'):
            # A slow emulator can take the swipe for a tap on some camera.
            tap('Полка камер')
            wait_text('Без эффектов')
        adb('shell', 'input', 'swipe', str(size[0] // 2), str(size[1] * 3 // 4), str(size[0] // 2), str(size[1] // 3), '600')
        time.sleep(1)
    raise AssertionError(f'No camera on the shelf: {camera}')

try:
    wait_text('Начать', timeout=90)
    shot('01-welcome')
    tap('Начать')
    grant_permission('camera')
    ready('Сделать фото')
    time.sleep(4)
    shot('02-camera')
    tap('Сделать фото')
    wait_text('Снято кадров 1', timeout=120)
    shot('03-developed')
    tap('Лаборатория')
    tap('Снимок, Супер 8')
    wait_text('Готовый снимок')
    time.sleep(2)
    shot('04-print')
    tap('Машина времени')
    wait_text('К снимку', timeout=900)
    shot('04-time-machine')
    tap('К снимку')
    wait_text('Готовый снимок')
    tap('Печать на Синема 16')
    wait_text('Синема 16', timeout=60)
    time.sleep(6)
    shot('05-reprint')
    tap('Назад к камере')
    time.sleep(1)
    tap('Назад к камере')
    for name, tag in (('Моментальная', 'instant'), ('Кассета', 'tape'), ('Репортаж 400', 'noir')):
        pick(name)
        ready('Сделать фото')
        time.sleep(3)
        shot(f'06-{tag}')
        if tag == 'noir':
            # A software GPU compiles the new film for several seconds.
            for _ in range(8):
                colour, light = live_picture()
                if colour < 14:
                    break
                time.sleep(3)
                shot(f'06-{tag}')
            print(f'live noir: colour {colour:.1f}, light {light:.1f}')
            assert colour < 14, 'the film must be visible in the live viewfinder, not only on prints'
    tap('Сделать фото')
    wait_text('Снято кадров 2', timeout=120)
    tap('Настроить')
    time.sleep(1)
    shot('07-drawer')
    tap('Закрыть панель')
    tap('Режим')
    shot('07-task')
    adb('shell', 'input', 'keyevent', '4')
    tap('Повернуть камеру')
    ready('Сделать фото')
    time.sleep(4)
    shot('08-front')
    tap('Повернуть камеру')
    ready('Сделать фото')
    pick('Супер 8')
    # A living photo: two seconds of film around the still.
    tap('Режим')
    shot('08-modes')
    tap('Режим Живое фото')
    grant_permission('microphone')
    ready('Сделать фото')
    time.sleep(3)
    tap('Сделать фото')
    wait_text('Снято кадров 3', timeout=240)
    shot('08-living')
    tap('Живое')
    tap('Режим Один кадр')
    tap('Видео')
    for number, camera in enumerate(('Супер 8', 'Кассета')):
        if number:
            pick(camera)
        ready('Начать запись')
        time.sleep(2)
        tap('Начать запись')
        ready('Пауза')
        time.sleep(3)
        if not number:
            shot('09-recording')
        tap('Пауза')
        wait_text(f'Монтаж · {number + 1}', timeout=60)
    tap('Монтаж')
    wait_text('Кусок 2, Кассета')
    tap('Кусок 2, Кассета')
    shot('10-cutting')
    began = time.time()
    tap('Собрать фильм')
    time.sleep(4)
    shot('11-printing')
    # Software rendering is far slower than any phone.
    wait_text('Фильм готов', timeout=900)
    first = time.time() - began
    time.sleep(3)
    shot('12-film')
    tap('Назад к камере')
    # Nothing changed, so the second film is only glued together.
    began = time.time()
    tap('Собрать фильм')
    wait_text('Фильм готов', timeout=120)
    print(f'film: first {first:.0f} s, again {time.time() - began:.0f} s')
    tap('Назад к камере')
    # The phone may be switched off between clips: the draft must wait.
    adb('shell', 'am', 'force-stop', 'com.eai.retrocamera')
    adb('shell', 'am', 'start', '-W', '-n', 'com.eai.retrocamera/.MainActivity')
    wait_text('Монтаж · 2', timeout=90)
    ready('Начать запись')
    tap('Фото')
    ready('Сделать фото')
    tap('Лаборатория')
    tap('Мини-фильм')
    tap('Снимок, Синема 16')
    tap('Снимок, Репортаж 400')
    tap('Мини-фильм')
    wait_text('Собрать мини-фильм')
    shot('14-minifilm')
    tap('Собрать мини-фильм')
    wait_text('Фильм готов', timeout=900)
    time.sleep(2)
    shot('15-minifilm-ready')
    tap('Назад к камере')
    tap('Назад к камере')
    tap('Назад к камере')
    tap('Видео')
    tap('Сюжет')
    shot('16-stories')
    tap('Сюжет Домашнее видео')
    wait_text('Проведи камерой', contains=True)
    ready('Начать запись')
    time.sleep(2)
    tap('Начать запись')
    # The app itself must stop after five seconds and show the next shot.
    wait_text('Кто-нибудь машет', timeout=90, contains=True)
    # A film was finished before, so this recording must begin a new one instead of joining the old clips.
    wait_text('Монтаж · 1', timeout=60)
    shot('16-story-second')
    tap('Монтаж')
    wait_text('Фильм: 1 клип', contains=True)
    tap('Клип 1,', begins=True)
    wait_text('Фильм: 2 клипа', contains=True)
    shot('16-choice')
    tap('Назад к камере')
    tap('Надписи')
    tap('Свой текст')
    shot('16-words')
    adb('shell', 'input', 'keyevent', '4')
    tap('Запись')
    shot('16-length')
    adb('shell', 'input', 'keyevent', '4')
    tap('Фильтр Обычная') if nodes('Фильтр Обычная') else tap('Фильтр включён')
    ready('Начать запись')
    time.sleep(3)
    shot('16-ordinary')
    tap('Сюжет')
    tap('Закончить', begins=True)
    ready('Начать запись')
    time.sleep(2)
    # A volume key is a shutter too; zoom and photos work while the tape is running.
    adb('shell', 'input', 'keyevent', '24')
    ready('Пауза')
    # The room camera of the Android 15 emulator cannot zoom, so the app hides the zoom bar there. Android 10 must have it.
    if nodes('Приблизить') or int(adb('shell', 'getprop', 'ro.build.version.sdk')) < 35: tap('Приблизить')
    else: print('No zoom on this emulator camera: zoom is checked on Android 10 only.', flush=True)
    tap('Фото во время записи')
    shot('16-while-filming')
    tap('Пауза')
    wait_text('Монтаж · 3', timeout=90)
    tap('Фото')
    wait_text('Снято кадров 4', timeout=240)
    tap('Настройки')
    wait_text('Версия', contains=True)
    shot('13-settings')
    tap('О приложении')
    wait_text('Что нового')
    shot('17-about')
    for folder in ('Movies', 'Pictures'):
        subprocess.run(['adb', 'pull', f'/sdcard/{folder}/YAi Retro Camera', str(OUT / folder)], check=True, timeout=120)
    assert len(list((OUT / 'Pictures').glob('*.jpg'))) == 4, 'two photos, a living one and one taken while filming must be in the phone gallery'
    assert len(list((OUT / 'Movies').glob('*.mp4'))) == 4, 'two films, a mini-film and the time machine must be in the phone gallery'
    print('Photo, reprint, cameras, front camera, two clips on two cameras and the joined film, restart and mini-film passed.')
finally:
    try:
        shot('last-state')
    except Exception as error:
        print(f'Diagnostics unavailable: {error}', flush=True)
