# iOS Build and Release Notes

This public repository supports local iOS development, simulator builds, and CI
preflight checks. Official Blab TestFlight and App Store releases are produced
from private release automation outside this repository.

## Local Preflight

Run the same build and test checks used before an official release:

```sh
./iOS/scripts/release-preflight.sh
```

The preflight runs Swift package tests, app unit tests, the primary UI smoke
test, and a Release simulator build. For a quicker local check while iterating:

```sh
IOS_SKIP_UI_SMOKE=1 ./iOS/scripts/release-preflight.sh
```

To include the launch screenshot matrix:

```sh
IOS_RUN_LAUNCH_SCREENSHOTS=1 ./iOS/scripts/release-preflight.sh
```

## Versioning

The shared app version is stored in `iOS/Config/App.Version.xcconfig`.
Maintainers can update it with:

```sh
./iOS/scripts/bump-build.sh
```

For a new marketing version:

```sh
./iOS/scripts/bump-build.sh --marketing 0.2.0 --build 1
```

## Official Releases

Official signed archives, TestFlight uploads, signing assets, App Store Connect
credentials, Sentry release upload tokens, and release runbooks live in private
Blab operations infrastructure. The public repository intentionally does not
contain GitHub Actions workflows that can publish to Blab-controlled services.
