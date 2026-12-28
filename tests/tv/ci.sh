#!/usr/bin/env bash
# Runs inside the Android TV emulator job of .github/workflows/sahra-tv.yml (and works on a computer with an
# Android TV emulator running): installs the phone test app and Sahra TV side by side, starts the pretend
# IPTV provider and the room server, then the remote tests. Screenshots are printed into the log as small
# JPEGs (between "=== SHOT" lines) so they can be read from the job log as well as from the artifact.
#   bash tests/tv/ci.sh <sahra-tv.apk> [phone.apk] [label]
set -u
TV_APK="$1"; PHONE_APK="${2:-}"; export TV_LABEL="${3:-tv1080}"
export TV_OUT="${TV_OUT:-$PWD/tests/tv/out}"
mkdir -p "$TV_OUT"
adb wait-for-device
# Wait until Android has finished starting (the TV launcher is up).
for i in $(seq 1 90); do [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = "1" ] && break; sleep 2; done
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
adb shell input keyevent KEYCODE_WAKEUP
# The TV launcher finishes starting a little after Android says it has booted: let it settle first.
sleep 25
adb shell input keyevent KEYCODE_HOME
echo "Screen: $(adb shell wm size) $(adb shell wm density)"
echo "TV device: leanback=$(adb shell pm has-feature android.software.leanback) touchscreen=$(adb shell pm has-feature android.hardware.touchscreen)"
if [ -n "$PHONE_APK" ]; then adb install -r -g "$PHONE_APK" && echo "Phone test app installed next to Sahra TV"; fi
adb install -r -g "$TV_APK" || { echo "::error::Sahra TV did not install"; exit 1; }
adb shell pm list packages | grep -i sahra
adb shell dumpsys webviewupdate 2>/dev/null | grep -i "current webview" || adb shell dumpsys package com.google.android.webview com.android.webview | grep -m2 versionName
# The pretend IPTV provider and the room server, on this computer (the emulator reaches it as 10.0.2.2).
MEDIA="${TV_MEDIA:-$RUNNER_TEMP/tvmedia}"
[ -f "$MEDIA/movie.mp4" ] || bash tests/tv/fixtures/make-media.sh "$MEDIA" > /dev/null
node tests/tv/fixtures/server.js 8099 "$MEDIA" > "$TV_OUT/fixtures.log" 2>&1 &
PORT=8787 CF_TURN_KEY_ID= CF_TURN_API_TOKEN= node server/server.js > "$TV_OUT/roomserver.log" 2>&1 &
sleep 2
adb logcat -c
adb logcat -v time > "$TV_OUT/logcat-$TV_LABEL.txt" 2>&1 &
trap 'kill $(jobs -p) 2>/dev/null' EXIT
# Every 10 s: what the TV is busy with and the computer's free memory (shows what led up to a hang).
( while sleep 10; do echo "== $(date +%T)"; free -m | sed -n 2p; timeout 8 adb shell top -b -n 1 -m 6 -o PID,RES,%CPU,ARGS 2>&1 | tail -7; done ) > "$TV_OUT/monitor-$TV_LABEL.txt" 2>&1 &
timeout 45m node tests/tv/run.js; code=$?
timeout 30 adb logcat -d -b crash > "$TV_OUT/crash-$TV_LABEL.txt" 2>&1
echo "--- pretend IPTV provider: last requests ---"; tail -40 "$TV_OUT/fixtures.log"
echo "--- app console messages (errors) ---"; grep -E "chromium.*(Uncaught|Error|error)" "$TV_OUT/logcat-$TV_LABEL.txt" | tail -30
echo "--- crashes ---"; cat "$TV_OUT/crash-$TV_LABEL.txt" | tail -40
echo "--- device log, last lines ---"; tail -60 "$TV_OUT/logcat-$TV_LABEL.txt" | cut -c1-220
echo "--- TV and computer load, last samples ---"; tail -45 "$TV_OUT/monitor-$TV_LABEL.txt" | cut -c1-200
# Screenshots into the log.
for f in "$TV_OUT"/shots/*.png; do
  [ -f "$f" ] || continue
  j="${f%.png}.jpg"
  ffmpeg -hide_banner -loglevel error -y -i "$f" -vf scale=960:-1 -q:v 7 "$j" && {
    echo "=== SHOT $(basename "$j") ==="; base64 -w 4000 "$j"; echo "=== END SHOT ==="; }
done
exit $code
