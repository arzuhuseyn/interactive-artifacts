export UV_CACHE_DIR := $(CURDIR)/.cache/uv
PY := .venv/bin/python -B
.PHONY: setup test check smoke build verify doctor preview player cli test-cli

setup:
	uv sync --locked

doctor:
	uv --version
	uv python find 3.12
	node --version
	cargo --version
	sw_vers
	xcrun swiftc --version
	xcrun --show-sdk-version

check: setup
	$(PY) tools/check.py fixtures/gravity.ia fixtures/capacity.ia
	$(PY) tools/test.py

smoke:
	node tools/smoke.cjs
	node tools/test_network.cjs
	node tools/test_frame_input.cjs
	node tools/test_recovery.cjs

build: setup
	$(PY) tools/build.py

verify: build
	$(PY) tools/reproduce.py

RUST_PROFILE ?= debug
# Rust panic locations can embed the absolute Cargo registry and checkout paths.
RELEASE_ENV = RUSTFLAGS="$(RUSTFLAGS) --remap-path-prefix=$(HOME)=/build --remap-path-prefix=$(CURDIR)=/src"

RUST_FLAGS = $(if $(filter release,$(RUST_PROFILE)),--release)
cli:
	$(if $(filter release,$(RUST_PROFILE)),$(RELEASE_ENV)) cargo build --locked $(RUST_FLAGS)

test-cli: setup cli
	$(PY) tools/test_cli.py
	$(PY) tools/test_author.py
	$(PY) tools/test_publishing.py
	node sdk/test.js
	node windows/test.cjs
	node release/test.mjs
	$(PY) tools/test_reader.py
	$(PY) tools/test_projects.py
	$(PY) tools/test_web_profile.py
	$(PY) tools/test_site_import.py
	cargo test --locked -p iactl --lib
	$(PY) tools/test_html.py
	$(PY) tools/test_assets.py
	$(PY) tools/test_media.py
	node tools/test_transport.cjs
	node tools/test_site.cjs

test: check verify smoke test-cli

APP = .build/IA Player.app
PLAYER_INFO = macos/Info.plist

