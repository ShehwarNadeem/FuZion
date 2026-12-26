# FuZion

FuZion opens on Friends. Use a friend’s username with or without @
to send a request. Once accepted, friends can chat, send Spark stickers,
make audio and video calls, and share a screen. Communities are optional.
Create one and share its invite code to bring people into the general chat.

Open your profile menu → Account & security to manage your profile and security. Select Install
FuZion in Preferences or on the sign-in screen to add the web app to your
phone. Messages and calls require an internet connection.

## Modes

FuZion opens in Developer mode. Select the gamepad in the header for Gamer
mode, or the code icon to return. Both modes share chats, friends and
communities. The three buttons in the Gamer banner switch artwork. In the
profile menu, open Settings to customize your palette and chat background.
The smile button in chat opens Spark, Arcade, Dev and Paws stickers.

Developer mode includes an Integrations panel.

- Projects groups shortcuts by editor. Save an absolute folder path under VS Code,
  Cursor, Windsurf or PyCharm. Local launches require the desktop app and its URL
  handler. JetBrains Toolbox needs to know the PyCharm project by folder name.
  VS Code also supports GitHub links. Recent and Most opened count launch clicks.
- Planner is also available directly from Gamer mode. Schedule gaming sessions,
  alarms, timers and reminders here. Keep FuZion open for alerts. Browser
  suspension can delay them. The diary saves one entry per date. Text and mood
  are encrypted locally using your browser's device key. Dates remain visible
  in browser storage. Entries stay on that device and clearing site data
  removes them. Anyone with access to the signed-in browser can read them.
- Spotify opens a floating mini player. Paste a track, album or playlist link for
  embedded playback, or link a profile for playback control and track search.
- Format JSON locally and pin HTTPS shortcuts to your developer tools.
- In Integrations → AI chat, choose a compatible provider. Enter a trusted HTTPS
  or loopback endpoint ending in `/chat/completions`, its model ID and the key
  it requires. The provider must allow requests from this site's origin.
  LM Studio uses port 1234 by default. The separate FuZion local adapter preset
  requires an adapter already running on port 1235 and its own key.

Type `**bold**` in messages to emphasize text. Backticks preserve inline code.
Under **Settings → Preferences**, pick an icon for the header and intro, a
launch animation, Spring or Calm transitions and sounds for messages, calls
and startup. Your device controls sounds for background push notifications.

## AI Chat

Select **Integrations → AI chat** in Developer mode to connect. Use the pencil
in Messages to change the AI's name, personality or picture. Try Quick for
a short response, Reviewer for code or Duo for gaming. Compatible direct
providers can stream replies. The local adapter and shared agents return
completed replies. The conversation
stays available in both modes after reload. Disconnect unlinks it from your
account. Clear chat only removes conversation history on this device.

FuZion stores the provider label, model ID, display name and portrait on the
account. The custom URL, key, personality and history are encrypted in browser
storage using this profile's device key. Use only a trusted browser and a
restricted key. Someone with access to your browser profile may use the key.
Another device needs its own credentials. Clearing site data removes local
history. Other devices check the account link on load and window focus.

Requests go directly to the selected provider. They include the AI profile,
a FuZion guide, the date, recent messages and short excerpts of older turns.
For trend questions or when Trends is on, FuZion also supplies recent titles
from Hacker News, Steam top sellers and English Wikipedia pageviews. The feeds
receive no question text. Check the source links for details. This is a
snapshot of popular topics.

Choose **Web** in AI Chat or Shared AI to search with the next message (up
to 220 characters). FuZion sends search terms to Google News, Wikipedia and
Openverse. Use public keywords only. The results include dated headlines,
reference extracts and linked images where available. Open the numbered
links to check the evidence. A shared search also sends the results to the
host and their model. The search services receive no attachments, previous
turns or private library entries.

Under **AI tools**, leave the MCP URL empty to discover the built-in
web_search, search_library and local_time tools. Add reference documents
to retrieve relevant passages in personal chats. Private references stay
out of shared sessions.

