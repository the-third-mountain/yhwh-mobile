# YHWH Mobile

YHWH is a local file manager and text editor for Android and iOS. On the welcome screen, **~** opens the device home and **cd** shows bookmarks. In a folder, the bottom bar offers **~**, **cd**, **history**, **creat**, and **mkdir**. The house icon goes to the device home from any screen. Choose a startup folder in Settings or from a folder's menu to open it directly on launch.

In Browse, the **一 十 .. ～ ＠ /** row steps through this session's directory history, opens the parent or home, jumps to the working bookmark, or opens the filesystem or granted folder root. The working bookmark starts at the first folder and can be changed with **Set @** in the folder menu. With a hardware keyboard, use Alt+Left or Backspace to go back, Alt+Right to go forward, Alt+Up to open the parent, Alt+Down to open the focused or selected folder, Alt+Home to open home, and Ctrl+L to enter a path. On Apple keyboards, Alt is Option.

The top-left button opens a file tree for the current location. **creat** opens a new Markdown file with its title selected. **mkdir** selects the new folder name in the list or drawer where you created it. Both use **Nameless**, then **Nameless 1**, and so on as needed. Tap the body to start writing, or tap a Nameless title later to rename it. Use the file menu to switch between reading and source mode, pin a file, or manage it.

The top bar shows the current folder path. Tap a folder name to jump there, or tap **…** to see earlier folders when the path runs out of room. File names wrap and images and videos show thumbnails by default. You can change both in Settings.

Tap a PDF or another document type to open it in the system viewer. **Open in** in the file menu lets you choose an app. Tap a picture to open the gallery, then swipe or use the thumbnail strip to see other pictures in its folder.

Touch and hold a file or folder to select it. The bottom bar offers **Copy**, **Cut**, **Delete**, **Rename**, and **More**. After Copy or Cut, browse to the destination and use the paste bar. **More** includes file properties, bookmarks, and ZIP compression.

## Storage

On Android, open **cd → Filesystem /** to browse from the filesystem root, or **cd → Open path** to enter an absolute path such as `/storage/emulated/0/Download`. YHWH uses Android's permissions for each operation and displays access errors for the path you tried. Enable **All files access** in Android settings to use primary shared storage as home. **Choose from Android Files** opens the system picker for document provider folders.

On a rooted Android device, tap **Enable root access** in **Open path** or **Settings** and approve YHWH in your superuser manager. **Filesystem /** and **Open path** then use your root session for browsing and file operations. Turn it off in Settings or the path dialog. Enable it again after restarting the app.

On iOS, choose a home folder in Files and use **cd → Add a device folder** to add more locations. YHWH remembers each grant when the provider supports bookmarks.

**Samuel Mode** is an opt-in sandbox in Settings. It confines browsing and file operations to YHWH's own Documents folder and maintains its own startup folder. The sandbox includes files saved under App files in earlier versions.

## Development

Use Node.js 22.13 or later. From this directory, run `npm ci` and `npm run typecheck`. Run `npm start` for Metro. With the platform toolchain installed, use `npx expo run:android --variant release` or `npx expo run:ios` to build and run locally. The `android-preview` and `ios-simulator` profiles in [eas.json](eas.json) build an installable Android APK and an iOS simulator development client.

The cross-platform app in [src](src) ports the navigation and storage workflows from the original Android [YHWH Files snapshot](context/new-base-app-to-begin-from). The [legacy Androgen and Estrogen snapshots](context/old-legacy-apps-for-context) are project context. EAS builds use the runnable app source. The mark and Wadi el-Hol tracing come from YHWH El’s desktop assets.
