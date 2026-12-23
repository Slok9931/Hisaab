# Hisaab हिसाब

A private dashboard for tracking everything. The first feature is a web chat with the
**Instinct** Telegram bot, behind Google sign-in. Jobs, expenses and tasks come next.

## How it works

    React (Vite) → FastAPI → Telegram (as you, via Telethon) → Instinct

The bot has no API, so the server signs in as your own Telegram account and only reads and
writes the one chat named in `TELEGRAM_BOT_USERNAME`. Telegram stores the history, so no
database is needed yet.

The page keeps one request open (`/api/chat/updates`) that answers as soon as Telegram reports a
change, so replies, typing, edits and reactions appear at once. Files are streamed from Telegram
through the server and never stored on it.

## Chat features

- Photos, videos, GIFs, stickers, voice messages, audio and files, with a photo viewer
- Upload by button, drag and drop or paste, with captions, progress and cancel
- Voice recording, converted to a Telegram voice note
- Reactions, replies, edit, delete (for both sides), copy and download
- Text formatting, link previews, bot buttons and `/` commands
- Search, jump to a replied message, typing status and read ticks

Opening the chat marks Instinct's messages as read in Telegram.

## Setup

1. **Google OAuth:** in Google Cloud Console, create an OAuth client of type *Web application*
   with the redirect URI `http://localhost:5173/api/auth/callback`. If the consent screen is in
   testing mode, add your email as a test user.
2. **Telegram:** get an API ID and hash at https://my.telegram.org.
3. **Configure and install:**

       cd backend
       python -m venv .venv && source .venv/bin/activate
       pip install -r requirements-dev.txt
       cp .env.example .env
       python scripts/telegram_login.py   # paste the result into TELEGRAM_SESSION

4. **Run** (two terminals):

       cd backend && uvicorn app.main:create_app --factory --reload --timeout-graceful-shutdown 2
       cd frontend && npm install && npm run dev

Open http://localhost:5173.

## Checks

    cd backend && pytest && ruff check .
    cd frontend && npm run build

## Deploy on Render

1. In Render, choose **New > Blueprint** and pick this repository (`render.yaml`).
2. Fill in the variables. `PUBLIC_URL` is your `https://….onrender.com` address, without a slash.
3. Add `<PUBLIC_URL>/api/auth/callback` to the Google OAuth client.
4. Create a **separate** `TELEGRAM_SESSION` for production. Telegram can revoke a session
   that is used from two places at once. A redeploy can briefly run two copies; if Telegram
   then rejects the session, run the login script again.

Free Render services sleep when idle, so the first visit afterwards takes about a minute.

## Security

- `TELEGRAM_SESSION` gives full access to your Telegram account. Never commit or share it.
  To revoke it: Telegram > Settings > Devices.
- Only the emails in `ALLOWED_EMAILS` can sign in. Removing one revokes access at once.
- Sessions are signed, HTTP-only cookies lasting 7 days.

## Current limits

- Uploads can be up to 50 MB each, 10 at a time. Captions can be up to 1,024 characters; longer
  text is sent as its own message.
- Polls, payments and web-app buttons need Telegram itself. Animated `.tgs` stickers show as a
  still picture.
- Reactions follow Telegram's rules, so without Premium you have one per message.
