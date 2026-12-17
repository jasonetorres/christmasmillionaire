# Who Wants to Be a Christmasaire?

Real-time Christmas trivia game for Jason Torres' charity stream. The host drives the show, a projector shows the board, and the audience joins from their phones.

The site is a Vite + React app on Vercel. The browser never talks to the database. It calls `/api/*` functions, and those functions use Neon Postgres through `DATABASE_URL`.

## Routes

| Path | Who uses it |
| --- | --- |
| `/` | Welcome and the six-game lineup, 2:00–8:00 PM ET |
| `/stream` | Show control room for the host. Lineup, go-live, fundraiser, and sound cues |
| `/stream/display` | Main 1280×720 broadcast for StreamYard. Standby, the current game, chat lane, and goal |
| `/react` | Audience phones. The page the stream QR opens. Reactions, the Ask the Audience poll while that lifeline is open, and a play-along for the other five games |
| `/giveaway` | Host board for the hourly giveaway, also inside `/stream`. Asks for the stream site admin code unless `GIVEAWAY_ADMIN_CODE` is set. `?display=1` is the spinner |
| `/games/price` | Host board for The Price Is Merry, 2:00–3:00 PM ET |
| `/games/feud` | Host board for Holiday Family Feud, 3:00–4:00 PM ET |
| `/games/wheel` | Host board for Wheel of Winter, 4:00–5:00 PM ET |
| `/games/deal` | Host board for Deal or No Sleigh, 5:00–6:00 PM ET |
| `/games/sleigh` | Host board for Sleigh What?, 6:00–7:00 PM ET. Phones send answers, the host deals six at random (or picks 3 to 8), each goes up alone for a Sleigh or Nay vote, and the guest picks the winner from the top two |
| `/games/:id?display=1` | 1280×720 stream view for that game |
| `/hostjt` | Christmas Millionaire host controls, 7:00–8:00 PM ET. Asks for the host code, then calls `/api/host` |
| `/displayurl` | Christmas Millionaire 1280×720 stream view. Polls `/api/state` every 2 seconds |
| `/vote` | Older Millionaire vote page. The stream QR uses `/react`, which posts to the same `/api/votes` route |
| `/santa` | Standalone Santa call. Same findsanta.app voice as Phone a Friend |

The five hourly games keep their boards in this browser. They render with no database. Host messages and sound cues do too: if `DATABASE_URL` is missing, the control room sends them to the open stream display in the same browser. Viewer reactions, Ask the Audience votes, and the play-along from other phones need the database. The control room publishes which game is live after the stream host code is saved, and each host board publishes the public prompt (never the unrevealed survey answers, or a price before it is revealed).

## Environment variables

Set these on the Vercel project for Production, Preview, and Development. None of them are prefixed with `VITE_`, so they stay on the server.

| Name | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Neon Postgres connection string. Any standard Postgres URL also works, which is how local runs are checked |
| `HOST_CODE` | Yes | Shared secret for `/api/host`. The host page sends it as the `x-host-code` header. Chat cannot start the game, reveal answers, or use lifelines without it |
| `ELEVENLABS_API_KEY` | No | Mints the Phone a Friend call for the findsanta.app Santa agent. Used only together with `ELEVENLABS_AGENT_ID` |
| `ELEVENLABS_AGENT_ID` | No | That agent's id, the same one findsanta.app uses. When either value is empty, the server asks `https://www.findsanta.app/api/santa-token` |
| `GIVEAWAY_ADMIN_CODE` | No | The xmas-stream `ADMIN_CODE`. When set, the host code alone can run drawings |
| `GIVEAWAY_SITE_URL` | No | Where entries and winners live. Defaults to the production xmas-stream site |
| `OPENAI_API_KEY` | No | Legacy `POST /api/santa-chat` only. The call screen does not use it |

Share only `/stream/display`. `/stream` swaps the game or the giveaway inside it, in the same browser.

Giveaway entries, rules and winners stay in xmas-stream. `/api/giveaway` reads its public draw feed and signs in to it to draw. Scripted rounds are left out. Drawings stay hidden until the host activates one, and then `/react` shows only that sign-up. The form posts to xmas-stream at `/api/giveaways/<slug>/enter`, which accepts it from its `GAME_NIGHT_URL`.

The call streams the microphone the whole time, over the same ElevenLabs SDK findsanta.app uses, and falls back to a WebSocket when WebRTC is blocked. Call, mute and end also work from the host panel. The call screen and `/santa` stream the live findsanta.app agent, so Santa's voice on the display — including the copy inside `/stream/display` — is the voice on that agent. Set `ELEVENLABS_API_KEY` and `ELEVENLABS_AGENT_ID` on the christmasmillionaire Vercel project for Production and Preview if the show should keep working while findsanta.app is down. The legacy text route still needs `OPENAI_API_KEY` and `ELEVENLABS_API_KEY`, and speaks with ElevenLabs voice `MDLAMJ0jxkpYkjXbmG4t` on `eleven_v4_turbo`.

