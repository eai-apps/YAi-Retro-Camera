# YAi Retro Camera

Тридцать четыре камеры для фото и видео, монтаж с музыкой, мини-фильм из фотографий, живые фото. Обработка только на телефоне: без аккаунта, водяных знаков, платных сервисов и ограничения длины. Android 10+, код рассчитан и на iPhone.

- **Скачать бету:** [Releases](https://github.com/eai-apps/YAi-Retro-Camera/releases) → верхний релиз «Бета …» → `YAi-Retro-Camera-beta.apk`. Ставится поверх старой версии, удалять ничего не нужно.
- **Дальше обновления приходят по воздуху:** приложение само скачивает новую версию и показывает кнопку «Обновление готово. Перезапустить».

## Как устроено

| Что | Где |
|---|---|
| Камеры: одна запись = одна камера (цвет, корпус, дата, звук, частота кадров) | `src/cameras/catalog.ts` |
| Плёнка: один исходник эффекта для превью, фото, Android и iPhone | `effects/film.glsl`, `effects/parameters.json` → `npm run generate:shaders` |
| Печать фото, рамки, дата | `src/engine/develop.ts`, `src/engine/stampText.ts` |
| Живое превью | `src/engine/RetroCameraPreview.tsx` |
| Лаборатория (негативы и отпечатки) | `src/features/useLab.ts`, `src/ui/LabScreen.tsx` |
| Куски и сборка фильма | `src/recorder/*`, `src/features/filmExport.ts`, `src/ui/CutScreen.tsx` |
| Нативная часть | `modules/retro-export/android` (Kotlin, Media3), `modules/retro-export/ios` (Swift, Metal) |
| Рисунки камер, кожа, иконка, звуки | `scripts/make-art.py`, `scripts/make-sounds.py`, `scripts/make-music.py` |

## Как выпустить обновление

1. Работать в ветке `beta`. Поднять версию и написать, что изменилось, в `src/release.json`.
2. `npm run typecheck && npm test && npm run check:shaders`, затем push в `beta`.
3. Дальше всё делает GitHub Actions («Beta»):
   - менялись только экраны, камеры, цвет, тексты → обновление уходит **по воздуху** (ветка `ota`) и проверяется на установленном APK;
   - менялась нативная часть (`modules/`, зависимости, `app.json`, патчи) → нужно увеличить `runtimeVersion` в `app.json` и выполнить `node scripts/native-fingerprint.cjs`; тогда соберётся **новый APK**, его надо один раз скачать. Проверка не пропустит такую правку по воздуху по ошибке.

Посмотреть интерфейс без телефона: `npm run bench`, затем открыть `dist-web` любым локальным сервером. Камера и нативные функции там заменены заглушками из `tools/web`; в каталог `public/` нужно положить `canvaskit.wasm` и картинки `coffee.png`, `rocket.png`, `chelsea.png`.

Лицензии: [assets/LICENSES.md](assets/LICENSES.md). Полная инструкция и журнал: [HANDOFF.md](HANDOFF.md).
