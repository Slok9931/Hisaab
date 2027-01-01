# Hisaab हिसाब

*Not in Qitaab*

One place for tracking everything: a dashboard, a web chat with the **Instinct** Telegram bot,
tasks with reminders, habits, expenses with budgets, workouts and food, job applications, news from the bot, and notes. Anyone can sign
in with Google, and connects their own Telegram account if they want the chat.

## How it works

    React (Vite) → FastAPI → Telegram (as each person, via Telethon) → their bot

The bot has no API, so the server signs in as your own Telegram account and only reads and
writes the chat with `@instinct_telegram_bot`. Telegram stores the messages. The database holds each
person's encrypted Telegram credentials, their bot's name, their tasks, habits, expenses, workouts, food, job applications, news and notes.

Each person has their own Telegram connection, closed after 10 idle minutes. Connections and
half-finished logins live in memory, so run a single server process.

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
- Unread count in the tab, and notifications for messages and reactions on phones and computers, even when Hisaab is closed. Turn
  them on in the **⋯** menu
- A dot on the Chat icon when a message is waiting while you are on another page
- Sounds for sent and received messages, and for taps on phones. On by default on phones; the **⋯**
  menu turns them all off
- On phones: hold a message for its menu, swipe it right to reply, and swipe between photos

Opening the chat marks Instinct's messages as read in Telegram.

Once deployed, you can install it on a phone: open the site and choose **Add to Home Screen**
(Safari's Share menu, or Chrome's menu).

**Task**, **Expense**, **Job**, **Note**, **Gym** and **Diet** in the message box say what a message is about. Hisaab then puts
instructions for the bot in front of it: use this site for it, now and in the future. The chat shows only a label
and your own words, and pressing the label shows the instructions. They are in `frontend/src/topics.ts`.

## How the pages load

What pages show is kept in a Redux store (`frontend/src/store`), so a page opens at once with what is known and
is refreshed in the background. After you sign in, the other pages are loaded ahead. Changes show at once and are
taken back if the server refuses them; `createResource` in `store/resource.ts` does this for tasks, habits, expenses, fitness, jobs
and news. The store lives only in memory: nothing of it is saved on the device, and signing out empties it.

## Dashboard

Everything at a glance, and the page Hisaab opens with. On phones it is called **Home**. The bar at the bottom
has five pages and **More** the rest; **Settings > Bottom bar** (or **More > Change this bar**) sets which, and their order. When something new waits on a page behind **More**, the red dot is on **More**.
Each phone remembers its own choice.

- **Your week in review,** on top: what you spent against the week before and on what, how many applications went out and
  how many companies came back, how each portal has worked out, habits kept, tasks done, and what is due next (see below)
- **The week:** press a day to see its tasks, dates of applications and repeating money. Tasks can be completed there
- **Money:** what you spent this month against the last one, your budget and the latest entries
- **Applications:** how many are open and in which stage, and which need you or come next
- **Fitness:** today's calories and this week's workouts, once you use it
- **New stories,** the most important first, and a line when the bot has written
- **Adding:** one line for a task (for the chosen day), an expense or a job. On phones, press the plus

It shows what the pages have in the store. Cards that are taller than they need to be fill up with more rows (`Fit`).

**The week in review** (`backend/app/reviews.py`) runs from Sunday to Saturday. Hisaab works out the figures from what it has stored, so
earlier weeks can be opened too. The judgement comes from Instinct: **Every Sunday at 7 am**, on your own clock,
Hisaab sends it the figures in your chat. This is off until you turn it on in the settings. The week that ended the
night before is complete then. The bot answers with a message that starts with `#review`, which Hisaab
shows on the dashboard and as a notification. Nothing is sent for a week in which nothing was recorded, or one that has its note already.
It is asked for a headline, what went well, what slipped, and up to three things to do next week, which the dashboard lays out.
The chat shows neither the message with the figures nor the answer; Telegram shows both.

## Tasks

Tasks work without connecting Telegram.

- Views for today (with what is overdue), upcoming days, everything by section, a calendar, and
  completed tasks, which you can reopen
- Notes, a checklist of steps, priority, a due date and time, and repeating daily, on weekdays,
  weekly, monthly or yearly. Completing a repeating task creates the next one
