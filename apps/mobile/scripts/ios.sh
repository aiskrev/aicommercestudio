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
    results=$out/$(echo "$device" | tr ' ' '-')
    mkdir -p "$results"
    status=0
    export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true MAESTRO_DRIVER_STARTUP_TIMEOUT=600000

    start_in() { # start_in <language> <locale>: a new simulator is English, so the language is set and it restarts
      xcrun simctl boot "$udid" 2>/dev/null || true
      xcrun simctl bootstatus "$udid" -b >/dev/null
      xcrun simctl spawn "$udid" defaults write -g AppleLanguages -array "$1"
      xcrun simctl spawn "$udid" defaults write -g AppleLocale -string "$2"
      xcrun simctl shutdown "$udid"; xcrun simctl boot "$udid"; xcrun simctl bootstatus "$udid" -b >/dev/null
      sleep 60 # the first minute after a start is too slow for the test driver on a GitHub runner
    }
    flow() { # flow <result name> <file>: repeated only when the test tool itself stopped, never after a failed check
      for attempt in 1 2; do
        if maestro --device "$udid" test --test-output-dir "$results/$1" --format junit --output "$results/$1.xml" "e2e/$2.yaml"; then return; fi
        # "Unknown error" has no message about the app, for example a simulator that did not clear the app within five minutes
        if [ -s "$results/$1.xml" ] && ! grep -q "<failure>Unknown error" "$results/$1.xml"; then status=1; return; fi
        echo "The test tool stopped by itself (attempt $attempt)."
      done
      status=1
    }

    xcrun simctl shutdown all || true
    start_in bg-BG bg_BG
    xcrun simctl install "$udid" "$app"
    flow 01-first-flow 01-first-flow
    flow 02-brief-and-share 02-brief-and-share
    cp "$(xcrun simctl get_app_container "$udid" "$id" data)"/Library/Caches/export/*.pdf "$results/" || status=1
    xcrun simctl ui "$udid" content_size accessibility-large
    flow 03-large-text 03-large-text
    xcrun simctl ui "$udid" content_size large
    if [ "${STORE_SCREENS:-}" = yes ]; then # App Store listing is in English, the Bulgarian set is for the site
      flow store-bg 04-store-bg
      start_in en-GB en_GB
      flow store-en 05-store-en
    fi
    xcrun simctl spawn "$udid" log show --last 30m --style compact --predicate "process CONTAINS 'AICS'" 2>/dev/null | grep -iE "fatal|exception|crash" | head -40 > "$results/errors.log" || true
    cp ~/Library/Logs/DiagnosticReports/AICS* "$results/" 2>/dev/null && status=1 || true
    xcrun simctl shutdown "$udid"
    echo "$id on $device: exit $status"
    exit $status
    ;;
  *) echo "Use: ios.sh <build|device-compile|test> [simulator name]"; exit 2 ;;
esac
