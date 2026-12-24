# syntax=docker/dockerfile:1
# Builds the Android APK/AAB without Android Studio (scripts/mobile/build-apk.ps1).
# Building this image downloads Google's Android SDK and accepts the Android SDK License on behalf of the person
# who runs it: the script asks for -AcceptAndroidLicense first.
FROM node:24-bookworm-slim
ENV ANDROID_HOME=/opt/android JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64 GRADLE_USER_HOME=/gradle EXPO_NO_TELEMETRY=1
ENV PATH=$PATH:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools
RUN apt-get update && apt-get install -y --no-install-recommends openjdk-17-jdk-headless ca-certificates curl unzip git && rm -rf /var/lib/apt/lists/*
ARG CMDLINE_TOOLS=17093898
RUN curl -fsSLo /tmp/t.zip "https://dl.google.com/android/repository/commandlinetools-linux-${CMDLINE_TOOLS}_latest.zip" \
  && mkdir -p $ANDROID_HOME/cmdline-tools && unzip -q /tmp/t.zip -d $ANDROID_HOME/cmdline-tools \
  && mv $ANDROID_HOME/cmdline-tools/cmdline-tools $ANDROID_HOME/cmdline-tools/latest && rm /tmp/t.zip
ARG ACCEPT_ANDROID_LICENSE=no
RUN test "$ACCEPT_ANDROID_LICENSE" = yes || (echo "The Android SDK License is not accepted (scripts/mobile/build-apk.ps1 -AcceptAndroidLicense)."; exit 1)
# Only the licence of these packages is accepted, not every licence Google lists; the last line proves it.
RUN yes | sdkmanager "platform-tools" "platforms;android-36" "platforms;android-37.0" "build-tools;36.0.0" "build-tools;37.0.0" "ndk;27.1.12297006" "cmake;3.22.1" >/dev/null \
  && test "$(ls $ANDROID_HOME/licenses)" = android-sdk-license
WORKDIR /work