Choose **Image** to generate new artwork. The updated Windows adapter uses
the same authenticated loopback connection for Qwen and SD-Turbo. Its
optional image route POST /v1/images/generations calls scripts/local-art.cjs
with the local engine directory containing engine/sd-cli.exe, the SD-Turbo
checkpoint sd_turbo.safetensors and the full TAESD weights taesd.safetensors.
The image engine runs on demand on the CPU. An explicit image endpoint
in AI tools takes priority. Hosts must enable images per shared session.

### Share AI with a friend

Choose **AI Chat → Share AI → Share live agent**. Pick a friend and a limit
(5 to 500 questions and 15 minutes to 24 hours), approve usage and send the
invite. Keep FuZion open on the hosting device with the model running.
Your friend taps **Open agent chat** in the DM and can return from **Shared AI**
in Messages. They can use another network without installing the model,
entering credentials or opening any ports. **Send setup only** still lets
them configure the same model independently.

The host browser runs each request using its configured provider, API key
and a snapshot of the agent's name, picture and personality. This may consume
paid quota. The guest has a separate conversation with its own context.
The host device and provider can read guest prompts. Only share agents
without secrets in their instructions, privileged tools or private data.

The relay checks membership, turn order, expiry and host presence. It stores
device-encrypted exchanges separately from DMs. Either participant can end
the session. Ending deletes the relay record. Reloading or closing the host
tab stops processing. If a device disappears unexpectedly, invites may remain
visible until expiry. Expired records are cleared on access or the next share.

## Spotify setup

Open **Integrations → Spotify**, paste a Spotify share link, select **Open
player** and press Play. Save playlist links under **My playlists**. The
embedded player works without setting up a Spotify developer app. For optional
linked playback, expand **Link Spotify Premium**. Embeds may play previews.
For mobile background audio, launch **Open in Spotify**, or open Spotify on
your phone and pick it in **Play on** after linking Premium. Start a track
or select **Move playback here** to transfer existing playback. Spotify plays
the music on the selected device while FuZion acts as a remote.

