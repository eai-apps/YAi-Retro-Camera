#!/usr/bin/env python3
"""Whole journey: permissions, photo, reprint, every camera, clips on two cameras, one film, front camera."""
import subprocess
import time
from smoke_lib import OUT, adb, aside, begin, find, grant_permission, nodes, scroll, shot, tap, wait_text, window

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

GROUPS = {'Супер 8': 'Кино', 'Моментальная': 'Плёнка', 'Репортаж 400': 'Плёнка', 'Кассета': 'Кассета и цифра', 'Ч/Б классика': 'Фильтры'}

def pick(camera):
    tap('Полка камер')
    aside(f'Раздел {GROUPS[camera]}', ('Раздел Старые снимки', 'Раздел Кино', 'Раздел Плёнка', 'Раздел Кассета и цифра', 'Раздел Старые телефоны', 'Раздел Необычные'))
    find(f'Камера {camera}')

TOOLS = ('Вспышка', 'Свет', 'Режим', 'Живое', 'Запись', 'Музыка', 'Сюжет', 'Рамка', 'Киноэффект', 'Надписи', 'Две камеры', 'Таймер', 'HDR', 'Галерея')

def tool(label):
    aside(label, TOOLS)

def film_ready(seconds=900):
    wait_text('Фильм готов', timeout=seconds)
    time.sleep(3)

