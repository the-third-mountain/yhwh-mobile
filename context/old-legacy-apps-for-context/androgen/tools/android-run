#!/bin/sh
set -eu

# GNU Make runs recursive recipes even in dry-run, question, or touch mode.
makeflags=${MAKEFLAGS-}
case ${makeflags%% *} in
    -*) ;;
    *[nqt]*) exit 0 ;;
esac

adb=$1
shift
if [ "$adb" = adb ] && ! command -v adb >/dev/null; then
    for sdk in "${ANDROID_HOME:-}" "${ANDROID_SDK_ROOT:-}"; do
        if [ -n "$sdk" ] && [ -x "$sdk/platform-tools/adb" ]; then
            adb=$sdk/platform-tools/adb
            break
        fi
    done
fi
if ! command -v "$adb" >/dev/null; then
    printf '%s\n' 'adb is required. Install Android platform-tools or set ADB to the adb executable.' >&2
    exit 1
fi

serial=${ANDROID_SERIAL:-}
if [ -z "$serial" ]; then
    if ! devices=$("$adb" devices -l); then
        printf '%s\n' 'Could not contact adb. Run adb devices -l from a terminal with access to your Android device.' >&2
        exit 1
    fi
    serial=$(printf '%s\n' "$devices" | awk '$2 == "device" { print $1 }')
    case $serial in
        '')
            printf '%s\n' 'No authorized Android device is online. Unlock your phone, authorize USB debugging, and check adb devices -l.' "$devices" >&2
            exit 1 ;;
        *'
'*)
            printf '%s\n' 'Multiple Android devices are online. Set ANDROID_SERIAL to one of the serials below.' "$serial" >&2
            exit 1 ;;
    esac
fi
if ! state=$("$adb" -s "$serial" get-state) || [ "$state" != device ]; then
    printf 'Android device %s is unavailable. Check adb devices -l.\n' "$serial" >&2
    exit 1
fi

package=com.thedynamiclinker.yhwh
activity=$package.MainActivity
apk_dir=var/tmp/yhwh/mobile

install_apk() {
    if [ ! -s "$1" ]; then
        printf 'Android build produced no APK at %s.\n' "$1" >&2
        return 1
    fi
    "$adb" -s "$serial" install -r "$1"
}

install_dev() {
    "$@" YHWH_ANDROID_SIDE_BY_SIDE=1
    if ! result=$(install_apk "$apk_dir/yhwh-dev-debug.apk" 2>&1); then
        printf '%s\n' "$result" >&2
        if printf '%s\n' "$result" | grep -Eiq 'INSTALL_FAILED_UPDATE_INCOMPATIBLE|signatures do not match'; then
            printf '%s\n' 'YHWH Dev also has a different signer. Build with its original signing key to update it in place.' >&2
        fi
        exit 1
    fi
    printf '%s\n' "$result"
    package=$package.dev
}

if [ "${YHWH_ANDROID_SIDE_BY_SIDE:-0}" = 1 ]; then
    install_dev "$@"
else
    "$@"
    if result=$(install_apk "$apk_dir/yhwh-debug.apk" 2>&1); then
        printf '%s\n' "$result"
    elif printf '%s\n' "$result" | grep -Eiq 'INSTALL_FAILED_UPDATE_INCOMPATIBLE|signatures do not match'; then
        printf '%s\n' "$result" 'The installed YHWH has a different signer. Installing YHWH Dev alongside it with a separate workspace.' >&2
        install_dev "$@"
    else
        printf '%s\n' "$result" >&2
        exit 1
    fi
fi

if ! result=$("$adb" -s "$serial" shell am start -S -W -a android.intent.action.MAIN \
    -c android.intent.category.LAUNCHER -n "$package/$activity" 2>&1) ||
    ! printf '%s\n' "$result" | grep -q '^Status: ok[[:space:]]*$'; then
    printf '%s\n' "$result" >&2
    printf 'Android could not confirm the launch. Check adb -s %s logcat -b crash -d.\n' "$serial" >&2
    exit 1
fi
printf '%s\n' "$result"
