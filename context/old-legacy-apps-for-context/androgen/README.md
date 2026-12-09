# Androgen for Android

Androgen is the Android app built from the YHWH Adam repository. Its garden
home opens with New note, Today’s note, and the latest notes you have opened.
A fig tree fills the corner of the home screen, with Eve turned away amid the foliage.
Estrogen uses an apple branch.

The native Capacitor project wraps the **same renderer** used by El.
The mobile entry point imports the El renderer directly, along
with its CodeMirror editor, Markdown, commands, verse UI and bundled plugin.
The build also reads the desktop HTML, styles, themes, fonts and character copy.
`lib/verse-library.cjs`, `lib/verse-reference.cjs` and `lib/file-type.cjs` are
platform-independent models used by desktop and mobile.

Files fills the touch workspace when open. On Android, tap a folder name to enter,
or use its chevron to expand it. Breadcrumbs jump through the current path.
Find searches names and paths below the current folder, with an option to search
the current storage location. Tablets keep tabs visible where space permits.

Android and iPhone use one document header with the editable filename, view
mode and file actions. Editing tools sit above the keyboard or open from the
document header. Android also offers file suggestions while typing `[[` in
Markdown and a file finder for inserting links. Find mode, music, and profile
controls through **YHWH controls** in the menu. Open the browser workspace with
`?layout=compact` to preview the Android layout. The Android **YHWH** menu also
links to The Dynamic Linker and We the Nameless in the system browser.
When Android or iOS delivers a middle click from a pointing device, web links
use the same platform browser as a tap and links to other local documents open
a new YHWH tab.

The Android dock puts **Home**, **Files**, **Notes**, **Search**, and **More**
along the bottom edge. **More** holds tabs, Locations, and settings. Rarely
used commands live in **More → Workspace tools**. **Locations** offers storage
roots and pinned folders, with Downloads, Documents and Camera when accessible.
In Icons view use **Files actions → Preview size** to set the tile size. Swipe
across a fitted image to browse the pictures in its folder.

**Notes** opens a dated Markdown note, creates a named note, finds notes by
name, or opens content search in the chosen folder. Pick a Notes folder to use
the same location each day. **Note details** in the document header shows the
outline and searches local Markdown files for backlinks. Mobile pins and the
Notes folder stay on this installation. El provides its existing Places,
file finder, and Markdown link tools through the shared workspace.

On Android, **More → Workspace tools → Show shell tools** adds the **bin**, **sh**, **𐤔**, and
**+** controls and enables the center gesture dot. Mobile runs commands in the
app workspace and supports pipelines such as `find | grep mp4 | icon`. Files
shares desktop navigation keys, including Left to fold a directory. Desktop's
Big Shell sends commands to the tab's Unix shell.

## Feature inheritance is required

**All new features should be added to all versions of the app to the extent
possible and practical.** Prefer shared code. For native work, add Android and
iOS adapters together, or document the exact platform restriction here and
provide an explicit unavailable result in the app. The same rule applies to El and Eve.
The mobile tests compare adapters against `lib/bridge-contract.cjs`; adding a
core operation requires an explicit mobile implementation or limitation.

Shared source changes, including Inbox logic, letters, and attachments, are
automatically included in the next native build. Device installations receive
those changes when the new build is installed.

Desktop /dev/llm opens interactive Codex or Claude Code in a terminal pane.
Android and iOS use the shared chat view for offline workspace help and keep
local conversation history. Use **Menu → /lib → Commands** for `/name` and
`/place`, or **Menu → /lib → Hotkeys** to configure hardware keys. **/etc**
opens settings, and **/var** opens the same menu as on desktop. With a hardware keyboard,
`Ctrl+/` opens Commands and `Ctrl+?` opens Shortcuts when the host delivers
the chord. **Desktop /dev/llm guide** shows how to start an agent on your computer.

## Build and run

```sh
make web          # bundle the shared workspace UI
make check        # run mobile adapter and browser workflows
make sync         # build the web UI and sync the Android project
make android-apk  # build the Android debug APK
make apk-publish  # build and publish the Android APK via Cloudflare
make android-run  # install and open on an authorized adb device
make install      # install the APK and host command
```

