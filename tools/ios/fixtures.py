"""Puts ready clips and photos into the app inside the simulator, which has no camera. usage: fixtures.py <retro_sessions of the film test> <app data container>"""
import json, pathlib, shutil, sys, time
source, target = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]) / 'Library/Application Support/retro_sessions'
for name in ('chunks', 'photos', 'prints'): (target / name).mkdir(parents=True, exist_ok=True)
now, uri = int(time.time() * 1000), 'file:///old/retro_sessions/'
photo = sorted((source / 'photos').glob('*.jpg'))[0]
chunks = []
for i, (name, ms, camera) in enumerate([('one', 2000, 'vhs-80'), ('two', 1500, 'film-8')]):
    shutil.copy(source / f'chunks/{name}.mp4', target / 'chunks')
    chunks.append(dict(id=f'c{i}', uri=f'{uri}chunks/{name}.mp4', cameraId=camera, strength=1, durationMs=ms, fileSizeBytes=(source / f'chunks/{name}.mp4').stat().st_size, hasAudio=True, width=720, height=1280, createdAt=now - (3 - i) * 60000, place='Берлин', event='С Новым годом', cine=.7, tapeMs=i * 2000))
(target / 'current.json').write_text(json.dumps(dict(sessionId='s1', createdAt=1, cameraProfileId='film-8', totalDurationMs=3500, picks=True, chunks=chunks)))
items = []
person = pathlib.Path(__file__).resolve().parents[2] / 'modules/retro-export/android/src/androidTest/assets/person.jpg'
for i, camera in enumerate(['golden-77', 'polaroid', 'noir-400', 'techni-55', 'tv-79', 'fish-85', 'cam-94', 'film-8']):
    # The first print shows a face: red eyes are looked for on it.
    for place in (f'photos/n{i}.jpg', f'prints/p{i}.jpg'): shutil.copy(photo if i else person, target / place)
    items.append(dict(id=f'p{i}', negativeUri=f'{uri}photos/n{i}.jpg', printUri=f'{uri}prints/p{i}.jpg', cameraId=camera, strength=1, exposure=0, aspect='3:4', paper='none', caption='', stamp=None, seed=5, createdAt=now - i * 3600000, saved=True))
(target / 'doc_lab.json').write_text(json.dumps(dict(version=1, items=items)))
(target / 'settings.json').write_text(json.dumps(dict(welcomed=True, cameraId='film-8', mode='photo', quality='720', place=dict(mode='text', text='Берлин'))))
print('fixtures in', target)
