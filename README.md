# YHWH Mobile

YHWH is a local file manager and text editor for Android and iOS. Browse opens directly to the last available folder. Places holds device locations and bookmarks, Recent lists opened files, and New creates files and folders or imports files from the system picker.

The top-left button opens a file tree for the current location. Open a file in the active tab, then use its menu to switch between reading and source mode, pin it, or manage the file. Source mode saves explicitly. The drawer’s gear opens display and editor preferences.

## Storage

App files live in the app’s Documents folder. On iOS, find them under **On My iPhone → YHWH → Files** in Apple Files. Use **Places → Open a device folder** to grant access to another location. Android remembers the folder grants that the system picker persists. On iOS, access to an external folder lasts for the current app session. Import a file to keep a copy in the app’s Documents folder.

The app creates `Hey Abe.md` and `Notes` on a new installation. File contents and preferences are stored on the device.

## Development

Use Node.js 22.13 or later. From this directory, run `npm ci` and `npm run typecheck`. Run `npm start` for Metro. With the platform toolchain installed, use `npx expo run:android --variant release` or `npx expo run:ios` to build and run locally. The `android-preview` and `ios-simulator` profiles in [eas.json](eas.json) build an installable Android APK and an iOS simulator development client.

The cross-platform app in [src](src) ports the navigation and storage workflows from the original Android [YHWH Files snapshot](context/new-base-app-to-begin-from). The [legacy Androgen and Estrogen snapshots](context/old-legacy-apps-for-context) are project context. EAS builds use the runnable app source. The mark and Wadi el-Hol tracing come from YHWH El’s desktop assets.