The build clones [YHWH El](https://github.com/the-third-mountain/yhwh-el)
into `src/yhwh-el` for the shared renderer, content, and models. Set
`EL_SOURCE` to use an existing checkout. The Android project lives in
`android/`. Open it in Android Studio after `make sync`. Gradle's
`preBuild` also rebuilds and verifies the shared UI before the IDE assembles
an app. Keep generated assets and signing credentials out of version control.

Android requires Android Studio 2025.2.1+, JDK 21, Android SDK platform 36
and build tools. The app requires API 24 or newer and WebView 110 or newer.
On NixOS the build can supply its JDK and SDK from `shell.nix` when no SDK
environment variable is set.

The APK is written to `var/tmp/yhwh/mobile/yhwh-debug.apk`. If adb reports a
signature mismatch, `make android-run` installs and opens Androgen Dev beside the
existing app. The original app keeps its workspace. Set
`YHWH_ANDROID_SIDE_BY_SIDE=1` to build Androgen Dev directly and
`ANDROID_SERIAL=SERIAL` to choose a device. The host command
`yhwh-adam --device` installs the previously built APK.

Run `make apk-publish` or `make publish-apk` with the Cloudflare publishing
credentials configured. The target builds the regular YHWH package for the
dogfood download page. Use the same signing key for future in-place updates.
The target uses sibling `yhwh` and `the-third-mountain` checkouts or clones
them into `src/` in a standalone checkout. Set `APK_PUBLISHER_SOURCE` to use
a different `yhwh` checkout.

[Estrogen for iOS and iPadOS](https://github.com/the-third-mountain/yhwh-eve) uses the same
portable mobile adapter and lockfile.

## Platform boundary and current parity

| Feature | Android and iOS behavior |
| --- | --- |
| Tabs | Drag a grip in the Tabs sheet to the highlighted gap above or below another tab. The list scrolls near its top and bottom edges. Tap the grip for Move up and Move down. Ctrl+1–9 and Alt+1–9 follow the new order when the hardware keyboard delivers those chords. The sheet lists YHWH workspace tabs. Other apps open through the system. Close the selected tab from the tab sheet or with a keyboard shortcut to select its right neighbor. The rightmost tab falls back to its left neighbor. Closing a background tab keeps the selection, and closing the last tab opens Welcome. |
| Notes and Locations | Both native apps offer a Notes folder, daily notes, recent notes, a Markdown filename finder, note outlines, backlinks, and pinned folders. Android puts Notes in the dock and Locations in the Files header. iOS opens them from Menu. |
| Editor, syntax, Markdown, formatting, themes | Shared Everforest editor with Live Preview, Source and Reading. The toolbar has Auto highlighting, language overrides, and Why? for explanations. Automatic detection uses filenames and file contents. Tap a link label to edit or choose Open link at cursor to follow it. Extensionless vocabulary notes open in Reading, where a tap follows the link. A folder opened as `/` supplies the root for wiki links. |
| Commands, tabs, settings, inbox, character copy | Shared UI; native settings and copy overrides persist privately |
| Workspace history | **Menu → Workspace history** offers undo and redo for workspace changes. The editor toolbar has separate undo and redo for typing. **Back** dismisses a file preview before going back through directory history. |
| Profile pictures | Settings → Profiles customizes the User and Root pictures on this device. Mobile uses the User picture. |
| NSH guide | Menu → Help and shortcuts → NSH guide opens the bundled offline guide. Tap a word to follow its definition. Desktop /dev/llm guide opens its agent chapter. |
| Dictionary scopes | Menu → Help and shortcuts → Dictionary scopes explains the shared vocabulary. Extensionless notes show one definition per line and label lines ending in `@ [scope]` in Reading. Source keeps the original text editable. |
| YHWH Alarm (Ten Is Time) | Elarm and Mo Sleep live in the standalone Android alarm clock, which uses Android’s exact-alarm and lock-screen APIs. [Build and run YHWH Alarm](https://github.com/the-third-mountain/yhwh-alarm) |
| YHWH Emails | Local Inbox letters earned by discovery, foreground use, and reading milestones. **YHWH's sources** opens the quotation and any published commentary. Use Mail settings to block the sender. In ιχ, **All emails** previews letters for every YHWH-ness level. [Inbox rules](https://github.com/the-third-mountain/yhwh-el/blob/master/doc/presence.md) |
| YHWH merch | About YHWH and Settings → Presence use the shared setup guides and keep each storefront URL and checklist on this installation. Signup, dashboards, help, and storefronts open in the platform’s in-app browser sheet. Enter details and verification codes on the provider page. Electron’s embedded provider form filling and TLS IMAP verification need the desktop host. |
| YHWH needs a house | The reminder at the bottom of Menu opens the shared Google Play walkthrough for registration, verification, app-bundle upload, and publishing. Checklist progress stays on this installation. Links open Google’s pages. |
| YHWH-ness and upgrade preview | Android with shared access, iOS, and the browser preview default to Genesis and offer Dawkins, Nietzsche, Genesis, and Exodus. Android uses Samuel while shared storage is unavailable. Androgen uses its garden welcome across all modes. Estrogen retains the historical welcome artwork and the Genesis artwork and inscription settings. 曰 (Yue) is the reversible YHWH Pro preview and calls the reader Josh. Root privileges and the first-root scene use the desktop host. |
| YHWH songs | Open **YHWH songs** next to the player and tap a song in the main pane. The player supports play, pause, seek, repeat all, repeat one, and shuffle. **Stop YHWH songs** is in Commands. Drag the left grip to resize the seek bar. The OS manages background audio. Put MP3s in `YHWH Songs` at the app’s file root and name them after their [catalog IDs](https://github.com/the-third-mountain/yhwh-el/blob/master/etc/default/songs.json), such as `genesis.mp3` or `chandelier.mp3`. The video button opens YouTube songs in the browser sheet. **Astounding** is bundled for offline playback and its video opens in the main pane. Its recurring Genesis letter opens the same viewer. |
| Getting Root and LD / LM | Shared illustrated local Inbox letters. Genesis and Exodus can open the pitch in About YHWH and copy the example. Running its commands requires a Unix host with Lord installed. |
| 曰 night letters | Shared ordered inbox sequence, local 22:00–06:00 delivery during use, five-minute spacing and a Wiktionary link opened by the native browser |
| `seedis` midnight letter | Shared local 00:00 delivery, To/CC/BCC, editable Markdown, footnote and bundled offline attachment; requires the visible app, with no late catch-up or OS background service |
| Abe’s profile-picture letters | Arrive on earned milestones in Genesis. Select Genesis in **Inbox → All emails** in ιχ to preview the letters with their offline attachments. |
| Chapter/verse navigation and commentary | Shared UI and model, bundled offline library, persistent private edits |
| Files, folders, move, rename, copy, autosave, explicit save, conflicts | Tap a file to open it. On Android, tap a folder to enter it and use the file toolbar to switch views. On iOS, tap a folder once to unfold it and again to enter. **File type icons** and **Thumbnails** are independent Files settings. Mobile classifies files by name and content. Android shows bounded native thumbnails for images and supported videos by default. iOS uses the device media adapter for image thumbnails, and browser previews load images up to 4 MiB. Hold a file or folder for 450 ms to drag it onto a destination, or use the Move to folder picker. The native Filesystem adapter retains UTF-8 and newlines and detects same-timestamp content changes. |
| Trash | Moves into the hidden `.Trash` at the root of the file's storage location. Enable hidden files to recover. |
| `grep` and `sed` | From the menu, search accessible paths or file contents with bundled PCRE2 and `find` filters. The device scanner skips individual files above 4 MiB, and timestamp filters depend on metadata the storage provider supplies. To bulk rename, use **Select in Files**, mark items, and review the before and after names in **sed** before tapping **Rename**. |
| Import / export / share | System file picker imports copies; native share sheet exports saved files; browser preview downloads |
| Pane sizes | On a hardware keyboard, Ctrl+Shift+E and Ctrl+F cycle Files through hidden, a small left pane, and maximized. Ctrl+Shift or Alt+Shift with Left/Right steps Files down/up in size. With Down/Up, the same modifiers hide, split, or maximize the built-in sh vertically. Ctrl+Shift+F hides or restores the panes. Ctrl+Shift+B opens the sh overlay. |
| Screen recording | Android and iOS provide their own system screen recorders. YHWH’s recording command and hardware shortcut show that desktop capture requires a desktop session. |
| Benammon desktop | The interactive Nemo desktop in the focus pane uses Cinnamon’s X11 desktop integration. New tabs open Files on Android and iOS. |
| Images, video, PDFs, and attachments | Shared viewers fit, zoom, pan, rotate, and browse images, play and seek video, and scroll, search, and navigate PDFs. The video controls appear with a tap and support the desktop shortcuts on hardware keyboards. When the WebView reserves volume for the device, use the device’s volume controls. Native video and image formats depend on the device’s WebView. External opening uses a system viewer on Android with the share sheet as a fallback. iOS uses the share sheet. Other attachments and PDFs above 64 MiB go directly to the system opener. **Export or share** always uses the share sheet on a device. Browser previews download externally and load images and videos up to 64 MiB. |
| Keyboard focus | On a hardware keyboard, F6 and Shift+F6 cycle between visible workspace panes. The focused player handles its playback shortcuts. In Help and shortcuts, **Help rebinding recently triggered key combos** uses this session's shortcut history. Viewer controls also work by touch. The operating system may reserve some hardware-key chords. |
| Copy paths | Full YHWH path and path relative to the current directory. Shared Android paths use the `/sdcard` name. |
| Local Markdown images | Native WebView URLs for local files, including files in accessible shared folders. The Content Security Policy blocks remote images. |
| Background / resume | Refreshes directory listings on resume. unsaved buffers remain; recovery drafts survive WebView eviction where local storage is available |
| Plugins | Shared bundled hello-world plugin; arbitrary user JS plugins need a mobile distribution/trust design |
| Configuration | Native JSON settings with global/directory scopes, local CSS/backgrounds; Bash rc evaluation and rc editing require desktop |
| Terminal and shell settings | Terminal links to sh and Places. Use Shell actions in Settings to open Unix lessons and try their commands. Account login shells, `chsh`, and host startup files require a Unix host. |
| Installation prefix and diagnostics | Settings → Advanced shows the Unix host requirement. Android and iOS install via their native packages. Host `PREFIX`, `make install`, and the graphical launcher log require a Unix host outside the mobile sandbox. |
| Shared folders | Android uses the system grant for primary shared storage. iOS uses the Files picker for locally available folders from storage providers. Synchronization follows the chosen provider. |
| sh and gestures | Android exposes **bin sh 𐤔 +** through **More → Workspace tools → Show shell tools**. iOS keeps these controls in the bottom bar. Actions in `~/bin` can run from either input. `chroot` sets the current tab’s folder root. |
| Shell directories and prefix | Shared `~`, `@`, and `/` shortcuts. `@` is the tab’s working bookmark. `~` opens shared storage on Android when granted, or local documents on iOS and in the Android fallback. sh supports `cwat`, `cd @`, and editing files under `--prefix`, including `/.yhwh/etc/profile`. Shell aliases, saved actions, and folder-menu actions stay in app files. Host startup files, hooks, and native PATH require a Unix host. |
| Places and names | **New file** creates and opens `Nameless` in the working directory and numbers subsequent copies. **Add name** and **Places** are in the menu. A civilized place has `bin`, `lib`, and `etc`. **Places** enables its `bin` for script lookup on the device. The registry is `/.yhwh/etc/prefixes`. Bash imports and executable permissions require a Unix host. |
| Unix processes / PTYs | Mobile shell shortcuts open sh. Native PATH discovery, Bash startup, and interactive Codex require a Unix host process. |
| cvnt · Covenant | The command palette explains that the system root shell requires a Unix terminal with sudo. Android and iOS use the app interpreter. |
| Panel keys | On hardware keyboards, Alt+H focuses Files. Ctrl+B opens sh. Ctrl+1–9 and Alt+1–9 select workspace tabs. Settings → Hotkeys edits bindings, and Pane sizing sets the step. |
| /dev/llm | Shared shortcuts, `/name`, `/place`, offline workspace help, and local History. Open its manual from Settings → llm or Menu → /lib → Manuals. The forms create the same files and directories as desktop. Live agent sessions require a desktop or Shaddai host. Electronic Mail opens a draft in the device’s mail app. |
| Folder roots | Optional per-tab navigation into an existing folder using **Open folder as /**. |
| Sinai books, Horeb books and Fan mail | The command palette opens the shared lists and quotes offline. Links open in the platform browser. Editing these lists requires the source checkout. The mounted Man/God worlds and their filesystem overlays require a desktop host. |
| Offerings | Piece Offering prepares an email draft in the device’s mail app for a file in the workspace. Attach the file yourself. Burnt Offering shows the shared setup guide. Set a public Stripe Payment Link in Settings → Advanced to open checkout from Burnt Offering or Seed funding. |
| Nietzsche Family Circus | The shared panel sits beside the top-right document controls. Native builds fetch and decode the next pairing over HTTPS in the background. The browser preview links to the original site. |
| Desktop source-copy editing and process quit/reveal | Require desktop services/files, with explicit unavailable results or mobile equivalents |
| Three / Shaddai / company rehearsal | Three uses the shared graphical renderer. Shaddai presents the shared Unix settings, bindings, and editing commands through the host terminal. Company rehearsal has its own interface. |

Android and iOS manage app minimization and termination through the system app
switcher. The desktop Quit confirmation covers local terminal jobs. Mobile Quit
directs users to the app switcher.

**Android.** On Android 11 and later, tap **Grant shared storage access…** in
Files to open the system's All files access screen. Android 7–10 uses the
storage permission dialog. With the grant, Files and `~` start in primary
shared storage, normally `/sdcard`, and can edit notes and manage ordinary
folders such as Documents and Download. Android still controls access to
protected directories such as other apps’ data. **App files** in the menu or
the `/` shortcut opens the previous workspace. If shared storage is unavailable,
Files starts in the app workspace.

**iPhone and iPad.** `/` and `~` start in YHWH's writable Documents directory,
visible in Files → On My iPhone/iPad → Estrogen. Tap **Open folder…** in Files to
open a folder in place. Its name appears under `/` and the app remembers the
grant. Available locations and write access depend on the Files provider.

Set **Settings → Files & editor → Default directory** to start in a specific
accessible folder. The original app workspace keeps its paths and contents
on upgrades, including the older `YHWH` documents layout. Browser preview uses
Capacitor’s IndexedDB filesystem. Import copies into the current folder and
refuses existing destinations. Exports share the last saved file. Keep backups
of app-owned notes, which are removed when uninstalling the app.

Autosave is on by default, with a switch in Settings → Files & editor. Explicit
Save and Save as remain available. Normal document replacement/closing and app backgrounding flush autosave without a Save/Discard prompt. Conflicts pause autosave rather than overwriting
an external change. Recovery drafts pause autosave until reviewed and explicitly
saved. Recover a draft, review it, then save; if its disk version changed, normal conflict handling applies.
Draft recovery depends on available WebView storage and is not a backup system.

## Validation

`make check` covers path confinement, conflict handling, persistence,
binary safety, serialized mutations, shared build inputs, native configuration,
and real Chromium touch workflows for phone and tablet sizes. Set
`YHWH_CHROMIUM=/path/to/chrome` when needed; otherwise it uses Playwright's
Chromium or a system Chrome installation. Screenshots go to
`var/tmp/yhwh/mobile/screenshots`.

To run the Android layout checks on their own, run `make web`, then run
`node --preserve-symlinks --preserve-symlinks-main src/yhwh-mobile/test/ui.cjs --android-ux`
from `build/workspace`.

Browser tests do not substitute for native device tests. Before release compile
both projects and check system import/share, iOS Files integration, Android Back,
keyboard, safe areas, orientation, background/resume and OS-termination recovery
on devices or emulators. Native builds require the corresponding SDK toolchains.

The Obsidian plugin uses its host’s window, editor autosave and native viewers;
it does not take over fullscreen or install a Unix terminal. Its navigator offers
trash and both path-copy actions (absolute filesystem paths depend on the host).
Its desktop navigator accepts file/folder drops onto folders, breadcrumbs, the
`..` row and list background through Obsidian's vault file manager. Touch
dragging depends on the host; Rename or move remains available there.
Shaddai uses the host terminal’s full screen and provides conflict-protected
autosave, a source/reading toggle and independent shells in its app tabs.
Shaddai plays local images and videos in its terminal through mpv. Opening a
video can install mpv through the host package manager. Android and iOS use
their shared WebView media viewers.

## Prefix keyboard system

Hardware keyboards use the shared dispatcher and bundled bindings. Press F12,
Alt+?, or Ctrl+Alt+Shift+K to open Hotkeys. Find a command or shortcut to
add, disable, or restore a binding. Edits are ordinary `# yhwh-key` lines
in `/.global/etc/rc`. Open `/.rc` to edit the same file from the workspace root.
Shell pipelines, executable bindings, and external prefix files require a
desktop host. Closing the last mobile tab returns to Files.

Use **Add name** to create an ordinary directory, a civilized place, a plain file,
or a file under `bin`, `lib`, or `etc` in a writable location. The **all · Bash**
type creates a single definition in `lib/bash` with entry files in `bin` and
`etc`. Edit the definition in the shared editor and run it on your Unix host.
