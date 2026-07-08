# WhatsApp AI Bot

A WhatsApp auto-reply bot that answers your messages with AI. It links to a
WhatsApp account via [Baileys](https://github.com/WhiskeySockets/Baileys),
generates replies with **Google Gemini**, and remembers each conversation using
**MongoDB** so the AI stays context-aware across messages (and restarts).

---

## Features

- 🔗 **WhatsApp integration** — links to your number with a pairing code (or QR)
- 🤖 **AI replies** — powered by Google Gemini (`@google/genai`)
- 🧠 **Conversation memory** — every message is stored in MongoDB and replayed to
  the AI, so it remembers what was said earlier
- ⌨️ **Typing indicator** — shows "typing…" while the AI thinks
- 🛟 **Resilient** — a database or AI hiccup never leaves a user without a reply
- ⚙️ **Configurable** — model, persona, and memory depth are set via env vars

---

## How it works

```
WhatsApp message
      │
      ▼
Baileys socket ──► save incoming message to MongoDB
      │
      ▼
fetch recent history (memory) ──► Google Gemini ──► reply
      │
      ▼
send reply to WhatsApp ──► save reply to MongoDB
```

Replies to **direct messages only** — group chats and status broadcasts are
ignored by default.

---

## Prerequisites

- **Node.js 20+**
- **MongoDB** running locally (or a connection string to a hosted instance such
  as MongoDB Atlas)
- A **WhatsApp account** (a spare number is recommended)
- A **Google Gemini API key** — free from
  [Google AI Studio](https://aistudio.google.com/apikey)

---

## Setup

1. **Clone and install**

   ```bash
   git clone <your-repo-url>
   cd whatsapp-ai-bot
   npm install
   ```

2. **Create your environment file**

   Copy the example and fill in your values:

   ```bash
   cp .env.example .env
   ```

   See [Environment variables](#environment-variables) below for what each one
   does.

3. **Make sure MongoDB is running**

   The default `MONGO_URI` points at a local MongoDB on the standard port
   (`mongodb://127.0.0.1:27017/whatsapp-ai-bot`). Start your local MongoDB
   service, or point `MONGO_URI` at a hosted database.

4. **Run it**

   ```bash
   npm run dev     # development, auto-restarts on file changes
   # or
   npm start       # production
   ```

---

## Environment variables

Create a `.env` file in the project root with the following:

| Variable          | Required | Default             | Description                                                                                                          |
| ----------------- | -------- | ------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `PORT`            | No       | `5000`              | Port for the Express health-check server.                                                                          |
| `WA_PHONE_NUMBER` | No       | _(blank)_           | Your WhatsApp number in full international format, **digits only** (e.g. `2348012345678`). Set it to log in with a **pairing code**. Leave blank to log in by scanning a **QR code** instead. |
| `WA_LOG_LEVEL`    | No       | `silent`            | Baileys log verbosity: `silent`, `info`, or `debug`. Use `debug` only when troubleshooting the connection.        |
| `MONGO_URI`       | **Yes**  | —                   | MongoDB connection string. Local example: `mongodb://127.0.0.1:27017/whatsapp-ai-bot`. Without it, the bot runs but has **no memory**. |
| `GEMINI_API_KEY`  | **Yes**  | —                   | Your Google Gemini API key from [AI Studio](https://aistudio.google.com/apikey).                                  |
| `GEMINI_MODEL`    | No       | `gemini-2.5-flash`  | Which Gemini model to use. `gemini-2.5-flash` is fast and cheap; use `gemini-2.5-pro` for higher quality.         |
| `SYSTEM_PROMPT`   | No       | `You are a helpful assistant.` | The bot's persona and instructions. Change this to retune its behavior — no code edit needed.          |

---

## Linking your WhatsApp

On first run the bot needs to link to your WhatsApp account. There are two ways:

### Pairing code (recommended)

Set `WA_PHONE_NUMBER` in `.env`, then run the bot. A code appears in the
terminal:

```
══════════════════════════════════════════
  Pairing code for +2348012345678:  ABCD-EFGH
  On your phone: WhatsApp > Linked Devices >
  Link a device > Link with phone number instead
══════════════════════════════════════════
```

On your phone: **WhatsApp → Linked Devices → Link a device →
Link with phone number instead**, then enter the code.

### QR code

Leave `WA_PHONE_NUMBER` blank and run the bot. Scan the QR code that prints in
the terminal from **WhatsApp → Linked Devices → Link a device**.

> After linking, the session is saved in an `auth/` folder, so you won't need to
> link again on restart.

---

## Usage

Once linked, send a message to the linked WhatsApp account from **another
phone**. The bot replies automatically using Gemini, and remembers the
conversation — reference something you said earlier and it will keep context.

To change the bot's personality, edit `SYSTEM_PROMPT` in `.env` and restart. For
example:

```env
SYSTEM_PROMPT="You are a friendly pirate. Answer all questions in pirate speak."
```

There's also a health-check endpoint to confirm the server is running:

```bash
curl http://localhost:5000/health
# { "status": "ok", "service": "whatsapp-ai-bot" }
```

---

## Project structure

```
src/
├── app.js                     # Entry point: boots MongoDB, Express, and WhatsApp
├── config/
│   └── db.js                  # MongoDB connection
├── models/
│   └── Message.js             # Mongoose schema: one document per message
└── services/
    ├── whatsapp.service.js    # Baileys connection + message handler
    ├── ai.service.js          # Gemini reply generation
    └── memory.service.js      # Save/fetch conversation history
```

---

## Troubleshooting

**QR/pairing code keeps repeating and never connects.**
Only ever run **one** instance of the bot at a time. Multiple instances sharing
the same `auth/` folder corrupt the session. Also make sure your file watcher
isn't restarting the app on credential writes — `nodemon.json` is already
configured to watch only `src/`.

**"Logged out" / session broken.**
Delete the `auth/` folder and run again to re-link.

**The bot connects but doesn't reply.**
- Check `GEMINI_API_KEY` is valid.
- Confirm MongoDB is running (a failed DB connection is logged at startup).
- Set `WA_LOG_LEVEL=debug` in `.env` to see detailed connection logs.

**No memory / bot forgets everything.**
Ensure `MONGO_URI` is set and MongoDB is reachable — memory lives in the
database.

---

## Notes

- The project uses **ES modules** (`"type": "module"`), because Baileys v7 is
  ESM-only. Keep new files in `import`/`export` style.
- The `auth/` folder and `.env` are gitignored — never commit them.
- Replies are limited to direct messages; group support is off by default.
