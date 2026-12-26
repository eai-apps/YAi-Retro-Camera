# Источники и лицензии

## Версия 1.0 (действует сейчас)

Собственная работа проекта: эффект `effects/film.glsl`, 28 рисунков камер, фактура кожи, иконка (`scripts/make-art.py`), звуки (`scripts/make-sounds.py`), шесть мелодий (`scripts/make-music.py`, синтез с нуля). Чужих фото, LUT, текстур и записей нет. Названия и рисунки камер придуманы и не повторяют конкретные модели и марки.

| Компонент | Лицензия | Источник |
|---|---|---|
| Шрифты Fira Sans Condensed, Fira Sans Extra Condensed | SIL OFL 1.1 | https://github.com/mozilla/Fira |
| Шрифт Onest | SIL OFL 1.1 | https://github.com/googlefonts/onest |
| Шрифт Caveat | SIL OFL 1.1 | https://github.com/googlefonts/caveat |
| Шрифт Pixelify Sans, дополнен буквами О, П, І, исправлены К, Ї, ґ | SIL OFL 1.1 | https://github.com/eifetx/Pixelify-Sans |
| Шрифт DSEG7 | SIL OFL 1.1 | https://github.com/keshikan/DSEG |
| expo-updates 0.27.5, expo-av 15.0.2, expo-haptics 14.0.1, expo-font 13.0.4, expo-linear-gradient 14.0.2, expo-sensors 14.0.2, expo-splash-screen 0.29.24, expo-document-picker 13.0.3, expo-keep-awake 14.0.3, @expo/vector-icons 14.0.4 (Ionicons) | MIT | https://github.com/expo/expo |
| react-native-gesture-handler 2.20.2, react-native-safe-area-context 4.12.0 | MIT | https://github.com/software-mansion, https://github.com/th3rdwave |

| Модель `person.tflite`: MediaPipe Selfie Segmentation, npm @mediapipe/selfie_segmentation 0.1.1675465747; одна нестандартная операция заменена стандартными (`scripts/make-person-model.py`) | Apache-2.0 | https://github.com/google-ai-edge/mediapipe |
| TensorFlow Lite 2.14.0 | Apache-2.0 | https://github.com/tensorflow/tensorflow |
| Портрет для автотеста `person.jpg` (Айлин Коллинз, NASA; в приложение не входит) | общественное достояние | https://github.com/scikit-image/scikit-image |

`scripts/patch-native-libraries.cjs` меняет expo-updates (MIT): манифест без заголовка протокола читается как протокол 0, чтобы обновления лежали на GitHub без сервера. Проверка SHA-256 каждого файла и откат после неудачного запуска сохранены. Там же правка VisionCamera (MIT): кадр поворачивает наш шейдер.

Ниже — история версии 0.2.0. Упомянутые в ней `warm-film.glsl`, `generate-icon.cjs` и `PhotoEngine` удалены.

## История: 0.2.0

В поставляемых исходниках нет внешних фото, LUT, текстур, музыки или звуков. Каталоги luts/textures/sounds зарезервированы для последующих этапов. Зерно вычисляется процедурно. `effects/warm-film.glsl` и генератор диалектов — код проекта, внешних шейдеров не копировали. Исходную hash-формулу Antigravity заменили простой собственной формулой на основе модульной арифметики.

Прямые runtime-компоненты (полные тексты лицензий находятся в соответствующих npm-пакетах/репозиториях):

| Компонент | Версия | Лицензия | Официальный источник |
|---|---|---|---|
| Expo | 52.0.49 | MIT | https://github.com/expo/expo |
| expo-modules-core | 2.2.3 | MIT | https://github.com/expo/expo/tree/sdk-52/packages/expo-modules-core |
| expo-asset | 11.0.5 | MIT | https://github.com/expo/expo/tree/sdk-52/packages/expo-asset |
| React | 18.3.1 | MIT | https://github.com/facebook/react |
| React Native | 0.76.9 | MIT | https://github.com/facebook/react-native |
| VisionCamera | 4.7.3 | MIT | https://github.com/mrousavy/react-native-vision-camera |
| React Native Skia | 1.5.0 | MIT | https://github.com/Shopify/react-native-skia |
| Worklets Core | 1.6.3 | MIT | https://github.com/margelo/react-native-worklets-core |
| Reanimated | 3.16.7 | MIT | https://github.com/software-mansion/react-native-reanimated |
| AndroidX Media3 Transformer / Effect / Common / ExoPlayer | 1.5.0 | Apache-2.0 | https://github.com/androidx/media/tree/1.5.0 |
| Skia / CanvasKit (прямая проверка шейдера использует транзитивный CanvasKit из Skia) | по package-lock.json | BSD-3-Clause / лицензии третьих компонентов Skia | https://github.com/google/skia |

