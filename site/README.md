# Сайт yaicam.pages.dev

- Собирается сам: Cloudflare Pages (аккаунт Yai.media.player@gmail.com, проект `yaicam`) берёт ветку `beta`, папку `site`, команду `npm ci && node build.mjs`, результат `site/dist`. Каждый push в `beta`, где менялась `site/`, `src/` или `effects/`, обновляет сайт. Коммит с `[skip ci]` сайт не трогает.
- Камеры, движок плёнки, сюжеты, слова приложения и «Что нового» берутся из самого приложения: `src/cameras/catalog.ts`, `effects/film.glsl`, `src/features/extras.ts`, `src/i18n/words.json`, `src/release.json`. Номер версии и размер APK страница читает из `ota/apk.json`.
- Тексты сайта на четырёх языках: `src/text.mjs`. `[[Слово]]` там значит кнопку приложения, перевод берётся из словаря приложения. Нет перевода, сборка остановится.
- При новом выпуске перенеси прежнюю версию из `src/release.json` в `history` в `src/text.mjs`.
- Снимки экранов: `assets/screens/<язык>-<экран>.webp`, сняты со стенда `npm run bench`.
- iPhone и RuStore: когда появятся ссылки, замени блок `.soon` в `build.mjs`.
- Посмотреть у себя: `cd site && npm ci && node build.mjs && python3 -m http.server -d dist`.
- Панорамы: Poly Haven (san_giuseppe_bridge, venice_sunrise, vignaioli_night), CC0. Шрифты: Dela Gothic One, Onest, SIL OFL.

## Студия `/studio/` и «Машина времени»

- `src/studio/picture.js` проявляет один снимок: кадрирование, движок плёнки приложения, надписи, рамка. Одна и та же дорога для экрана, файла и каждого кадра видео.
- `src/studio/video.js` собирает видео в браузере через Mediabunny (MPL-2.0). Где браузер не умеет MP4, получается WebM.
- `src/studio/worker.js` запускает нейросети через ONNX Runtime Web (MIT). Модели лежат в ветке `models` этого репозитория, источники и лицензии в её README. Сборка скачивает их сама, `MODELS_DIR=<папка>` берёт готовые файлы.
- Файлы человека никуда не отправляются. Страницам студии нужны заголовки COOP и COEP из `_headers`, без них нейросети работают в один поток.
- Тексты студии: `src/text-studio.mjs`. Ручка «Своего фильтра» это параметр движка из `effects/parameters.json`.
- Образец по возможностям: Мастерская Promptaj владельца. Код оттуда не брался.

## Первая страница `/` и про-камера `/pro/`

- `src/pages-pro.mjs` собирает обе страницы, вид в `src/pro.css`, тексты на 4 языках в `src/text-pro.mjs`. Ретро-страница теперь живёт в `/retro/`.
- `src/optics.js` это объектив и краски про-камеры в WebGL. Шейдеры, рисунки камер, позы, рамки и сцены лежат в `src/pro-data.json`; обновить: `node take-pro.mjs <папка YAi-PRO-Camera>`. Руками этот файл не править.
- `assets/pro/desk.webp` и `desk-map.webp` (глубина) нарисованы нами в Blender. `assets/pro/share.jpg` это снимок первой страницы для ссылок в мессенджерах.
- Шрифт про-страниц: Geologica, SIL OFL.