Register FuZion in the [Spotify dashboard](https://developer.spotify.com/dashboard)
with Web API and Web Playback SDK access and the exact redirect URI
`https://fuzion-chat.vercel.app/spotify/callback`. Enter the public client ID
in Integrations → Spotify for personal setup. For a shared installation, set
`NEXT_PUBLIC_SPOTIFY_CLIENT_ID` at build time. Never enter a client secret.
Linked playback requires Spotify Premium and Spotify app access. The PKCE flow
keeps the session in the current tab. Disconnect clears the local credentials.

## Communities

Private communities require an invitation. Choose a public topic during creation
to list a community in Discover. Anyone signed in can join public rooms and read
their history. Run `node prisma/communities.mjs` with the database environment
configured to seed the four developer rooms once on a new installation.

## Player lobby

- Set a game or squad status for 1, 4 or 12 hours. Only accepted friends can see it.
- Press Ctrl+K or Cmd+K to find a friend, game or community.
- Open a chat’s menu to move it between Coder and Gamer chats. Starred chats always come first, then the current mode’s category. Pins sort first within a section. These choices are saved per account in this browser. New direct chats start in the mode where you first open them. Existing chats default to Coder, except Gaming communities. Unsent drafts stay in the current tab.
- Search the current conversation and react to messages or stickers.


## Local development

You'll need Node.js with npm, a PostgreSQL development database, and credentials
for Clerk and UploadThing.

### 1. Install the project

```sh
git clone https://github.com/ShehwarNadeem/FuZion.git
cd FuZion
npm ci
```

### 2. Configure the app

Create a `.env` file in the project root. Fill in the database connection
string and service credentials. Keep this file out of version control.

```dotenv
FUZION_DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/fuzion"

NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL=/
NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL=/

UPLOADTHING_SECRET=
UPLOADTHING_APP_ID=
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
```

### 3. Set up the database and start FuZion

Check that `FUZION_DATABASE_URL` points to your development database. Prisma will
apply the schema from [prisma/schema.prisma](prisma/schema.prisma) to it.

```sh
npx prisma db push
npm run dev
```

For an existing installation adding AI features, apply
[prisma/assistant.sql](prisma/assistant.sql) followed by
[prisma/agent-share.sql](prisma/agent-share.sql) and regenerate Prisma Client.

Open [localhost:3000](http://localhost:3000) and sign in to add a friend.

## Notifications and device access

Open Preferences → Device access on each device. Enable notifications, select
categories and send a test. On iPhone or iPad, add FuZion to the Home Screen
and launch from that icon on iOS or iPadOS 16.4 or later. Microphone and camera
permission checks release the device immediately. If the browser blocks startup
audio, FuZion syncs the sound to the intro if playback becomes available in the
first 650 ms. After that it skips the chime for this launch.

For a separate deployment, generate one VAPID pair using
`npx web-push generate-vapid-keys`. Store the private key only in the server
environment. Keep the pair stable across releases. Push requires HTTPS outside
localhost. Voice and video calls have a dedicated alert setting. Message
alerts are generic by default. To display text on the lock screen, enable
**Show sender and message on the lock screen** for that device. The worker
reads encrypted content using the registered device key. Large messages may
require a valid session. Missing keys or opt-out restore generic alerts.
Run `npm run dev` or `npm run build` to generate the worker dependency.
For an existing database, apply [notification options](prisma/notification-options.sql).
To announce a release, increment the shell version in `public/sw.js`.
Opted-in devices show the update when the new worker activates.

## Chat privacy and delivery

Open FuZion on each browser to register a public key. The private key stays
in IndexedDB. New messages, stickers and attachments (up to 2 MiB) are
encrypted for the devices registered when sending. A new browser cannot read
older encrypted history, and clearing site data loses access. There is no key
recovery or forward secrecy. Existing plaintext messages remain marked as legacy.
Community members joining later can read only legacy history and new messages.

Compare the lock button's device code through a separate trusted channel,
especially after a device or group membership change. Key distribution relies
on the FuZion directory. This implementation has not been independently audited.
FuZion still processes participants, reactions, presence, typing, timing and
file sizes. AI chat is separate and sends prompts to the configured provider.

Each signed-in tab with conversations uses one PostgreSQL notification stream
across direct messages and communities. Set `FUZION_DATABASE_URL_UNPOOLED` to the
direct PostgreSQL URL for live events. Each stream uses one database connection.
Polling covers reconnects. The initial inbox is rendered on the server. FuZion
preloads up to three recent or pinned chats unless the browser requests data
savings. Recent message pages stay in memory in their original wire format.
Keep the deployment region in `vercel.json` close to the database.
Deleting a message removes its stored content and attachment. Recipients may
have already saved copies.

## Calls

Use **Mini view** on supported browsers to keep incoming video visible. FuZion
requests a screen wake lock during visible video calls and presentations,
registers media controls where supported and resumes playback on return.
Mobile operating systems can suspend web apps or stop camera and screen capture.
During a voice call, **Hide screen** blocks accidental touches. Double tap to
restore controls. Automatic covering requires proximity events from the device.

Callers can use different Wi-Fi networks or mobile data. Keep FuZion open
on both devices. FuZion first tries direct WebRTC with Google and Cloudflare
STUN. If setup fails, the direct path drops, or it takes more than 850 ms
to connect after answering, the app switches to an encrypted WebSocket through
FuZion on Vercel. Either participant can select **Call settings → Use internet**
to request this route for both devices. No TURN provider or extra account is
required.

The fallback needs WebSockets and AudioWorklet over HTTPS. It favors speech
with 16 kHz mono audio and reduces video and screen sharing to about four frames
per second at up to 512 pixels on the long side. It uses Vercel compute and
bandwidth. When participants land on separate instances, the service passes
encrypted packets through transient PostgreSQL notifications using the direct
database URL. It does not store recordings. Reconnecting a socket can briefly
interrupt playback. The two peers receive separate one-use connection tickets.

Screen sharing replaces the outgoing camera feed until you switch back.
Call settings include resolution and frame rate, microphone and camera
selection, and speaker selection on supported browsers. WebRTC encrypts
peer media. FuZion encrypts call setup descriptions for the registered
devices. Compare the code in call settings to verify the active connection.

## Project structure

- [app/](app/) contains the Next.js pages, layouts, and API routes.
- [components/](components/) contains the React components and Tailwind CSS styles for the interface.
- [lib/](lib/) contains the profile, database, and upload helpers.
- [prisma/](prisma/) defines the PostgreSQL models. Communities retain the original `Server` table.