CONNECTED = $(APP)/Contents/XPCServices/local.ia.player.connected.xpc
LAUNCHER = $(APP)/Contents/XPCServices/local.ia.player.launcher.xpc
ACCESS = $(APP)/Contents/XPCServices/local.ia.player.access.xpc
VIDEO = $(APP)/Contents/Helpers/IA Video.app
player: chromium-engine
	mkdir -p .build
	@if test -d "$(APP)/Contents/Resources/Examples"; then mv "$(APP)" "$$(mktemp -d .build/legacy.XXXXXX)/player.bundle"; fi
	mkdir -p "$(APP)/Contents/MacOS" "$(APP)/Contents/Helpers"
	@if test -d "$(APP)/Contents/Helpers/IA Playback.app"; then mv "$(APP)/Contents/Helpers/IA Playback.app" "$$(mktemp -d .build/old-engine.XXXXXX)/engine.bundle"; fi
	@if test -d "$(LAUNCHER)"; then mv "$(LAUNCHER)" "$$(mktemp -d .build/old-engine.XXXXXX)/launcher.bundle"; fi
	mkdir -p "$(LAUNCHER)/Contents/MacOS" "$(LAUNCHER)/Contents/Helpers"
	ditto ".build/IA Playback.app" "$(LAUNCHER)/Contents/Helpers/IA Playback.app"
	cp macos/engine/Info.plist "$(LAUNCHER)/Contents/"
	$(SWIFTC) -parse-as-library macos/engine/*.swift -o "$(LAUNCHER)/Contents/MacOS/IAEngine"
	codesign --force --options runtime --sign - --entitlements macos/engine/Launcher.entitlements "$(LAUNCHER)"
	@if test -d "$(CONNECTED)"; then mv "$(CONNECTED)" "$$(mktemp -d .build/old-engine.XXXXXX)/connected.bundle"; fi
	mkdir -p "$(CONNECTED)/Contents/MacOS" "$(CONNECTED)/Contents/Helpers"
	ditto ".build/IA Playback.app" "$(CONNECTED)/Contents/Helpers/IA Playback.app"
	sed 's/local.ia.player.launcher/local.ia.player.connected/g' macos/engine/Info.plist > "$(CONNECTED)/Contents/Info.plist"
	cp "$(LAUNCHER)/Contents/MacOS/IAEngine" "$(CONNECTED)/Contents/MacOS/"
	codesign --force --options runtime --sign - --entitlements macos/engine/Connected.entitlements "$(CONNECTED)"
	mkdir -p "$(ACCESS)/Contents/MacOS"
	cp macos/access/Info.plist "$(ACCESS)/Contents/"
	$(SWIFTC) -parse-as-library macos/access/*.swift -o "$(ACCESS)/Contents/MacOS/IAAccess"
	codesign --force --options runtime --sign - --entitlements macos/access/Access.entitlements "$(ACCESS)"
	mkdir -p "$(VIDEO)/Contents/MacOS"
	cp macos/video/Info.plist "$(VIDEO)/Contents/"
	$(SWIFTC) -parse-as-library macos/video/*.swift -o "$(VIDEO)/Contents/MacOS/IAVideo"
	codesign --force --options runtime --sign - --entitlements macos/video/Video.entitlements "$(VIDEO)"
	cp $(PLAYER_INFO) "$(APP)/Contents/Info.plist"
ifdef MACOSX_DEPLOYMENT_TARGET
	plutil -replace LSMinimumSystemVersion -string "$(MACOSX_DEPLOYMENT_TARGET)" "$(APP)/Contents/Info.plist"
endif
	mkdir -p "$(APP)/Contents/Resources"
	cp LICENSE THIRD_PARTY_NOTICES.md runtime/QuickJS-LICENSE runtime/rquickjs-LICENSE macos/Player.icns "$(APP)/Contents/Resources/"
	python3 -B tools/notices.py "$(APP)/Contents/Resources/RUST-NOTICES.txt"
	$(SWIFTC) -O -whole-module-optimization $(DISP)/Contract.swift $(DISP)/Supervisor.swift $(DISP)/SceneModel.swift $(DISP)/Surface.swift macos/engine/Protocol.swift $(DISP)/Playback.swift $(DISP)/Backups.swift $(DISP)/Permissions.swift macos/video/VideoTarget.swift macos/access/AccessURL.swift $(DISP)/Import.swift $(DISP)/Interactive.swift macos/thumbnail/Cover.swift macos/Brand.swift $(DISP)/Chrome.swift $(DISP)/Gallery.swift $(DISP)/DocumentUI.swift $(DISP)/Player.swift -o "$(APP)/Contents/MacOS/IA Player"
	cp target/$(RUST_PROFILE)/ia-runtime "$(APP)/Contents/Helpers/IARuntime"
	codesign --force --options runtime --sign - --entitlements $(DISP)/Worker.entitlements "$(APP)/Contents/Helpers/IARuntime"
	cp target/$(RUST_PROFILE)/ia-reader "$(APP)/Contents/Helpers/IAReader"
	codesign --force --options runtime --sign - --entitlements $(DISP)/Worker.entitlements "$(APP)/Contents/Helpers/IAReader"
	codesign --force --options runtime --sign - --entitlements $(DISP)/Player.entitlements "$(APP)"
	codesign --verify --deep --strict "$(APP)"

preview: player
	open -n "$(APP)"

DISP = macos/disposable
SWIFTC = xcrun swiftc -module-cache-path .build/modules
ifdef MACOSX_DEPLOYMENT_TARGET
SWIFTC += -target "$$(uname -m)-apple-macosx$(MACOSX_DEPLOYMENT_TARGET)"
else
THUMB_TARGET = -target "$$(uname -m)-apple-macosx$$(sw_vers -productVersion | cut -d. -f1).0"
endif
PROBE = .build/IAWorkerTest.app
.PHONY: worker-scripts worker-test-app test-worker
worker-scripts: setup
	mkdir -p .build
	$(PY) tools/embed.py > .build/WorkerScripts.swift

worker-test-app: worker-scripts
	cargo build --locked -p ia-runtime --features audit --target-dir .build/runtime-audit
	mkdir -p "$(PROBE)/Contents/MacOS" "$(PROBE)/Contents/Helpers"
	cp .build/runtime-audit/debug/ia-runtime "$(PROBE)/Contents/Helpers/IARuntime"
	codesign --force --options runtime --sign - --entitlements $(DISP)/Worker.entitlements "$(PROBE)/Contents/Helpers/IARuntime"
	sed 's/IA Player/IAWorkerTest/g;s/local.ia.iaplayer/local.ia.workertest/g' macos/Info.plist > "$(PROBE)/Contents/Info.plist"
	$(SWIFTC) -D AUDIT $(DISP)/Contract.swift $(DISP)/Worker.swift $(DISP)/WorkerAudit.swift .build/WorkerScripts.swift -o "$(PROBE)/Contents/Helpers/IAWorker"
	$(SWIFTC) $(DISP)/Contract.swift $(DISP)/Supervisor.swift $(DISP)/Audit.swift -o "$(PROBE)/Contents/MacOS/IAWorkerTest"
	codesign --force --options runtime --sign - --entitlements $(DISP)/Worker.entitlements "$(PROBE)/Contents/Helpers/IAWorker"
	codesign --force --options runtime --sign - --entitlements $(DISP)/Player.entitlements "$(PROBE)"
	codesign --verify --deep --strict "$(PROBE)"

test-worker: worker-test-app player
	$(PY) tools/test_worker.py

IMPORT_TEST = .build/IAImportTest.app
.PHONY: import-test-app test-import
import-test-app: player
	mkdir -p "$(IMPORT_TEST)/Contents/MacOS" "$(IMPORT_TEST)/Contents/Helpers" "$(IMPORT_TEST)/Contents/Resources"
	sed 's/IA Player/IAImportTest/g;s/local.ia.iaplayer/local.ia.importtest/g' macos/Info.plist > "$(IMPORT_TEST)/Contents/Info.plist"
	@if test -d "$(IMPORT_TEST)/Contents/Helpers/IA Playback.app"; then mv "$(IMPORT_TEST)/Contents/Helpers/IA Playback.app" "$$(mktemp -d .build/old-engine.XXXXXX)/engine.bundle"; fi
	ditto "$(CONNECTED)" "$(IMPORT_TEST)/Contents/XPCServices/local.ia.player.connected.xpc"
	ditto "$(LAUNCHER)" "$(IMPORT_TEST)/Contents/XPCServices/local.ia.player.launcher.xpc"
	ditto "$(VIDEO)" "$(IMPORT_TEST)/Contents/Helpers/IA Video.app"
	$(SWIFTC) -D IMPORT_TEST -parse-as-library macos/video/*.swift -o "$(IMPORT_TEST)/Contents/Helpers/IA Video.app/Contents/MacOS/IAVideo"
	codesign --force --options runtime --sign - --entitlements macos/video/Video.entitlements "$(IMPORT_TEST)/Contents/Helpers/IA Video.app"
	ditto "$(ACCESS)" "$(IMPORT_TEST)/Contents/XPCServices/local.ia.player.access.xpc"
	cp "$(APP)/Contents/Helpers/IARuntime" "$(APP)/Contents/Helpers/IAReader" "$(IMPORT_TEST)/Contents/Helpers/"
	cp examples/*.ia fixtures/score.ia fixtures/counter.ia fixtures/access.ia fixtures/connected.ia fixtures/forms.ia "$(IMPORT_TEST)/Contents/Resources/"
	mkdir -p "$(IMPORT_TEST)/Contents/Resources/publishing"
	python3 -B tools/test_state.py "$(IMPORT_TEST)/Contents/Resources/publishing"
	IA_TEST_FIXTURE="$(IMPORT_TEST)/Contents/Resources/publishing/signed.ia" python3 -B tools/test_publishing.py
	python3 -B tools/maximum_fixture.py "$(IMPORT_TEST)/Contents/Resources/maximum.ia"
	target/debug/ia-reader < examples/gust.ia > "$(IMPORT_TEST)/Contents/Resources/reply.json"
	$(SWIFTC) $(DISP)/Contract.swift $(DISP)/Supervisor.swift $(DISP)/SceneModel.swift $(DISP)/Import.swift $(DISP)/Interactive.swift macos/thumbnail/Cover.swift macos/Brand.swift $(DISP)/Chrome.swift $(DISP)/Gallery.swift $(DISP)/DocumentUI.swift $(DISP)/Surface.swift macos/engine/Protocol.swift $(DISP)/Playback.swift $(DISP)/Backups.swift $(DISP)/Permissions.swift macos/video/VideoTarget.swift macos/access/AccessURL.swift -D IMPORT_TEST $(DISP)/Player.swift $(DISP)/ImportTests.swift -o "$(IMPORT_TEST)/Contents/MacOS/IAImportTest"
	codesign --force --options runtime --sign - --entitlements $(DISP)/Player.entitlements "$(IMPORT_TEST)"
	codesign --verify --deep --strict "$(IMPORT_TEST)"

test-import: import-test-app
	$(PY) tools/test_import.py

.PHONY: finder-app
finder-app:
	$(MAKE) player APP=".build/finder/IA Player.app" PLAYER_INFO=macos/Finder.plist
	$(MAKE) finder-thumbnail

.PHONY: chromium-setup chromium-app chromium-lab test-chromium
chromium-setup:
	mkdir -p .build
	cd chromium && npm ci --ignore-scripts --no-fund --no-audit && node fetch-mas.cjs

.PHONY: chromium-engine
chromium-engine: cli
	@test -f chromium/node_modules/electron/package.json || $(MAKE) chromium-setup
	python3 -B chromium/build.py --player $(RUST_FLAGS)

chromium-app: cli
	python3 -B chromium/build.py

chromium-lab: chromium-app
	python3 -Bu chromium/launch.py

test-chromium: chromium-app
	python3 -Bu chromium/launch.py --qualify

.PHONY: mcp-setup test-mcp
mcp-setup: cli
	cd mcp-server && npm ci --ignore-scripts --no-fund --no-audit

test-mcp: cli
	cd mcp-server && npm test

.PHONY: icon
icon:
	mkdir -p .build/Player.iconset
	$(SWIFTC) $(DISP)/SceneModel.swift macos/thumbnail/Cover.swift macos/Brand.swift tools/icon.swift -o .build/icon-builder
	mkdir -p .build/Artifact.iconset
	.build/icon-builder .build/Player.iconset
	cp .build/Player.iconset/icon_128x128@2x.png site/mark.png
	.build/icon-builder .build/Artifact.iconset --document
	iconutil -c icns .build/Artifact.iconset -o .build/Artifact.icns
	iconutil -c icns .build/Player.iconset -o .build/Player.icns

.PHONY: install docs
install: finder-app
	bash tools/install.sh

WASM_TOOLCHAIN ?= 1.95.0
.PHONY: site test-site candidate
site: setup
	$(RELEASE_ENV) RUSTC="$$(rustup which --toolchain $(WASM_TOOLCHAIN) rustc)" rustup run $(WASM_TOOLCHAIN) cargo build --locked --release -p ia-web-reader --target wasm32-unknown-unknown
	$(PY) tools/site.py

docs: site
	python3 -m http.server --bind 127.0.0.1 --directory .build/site 8080

test-site: site cli
	$(PY) tools/test_site_metadata.py
	node tools/test_site.cjs
	node tools/test_web_reader.cjs
	$(PY) tools/test_web_projects.py

.PHONY: beta-app beta-dmg
beta-app:
	test "$$(uname -m)" = arm64
	MACOSX_DEPLOYMENT_TARGET=15.0 $(MAKE) RUST_PROFILE=release finder-app

beta-dmg: beta-app
	python3 release/candidate.py --beta

candidate:
	$(MAKE) RUST_PROFILE=release finder-app
	python3 release/candidate.py

FINDER = .build/finder/IA Player.app
THUMB = $(FINDER)/Contents/PlugIns/IAThumbnail.appex
THUMB_SRC = macos/Brand.swift $(DISP)/SceneModel.swift $(DISP)/Import.swift macos/thumbnail/Cover.swift
.PHONY: finder-thumbnail
finder-thumbnail: cli
	mkdir -p "$(THUMB)/Contents/MacOS"
	cp macos/thumbnail/Info.plist "$(THUMB)/Contents/"
	cp macos/Artifact.icns "$(FINDER)/Contents/Resources/"
	$(SWIFTC) $(THUMB_TARGET) -D THUMBNAIL -import-objc-header macos/thumbnail/Bridge.h -application-extension -parse-as-library -Xlinker -e -Xlinker _NSExtensionMain $(THUMB_SRC) macos/thumbnail/Provider.swift target/$(RUST_PROFILE)/libia_preview.a -o "$(THUMB)/Contents/MacOS/IAThumbnail"
	codesign --force --options runtime --sign - --entitlements macos/thumbnail/Thumbnail.entitlements "$(THUMB)"
	codesign --force --options runtime --sign - --entitlements $(DISP)/Player.entitlements "$(FINDER)"
	codesign --verify --deep --strict "$(FINDER)"

.PHONY: test-thumbnails
test-thumbnails:
	mkdir -p .build
	$(SWIFTC) -parse-as-library tools/thumbnail-test.swift -o .build/thumbnail-test
	.build/thumbnail-test examples/*.ia

.PHONY: test-access
test-access:
	mkdir -p .build
	$(SWIFTC) -parse-as-library tools/access-test.swift macos/video/VideoTarget.swift macos/access/AccessURL.swift macos/access/WebRequest.swift -o .build/access-test
	.build/access-test

.PHONY: test-storage
test-storage: chromium-app
	python3 -B tools/test_state.py
	".build/IA Chromium Lab.app/Contents/MacOS/Electron" --self-test --state-test=write
	".build/IA Chromium Lab.app/Contents/MacOS/Electron" --self-test --state-test=read
