# SkillSwap authentication API

This Node API provides email/password registration and sign-in, HttpOnly signed
sessions, Google OpenID Connect sign-in, Google Calendar-backed meeting
scheduling, and JSON-backed account storage.

## Configuration

Use Node.js 20.12 or newer. Copy `.env.example` to `.env` in this folder, then
set the values before starting:

- `SESSION_SECRET`: a private random string of at least 32 characters.
- `APP_ORIGIN`: frontend origin to return to after Google sign-in, such as
  `http://localhost:5173`.
- `FRONTEND_ORIGINS`: optional comma-separated list of permitted browser origins.
  Defaults to `APP_ORIGIN` and `http://localhost:5173`.
- `PORT`: optional API port; defaults to `3001`.
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`: OAuth credentials from a Google
  Cloud OAuth client.
- `GOOGLE_REDIRECT_URI`: optional callback URL; defaults to
  `http://localhost:3001/api/auth/google/callback`. Add this exact URL to the
  OAuth client's authorized redirect URIs.
- `GOOGLE_CALENDAR_REDIRECT_URI`: optional Google Calendar callback URL;
  defaults to `http://localhost:3001/api/calendar/google/callback`. Add this
  exact URL to the same OAuth client's authorized redirect URIs.

For a local Vite setup, create a **Web application** OAuth client and configure:

- Authorized JavaScript origin: `http://localhost:5173`
- Authorized redirect URI: `http://localhost:3001/api/auth/google/callback`
- Authorized redirect URI: `http://localhost:3001/api/calendar/google/callback`

To schedule meetings, enable **Google Calendar API** in the same Google Cloud
project. The app asks the signed-in user to connect their calendar separately
and requests the `calendar.events` permission only for creating session
proposals. New 60-minute sessions are added to the connected user's primary
calendar, invite the accepted connection, and request a Google Meet conference
link. The candidate must accept the host's whole-number CP price before the
meeting is confirmed. Accepting debits the candidate and credits the host;
rejecting or lacking enough CP cancels the meeting.
If the host deletes an accepted meeting before its scheduled start, the CP
transfer is reversed and the candidate is notified. Deletions at or after the
scheduled start do not trigger a refund.
Keep `SESSION_SECRET` stable: Google refresh tokens are encrypted with it before
being saved to the local user store. If the OAuth consent screen is in testing
mode, add each calendar user as a test user.



```powershell
$env:SESSION_SECRET = (node -p "require('node:crypto').randomBytes(32).toString('hex')").Trim()
$env:APP_ORIGIN = "http://localhost:5173"
$env:GOOGLE_CLIENT_ID = Read-Host "Google OAuth Client ID"
$secureSecret = Read-Host "Google OAuth Client Secret" -AsSecureString
$env:GOOGLE_CLIENT_SECRET = [System.Net.NetworkCredential]::new("", $secureSecret).Password
$secureSecret.Dispose()
$env:GOOGLE_REDIRECT_URI = "http://localhost:3001/api/auth/google/callback"
node backend\server.mjs
```

The public member directory is served by a small Python service. Start it in a
second terminal from the project root:

```powershell
python backend\user_directory.py
```

It reads `backend\data\users.json` on every request, so new registrations and
profile changes appear in Matches without restarting either service. Public
profiles include the avatar, LinkedIn URL, and (when present) resume; anyone
who can access the member directory can view or download those profile details.
Resume data is fetched only when an individual profile is opened. Emails,
password hashes, and session data are never included. The service listens on
`127.0.0.1:3002` by default. Override `USER_DIRECTORY_HOST`,
`USER_DIRECTORY_PORT`, or `USERS_FILE` if needed.

Start the connection notification service in another terminal:

```powershell
python backend\connection_notifications.py
```

It verifies browser sessions through the Node auth API and stores connection
request notifications in `backend\data\notifications.json`. It listens on
`127.0.0.1:3003` by default; override `CONNECTION_NOTIFICATIONS_HOST`,
`CONNECTION_NOTIFICATIONS_PORT`, `AUTH_API_URL`, `USERS_FILE`, or
`NOTIFICATIONS_FILE` if needed.

Start the chat service in another terminal:

```powershell
python backend\chat_service.py
```

It exposes chats only for accepted connections, stores messages in
`backend\data\chat_messages.json`, and listens on `127.0.0.1:3004` by default.
Override `CHAT_SERVICE_HOST`, `CHAT_SERVICE_PORT`, or `CHAT_MESSAGES_FILE` if
needed. Both users see new messages through periodic refresh while the chat is
open.

## Voice and video calls

Create a LiveKit Cloud project and add its server URL, API key, and API secret
to `backend/.env`:

```text
LIVEKIT_URL=wss://your-project.livekit.cloud
LIVEKIT_API_KEY=your-api-key
LIVEKIT_API_SECRET=your-api-secret
```

Keep the API secret private and never add `.env` to source control. Install the
Python service dependency and start the separate call service from the project
root:

