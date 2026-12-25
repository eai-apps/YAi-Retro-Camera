#!/bin/bash
# Ставит YAi Retro Camera на подключённый iPhone или iPad. Нужны: Xcode, вход в него с Apple ID (бесплатно) и кабель.
# С часами: в конце команды добавить  -s -- часы
main() {
set -uo pipefail
link=${YAI_ZIP:-https://github.com/eai-apps/YAi-Retro-Camera/releases/download/iphone-beta/YAi-iPhone.zip}
home="$HOME/YAi-iPhone" scheme=iPhone id=com.eai.retrocamera
[ "${1:-}" = "часы" ] && scheme='iPhone+Watch'
stop() { echo; echo "✋ $1"; exit 1; }
echo "1 из 5. Проверяю Xcode"
app=$(ls -d /Applications/Xcode*.app 2>/dev/null | tail -1)
[ -n "$app" ] || stop "Xcode не найден. Открой App Store, найди Xcode и нажми «Загрузить»."
export DEVELOPER_DIR="$app/Contents/Developer"
xcodebuild -version 2>&1 | head -1
xcodebuild -checkFirstLaunchStatus 2>/dev/null || stop "Xcode ещё не запускали. Открой программу Xcode один раз, согласись с условиями, отметь iOS и дождись загрузки. Потом повтори команду."
echo "2 из 5. Ищу Apple ID в Xcode"
team=${YAI_TEAM:-$(defaults export com.apple.dt.Xcode - 2>/dev/null | python3 -c "
import plistlib,sys
d=plistlib.loads(sys.stdin.buffer.read())
found=[]
for key in ('IDEProvisioningTeamByIdentifier','IDEProvisioningTeams'):
    for teams in (d.get(key) or {}).values():
        for t in teams if isinstance(teams,list) else [teams]:
            if t.get('teamID'): found.append((not t.get('isFreeProvisioningTeam',False),t['teamID']))
print(sorted(found)[0][1] if found else '')" 2>/dev/null)}
[ -n "$team" ] || stop "В Xcode не выполнен вход. Xcode → вверху меню Xcode → Settings → Accounts (Apple Accounts) → плюс внизу слева → Apple Account → войди. Потом повтори команду."
echo "3 из 5. Скачиваю приложение"
rm -rf "$home/new" && mkdir -p "$home/new"
curl -fL --progress-bar -o "$home/app.zip" "$link" || stop "Не скачалось. Проверь интернет и повтори команду."
ditto -x -k "$home/app.zip" "$home/new" || stop "Файл скачался не целиком. Повтори команду."
echo "4 из 5. Ищу iPhone или iPad"
xcrun devicectl list devices --json-output "$home/devices.json" > /dev/null 2>&1
list=$(python3 - "$home/devices.json" <<'P'
import json,sys
for d in json.load(open(sys.argv[1]))['result']['devices']:
    h,c,p=d.get('hardwareProperties',{}),d.get('connectionProperties',{}),d.get('deviceProperties',{})
    if h.get('platform')=='iOS' and h.get('reality','physical')=='physical' and c.get('pairingState')=='paired' and c.get('tunnelState')!='unavailable':
        print(h['udid'],p.get('developerModeStatus','?'),p.get('name','iPhone').replace(' ','_'),sep='\t')
P
)
[ -n "$list" ] || stop "Не вижу iPhone. Подключи его кабелем, разблокируй и нажми на нём «Доверять». Потом повтори команду."
echo "$list" | cut -f3 | tr '_' ' '
echo "5 из 5. Подписываю и ставлю. Если Mac спросит пароль от «Связки ключей», введи пароль от Mac и нажми «Разрешать всегда»"
bad=0
while IFS=$'\t' read -r udid mode name; do
  [ "$mode" = disabled ] && { echo "✋ $name: включи на нём Настройки → Конфиденциальность и безопасность → Режим разработчика, он перезагрузится. Потом повтори команду."; bad=1; continue; }
  if xcodebuild -project "$home/new/YAi.xcodeproj" -scheme "$scheme" -configuration Release -destination "id=$udid" -derivedDataPath "$home/build" -allowProvisioningUpdates -allowProvisioningDeviceRegistration DEVELOPMENT_TEAM="$team" build < /dev/null > "$home/log.txt" 2>&1 \
    && xcrun devicectl device install app --device "$udid" "$home/build/Build/Products/Release-iphoneos/YAiRetroCamera.app" < /dev/null >> "$home/log.txt" 2>&1; then
    echo "✅ $name: установлено"
    xcrun devicectl device process launch --device "$udid" $id < /dev/null >> "$home/log.txt" 2>&1 || echo "   Не открывается? На нём: Настройки → Основные → VPN и управление устройством → твой Apple ID → Доверять."
  else
    bad=1; echo "❌ $name: не получилось. Последнее из журнала:"; grep -E "error:|Error|ERROR" "$home/log.txt" | sort -u | tail -8
  fi
done <<< "$list"
echo "Бесплатная подпись живёт 7 дней. Потом повтори эту же команду, снимки останутся."
exit $bad
}
main "$@"
