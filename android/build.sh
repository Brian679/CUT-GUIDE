#!/usr/bin/env bash
# Builds android/build/chess.apk from the web game.
# Needs (Ubuntu): apt-get install aapt apksigner dalvik-exchange android-sdk-platform-23 zipalign
# Signing: set KEYSTORE (and optionally KS_PASS / KS_ALIAS); a local keystore is created if none is given.
set -euo pipefail
cd "$(dirname "$0")"
ANDROID_JAR=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
KEYSTORE=${KEYSTORE:-release.keystore}
KS_PASS=${KS_PASS:-chessgame}
KS_ALIAS=${KS_ALIAS:-chess}
B=build

rm -rf "$B" && mkdir -p "$B/gen" "$B/classes" "$B/assets/js"
cp ../index.html ../style.css "$B/assets/"
cp ../js/*.js "$B/assets/js/"

aapt package -f -m -J "$B/gen" -M AndroidManifest.xml -S res -I "$ANDROID_JAR"
javac -nowarn -Xlint:-options --release 8 -classpath "$ANDROID_JAR" -d "$B/classes" \
  $(find src "$B/gen" -name '*.java')
dalvik-exchange --dex --output="$B/classes.dex" "$B/classes"

aapt package -f -M AndroidManifest.xml -S res -A "$B/assets" -I "$ANDROID_JAR" -F "$B/unsigned.apk"
(cd "$B" && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f 4 "$B/unsigned.apk" "$B/aligned.apk"

if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -keystore "$KEYSTORE" -storepass "$KS_PASS" -keypass "$KS_PASS" -alias "$KS_ALIAS" \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Chess" >/dev/null 2>&1
fi
apksigner sign --ks "$KEYSTORE" --ks-pass "pass:$KS_PASS" --ks-key-alias "$KS_ALIAS" \
  --out "$B/chess.apk" "$B/aligned.apk"
apksigner verify "$B/chess.apk"
echo "Built $(pwd)/$B/chess.apk"
