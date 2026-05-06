# Blab iOS

Native Swift iOS client scaffold for Blab.

What is here:
- `Blab.xcodeproj` with app, unit test, and UI test targets
- `BlabApp/` for the application entry point and app-owned resources
- `Packages/` for local Swift packages shared across features
- `Config/` for checked-in `.xcconfig` files used by local development and release builds
- `scripts/` for CI-friendly build and test entry points

Initial package layout:
- `BlabCore` for models and app configuration
- `BlabUI` for shared SwiftUI building blocks
- `BlabFeatures` for feature-facing screens built on top of core and UI

Architecture slice:
- `BlabFeatures/AppDependencies.swift`, `BlabFeatures/AppModel.swift`, and `BlabFeatures/AppRootView.swift` establish app state, dependency injection, navigation, and a small room-timeline vertical slice.
- `iOS/Architecture.md` documents module boundaries and the path from the current in-memory scaffold to live API and realtime services.

Environment configuration:
- Debug builds point at `http://127.0.0.1:8081` by default for simulator development.
- Release builds point at `https://app.blab.gg` for TestFlight/App Store distribution.
- Custom runtime values are injected through build settings exposed as `BLAB_*` Info.plist keys.
- `iOS/Config/App.Version.xcconfig` is the shared marketing/build version source.
- `iOS/Config/App.Debug.xcconfig` is the main local-development config to edit as the app grows.

Open in Xcode:

```sh
open iOS/Blab.xcodeproj
```

Build from the command line:

```sh
xcodebuild -project iOS/Blab.xcodeproj -scheme BlabApp -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' build
```

CI-friendly shortcuts:

```sh
./iOS/scripts/build.sh
./iOS/scripts/test.sh
```

The test shortcut defaults to an iPhone 17 simulator using the latest installed iOS runtime. To use a
different installed runtime locally or in CI:

```sh
IOS_TEST_DESTINATION='platform=iOS Simulator,name=iPhone 17,OS=<version>' ./iOS/scripts/test.sh
```

Beta release shortcuts:

```sh
./iOS/scripts/release-preflight.sh
./iOS/scripts/bump-build.sh
./iOS/scripts/upload-testflight.sh
```

Use the `Publish iOS Beta` GitHub Actions workflow for repeatable TestFlight uploads from `main`.
See `docs/ios-beta-release.md` for GitHub setup, App Store metadata inputs, and the TestFlight runbook.
