# Blab iOS Architecture

`BLAB-28` sets the initial native app shape around SwiftUI, Observation, async/await, and protocol-backed services.

## Module boundaries

- `BlabApp/`
  - Owns the application entry point and scene lifecycle.
  - Creates the long-lived `AppModel` and injects top-level dependencies.
- `BlabCore/`
  - Holds environment configuration and domain models shared across features.
  - Keeps naming aligned with the existing web/server contracts: `SavedServer`, `ServerBootstrap`, `Room`, `Conversation`, `Message`, `RoomUnread`, `ServerSettings`.
- `BlabUI/`
  - Holds reusable SwiftUI components that should stay free of feature-specific state.
- `BlabFeatures/`
  - Owns app state, routing, feature coordinators, and feature screens.
  - Talks to the outside world only through protocols such as `SessionStore` and `ServerService`.

## State and dependency flow

- `AppModel` is the top-level observable state container.
- `AppDependencies` injects environment data plus service protocols.
- Views render from `AppModel` and trigger async intents such as `start()`, `selectServer(_:)`, `selectRoom(_:)`, and `sendDraft()`.
- Services return domain models from `BlabCore`; views never decode transport payloads directly.

## Routing pattern

- `AppRoute` is the canonical navigation state.
- The current slice uses `AppRoute.room(serverID:roomID:)`.
- As the app grows, auth, server setup, thread, settings, and voice routes can layer onto the same route enum instead of scattering navigation state across views.

## Service boundaries

- `SessionStore`
  - Restores persisted server identities and auth material.
  - Future live implementation should move token persistence into Keychain-backed storage.
- `ServerService`
  - Provides the server bootstrap aggregate, room timelines, and message send actions.
  - Future live implementation should compose REST bootstrap loading with separate global and per-room realtime streams.

## Vertical slice in place now

- Restore one saved server from injected storage.
- Load a server bootstrap aggregate.
- Render category-grouped text channels plus direct messages.
- Open a room timeline.
- Send a message through an async service call and reflect the result in UI state.

## Next live steps

1. Replace `InMemorySessionStore` with persisted multi-server storage plus Keychain token handling.
2. Replace `InMemoryServerService` with a live API client shaped around the existing `/auth/me`, `/rooms`, `/categories`, `/conversations`, `/read-positions`, `/mention-counts`, and `/rooms/:roomId/messages` contracts.
3. Add separate global-events and room-realtime services so unread counts and new messages stream into `AppModel` without changing view code.