- Reminders as notifications, also while Hisaab is closed. On Android and computers they have
  **Done** and **In 1 hour** buttons
- Search, and undo after completing
- Habits, in a view of their own and among today's tasks (see below)
- On phones: swipe a task right to complete it, or hold it for quick changes

Reminders go to every device where you have turned on notifications. The server checks for them
every 20 seconds and sends each one once. If it was down, they arrive when it is back, unless they
are more than a day old.

**Habits** are for what you want to do regularly. A repeating task that you miss waits for you; a missed habit is only a gap.

- Every day, on certain days, or a number of times a week
- Done with one press, or with a number: 3 problems, 8 glasses, 10,000 steps
- How long you have kept it up, the longest time, the last 30 days in percent, your best and hardest weekday, and a square
  for every day of the year. Press one of the last seven days, or any day of the
  last three years in the habit's calendar, to fill it in later
- **Doing it since** marks every day from the one you choose, for a streak from before you used Hisaab
- A reminder at a time you choose, which doesn't come once you are done
- Today's habits are on the dashboard too

## Expenses

Expenses work without connecting Telegram.

- **Adding:** on computers, type a line such as "250 lunch yesterday by card" or "+50,000 salary". On
  phones, use the number pad, which can add up ("120+45"). What you add often is one tap away
- **Overview:** what you spent against the same point last month, where it went, the last 12 months,
  your budget and what is coming up
- **Budgets** for everything or for one category, with what you can still spend a day
- **Repeating** rent, subscriptions or salary: weekly, monthly or yearly, added when you open the page
- Your own categories, 13 expense and 6 income ones to start with, a currency (changing it doesn't
  convert amounts), search, and a spreadsheet download

Charts are drawn with [Apache ECharts](https://echarts.apache.org), loaded only on this page and the dashboard.

## Fitness

Fitness works without connecting Telegram.

- **Workouts:** note each set with weight and reps, reps alone, time or distance. Each set shows what you did last time, and
  one press logs the same again. It saves as you go, and marks your best sets
- **Routines** such as Push, Pull and Legs, with the next one in turn on top. Any workout can be kept as one
- **A habit called Gym or Workout** is ticked for the day of a workout, once a set is done. Deleting the workout takes that back
- **Food:** type a line such as "2 roti, 1 katori dal, 200g paneer". Calories, protein, carbs and fat come from a list of
  about 130 mostly Indian foods (`frontend/src/foods.ts`). They are estimates, and can be changed. What you note yourself is remembered
- **Goals** for calories and protein a day, if you want any
- **Progress** over 4 weeks, 3 months or a year, next to the time before: workouts, weight lifted, new bests and weeks in a row,
  how each exercise changed, which muscles were left out, your training days, body weight, and food against your goals

Food is shown for the last 120 days, workouts and body weight for the last two years.

## Jobs

Jobs work without connecting Telegram.

- **Board:** your applications by stage: saved, applied, assessment, interview, offer, and what is
  closed. On computers, drag one onto another stage at the top, or press a stage to see only that. On phones, swipe it right for the next one, or hold it for all of them
- **Adding:** on computers, type a line such as "Infosys SDE 9 LPA by 5 Jan", or paste a link
- Each application has its company, role, links, pay, location, portal, dates, the next event and reminder,
  the résumé you sent, people and notes
- **Timeline:** stages add themselves, and you can write down anything else that happened. After a test
  or an interview, Hisaab asks how it went
- **Upcoming:** last days to apply, tests, interviews and reminders by date. What waits for you comes
  first, such as an application without news for two weeks
- **Progress:** how far your applications get, and which way of applying works
- Search, and a download of everything as a spreadsheet

Reminders are notifications, as for tasks.

## API

For scripts and assistants, so that they don't have to click through the app. Make a token under
**Settings > API access**. It is shown once, there is one at a time, and it can be revoked there.

    H="Authorization: Bearer $HISAAB_TOKEN"
    URL=https://your-hisaab.example.com/api/v1

    # Note food. Calories and macros are for all of it. unit, protein, carbs, fat are optional.
    curl -X POST $URL/food -H "$H" -H "Content-Type: application/json" -d '{"date": "2027-01-01",
      "meal": "lunch", "name": "Roti", "quantity": 2, "unit": "piece",
      "kcal": 220, "protein": 7, "carbs": 44, "fat": 1}'

    curl $URL/days/2027-01-01 -H "$H"     # totals, goals and entries of a day
    curl -X DELETE $URL/food/ENTRY_ID -H "$H"   # take one back
    curl $URL/jobs -H "$H"                # your applications, with their ids and stages
    curl -X PATCH $URL/jobs/JOB_ID -H "$H" -H "Content-Type: application/json" -d '{"stage": "interview"}'

    # Tasks, with their sections and whether each is done
    curl $URL/tasks -H "$H"
    curl -X POST $URL/tasks -H "$H" -H "Content-Type: application/json" -d '{"title": "Read chapter 4",
      "due_date": "2027-01-02", "priority": 2}'
    curl -X PATCH $URL/tasks/TASK_ID -H "$H" -H "Content-Type: application/json" -d '{"done": true}'

    # Habits as they stand today, and ticking one off
    curl $URL/habits -H "$H"
    curl -X PUT $URL/habits/HABIT_ID/done -H "$H" -H "Content-Type: application/json" -d '{"done": true}'

