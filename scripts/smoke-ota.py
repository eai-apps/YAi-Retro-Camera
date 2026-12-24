#!/usr/bin/env python3
"""The released APK must find, download and start the published update by itself."""
import os
import time
from smoke_lib import adb, grant_permission, nodes, shot, tap, wait_text

expected = os.environ['EXPECTED_VERSION']
wait_text('Начать', timeout=90)
tap('Начать')
grant_permission('camera')
wait_text('Сделать фото', timeout=60)
# raw.githubusercontent.com may serve the previous manifest for up to five minutes.
for attempt in range(14):
    if nodes('Обновить приложение'):
        break
    adb('shell', 'input', 'keyevent', '3')
    time.sleep(25)
    adb('shell', 'am', 'start', '-n', 'com.eai.retrocamera/.MainActivity')
    time.sleep(8)
    if nodes(f'Версия {expected}'):
        break
shot('1-update-offered')
if nodes('Обновить приложение'):
    tap('Обновить приложение')
    time.sleep(12)
wait_text('Сделать фото', timeout=60)
tap('Настройки')
wait_text(f'Версия {expected}', timeout=30)
shot('2-updated')
print(f'Installed APK updated itself to {expected}.')