Copy `.env.example` to `.env` for local commands. `npm run db:migrate`, `npm run seed`, and the API server read that file. Do not commit it.

## Database

Three idempotent migrations. `db/migrations/001_schema.sql` creates:

- `trivia_questions`
- `game_state`
- `audience_votes` (`vote` is `A`–`D`)
- `emoji_reactions`

`db/migrations/002_stream_overlay_events.sql` creates `stream_overlay_events` for audience reactions, on-screen messages, and sound cues that come from other devices.

`db/migrations/003_playalong.sql` creates `show_playalong` and `playalong_entries` for the phone play-along on `/react`. Millionaire A–D votes stay in `audience_votes`.

```bash
npm run db:migrate
npm run seed
```

Both read `DATABASE_URL`. `db:migrate` can be run again. `npm run seed` loads `database/data/questions.json` (1,092 questions). If the table already has rows it leaves them alone. `npm run seed -- --reset` deletes and reloads them.

On Vercel, the Neon integration can create the database and inject `DATABASE_URL`. You still run the two commands above against that URL yourself. The old Supabase project is not used.

API routes use `@neondatabase/serverless` when `DATABASE_URL` points at `*.neon.tech`, and `pg` for any other Postgres URL.

## Local production build

Node.js 22.

```bash
npm install
cp .env.example .env
# fill in DATABASE_URL and HOST_CODE
npm run db:migrate
npm run seed
npm run build
npm run preview
```

`npm run preview` serves the production build and the API together. `npm run dev` is the same pair with hot reload. The Vite server proxies `/api` to the local API on port 3001.

Open `/`. Host Panel asks for `HOST_CODE`. Display and Vote update from the database about every 2 seconds. There is no Supabase Realtime channel. The display already polled on a timer, and the vote page now does too, so votes and reactions stay in sync without a websocket.

## Deploy on Vercel

`vercel.json` builds with Vite, publishes `dist`, and rewrites non-API paths to `index.html`. Files in `api/` are the Node.js functions.

1. Import this repo. Framework preset: Vite. Node.js 22.
2. Add `DATABASE_URL` and `HOST_CODE`. Add `ELEVENLABS_API_KEY` and `ELEVENLABS_AGENT_ID` if Phone a Friend should not depend on findsanta.app being up.
3. Deploy.
4. From a machine that has the same `DATABASE_URL`, run `npm run db:migrate` and `npm run seed`.

## Show day

1. Open `/displayurl` on the stream PC.
2. Open `/hostjt` on a phone or laptop that stays off camera, and enter the host code.
3. `/stream/display` shows one QR in the top right, above the chat column. It opens `/react`. There is no second code, and the partner ticker and donation goal stay off the broadcast.
4. Start New Game. Questions go from level 1 to level 15.
5. Lifelines, once each: 50/50, Phone a Friend, Ask the Audience.
6. Emoji reactions on `/react` work throughout the show. Ask the Audience votes are accepted on that same page, and on `/vote`, only while that lifeline is open. Both pages post to `/api/votes`, which is what the broadcast bars read.
7. Save the stream host code in the control room so `/react` follows the lineup. The other games then take a bid, a survey answer, a letter, a deal vote, or a Sleigh What? answer. Those stay off the broadcast, except the answers the host puts on the Sleigh What? ballot. The host board shows the tally.

## Later: landing page, chat votes, donation lifelines

A separate site can link to `/displayurl` and `/vote`. Leave `/hostjt` off that page. The host code is what actually stops someone who finds the URL.

What already helps:

- One `game_state` row is still the show. Display and vote both read it from `GET /api/state`.
- Audience votes are `POST /api/votes` with `{ "vote": "A" }`. A chat bot can call that same route while Ask the Audience is open. It does not need the host code.
- Reactions are `POST /api/reactions` with `{ "emoji": "🎄" }`.
- Adding a column on `game_state` shows up on the next poll, which is at most about 2 seconds.

What still needs a server check:

- Votes have no voter id, so one person can submit many rows while voting is open.
- Lifelines turn on only through `/api/host`, which checks `HOST_CODE`. A donation webhook can set a new column such as `lifeline_phone_unlocked` if that webhook has its own secret. Do not put `DATABASE_URL` or `HOST_CODE` in the browser.
- Phone a Friend opens the findsanta.app Santa agent from the display, which is what `/stream/display` puts on the broadcast. `POST /api/santa-chat` is the older text route. Neither one receives the correct letter.

`BACKUP_REACT_VERSION/`, `LARAVEL_MIGRATION.md`, `SAVE_POINT_WORKING_REACT_VERSION.md`, and `TESTING_REPORT.md` are old snapshots. They describe Supabase, Laravel, and Twilio, which this app does not use.
