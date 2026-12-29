#!/usr/bin/env bash
# The signed TV app on an emulator (its page cannot be looked into, as in any released app): it opens, stays open, takes
# the remote for a minute without a crash, and is listed on the TV's home screen.
set -u
APK="$1"; PKG=app.sahra.watchtogether.tv; mkdir -p shots
adb wait-for-device; sleep 25
adb install -g "$APK" | tail -1
adb shell cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LEANBACK_LAUNCHER | grep -q "$PKG" || { echo "::error::Not on the TV's home screen"; exit 1; }
adb logcat -c; adb logcat -b crash -c
adb shell am start -W -n $PKG/app.sahra.watchtogether.MainActivity | grep -E "Status|TotalTime"
sleep 15; adb exec-out screencap -p > shots/1-open.png
pid="$(adb shell pidof $PKG | tr -d '\r')"; [ -n "$pid" ] || { echo "::error::It closed as it opened"; adb logcat -d -b crash | tail -30; exit 1; }
# From the sign-in screen: Continue without an account. (Back here would leave the app, and the keys would try the TV's own screen.)
adb shell input keyevent 20; sleep 1; adb shell input keyevent 23; sleep 4
for k in 20 20 22 20 23 22 22 20 20 19 21 23 4 20 22 23 20 20 4; do adb shell input keyevent $k; sleep 1.6; done
adb exec-out screencap -p > shots/2-after-keys.png
adb shell input keyevent 3; sleep 3; adb shell am start -n $PKG/app.sahra.watchtogether.MainActivity > /dev/null; sleep 5
adb exec-out screencap -p > shots/3-back.png
now="$(adb shell pidof $PKG | tr -d '\r')"
if adb logcat -d -b crash | grep -q "$PKG" || [ "$now" != "$pid" ]; then echo "::error::It crashed ($pid, now $now)"; adb logcat -d -b crash | tail -30; exit 1; fi
echo "The signed TV app opened, took the keys and stayed open (process $pid)"
