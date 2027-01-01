# FuZion Mobile App

A native Flutter mobile app (Android & iOS) for **FuZion** that connects directly to the live Vercel deployment (`https://fuzion-chat.vercel.app`) without requiring any changes to the web app or backend.

## Why this architecture?

FuZion's Vercel backend uses:
- Cookie-based `@clerk/nextjs` authentication
- Strict same-origin / `sec-fetch-site` checks on `/api/assistant`, `/api/agent`, `/api/push`, and `/api/research`
- Strict HTTPS `Origin` validation on the `/api/call-link` WebSocket call fallback
- Browser IndexedDB for TweetNaCl end-to-end encryption keys, local diary, and AI chat history
- Server-rendered inbox loading

Running the deployed web app inside a configured native Flutter WebView shell keeps **every feature working identically** — friends, E2E encrypted chats, communities, Discover, voice/video calls, WebSocket call relay, screen sharing, stickers, uploads, Developer & Gamer modes, AI Chat, live shared agents, Spotify player, Planner, and encrypted Diary — with zero backend modifications.

## Features

- Direct HTTPS connection to `https://fuzion-chat.vercel.app` (override with `--dart-define=FUZION_URL=...`)
- Branded dark launch screen & app icons generated from FuZion's official assets (`public/icon-512.png`, `public/maskable-512.png`)
- Native runtime permissions for camera, microphone (WebRTC calls), and OS notifications
- Native file & media picker for `<input type="file">` attachments (images, video, PDF, files)
- Fullscreen video/screen-share support & call wake lock
- Persistent cookies, `localStorage`, and `IndexedDB` (device E2E keys survive restarts)
- Smart URL routing: keeps FuZion, Clerk auth, Spotify OAuth, and UploadThing in-app; opens external links (`github.com`, `spotify:`, `vscode:`, `mailto:`, etc.) outside the app
- Offline detection & automatic reconnection via `connectivity_plus` with branded recovery UI
- Hardware back button navigation & double-back to exit
- Edge-to-edge dark system bars matching `#101222`

## Build & Run

From `mobile/`:

```sh
flutter pub get
flutter run
```

### Build Android APK

```sh
# Debug APK
flutter build apk --debug

# Release APK (uses debug keystore by default; configure signing in android/app/build.gradle.kts for Play Store)
flutter build apk --release
```

### Custom Vercel URL (optional)

```sh
flutter build apk --release --dart-define=FUZION_URL=https://your-preview.vercel.app
```

### Build iOS (requires macOS + Xcode)

```sh
flutter build ios --release
```

## Run Checks

```sh
flutter analyze
flutter test
```
