# Charrette

An Android app for architecture students, organized around the studio project. Phase 1: projects and Plate Pack (submissions, plate checklists, print-deadline reminders, backup). Phase 2: SiteWalk (photo, voice, text and sketch entries, map, site sheet). SunSite comes in Phase 3.

The phone is the source of truth: everything works offline. Supabase holds an optional one-way backup of the text data.

## Run

Needs Node 22.13+, JDK 21 and the Android SDK.

```sh
npm install
npx expo run:android            # development build on a connected phone or emulator
```

Release APK (what testers should install):

```sh
npx expo prebuild --platform android
cd android
# set sdk.dir in local.properties, or set ANDROID_HOME
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64
# → android/app/build/outputs/apk/release/app-release.apk
```

Release builds are signed with the key in `~/.charrette/` (`keystore.properties` and `release.keystore`), which is not in git. **Back that folder up.** A build signed with a different key cannot update an installed app without uninstalling it, which deletes its data.

## Test

```sh
npm test            # logic, database, scheduling and backup (runs on the PC)
npm run typecheck
npm run check:apk   # after a release build: fails on any unapproved permission
npx supabase db start && npx supabase test db     # cloud security rules; needs Docker
```

The local database uses ports 553xx because Windows reserves the 543xx range on the development machine.

## Set up Supabase (optional, for cloud backup)

1. Create a project at supabase.com.
2. Apply the schema: `npx supabase login`, then `npx supabase link --project-ref <ref>`, then `npx supabase db push`. (Or paste each file in `supabase/migrations/` into the SQL editor, oldest first. A project set up in Phase 1 needs only the new `..._site_entries.sql`.)
3. Authentication → Sign In / Providers → Email: turn **Confirm email** off. Supabase's built-in mail only reaches your own team.
4. Copy `.env.example` to `.env` and fill in the project URL and **publishable** key. Never put the secret key in the app: this repository is public, and the key would also ship inside the APK.
5. Rebuild the app.

A free project pauses after about a week without activity. The app keeps working; cloud backup fails until the project is resumed.

## Phone tests

Use a release build.

| # | Test | Expected |
|---|---|---|
| 1 | Create a project and a submission; accept both permission prompts | No warning banners on the tabs |
| 2 | Settings → Send a test reminder in 2 minutes, then swipe the app away | Notification arrives in about 2 minutes |
| 3 | Same, but restart the phone at once and unlock it | Arrives (if the restart takes under 2 minutes) |
| 4 | Turn battery saver on, set a submission so that "3 hours before print" is a few minutes away, lock the phone | Arrives on time |
| 5 | Turn "Alarms & reminders" off for Charrette, reopen it | Banner says reminders may be late |
| 6 | Set a print lead longer than the time left | "Print deadline passed" notification at once, only once |
| 7 | Tap a reminder | Opens that submission |
| 8 | Plate → Take photo, then Choose from gallery | Both photos appear and survive closing the app |
| 9 | Settings → Save a backup file (save it to Drive or Files), uninstall, reinstall, Restore from a backup file | Projects, plates, ticks and photos are back |
| 10 | Airplane mode: create and edit things | Everything works |
| 11 | With Supabase set up: create an account, Back up now, reinstall, sign in, Restore from cloud | Text data is back; photos are not |

Phase 2 (SiteWalk):

| # | Test | Expected |
|---|---|---|
| 12 | Site → Note, Photo, Voice, Sketch; allow each permission | Four entries, with a place when outdoors |
| 13 | Deny location, then microphone | Entries still save without a place; voice explains how to turn the mic on |
| 14 | Right after saving entries, force-stop the app and reopen | All entries are there |
| 15 | Show on a map, zoom to your site, Save this area, then airplane mode | The saved area still shows with pins |
| 16 | Draw arrows, a dimension and a label, save, reopen | Drawings are where you put them; the original photo is unchanged |
| 17 | Make a site analysis sheet with more than 8 entries, share each sheet | Every entry appears once; nothing is cut off |
| 18 | Open a Site Analysis plate before and after adding an entry | "Site entries present" ticks by itself |

Phase 3 (SunSite):

| # | Test | Expected |
|---|---|---|
| 19 | Sun tab: Use my location (deny once, then type coordinates instead) | Both ways set the site position |
| 20 | Tap each preset | June and December paths differ; the December solstice shows December 22 in the Philippines in 2026 |
| 21 | Save diagram to project, open its Site Analysis plate | "Sun diagram present" ticks by itself; deleting the last diagram unticks it |
| 22 | Force-stop and reopen; then export a backup and restore it | Saved diagrams are still there |
| 23 | Airplane mode: change date and time, save a diagram, open the camera view | Everything works |
| 24 | See the sun path on camera: deny the camera, then allow it | A plain explanation first; no crash |
| 25 | **Field check.** Outdoors, away from cars and steel, stand something upright on level ground. Tap Now. Compare the diagram's shadow bearing and length with the real shadow, lining up north with a map, not the phone's compass | Bearing within a few degrees; length close to the stated multiple of the height |
| 26 | **Camera check.** Same place: move the phone in a figure 8, tap Now, open the camera view and aim so the sun is just hidden behind a roof edge or post | The orange disc sits near the real sun. Write down how far off it is. Do not look at the sun directly |
| 27 | Hold the phone near a car or steel | A warning about metal or magnets, or the path is hidden |

## Known limits

- A reminder due while the phone is off is not delivered.
- Force Stop or revoking exact alarms cancels reminders until the app is opened.
- A time-zone change is corrected the next time the app is opened.
- Some phone makers' battery managers delay or block alarms.
- Cloud backup holds text only: no photos, voice, sketches, sun diagrams or coordinates. Use the export file for those.
- Offline maps cover only areas you saved, up to 500 tiles each.
- A voice recording is lost if the app is killed while recording.
- The export file is not encrypted.
- The sun path over the camera is only as good as the phone's compass, which is often several degrees off.
- Sun diagrams ignore nearby buildings, trees and hills.
- The app warns about a wrong site clock only when it is over 3 hours out.

## Layout

```text
src/app/       screens (Expo Router)
src/core/      database, files, backup, cloud, shared UI
src/plates/    repository, reminder and risk rules, scheduling
src/site/      site entries, map, sketch, sheet
src/sun/       sun position, shadow diagram, camera overlay
modules/       small native module for the compass and lens
supabase/      cloud schema and security tests
docs/          phase plans
```