`meal` is `breakfast`, `lunch`, `snack` or `dinner`. `stage` is `saved`, `applied`, `test`,
`interview`, `offer`, `rejected` or `withdrawn`. To be able to retry safely, send your own `id`
(32 characters of 0-9 and a-f) with food: sending it again replaces the entry instead of adding one.

A task takes the same fields the page does: `title`, `notes`, `section_id`, `steps`, `priority`,
`due_date`, `due_time`, `timezone`, `repeat`, `repeat_days`, `repeat_until`, `repeat_left` and
`remind_local`. Send only what you mean to change. `done: true` finishes a task and `done: false`
opens it again. A field that isn't one of these is refused rather than quietly dropped.

A habit is ticked with `done`, and `done: false` takes it back; `date` ticks another day than today.
The list gives each habit's `count` for the day, whether that reaches its `goal`, and its `streak`,
which is in days, or in weeks for one that is done a number of times a week.

## News

Your bot adds the stories, at any time. Each has a title, what happened, why it matters, where it came
from with a link, how important it is, a topic and its date. A notification arrives for every new one and
opens it. Stories are new until you open them, and you can save them, filter by importance or topic, and search.

The bot adds a story by writing a message in the chat that starts with `#news`. After someone's first
`/start`, Hisaab asks the bot to add important news every day in that format (`INSTRUCTIONS` in
`backend/app/news.py`), and sends the same again every 14 days so that the bot doesn't forget. The chat doesn't show that message, but Telegram does. While notifications are on,
stories are noticed with Hisaab closed, and any that came while the server was off are added when it is
back (within the last 50 messages).
A story that is sent twice is added once.

The newest 500 stories are kept, and saved ones for as long as you like.

## Notes

As many notes as you like (up to 2,000), which save themselves while you write.

- **Text:** bold, italic, underline, strikethrough, colours, highlights, links, three sizes of headings, alignment
- **Blocks:** bulleted, numbered and check lists, quotes, code with colours for its language, tables, sections that
  fold, dividers. Type `/` for all of them, or write and paste Markdown
- **Templates** for a checklist, a lecture, an interview and a coding problem
- **Keeping order:** labels, colours, pins, and a search through the whole text
- Copy as text or Markdown, download, print or save as PDF
- The trash keeps notes for 30 days

Without a connection, changes wait in the open page and are sent when it is back, so keep it open until then. If a
note's text was changed on two devices at once, Hisaab asks which one to keep. Notes can't have pictures yet.

