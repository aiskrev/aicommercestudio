#!/bin/sh
# Runs inside the Android image: build-android.sh <development|preview|production> <apk|aab> [debug]
# The sources are copied to a Linux volume, so android/ and node_modules never appear in the Windows folder.
set -eu
variant=$1; kind=$2; mode=${3:-release}
if [ "$variant" = production ]; then node /repo/apps/mobile/scripts/check-release.mjs production; fi
# Google Play does not allow an app to point to another source of updates.
if [ "$variant-$kind" = production-aab ] && [ "$(node -p "require('/repo/apps/mobile/config/variants.json').production.siteDownload")" = true ]; then echo "Set production.siteDownload to false for Google Play"; exit 1; fi
mkdir -p /work/app
cd /work/app
for item in app src assets config docker app.config.ts package.json package-lock.json tsconfig.json babel.config.js; do rm -rf "./$item"; cp -r "/repo/apps/mobile/$item" .; done
rm -rf src/__tests__ src/test-app.tsx src/test-db.ts
sum=$(sha256sum package-lock.json | cut -c1-64)
if [ "$(cat node_modules/.lock 2>/dev/null || true)" != "$sum" ]; then npm ci --no-audit --no-fund; echo "$sum" > node_modules/.lock; fi
export APP_VARIANT=$variant CI=1 NODE_ENV=production
[ "$mode" = debug ] && export NODE_ENV=development
npx expo prebuild --platform android --no-install --clean
cd android
# The template signs release builds with the public debug key. A production build leaves here unsigned: scripts/mobile/sign-release.ps1
if [ "$variant" = production ]; then
  sed -i "/^ *release {/,/^ *}/{/signingConfig signingConfigs.debug/d}" app/build.gradle
  if sed -n "/buildTypes {/,/^    }/p" app/build.gradle | sed -n "/release {/,/}/p" | grep -q signingConfigs; then echo "The file would be signed with a test key"; exit 1; fi
fi
abis=${ABIS:-arm64-v8a,armeabi-v7a,x86_64}
case "$kind-$mode" in
  apk-release) task=:app:assembleRelease; out=app/build/outputs/apk/release/app-release.apk ;;
  apk-debug) task=:app:assembleDebug; out=app/build/outputs/apk/debug/app-debug.apk ;;
  aab-release) task=:app:bundleRelease; out=app/build/outputs/bundle/release/app-release.aab ;;
  *) echo "Unknown combination: $kind $mode"; exit 2 ;;
esac
./gradlew "$task" --no-daemon --build-cache --max-workers="${WORKERS:-4}" -PreactNativeArchitectures=$abis -Dorg.gradle.jvmargs="-Xmx4g -XX:MaxMetaspaceSize=1g"
version=$(node -p "require('../package.json').version")
code=$(sed -n 's/.*versionCode \([0-9]*\).*/\1/p' app/build.gradle)
mkdir -p /repo/apps/mobile/artifacts
name="aics-$variant-$version-$code-$mode.$kind"
if [ "$variant-$kind" = production-apk ]; then
  # The file for the site has no emulator libraries. The same build with them and the public test key is only for the emulator.
  tools=$(ls -d "$ANDROID_HOME"/build-tools/* | tail -1)
  out=app/build/outputs/apk/release/app-release-unsigned.apk
  "$tools/apksigner" sign --ks app/debug.keystore --ks-pass pass:android --out "/repo/apps/mobile/artifacts/aics-production-$version-$code-emulator-test.apk" "$out"
  cp "$out" /tmp/phone.apk
  "$tools/aapt" list /tmp/phone.apk | grep "^lib/x86_64/" | xargs "$tools/aapt" remove /tmp/phone.apk > /dev/null
  "$tools/zipalign" -f -P 16 4 /tmp/phone.apk /tmp/phone-aligned.apk
  out=/tmp/phone-aligned.apk
  name="aics-production-$version-$code-unsigned.apk"
fi
cp "$out" "/repo/apps/mobile/artifacts/$name"
cp app/build/intermediates/merged_manifests/release/*/AndroidManifest.xml "/repo/apps/mobile/artifacts/$name.manifest.xml" 2>/dev/null || true
echo "ARTIFACT $name $(stat -c %s "$out") $(sha256sum "$out" | cut -c1-64)"
