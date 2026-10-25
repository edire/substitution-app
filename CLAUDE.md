# CLAUDE.md

## What this is

**Soccer Sub Manager**: a personal Android app (React Native + Expo, TypeScript) for coaching youth soccer. It rotates players fairly during a game and tracks playing time and goals across the season. All data lives on the device in AsyncStorage. There is no backend. The user installs it on their own phone by sideloading a release APK.

`creation.md` holds the original product spec. `README.md` is a beginner setup and usage guide. `INSTALL.md` covers building and installing the APK.

## Layout

- `app/`: screens, using Expo Router file-based routing
  - `index.tsx`: home screen (create, choose or delete a team)
  - `team/[teamId].tsx`: roster management and season reset
  - `game-setup/[teamId].tsx`: sub interval, field size (counts the goalie), goalie on/off and how often it changes, layout (simple list or a three-line formation), absent players. The choices are saved as `team.lastGameSetup` and become the next game's defaults
  - `game/[teamId].tsx`: live game (timer, field and bench, subs, keep-awake). Tapping a player opens one menu for stats, stat/time edits, moves, the next-sub toggle and Left Game. Tapping Next Sub edits the upcoming rotation, goalie included; that choice holds until Sub Now. Formation mode draws a pitch: `slotIds` holds outfield players by spot (back line first), incoming subs take the outgoing player's spot, and "Swap with…" trades any two players (spot, goal, or field and bench)
  - `stats/[teamId].tsx`: season stats and game history
- `constants/colors.ts` and `constants/theme.ts`: the palette, plus shared radii, shadows and type styles. Style new UI with these, not raw values. Cards get `shadow.card` plus a hairline border; section labels use `type.overline`
- `components/`: `GameCard` (game summary with Continue/Edit, used on the team and stats screens), `EditGameStatsModal`, `FormationPicker` (used in setup and mid-game), and `Controls` (drawn checkbox and radio)
- Each `GameRecord` stores a `resume` snapshot (positions, timer, config), so the game screen can reopen it via the `resumeGameId` param. Records from before 1.2 have no snapshot and can't be continued.
- `contexts/TeamContext.tsx`: global team state and all mutations. Use these rather than writing to storage directly.
- `services/storage.ts`: AsyncStorage wrapper
- `services/substitution.ts`: rotation algorithm. Players with the least season time start. On a sub, the players with the most current-game time come off, and the bench players with the least season + game time go on. The goalie never rotates out with the field. Every `goalieEverySubs` subs a new goalie is picked: anyone not yet in goal this game, then the least season + game goalie time (to the minute), with ties broken randomly. Players marked `noGoalie` on the roster are skipped. The pick is stored as `nextGoalieId` so it doesn't reshuffle. Season goalie time comes from `PlayerGameStats.goalieSeconds` in game history.
- `utils/formation.ts`: formation presets, and `syncSlots`, which keeps spots matched to the outfield
- `types/index.ts`: `Player`, `Team`, `GameRecord`, `GameConfig`, `GameState`
- `utils/`: time formatting and the timer beep
- App icon: `assets/make_svg.py` generates `assets/icon.svg` (a 3D-projected ball inside rotation arrows). The PNG/WebP launcher files in `assets/` and `android/app/src/main/res/mipmap-*` were rendered from it with sharp. Re-render all of them if the design changes.
- `android/`: native project from `expo prebuild`. The package name is `com.substitutionapp`.

## Commands

```bash
npm install                 # required on a fresh copy, since node_modules isn't synced
npx tsc --noEmit            # type check (there is no test suite)
npm start                   # Expo dev server
npx expo run:android        # build and install on a USB-connected phone

cd android && ./gradlew assembleRelease
# -> android/app/build/outputs/apk/release/app-release.apk
```

When you cut a new release, bump the version in both `app.json` (`expo.version`) and `android/app/build.gradle` (`versionCode` and `versionName`). The release build is signed with the debug keystore, so installing an update over the existing app keeps its data.

This project sits in a Syncthing folder (`~/syncthing/zz_misc`). `node_modules` and the Android build outputs (`android/app/build`, `android/.gradle`, `android/build`) can all be regenerated and were left out of the original copy here.

## After a new APK build: ask before copying it

Each time you build a new release APK, **ask the user whether they want it copied** to their Google Drive folder so they can install it on their phone. **Do not copy it without a yes.**

If they say yes, replace the existing file at that same location and keep the same filename, so their link to it keeps working:

```bash
cp android/app/build/outputs/apk/release/app-release.apk /mnt/c/Users/edire/gdm_personal/substitution-app.apk
```

(The Windows path is `C:\Users\edire\gdm_personal\substitution-app.apk`.) Overwrite this one file. Do not create versioned copies alongside it.
