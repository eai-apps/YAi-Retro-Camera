# Модели для студии на yaicam.pages.dev

Файлы порезаны на части: Cloudflare Pages принимает до 25 МБ. Сборка сайта (`site/build.mjs`) скачивает их отсюда. Модели работают в браузере посетителя.

| Файл | Что делает | Откуда | Лицензия |
|---|---|---|---|
| enhance | увеличивает и чистит | Real-ESRGAN general x4v3, веса normal 60 % и wdn 40 %, собраны в ONNX | BSD-3-Clause, https://github.com/xinntao/Real-ESRGAN |
| cutout | отделяет предмет от фона | U²-Net p, https://github.com/danielgatis/rembg/releases | Apache-2.0, https://github.com/xuebinqin/U-2-Net |
| erase | закрашивает лишнее | MI-GAN, https://github.com/Sanster/models/releases | MIT, https://github.com/Picsart-AI-Research/MI-GAN |
| colour | раскрашивает чёрно-белое | DeOldify, https://github.com/instant-high/deoldify-onnx, сжата до int8 | MIT, https://github.com/jantic/DeOldify |
| depth | понимает глубину кадра | MiDaS v2.1 small, сжата до int8 | MIT, https://github.com/isl-org/MiDaS |
