.DEFAULT_GOAL := build

PREFIX ?= $(HOME)/.local
NODE ?= node
NPM ?= npm
ADB ?= adb
EL_SOURCE ?= $(CURDIR)/src/yhwh-el
EL_REPO ?= https://github.com/the-third-mountain/yhwh-el.git
EL_REF ?= master
APK_PUBLISHER_REPO ?= https://github.com/the-third-mountain/yhwh.git
APK_PUBLISHER_SOURCE ?= $(if $(wildcard ../yhwh/bin/publish-yhwh-apk),$(abspath ../yhwh),$(CURDIR)/src/yhwh)
APK_TOOLS_REPO ?= https://github.com/the-third-mountain/the-third-mountain.git
export YHWH_EL_SOURCE := $(abspath $(EL_SOURCE))

APK_DIR := var/tmp/yhwh/mobile
APK = $(APK_DIR)/yhwh$(if $(filter 1,$(YHWH_ANDROID_SIDE_BY_SIDE)),-dev)-debug.apk
NODE_LINK_FLAGS := --preserve-symlinks --preserve-symlinks-main

.PHONY: all deps web sync check build android-apk apk-publish publish-apk android-run install uninstall
all: build

deps: node_modules/.yhwh-ready
	@if test ! -d "$(EL_SOURCE)" && test "$(EL_SOURCE)" = "$(CURDIR)/src/yhwh-el"; then \
		mkdir -p src && git clone --depth 1 --branch "$(EL_REF)" -- "$(EL_REPO)" "$(EL_SOURCE)"; \
	fi
	@test -f "$(EL_SOURCE)/src/lib/paths.cjs" || { echo 'Set EL_SOURCE to a yhwh-el checkout.' >&2; exit 1; }

node_modules/.yhwh-ready: package.json package-lock.json
	@command -v "$(NPM)" >/dev/null || { echo 'YHWH Adam requires Node.js 22.12 or newer and npm.' >&2; exit 1; }
	"$(NPM)" ci
	touch "$@"

web: deps
	"$(NODE)" tools/prepare.cjs android build

sync: deps
	"$(NODE)" tools/prepare.cjs android sync

check: web
	"$(NODE)" --test test/android-run.test.cjs test/native.test.cjs
	cd build/workspace && "$(NODE)" $(NODE_LINK_FLAGS) --test src/yhwh-mobile/test/core.test.cjs
	cd build/workspace && "$(NODE)" $(NODE_LINK_FLAGS) src/yhwh-mobile/test/ui.cjs

build: android-apk

android-apk: sync
	@if test -f /etc/NIXOS && test -z "$${ANDROID_HOME}$${ANDROID_SDK_ROOT}" && command -v nix-shell >/dev/null; then \
		cd android && nix-shell ../shell.nix --run './gradlew assembleDebug -x :app:prepareYhwhWeb'; \
	else \
		test -n "$${ANDROID_HOME}$${ANDROID_SDK_ROOT}" || { echo 'Install Android SDK platform 36 and set ANDROID_HOME or ANDROID_SDK_ROOT.' >&2; exit 1; }; \
		cd android && ./gradlew assembleDebug -x :app:prepareYhwhWeb; \
	fi
	mkdir -p "$(APK_DIR)"
	cp android/app/build/outputs/apk/debug/app-debug.apk "$(APK)"

apk-publish: override export YHWH_ANDROID_SIDE_BY_SIDE = 0
apk-publish: android-apk
	@if test ! -e "$(APK_PUBLISHER_SOURCE)" && test "$(APK_PUBLISHER_SOURCE)" = "$(CURDIR)/src/yhwh"; then \
		mkdir -p src && git clone --depth 1 --branch master -- "$(APK_PUBLISHER_REPO)" "$(APK_PUBLISHER_SOURCE)"; \
	fi
	@test -x "$(APK_PUBLISHER_SOURCE)/bin/publish-yhwh-apk" || { echo 'Set APK_PUBLISHER_SOURCE to a yhwh checkout with bin/publish-yhwh-apk.' >&2; exit 1; }
	@if test "$(APK_PUBLISHER_SOURCE)" = "$(CURDIR)/src/yhwh" && test ! -e src/the-third-mountain; then \
		git clone --depth 1 --branch master -- "$(APK_TOOLS_REPO)" src/the-third-mountain; \
	fi
	"$(APK_PUBLISHER_SOURCE)/bin/publish-yhwh-apk" adam "$(APK)"

publish-apk: apk-publish

android-run:
	+@tools/android-run "$(ADB)" $(MAKE) android-apk

install: android-apk
	install -Dm755 bin/yhwh-adam "$(DESTDIR)$(PREFIX)/bin/yhwh-adam"
	install -Dm644 "$(APK)" "$(DESTDIR)$(PREFIX)/share/yhwh-adam/yhwh-adam-debug.apk"

uninstall:
	rm -f "$(DESTDIR)$(PREFIX)/bin/yhwh-adam" "$(DESTDIR)$(PREFIX)/share/yhwh-adam/yhwh-adam-debug.apk"