try:
    begin()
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
    wait_text('Снимок на весь экран')
    time.sleep(2)
    shot('04-full-screen')
    tap('Изменить')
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
    # A photo with a ready text for an AI app. This phone has none, so the app must say so and offer the site.
    for _ in range(4):
        if nodes('Другая эпоха в ChatGPT или Gemini'): break
        scroll()
    tap('Другая эпоха в ChatGPT или Gemini')
    tap('Промпт 1850-е, дагеротип')
    time.sleep(2)
    shot('05-ai')
    tap('В ChatGPT')
    wait_text('Приложения ChatGPT нет на телефоне', timeout=120)
    shot('05-ai-missing')
    tap('Закрыть')
    tap('Назад к камере', last=True)
    wait_text('Готовый снимок')
    tap('Назад к камере')
    wait_text('Снимок на весь экран')
    tap('Закрыть снимок')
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
    # An old frame chosen by hand stays with every camera until it is given back.
    tool('Рамка')
    time.sleep(1)
    shot('06-frames')
    tap('Рамка Фигурный край')
    adb('shell', 'input', 'keyevent', '4')
    tap('Сделать фото')
    wait_text('Снято кадров 2', timeout=120)
    time.sleep(2)
    shot('06-deckle')
    tool('Рамка')
    tap('Рамка Как у камеры')
    adb('shell', 'input', 'keyevent', '4')
    tap('Настроить')
    time.sleep(1)
    shot('07-drawer')
    # The sun walks through the lens in the live picture.
    for _ in range(4):
        if nodes('Солнце в объективе'): break
        scroll()
    tap('Солнце в объективе')
    tap('Закрыть панель')
    ready('Сделать фото')
    time.sleep(20)
    shot('07-sun')
    tap('Настроить')
    for _ in range(4):
        if nodes('Солнце в объективе'): break
        scroll()
    tap('Солнце в объективе')
    tap('Закрыть панель')
    tool('Режим')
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
    tool('Режим')
    shot('08-modes')
    tap('Режим Живое фото')
    grant_permission('microphone')
    ready('Сделать фото')
    time.sleep(3)
    tap('Сделать фото')
    wait_text('Снято кадров 3', timeout=240)
    shot('08-living')
    tool('Живое')
    tap('Режим Один кадр')
    # The view and the person in one picture: at once or one after another, as the phone allows.
    tool('Две камеры')
    tap('Две камеры', last=True)
    time.sleep(1)
    shot('08-duo')
    adb('shell', 'input', 'keyevent', '4')
    time.sleep(12)
    ready('Сделать фото', 90)
    shot('08-duo-finder')
    # The two pictures change places right in the finder.
    tap('Поменять картинки местами')
    ready('Сделать фото', 90)
    shot('08-duo-swapped')
    tap('Сделать фото')
    wait_text('Снято кадров 4', timeout=300)
    ready('Сделать фото', 90)
    shot('08-duo-taken')
    tool('Две камеры')
    tap('Выключено')
    adb('shell', 'input', 'keyevent', '4')
    ready('Сделать фото', 90)
    tap('Видео')
    # One video: pause, turn the camera, go on, done.
    pick('Ч/Б классика')
    ready('Начать запись')
    tool('Киноэффект')
    tap('Включён')
    shot('09-cinema')
    adb('shell', 'input', 'keyevent', '4')
    ready('Начать запись')
    time.sleep(2)
    tap('Начать запись')
    ready('Пауза')
    time.sleep(3)
    tap('Пауза')
    ready('Продолжить запись', 90)
    # Another camera for the rest of the same video.
    tap('Фильтр Ч/Б контраст')
    ready('Продолжить запись', 90)
    time.sleep(1)
    shot('09-paused')
    tap('Повернуть камеру')
    ready('Продолжить запись', 90)
    time.sleep(2)
    tap('Продолжить запись')
    ready('Пауза')
    time.sleep(3)
    shot('09-continued')
    tap('Пауза')
    ready('Продолжить запись', 90)
    tap('Готово')
    film_ready()
    shot('09-one-video')
    tap('Назад к камере')
    if not nodes('Начать запись'): tap('Назад к камере')
    tap('Повернуть камеру')
    tool('Киноэффект')
    tap('Выключен')
    adb('shell', 'input', 'keyevent', '4')
    # The other way of filming: every pause is a separate clip.
    tool('Запись')
    find('Отдельные клипы')
    adb('shell', 'input', 'keyevent', '4')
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
    # The prints are leafed through with a finger on the full screen.
    tap('Снимок, Супер 8')
    wait_text('1 из 4', contains=True)
    width, height = (int(x) for x in adb('shell', 'wm', 'size').decode().split()[-1].split('x'))
    # One swipe turns exactly one print, and the title must follow. A swallowed swipe may be repeated, a skipped number is an error of the app.
    for pace in (600, 900, 1200):
        adb('shell', 'input', 'swipe', str(width * 8 // 10), str(height // 2), str(width * 2 // 10), str(height // 2), str(pace))
        time.sleep(6)
        title = next((n.get('text') for n in window().iter('node') if (n.get('text') or '').endswith(' из 4')), '')
        if title != '1 из 4': break
        print(f'print not turned at {pace} ms', flush=True)
    if title != '2 из 4': raise AssertionError(f'One swipe led from 1 из 4 to {title}')
    shot('14-next-print')
    # The editor opens the negative, corrects the light by itself, turns the frame and prints the picture again.
    tap('Редактор')
    wait_text('Снимок в редакторе', timeout=120)
    time.sleep(8)
    tap('Авто')
    time.sleep(6)
    shot('14-editor-light')
    tap('Кадр', last=True)
    tap('1:1', last=True)
    time.sleep(6)
    shot('14-editor-crop')
    aside('Текст', ('Свет', 'Цвет', 'Кадр', 'Стереть', 'Точечно', 'Кривая', 'Оттенки', 'Размытие'))
    tap('Новая надпись')
    time.sleep(6)
    shot('14-editor-words')
    aside('Глаза', ('Свет', 'Цвет', 'Кадр', 'Стереть', 'Точечно', 'Кривая', 'Оттенки', 'Размытие', 'Текст'))
    tap('Снимок в редакторе')
    time.sleep(6)
    wait_text('Убрать красные глаза')
    shot('14-editor-eyes')
    tap('Сохранить правки')
    for _ in range(240):
        if not nodes('Сохранить правки'): break
        time.sleep(1)
    else: raise AssertionError('The edited picture was not printed')
    wait_text('2 из 4', contains=True)
    time.sleep(3)
    shot('14-edited')
    tap('Закрыть снимок')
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
    tool('Сюжет')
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
    # The city: the emulator is put in Berlin; a name or at least the coordinates must reach the picture.
    adb('emu', 'geo', 'fix', '13.405', '52.52')
    tool('Надписи')
    tap('Дата и город')
    grant_permission('location')
    for _ in range(40):
        adb('emu', 'geo', 'fix', '13.405', '52.52')
        if any('Место найдено' in (n.get('text') or '') for n in window().iter('node')): break
        time.sleep(2)
    else: raise AssertionError('No city and no coordinates after the location was allowed')
    print('place:', [n.get('text') for n in window().iter('node') if 'Место найдено' in (n.get('text') or '')], flush=True)
    shot('16-city')
    find('Свой текст')
    shot('16-words')
    adb('shell', 'input', 'keyevent', '4')
    tool('Запись')
    shot('16-length')
    adb('shell', 'input', 'keyevent', '4')
    tap('Фильтр Обычная') if nodes('Фильтр Обычная') else tap('Фильтр включён')
    ready('Начать запись')
    time.sleep(3)
    shot('16-ordinary')
    tool('Сюжет')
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
    wait_text('Снято кадров 5', timeout=240)
    tap('Настройки')
    wait_text('Версия', contains=True)
    shot('13-settings')
    tap('О приложении')
    wait_text('Что нового')
    shot('17-about')
    for folder in ('Movies', 'Pictures'):
        subprocess.run(['adb', 'pull', f'/sdcard/{folder}/YAi Retro Camera', str(OUT / folder)], check=True, timeout=120)
    assert len(list((OUT / 'Pictures').glob('*.jpg'))) == 6, 'two photos, a living one, one from two cameras, one taken while filming and the clean one laid out for ChatGPT must be in the phone gallery'
    assert len(list((OUT / 'Movies').glob('*.mp4'))) == 5, 'one video with a pause, two films, a mini-film and the time machine must be in the phone gallery'
    print('Photo, reprint, cameras, front camera, two clips on two cameras and the joined film, restart and mini-film passed.')
finally:
    try:
        shot('last-state')
    except Exception as error:
        print(f'Diagnostics unavailable: {error}', flush=True)
