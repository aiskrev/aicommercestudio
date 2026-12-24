#!/bin/bash
# Native iPhone build on a Mac (or the free GitHub macOS runner): ios.sh <build|device-compile|test> [simulator name]
#   build           Release app for the simulator, no Apple account, no Metro -> artifacts/ios/<name>.app
#   device-compile  compiles for a real iPhone without signing: proves the code builds, cannot be installed
#   test            installs the built app on the simulator and runs the Maestro flows
set -euo pipefail
cd "$(dirname "$0")/.."
export APP_VARIANT=${APP_VARIANT:-preview} EXPO_NO_TELEMETRY=1 LANG=en_US.UTF-8
out=$PWD/artifacts/ios
mkdir -p "$out"

prepare() {
  export NODE_ENV=production
  npx expo prebuild --platform ios --no-install --clean
  (cd ios && pod install)
  workspace=$(ls -d ios/*.xcworkspace)
  scheme=$(basename "$workspace" .xcworkspace)
}

case "${1:-}" in
  build)
    prepare
    # Default signing ("run locally"): without it the simulator refuses the Keychain, where the database key is kept.
    xcodebuild -workspace "$workspace" -scheme "$scheme" -configuration Release -sdk iphonesimulator \
      -destination "generic/platform=iOS Simulator" -derivedDataPath ios/build ARCHS=arm64 ONLY_ACTIVE_ARCH=NO \
      COMPILER_INDEX_STORE_ENABLE=NO -quiet
    rm -rf "$out"/*.app
    cp -R ios/build/Build/Products/Release-iphonesimulator/*.app "$out/"
    app=$(ls -d "$out"/*.app)
    test -s "$app/main.jsbundle" # the JavaScript is inside, so no computer is needed
    plutil -p "$app/Info.plist" | grep -E "UsageDescription|NSAppTransportSecurity|NSAllows|CFBundleIdentifier|CFBundleShortVersion|MinimumOSVersion" || true
    test -f "$app/PrivacyInfo.xcprivacy" && echo "Privacy manifest: yes"
    du -sh "$app"
    ;;
  device-compile)
    prepare
    xcodebuild -workspace "$workspace" -scheme "$scheme" -configuration Release -sdk iphoneos \
      -destination "generic/platform=iOS" -derivedDataPath ios/build-device CODE_SIGNING_ALLOWED=NO \
      COMPILER_INDEX_STORE_ENABLE=NO -quiet
    du -sh ios/build-device/Build/Products/Release-iphoneos/*.app
    ;;
  test)
    device=${2:-iPhone 17e}
    app=$(ls -d "$out"/*.app)
    id=$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")
    udid=$(xcrun simctl list devices available -j | node -e 'const d=JSON.parse(require("fs").readFileSync(0)).devices;const f=Object.keys(d).sort().reverse().flatMap(k=>d[k]).find(x=>x.name===process.argv[1]);if(!f)process.exit(1);console.log(f.udid)' "$device")
    xcrun simctl boot "$udid" 2>/dev/null || true
    xcrun simctl bootstatus "$udid" -b >/dev/null
    # The flows expect a Bulgarian phone; a new simulator is English.
    xcrun simctl spawn "$udid" defaults write -g AppleLanguages -array bg-BG
    xcrun simctl spawn "$udid" defaults write -g AppleLocale -string bg_BG
    xcrun simctl shutdown "$udid"; xcrun simctl boot "$udid"; xcrun simctl bootstatus "$udid" -b >/dev/null
    xcrun simctl install "$udid" "$app"
    results=$out/$(echo "$device" | tr ' ' '-')
    mkdir -p "$results"
    status=0
    export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true MAESTRO_DRIVER_STARTUP_TIMEOUT=240000
    for flow in 01-first-flow 02-brief-and-share; do
      maestro --device "$udid" test --test-output-dir "$results/$flow" --format junit --output "$results/$flow.xml" "e2e/$flow.yaml" || status=1
    done
    xcrun simctl ui "$udid" content_size accessibility-large
    maestro --device "$udid" test --test-output-dir "$results/03-large-text" --format junit --output "$results/03-large-text.xml" e2e/03-large-text.yaml || status=1
    xcrun simctl ui "$udid" content_size large
    if [ "${STORE_SCREENS:-}" = yes ]; then # App Store listing is in English, the Bulgarian set is for the site
      maestro --device "$udid" test --test-output-dir "$results/store-bg" --format junit --output "$results/store-bg.xml" e2e/04-store-bg.yaml || status=1
      xcrun simctl spawn "$udid" defaults write -g AppleLanguages -array en-GB
      xcrun simctl spawn "$udid" defaults write -g AppleLocale -string en_GB
      xcrun simctl shutdown "$udid"; xcrun simctl boot "$udid"; xcrun simctl bootstatus "$udid" -b >/dev/null
      maestro --device "$udid" test --test-output-dir "$results/store-en" --format junit --output "$results/store-en.xml" e2e/05-store-en.yaml || status=1
    fi
    xcrun simctl spawn "$udid" log show --last 15m --style compact --predicate "process CONTAINS 'AICS'" 2>/dev/null | grep -iE "fatal|exception|crash" | head -40 > "$results/errors.log" || true
    cp ~/Library/Logs/DiagnosticReports/AICS* "$results/" 2>/dev/null && status=1 || true
    echo "$id on $device: exit $status"
    exit $status
    ;;
  *) echo "Use: ios.sh <build|device-compile|test> [simulator name]"; exit 2 ;;
esac
