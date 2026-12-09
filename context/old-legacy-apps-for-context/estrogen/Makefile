.DEFAULT_GOAL := build

PREFIX ?= $(HOME)/.local
NODE ?= node
EL_SOURCE ?= $(CURDIR)/src/yhwh-el
ADAM_SOURCE ?= $(CURDIR)/src/yhwh-adam
ADAM_REPO ?= https://github.com/the-third-mountain/yhwh-adam.git
ADAM_REF ?= master
export YHWH_EL_SOURCE := $(abspath $(EL_SOURCE))
export YHWH_ADAM_SOURCE := $(abspath $(ADAM_SOURCE))
APP := build/ios/Build/Products/Debug-iphonesimulator/App.app
PROJECT := ios/App/App.xcodeproj

.PHONY: deps web sync check build install uninstall
deps:
	@if test ! -d "$(EL_SOURCE)" && test "$(EL_SOURCE)" = "$(CURDIR)/src/yhwh-el"; then \
		mkdir -p src && git clone --depth 1 --branch "$(EL_REF)" -- "$(EL_REPO)" "$(EL_SOURCE)"; \
	fi
	@if test ! -d "$(ADAM_SOURCE)" && test "$(ADAM_SOURCE)" = "$(CURDIR)/src/yhwh-adam"; then \
		mkdir -p src && git clone --depth 1 --branch "$(ADAM_REF)" -- "$(ADAM_REPO)" "$(ADAM_SOURCE)"; \
	fi
	@test -f "$(ADAM_SOURCE)/tools/prepare.cjs" || { echo 'Set ADAM_SOURCE to a yhwh-adam checkout.' >&2; exit 1; }
	$(MAKE) -C "$(ADAM_SOURCE)" deps EL_SOURCE="$(EL_SOURCE)" EL_REPO="$(EL_REPO)" EL_REF="$(EL_REF)"

EL_REPO ?= https://github.com/the-third-mountain/yhwh-el.git
EL_REF ?= master

web: deps
	"$(NODE)" "$(ADAM_SOURCE)/tools/prepare.cjs" ios build

sync: deps
	"$(NODE)" "$(ADAM_SOURCE)/tools/prepare.cjs" ios sync

build:
	@command -v xcodebuild >/dev/null || { echo 'YHWH Eve requires macOS with Xcode 26 or newer.' >&2; exit 1; }
	$(MAKE) sync
	xcodebuild -project "$(PROJECT)" -scheme App -configuration Debug -sdk iphonesimulator \
		-destination 'generic/platform=iOS Simulator' -derivedDataPath build/ios CODE_SIGNING_ALLOWED=NO build

install: build
	mkdir -p "$(DESTDIR)$(PREFIX)/bin" "$(DESTDIR)$(PREFIX)/share/yhwh-eve"
	install -m755 bin/yhwh-eve "$(DESTDIR)$(PREFIX)/bin/yhwh-eve"
	ditto "$(APP)" "$(DESTDIR)$(PREFIX)/share/yhwh-eve/App.app"

uninstall:
	rm -f "$(DESTDIR)$(PREFIX)/bin/yhwh-eve"
	rm -rf "$(DESTDIR)$(PREFIX)/share/yhwh-eve/App.app"

check: web
	"$(NODE)" --test test/native.test.cjs