```powershell
python -m pip install -r backend\requirements.txt
python backend\call_service.py
```

The call service listens on `127.0.0.1:3005` by default. It verifies the
signed-in user and accepted connection before creating invitations or issuing
short-lived, room-scoped LiveKit tokens. Invitations are held in memory and
expire if unanswered; active calls end when a participant hangs up or the call
service no longer sees either participant. Restart Vite after changing its
proxy configuration.

In production, use HTTPS, keep secrets out of source control, and configure
`APP_ORIGIN`, `FRONTEND_ORIGINS`, `GOOGLE_REDIRECT_URI`, and
`GOOGLE_CALENDAR_REDIRECT_URI` to the deployed origins. Use
`http://localhost:5173` consistently for local sign-in; do not switch between
`localhost` and `127.0.0.1`.

Accounts are stored in `backend/data/users.json`. Existing accounts from the
previous SQLite database were preserved in this JSON file. New email/password
and Google accounts are saved there too. Passwords are stored only as salted
hashes; plain-text passwords are never stored. Google-only accounts have no
password hash.

Treat this file as sensitive account data. For production deployments, use a
managed database. Scheduled sessions are stored in `backend/data/sessions.json`.

## Endpoints

- `POST /api/auth/signup` with `{ "name", "email", "password" }`
- `POST /api/auth/signin` with `{ "email", "password" }`
- `GET /api/auth/me` to get the signed-in user
- `GET /api/users` to get the public member directory (Python service)
- `GET /api/users/{userId}` to get a public profile, including its resume when present (Python service)
- `GET /api/notifications` to get notifications for the signed-in user
- `POST /api/notifications` with `{ "recipientId" }` to send a connection request
- `POST /api/notifications/{id}/respond` with `{ "action": "accept" }` or
  `{ "action": "reject" }` to answer a received request and notify its sender
- `GET /api/conversations` to list accepted connections
- `GET /api/conversations/{userId}/messages` to load a conversation
- `POST /api/messages` with `{ "recipientId", "message" }` to send a message
- `GET /api/calendar` to list upcoming meetings and Google Calendar connection status
- `POST /api/calendar` with `{ "peerId", "title", "description", "startsAt", "priceCP" }` to propose a fixed 60-minute meeting and price to an accepted connection
- `POST /api/calendar/{id}/respond` with `{ "action": "accept" }` or `{ "action": "reject" }` to answer a meeting proposal
- `GET /api/calendar/google/connect` to connect a Google Calendar
- `GET /api/calendar/google/callback` (Google Calendar redirect URI)
- `GET /api/calls` to list the signed-in user's active call invitations
- `POST /api/calls` with `{ "peerId", "callType": "voice" | "video" }` to invite an accepted connection
- `POST /api/calls/{id}/accept`, `/decline`, `/cancel`, or `/end` to control a call
- `POST /api/calls/{id}/token` to issue the signed-in participant's room token
- `GET /api/community` to get member-submitted stories and members with recorded XP
- `POST /api/community/stories` to share a story as the signed-in user
- `PATCH /api/profile` to update the signed-in user's name, description, avatar,
  teaching and learning skills, languages, LinkedIn profile URL, PDF resume, and
  saved profile IDs. LinkedIn and resume fields are retained only while the user
  has at least one teaching skill; resumes are limited to 3 MB.
- `POST /api/auth/signout`
- `GET /api/auth/google` to start the Google authorization-code flow
- `GET /api/auth/google/callback` (Google redirect URI)

Email endpoints accept JSON and return JSON. Session cookies are HttpOnly,
SameSite=Lax, and Secure in production. Google sign-in uses state and PKCE,
checks the ID token signature and claims against Google's published keys, and
requires a verified Google email.
Accounts created with Google must use the Google sign-in button; they do not
have a password for the email/password endpoint.

If Google redirects back with `google_not_configured`, set `GOOGLE_CLIENT_ID`
and `GOOGLE_CLIENT_SECRET` in `backend/.env` and restart the backend. If it
shows `google_invalid_client`, replace both values with the matching client ID
and secret from the same active **Web application** OAuth client in Google
Cloud, check the redirect URI above, and restart the backend. The Client ID
should end in `.apps.googleusercontent.com`. On startup the backend logs
whether Google credentials are configured without printing them.

The current frontend still handles form submissions and the Google button
through the `/api/auth/google` endpoint. The Vite development server proxies
`/api` to port 3001, `/api/users` to the Python directory service on port
3002, `/api/notifications` to the notification service on port 3003, and
`/api/conversations` and `/api/messages` to the chat service on port 3004, and
`/api/calls` to the Python call service on port 3005. In production, configure
the same-origin reverse proxy to route these Python service paths to their
corresponding ports and the remaining `/api` endpoints to the Node API.

The Google button redirects back to sign-in with a setup message until OAuth
credentials are configured.
