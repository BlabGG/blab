# iOS Beta Release Runbook

This runbook covers the repeatable path for BLAB-51 beta delivery: release
configuration, App Store Connect inputs, TestFlight upload steps, and the
handoff checklist for future sessions.

## Release Configuration

| Setting | Value |
| --- | --- |
| Scheme | `BlabApp` |
| Bundle identifier | `gg.blab.app` |
| Apple team ID | `5SS3G9L53T` |
| Version source | `iOS/Config/App.Version.xcconfig` |
| TestFlight API base URL | `https://app.blab.gg` |
| Sentry project | `blab-gg/apple-ios` |
| Export options | `iOS/Config/ExportOptions.TestFlight.plist` |

`iOS/Config/App.Release.xcconfig` is the TestFlight/App Store configuration. It
uses production push entitlement settings, the production API host, Release
optimization, automatic signing, and the shared app version config.

## Preflight

Run this before every beta archive:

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

Every App Store Connect upload needs a unique build number. Increment the build
number before each TestFlight upload:

```sh
./iOS/scripts/bump-build.sh
```

For a new marketing version:

```sh
./iOS/scripts/bump-build.sh --marketing 0.2.0 --build 1
```

Commit the version bump with the release-prep changes so future sessions can see
what build number was shipped last.

## TestFlight Upload

### GitHub Actions

Preferred beta delivery runs through the `Publish iOS Beta` workflow instead of
GitHub Releases. Desktop releases already use repository releases, while iOS
builds are delivered through App Store Connect/TestFlight.

Configure a GitHub environment named `ios-beta` with these secrets:

| Secret | Purpose |
| --- | --- |
| `IOS_ASC_KEY_BASE64` | Base64-encoded App Store Connect API private key file. |
| `IOS_ASC_KEY_ID` | App Store Connect API key ID, for example `ABC123DEFG`. |
| `IOS_ASC_ISSUER_ID` | App Store Connect issuer ID UUID for the key. |
| `SENTRY_AUTH_TOKEN` | Sentry token allowed to upload dSYMs for `blab-gg/apple-ios`. |

Optionally configure `BLAB_SENTRY_DSN` as a GitHub environment variable or secret to enable runtime iOS telemetry for official TestFlight builds. Leave it unset to keep Sentry disabled in the app binary.

Use a Team API key from App Store Connect's `Users and Access` >
`Integrations` > `App Store Connect API` page. The key ID, issuer ID, and
downloaded `.p8` file must all come from the same key record. The workflow
validates this before running preflight so an invalid or revoked key fails
before any long Xcode work starts.

Encode the App Store Connect key for GitHub with:

```sh
base64 -i /path/to/AuthKey_ABC123DEFG.p8 | pbcopy
```

Publish a beta from GitHub:

```sh
gh workflow run release-ios-beta.yml \
  -f marketing_version=0.1.0 \
  -f run_ui_tests=true \
  -f run_launch_screenshots=false \
  -f archive_only=false \
  -f release_notes="Initial internal TestFlight build"
```

Leave `build_number` blank to use the GitHub Actions run number, which keeps
TestFlight build numbers unique without committing a version bump for each
upload.

### Local Upload

Prerequisites:

- The `gg.blab.app` app exists in App Store Connect.
- Xcode has access to the `5SS3G9L53T` Apple Developer team, or the environment
  provides an App Store Connect API key.
- `sentry-cli` is installed and authenticated through either the ignored
  `iOS/.sentryclirc` file or `SENTRY_AUTH_TOKEN` so Release dSYMs can upload.
- The Release API host at `https://app.blab.gg` is reachable.

Upload with a local Xcode account:

```sh
./iOS/scripts/upload-testflight.sh
```

Upload with an App Store Connect API key:

```sh
IOS_ASC_KEY_PATH=/path/to/AuthKey_ABC123DEFG.p8 \
IOS_ASC_KEY_ID=ABC123DEFG \
IOS_ASC_ISSUER_ID=00000000-0000-0000-0000-000000000000 \
BLAB_SENTRY_DSN=https://... \
./iOS/scripts/upload-testflight.sh
```

To stop after producing an `.xcarchive`:

```sh
IOS_ARCHIVE_ONLY=1 ./iOS/scripts/upload-testflight.sh
```

After upload, wait for processing in App Store Connect, add internal testers,
and include the current beta focus in "What to Test".

## App Store Connect Inputs

These inputs are ready to paste into App Store Connect and refine before external
TestFlight or App Store review.

| Field | Draft input |
| --- | --- |
| App name | Blab |
| Subtitle | Private voice and chat servers |
| Category | Social Networking |
| Content rights | Uses first-party app artwork and user-generated server content. Confirm before external review. |
| Support URL | TODO: public support/contact page |
| Marketing URL | TODO: public product page |
| Privacy Policy URL | TODO: public privacy policy |
| Keywords | chat,voice,server,community,messaging,rooms |
| Promotional text | A focused place for private communities to talk, listen, and stay in sync. |
| Description | Blab brings private community chat and voice rooms into a fast native iOS app. Join your servers, move between text channels, keep up with direct messages, and jump into voice spaces with the people you already know. |
| Beta review notes | This is an early TestFlight build for private Blab servers. Use the provided demo server URL and credentials, or create an account on the test server if enabled. Voice features require microphone permission. |
| Demo account | TODO: add tester server URL, username, and password before external beta review. |

Privacy inputs to confirm before external distribution:

| Data type | Current expectation |
| --- | --- |
| User content | Messages, uploaded avatars, server icons, server banners, and custom emoji can be stored by the selected Blab server. |
| Identifiers | User IDs, usernames, auth tokens, push tokens, and server membership identifiers are used for account and notification functionality. |
| Diagnostics | Crash, error, performance, and network diagnostics are sent to Sentry for the iOS app. |
| Audio | Voice room audio is transmitted for realtime chat. Confirm whether any server-side recording is enabled before review. |

Screenshot set to capture before external beta:

- Server switcher and room list.
- Text channel timeline with composer.
- Direct message view.
- Voice room controls.
- User settings or profile surface.

## Future Session Handoff

Start each release session with:

```sh
git status --short --branch
linear issue view BLAB-51 --no-comments
./iOS/scripts/release-preflight.sh
```

For each beta:

1. Confirm the intended tester-visible changes.
2. Bump `CURRENT_PROJECT_VERSION`.
3. Run the release preflight.
4. Archive and upload to TestFlight.
5. Verify the build processes in App Store Connect.
6. Launch the TestFlight build and confirm Sentry receives launch/network logs.
7. Record any follow-up issues in Linear before moving on.
