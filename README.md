# Soccer Substitution Manager

A React Native mobile app for managing fair player substitutions during soccer games with season-long time tracking.

## Features

- **Team Management**: Create, edit, and delete teams with multiple players
- **Player Management**: Add/remove players and track season totals
- **Game Setup**: Configure substitution intervals, field player count, and mark absent players
- **Smart Substitutions**: Automatic rotation prioritizing players with least playing time
- **Time Tracking**: Continuous tracking of player time on field (both automatic and manual moves)
- **Timer with Alerts**: Visual and audio notifications when substitution time arrives
- **Season Tracking**: Cumulative time tracking across all games with reset capability
- **Manual Adjustments**: Tap any player to move them between field and bench without affecting timer

## Technology Stack

- **React Native + Expo** - Cross-platform mobile development
- **TypeScript** - Type-safe code
- **Expo Router** - File-based navigation
- **AsyncStorage** - Local data persistence
- **Expo AV** - Audio playback for timer alerts

## Prerequisites

Before you begin, ensure you have the following installed:

- **Node.js v18 or later** - [Download here](https://nodejs.org/)
- **npm** (comes with Node.js)
- **Android Studio** (for Android development) - [Download here](https://developer.android.com/studio)
- **USB cable** for connecting your Android phone

## Installation

### 1. Install Node.js

Download and install Node.js from [nodejs.org](https://nodejs.org/). Verify installation:

```bash
node --version
npm --version
```

### 2. Install Expo CLI (Optional)

While not strictly required, Expo CLI can be helpful:

```bash
npm install -g expo-cli
```

### 3. Install Android Studio

For USB debugging and running on Android devices:

1. Download Android Studio from [developer.android.com/studio](https://developer.android.com/studio)
2. Install Android Studio with default settings
3. During setup, ensure you install:
   - Android SDK
   - Android SDK Platform-Tools
   - Android Emulator (optional, for testing without a physical device)

### 4. Set Up Environment Variables (Windows)

Add these to your System Environment Variables:

- `ANDROID_HOME` = `C:\Users\[YourUsername]\AppData\Local\Android\Sdk`
- Add to Path: `%ANDROID_HOME%\platform-tools`

On Mac/Linux, add to `~/.bashrc` or `~/.zshrc`:

```bash
export ANDROID_HOME=$HOME/Library/Android/sdk
export PATH=$PATH:$ANDROID_HOME/platform-tools
```

### 5. Enable USB Debugging on Your Android Phone

1. Go to **Settings > About Phone**
2. Tap **Build Number** 7 times (this enables Developer Mode)
3. Go to **Settings > Developer Options**
4. Enable **USB Debugging**
5. Connect your phone to your computer via USB
6. When prompted on your phone, allow USB debugging

### 6. Install Project Dependencies

Navigate to the project directory and install dependencies:

```bash
cd substitution-app
npm install
```

## Running the App

### Development Mode (Expo Go)

For quick testing without building:

```bash
npm start
```

This will start the Expo development server. You can:
- Press `a` to open on Android emulator
- Scan the QR code with Expo Go app on your phone

### Running on Android Device via USB

This is the recommended method for testing the full app:

1. Connect your Android phone via USB
2. Verify your device is connected:

```bash
adb devices
```

You should see your device listed.

3. Run the app on your device:

```bash
npx expo run:android
```

The app will be built and installed on your phone. This may take several minutes the first time.

### Running on Android Emulator

If you have an Android emulator set up in Android Studio:

1. Start the emulator from Android Studio
2. Run:

```bash
npx expo run:android
```

## Building an APK

To create an installable APK file:

### Option 1: Using EAS Build (Recommended)

1. Install EAS CLI:

```bash
npm install -g eas-cli
```

2. Log in to your Expo account (create one at expo.dev if needed):

```bash
eas login
```

3. Configure EAS:

```bash
eas build:configure
```

4. Build APK:

```bash
eas build -p android --profile preview
```

The APK will be available for download from the provided URL.

### Option 2: Local Build

For a local APK build (more complex):

```bash
cd android
./gradlew assembleRelease
```

The APK will be in `android/app/build/outputs/apk/release/`.

## Usage Guide

### 1. Create a Team

- Open the app
- Tap **"+ Create New Team"**
- Enter team name and tap **"Create"**

### 2. Add Players

- Tap on your team from the home screen
- Tap **"+ Add Player"**
- Enter player name and tap **"Add"**
- Repeat for all players

### 3. Start a Game

- From the team screen, tap **"▶ Start Game"** (requires at least 2 players)
- **Step 1**: Enter minutes between substitutions (e.g., 10)
- **Step 2**: Enter number of players on field at once (e.g., 7)
- **Step 3**: Mark any absent players by tapping their names
- Tap **"Start Game →"**

### 4. During the Game

**Timer Controls:**
- **Start**: Begin the timer
- **Sub Now**: Execute substitution immediately and restart timer
- **Stop**: Pause the timer
- **Reset**: Reset timer to interval without executing substitution

**When Timer Expires:**
- Background turns red
- Beep sound plays
- Tap **"Sub & Restart"** to execute substitution and continue

**Manual Player Moves:**
- Tap any player card to move them between field and bench
- Time tracking continues regardless of manual moves
- Next substitution is automatically recalculated

**Player Information:**
- Each player card shows current game time and season total
- Players scheduled for next substitution are highlighted with arrows (↑ or ↓)

### 5. End Game

- Tap **"End Game"** button at bottom
- Confirm to save all game times to season totals
- Returns to team screen

### 6. Reset Season Timers

- From team screen, tap **"↺ Reset All Season Timers"**
- Confirms action
- All players' season totals reset to 0

### 7. Delete Team or Player

- **Delete Team**: Long press on team card in home screen
- **Delete Player**: Tap ✕ button next to player name in team screen

## How the Substitution Algorithm Works

### Initial Game Setup
- Players with **least season time** start on the field
- Remaining players start on bench
- If times are equal, selection is randomized

### During Substitutions
**Who Subs IN (from bench):**
- If bench ≤ field spots: ALL bench players sub in
- If bench > field spots: Players with least **(season + current game)** time sub in

**Who Subs OUT (from field):**
- Players with **most current game time** sub out
- Ensures fair rotation within the current game

This ensures:
- Fair playing time across the season
- Fair rotation within each game
- Players who need more time get priority

## Troubleshooting

### App won't install on phone

- Ensure USB debugging is enabled
- Try a different USB cable
- Run `adb devices` to verify connection
- Restart adb: `adb kill-server && adb start-server`

### "Unable to locate Android SDK"

- Verify ANDROID_HOME environment variable is set correctly
- Restart terminal/command prompt after setting variables
- Check that Android Studio is properly installed

### Timer not accurate

- Timers use JavaScript intervals which can drift slightly
- For most soccer games, 1-2 second drift over 10 minutes is acceptable
- Avoid minimizing the app during games

### Audio not playing

- Check device volume
- Ensure silent mode is off
- The app uses a fallback online sound; internet connection required currently
- For offline use, add a local beep.mp3 file to `assets/sounds/`

### App crashes on startup

- Run `npm install` to ensure all dependencies are installed
- Clear cache: `npx expo start -c`
- Check console for error messages

### Players not subbing correctly

- Verify you have at least 1 more player than field spots
- Check that players aren't marked absent
- Manual moves will affect the substitution calculation

## Project Structure

```
substitution-app/
├── app/                      # Screens (Expo Router)
│   ├── _layout.tsx          # Root layout with navigation
│   ├── index.tsx            # Home screen
│   ├── team/[teamId].tsx    # Team management
│   ├── game-setup/          # Game configuration
│   └── game/[teamId].tsx    # Active game screen
├── components/              # Reusable UI components
├── contexts/                # State management
│   └── TeamContext.tsx      # Global team state
├── services/                # Business logic
│   ├── storage.ts           # AsyncStorage wrapper
│   └── substitution.ts      # Substitution algorithm
├── types/                   # TypeScript definitions
│   └── index.ts             # Core data types
├── utils/                   # Helper functions
│   ├── audio.ts             # Sound playback
│   └── time.ts              # Time formatting
├── constants/               # App constants
│   └── colors.ts            # Color scheme
└── assets/                  # Static files

```

## Development

### Run in Development Mode

```bash
npm start
```

### Type Checking

```bash
npx tsc --noEmit
```

### Clear Cache

```bash
npx expo start -c
```

## Future Enhancements

Potential features for future versions:

- Game history and statistics
- Multiple games per day tracking
- Export data to CSV
- Cloud backup and sync
- Offline mode with local sounds
- Custom substitution rules
- Half-time management
- Coach notes per game

## Support

For issues or questions:
1. Check the troubleshooting section above
2. Review console logs for error messages
3. Ensure all prerequisites are properly installed

## License

This project is for personal use.

---

**Built with React Native + Expo**

Enjoy fair and organized soccer substitutions!