The editor is [Tiptap](https://tiptap.dev), loaded only on this page. Saving is in `frontend/src/store/saver.ts`.

## Themes

**Settings > Theme** has 23 looks: Hisaab's own (automatic, light and dark), and 20 with palettes from
[daisyUI](https://daisyui.com) (MIT). It can also pick a new one every day. The logo and the browser
tab's icon follow the theme. Each device remembers its own choice.

The icon on a phone's home screen gets the colours of the theme you had when you added it. If you choose another one later,
remove Hisaab from the home screen and add it again. Chrome on Android may also ask about the new icon by itself after a day
or two, once the app is closed and the phone is charging on Wi-Fi (`about://webapks` shows the state). With a new theme every day, the icon stays the usual one, as each change has to be confirmed.

To add or change themes, edit `frontend/scripts/make-themes.mjs` and run `npm run themes`. It also
adjusts colours that would be hard to read, and draws the icons in `frontend/public/icons`.

## Setup

1. **Google OAuth:** in Google Cloud Console, create an OAuth client of type *Web application*
   with the redirect URI `http://localhost:5173/api/auth/callback`. If the consent screen is in
   testing mode, add your email as a test user.
2. **Configure and install:**

       cd backend
       python -m venv .venv && source .venv/bin/activate
       pip install -r requirements-dev.txt
       cp .env.example .env               # then fill it in

3. **Run** (two terminals):

       cd backend && uvicorn app.main:create_app --factory --reload --timeout-graceful-shutdown 2
       cd frontend && npm install && npm run dev

Open http://localhost:5173 and sign in. Everything but the chat works at once. To connect Telegram,
open **Chat**, which asks for your API ID and hash (from
https://my.telegram.org), your phone number with its country, and the login code. The chat with
`@instinct_telegram_bot` then opens. The bot is set in `BOT_USERNAME` in `backend/app/connections.py`.

**Letting anyone in:** while the Google consent screen is in testing mode, only listed test users
can sign in. Choose **Publish app** in Google Cloud Console to open it to everyone.

## Database (Supabase)

1. Create a project at https://supabase.com and save its database password.
2. Choose **Connect > Session pooler** and copy the address. The direct address is IPv6 only on the
   free plan, which Render can't reach.
3. Put it in `DATABASE_URL`, with your password in place of `[YOUR-PASSWORD]`. If the password has
   symbols such as `@`, `#` or `/`, percent-encode them.

The server creates its tables on first start and turns on row level security, so Supabase's public
API can't read it. Without `DATABASE_URL`, a local SQLite file is used, which is enough for
development. To move accounts from that file, keep the same `ENCRYPTION_KEY` and run:

    cd backend && python -m scripts.copy_to_database

Telegram can end a session that is used from two places at once, so servers that share a database
take turns. Opening Hisaab on one makes the other let go first, which takes a few seconds.

## Checks

    cd backend && pytest && ruff check .
    cd frontend && npm run build

## Deploy on Render

1. Set up the database as described above. Render's disks are wiped on each deploy, so the local
   SQLite file would lose everyone's connection.
2. In Render, choose **New > Blueprint** and pick this repository (`render.yaml`).
3. Fill in the variables. `PUBLIC_URL` is your `https://….onrender.com` address, without a slash.
4. Add `<PUBLIC_URL>/api/auth/callback` to the Google OAuth client.
5. Save a copy of `ENCRYPTION_KEY` somewhere safe.

Free Render services sleep after 15 minutes without a visit. The first visit afterwards takes about
a minute, and **no notifications or task reminders arrive while it sleeps**. For reliable notifications, use a paid
instance, which doesn't sleep.

## Security

- A Telegram session gives full access to that person's account. Whoever runs the server, with the
  database and `ENCRYPTION_KEY`, could use every connected account. Protect both, and keep them
  apart.
- Credentials are encrypted with a key specific to each person. Two-step passwords are never stored.
- Tasks, habits, expenses, workouts, food, body weight, job applications and notes are not encrypted by Hisaab, so whoever can open the database can read them.
- **Disconnect Telegram** ends the session and deletes the stored details. Everything else is kept. People can also
  end it themselves in Telegram > Settings > Devices.
- **Delete my account and data** in the settings ends the Telegram session and deletes the person's rows from every
  table. A new table needs a `user_id` column to be covered. Backups you make yourself keep their copies until you delete them.
- Each person can ask for 5 login codes an hour.
- Sessions are signed, HTTP-only cookies lasting 7 days.

## Current limits

- Uploads can be up to 50 MB each, 10 at a time. Captions can be up to 1,024 characters; longer
  text is sent as its own message.
- Polls, payments and web-app buttons need Telegram itself. Animated `.tgs` stickers show as a
  still picture.
- Each person can have up to 1,000 open tasks and 50 sections. The 300 most recently completed
  tasks are shown.
- Reactions follow Telegram's rules, so without Premium you have one per message.