Android/Expo-шаблон: официальный `expo-template-bare-minimum` SDK 52, MIT. JDK/SDK/NDK — инструменты сборки, не сторонний видеосервис. Полный npm-граф зафиксирован в package-lock.json. Dev-инструменты Jest, ts-jest, TypeScript, Babel — по лицензиям их пакетов; их код не добавляется в runtime приложения как продуктовая функция.

FFmpeg/FFmpegKit, GPL-код, платные SDK и закрытый код Blackmagic Camera не добавлялись. Это реестр используемых компонентов, а не утверждение о проведённой юридической экспертизе всех транзитивных пакетов. При добавлении ресурса обязательно записывать отдельные источник, лицензию и условия атрибуции.

Версия 0.2.0: собственные пятиузловые тональные кривые/LUT, процедурные пыль/царапины/засветки/рамки и иконка scripts/generate-icon.cjs; внешних изображений/звуков нет. expo-image-picker 16.0.6 — MIT (https://github.com/expo/expo/tree/sdk-52/packages/expo-image-picker); @react-native-community/slider 4.5.5 — MIT (https://github.com/callstack/react-native-slider); AndroidX ExifInterface 1.3.7 — Apache-2.0. ffmpeg используется только инструментом CI для синтетических тестовых файлов; в APK/исходники библиотеки ffmpeg не включены.

Локальная поправка VisionCamera 4.7.3 (MIT): scripts/patch-vision-camera.cjs добавляет событие обновления списка камер после асинхронного CameraX init; исходный файл CameraDevicesManager.kt поставляется npm-пакетом, авторские уведомления сохраняются. Версия и точка применения проверяются postinstall, новая версия требует отдельного пересмотра.
Дополнение поправки: в режиме photo=false/video=false не создаётся лишний VideoCapture только ради ImageAnalysis; при photo=true/video=false остаются фото + обработка превью, при video=true видеозапись сохраняется. Это предотвращает лишнюю нагрузку/ошибку комбинации camera surfaces.
Ещё одна часть совместимой поправки VisionCamera: метод getCurrentDevices возвращает актуальный список на её serial camera executor; собственный useCameraHardware читает снимок и подписывается на события, чтобы не зависеть от порядка старта native/JS.
Превью ImageAnalysis ограничено бюджетом экрана (не выше 1920×1080, минимум VGA) через ResolutionFilter. Это сохраняет выбранное качество VideoCapture и позволяет сочетать запись с анализом на устройствах, не поддерживающих два максимальных потока.
Выбор качества VideoCapture ограничен выбранным QualitySelector без скрытого перехода на другое качество. Камера без описанных видеорежимов оставляет доступной фотосъёмку с автоматическим форматом.
Штатный Preview в режиме совместимости также ограничен размером экрана; разрешение записываемого VideoCapture остаётся выбранным. Совместимый режим отмечен в интерфейсе и сохраняет оригинальный поток для последующего наложения эффекта Media3.

Версия 1.4.0: `modules/retro-export/android/src/main/assets/scene.tflite` — MobileNet v1 (классы ImageNet), Apache-2.0, из https://github.com/googlecodelabs/tensorflow-for-poets-2. Фото-образцы в `assets/samples` из набора scikit-image/SciPy: `cat.jpg` (chelsea) и `cup.jpg` (coffee) — CC0, `raccoon.jpg` (scipy face) — общественное достояние. Картинки `assets/looks` нарисованы движком приложения на этих фото. Мелодии и звуки места в `assets/music` синтезированы скриптом `scripts/make-music.py`, чужих записей в них нет. Названия смартфонов заменены на год выпуска: чужие товарные знаки в приложении не используются.

Студия на сайте: ONNX Runtime Web (MIT), Mediabunny (MPL-2.0, без изменений), модели Real-ESRGAN (BSD-3-Clause), U²-Net (Apache-2.0), MI-GAN (MIT), DeOldify (MIT), MiDaS (MIT). Подробности: README ветки `models`.

## Версия 1.5

- `assets/samples/canal.jpg`, `dawn.jpg`, `night.jpg` и примеры в `assets/looks`, `assets/frames`: вырезаны из тех же панорам Poly Haven (CC0), что лежат в `site/assets`.
- Иконки камер, рамки, бумага, латунь и все эффекты старых процессов нарисованы и написаны для этого приложения.
