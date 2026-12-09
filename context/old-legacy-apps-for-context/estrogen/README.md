# Estrogen for iPhone and iPad

Estrogen wraps the YHWH workspace as an iOS/iPadOS app. It shares the renderer,
assets and workspace models from [El](https://github.com/the-third-mountain/yhwh-el)
and the native WebView adapter from [Adam](https://github.com/the-third-mountain/yhwh-adam).
Open folders in place from Files. Estrogen remembers folder access across launches.

Run `make web` to build the shared UI and `make check` for the configuration
checks. `make sync` copies the UI into `ios/App` and resolves Capacitor plugins.
The source dependencies are cloned under `src/`. Set `ADAM_SOURCE` and
`EL_SOURCE` to use existing checkouts.

On macOS with Xcode 26 or newer, run `make build` to compile an unsigned
simulator build. `make install` installs the app bundle and `yhwh-eve` command.
With a simulator booted, `yhwh-eve --simulator` opens the installed bundle.
For a physical device, open `ios/App/App.xcodeproj`, select your Apple
development team and build with a signing profile. Estrogen targets iOS/iPadOS 16
or newer.

Xcode's first build phase refreshes the shared UI, so builds pick up source
changes. Run `make sync` after changing native plugins. See the Adam README for
the mobile platform behavior and shared workspace limitations.
