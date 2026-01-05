# Installation Guide

This guide covers building and installing the standalone Android APK on your device.

## Prerequisites

- Node.js and npm installed
- Android SDK and ADB installed
- Android device with USB debugging enabled (optional, for direct install)

## Building the Standalone APK

### Build Release APK

```bash
cd android
./gradlew assembleRelease
```

The APK will be generated at:
```
android/app/build/outputs/apk/release/app-release.apk
```

### Build Debug APK (Optional)

```bash
cd android
./gradlew assembleDebug
```

Debug APK location:
```
android/app/build/outputs/apk/debug/app-debug.apk
```

## Installing on Android Device

### Method 1: Direct Install via ADB (Recommended)

**Prerequisites:**
- Phone connected via USB
- USB debugging enabled on phone

**Check if device is connected:**
```bash
adb devices
```

**Install the APK:**
```bash
adb install android/app/build/outputs/apk/release/app-release.apk
```

### Method 2: Manual Transfer and Install

1. **Copy APK to accessible location:**
   ```bash
   cp android/app/build/outputs/apk/release/app-release.apk ~/app-release.apk
   ```

2. **Transfer to phone using one of these methods:**
   - USB file transfer (copy to phone's Download folder)
   - Email the APK to yourself
   - Upload to cloud storage (Google Drive, Dropbox) and download on phone

3. **Enable "Install Unknown Apps" on your phone:**
   - Go to Settings > Security (or Apps)
   - Find "Install unknown apps" or "Unknown sources"
   - Enable it for your file manager or browser

4. **Install the APK:**
   - Navigate to where you saved the APK on your phone
   - Tap the APK file
   - Follow the installation prompts
   - Tap "Install"

5. **Launch the app** from your app drawer

## Updating the App

When you make changes to your app and want to update it on your device:

### Update via ADB (Recommended)

The `-r` flag reinstalls the app without uninstalling, which preserves app data:

```bash
cd android
./gradlew assembleRelease
adb install -r app/build/outputs/apk/release/app-release.apk
```

**Quick one-liner:**
```bash
cd android && ./gradlew assembleRelease && adb install -r app/build/outputs/apk/release/app-release.apk
```

### Update via Manual Transfer

1. Build the new APK (same as above)
2. Transfer the new APK to your phone
3. Tap to install - Android will recognize it as an update
4. Your app data will be preserved

### Force Clean Reinstall (if needed)

If you encounter issues, you can uninstall and reinstall:

```bash
# Uninstall the app
adb uninstall com.substitutionapp

# Install fresh
adb install android/app/build/outputs/apk/release/app-release.apk
```

**Note:** This will delete all app data.

## Troubleshooting

### ADB Not Found
Install Android SDK Platform Tools:
- Download from: https://developer.android.com/tools/releases/platform-tools
- Add to PATH or use full path to adb

### Device Not Detected
1. Enable USB debugging in Developer Options
2. On phone: Settings > About Phone > Tap "Build Number" 7 times
3. Go to Settings > Developer Options > Enable USB Debugging
4. Reconnect phone and accept USB debugging prompt

### Installation Failed
1. Make sure "Install unknown apps" is enabled for the installer
2. Check that you have enough storage space
3. Try uninstalling the old version first
4. Check Android version compatibility (minimum SDK 24)

### Build Failed
If you encounter Gradle cache corruption (common in WSL2):
```bash
# Stop all Gradle daemons
cd android && ./gradlew --stop

# Clear caches
rm -rf ~/.gradle/caches
rm -rf android/.gradle
rm -rf android/build

# Rebuild
./gradlew assembleRelease
```

## Build Configuration

The project uses the following Gradle configuration (in `android/gradle.properties`):

- Build cache is disabled to prevent corruption in WSL2 environments
- Parallel builds enabled for faster compilation
- Hermes JS engine enabled
- New Architecture enabled
- Edge-to-edge display enabled

## APK Signing

The release APK is signed with the default debug keystore. For production releases:

1. Generate a release keystore
2. Configure signing in `android/app/build.gradle`
3. Build with release signing configuration

See [React Native documentation](https://reactnative.dev/docs/signed-apk-android) for details.
