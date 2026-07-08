import path from "path";
import { fileURLToPath } from "url";
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
} from "@whiskeysockets/baileys";
import qrcode from "qrcode-terminal";
import pino from "pino";
import { saveMessage } from "./memory.service.js";
import { generateReply } from "./ai.service.js";

// ESM has no __dirname, so we rebuild it from the module URL.
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Where the login session (credentials + keys) is stored on disk so we don't
// have to scan the QR code every time the bot restarts.
const AUTH_DIR = path.join(__dirname, "..", "..", "auth");

// Baileys' own logger. Default is quiet, but set WA_LOG_LEVEL=debug (or info)
// in your .env to see the raw protocol chatter while troubleshooting.
const logger = pino({ level: process.env.WA_LOG_LEVEL || "silent" });

// If WA_PHONE_NUMBER is set (full international number, digits only, e.g.
// 2348012345678) we link with a PAIRING CODE instead of a QR code. Pairing
// codes are far more reliable in a terminal — no QR to scan, no 60-second
// rotation race. Leave it blank to fall back to the QR flow.
const PHONE_NUMBER = (process.env.WA_PHONE_NUMBER || "").replace(/\D/g, "");
const usePairingCode = PHONE_NUMBER.length > 0;

// Request a pairing code only ONCE for the whole process. Re-requesting on
// every reconnect races the closing socket ("Connection Closed") and, worse,
// invalidates the code the user is busy typing. One code per run is enough.
let pairingCodeRequested = false;

// Stop endless reconnect loops on a broken session.
let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 5;

// Keep a reference to the live socket so other parts of the app can send
// messages through it later (e.g. the routes layer).
let sock = null;

// Guard so overlapping "close" events can't spawn several sockets at once.
// Multiple sockets sharing the same auth folder race on the credential files
// and corrupt them (0-byte creds.json), which forces an endless QR loop.
let isStarting = false;

/**
 * Boots the WhatsApp connection.
 *
 * On first run it prints a QR code to the terminal — scan it from
 * WhatsApp > Linked Devices. After that the session is reused from disk.
 */
export async function startWhatsApp() {
  if (isStarting) {
    console.log("↩️  Start already in progress — skipping duplicate call.");
    return sock;
  }
  isStarting = true;

  let state, saveCreds, version;
  try {
    ({ state, saveCreds } = await useMultiFileAuthState(AUTH_DIR));
    // Pin to the WhatsApp Web version Baileys currently supports.
    ({ version } = await fetchLatestBaileysVersion());
  } catch (err) {
    // Reset the guard so a later retry isn't permanently blocked.
    isStarting = false;
    throw err;
  }

  sock = makeWASocket({
    version,
    auth: state,
    logger,
    // In pairing-code mode there is no QR to render.
    printQRInTerminal: false,
  });

  // Persist credentials whenever they change (new keys, re-pairing, etc.).
  sock.ev.on("creds.update", saveCreds);

  // Pairing-code login: if we have a phone number and aren't registered yet,
  // ask WhatsApp for an 8-char code the user types into their phone. We do
  // this once, shortly after the socket opens its websocket.
  if (usePairingCode && !sock.authState.creds.registered) {
    setTimeout(async () => {
      if (pairingCodeRequested || sock?.authState.creds.registered) return;
      pairingCodeRequested = true;
      try {
        const code = await sock.requestPairingCode(PHONE_NUMBER);
        const pretty = code?.match(/.{1,4}/g)?.join("-") ?? code;
        console.log("\n══════════════════════════════════════════");
        console.log(`  Pairing code for +${PHONE_NUMBER}:  ${pretty}`);
        console.log("  On your phone: WhatsApp > Linked Devices >");
        console.log("  Link a device > Link with phone number instead");
        console.log("══════════════════════════════════════════\n");
      } catch (err) {
        console.error("Failed to request pairing code:", err?.message ?? err);
      }
    }, 3000);
  }

  // Once the socket is created, allow future reconnects to proceed. (We only
  // block the window between "start requested" and "socket built".)
  isStarting = false;

  // Handle connection lifecycle: QR display, open, and disconnects.
  sock.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect, qr } = update;

    // In pairing-code mode we ignore QR events entirely.
    if (qr && !usePairingCode) {
      console.log("\nScan this QR code with WhatsApp > Linked Devices:\n");
      qrcode.generate(qr, { small: true });
    }

    if (connection === "connecting") {
      console.log("… connecting to WhatsApp");
    }

    if (connection === "open") {
      // A healthy connection resets the failure counter.
      reconnectAttempts = 0;
      console.log(`✅ WhatsApp connected as ${sock.user?.id ?? "unknown"}.`);
    }

    if (connection === "close") {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const loggedOut = statusCode === DisconnectReason.loggedOut;

      // 515 (restartRequired) always fires once right after pairing completes.
      // It is expected — we reconnect and the freshly-saved creds take over.
      const restartRequired = statusCode === DisconnectReason.restartRequired;

      // Surface the real reason the socket dropped — invaluable for debugging.
      console.log(
        `⚠️  Connection closed (code: ${statusCode}) — ${
          lastDisconnect?.error?.message ?? "unknown"
        }`
      );

      if (loggedOut) {
        console.log(
          "🚪 Logged out. The saved session is dead — delete the /auth " +
            "folder and start again to re-link."
        );
        return;
      }

      // A restart-required reconnect doesn't count as a failure — it's part of
      // the normal pairing handshake. Everything else counts toward the cap.
      if (!restartRequired) {
        reconnectAttempts += 1;
      }

      if (reconnectAttempts > MAX_RECONNECT_ATTEMPTS) {
        console.log(
          `❌ Gave up after ${MAX_RECONNECT_ATTEMPTS} failed reconnects. ` +
            "The session is likely broken — delete the /auth folder and " +
            "run again to re-link."
        );
        return;
      }

      console.log(
        restartRequired
          ? "🔄 Restart required (normal after pairing) — reconnecting…"
          : `🔁 Reconnecting… (attempt ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})`
      );

      // Small delay so the closing socket fully tears down and finishes
      // flushing credentials before we open a fresh one.
      setTimeout(() => startWhatsApp(), 2000);
    }
  });

  // Listen for incoming messages and auto-reply.
  sock.ev.on("messages.upsert", handleIncomingMessages);

  return sock;
}

/**
 * Fired whenever new messages arrive. We only react to fresh, inbound
 * messages from other people (not our own, not history syncs).
 */
async function handleIncomingMessages({ messages, type }) {
  // "notify" = brand new messages. Ignore "append" (older history sync).
  if (type !== "notify") return;

  for (const msg of messages) {
    // Skip messages we sent ourselves and empty/system messages.
    if (!msg.message || msg.key.fromMe) continue;

    const remoteJid = msg.key.remoteJid;

    // Skip group chats and status broadcasts for now — DMs only.
    if (remoteJid === "status@broadcast" || remoteJid.endsWith("@g.us")) {
      continue;
    }

    const text = extractText(msg);
    if (!text) continue;

    console.log(`📩 Message from ${remoteJid}: ${text}`);

    // Remember the incoming message. Wrapped so a DB problem can never stop
    // us from replying — memory is best-effort, the reply is not.
    try {
      await saveMessage({
        jid: remoteJid,
        role: "user",
        content: text,
        name: msg.pushName,
        waMessageId: msg.key.id,
      });
    } catch (err) {
      console.error("Could not save incoming message:", err.message);
    }

    // Ask Gemini for a reply, using the stored history (including the message
    // we just saved) as memory. Show a "typing…" indicator while we wait, and
    // fall back to a friendly message if the AI call fails — a hiccup should
    // never leave the user without a response.
    let reply;
    try {
      await sock.sendPresenceUpdate("composing", remoteJid).catch(() => {});
      reply = await generateReply(remoteJid);
    } catch (err) {
      console.error("AI reply failed:", err.message);
      reply =
        "Sorry, I'm having trouble responding right now. Please try again in a moment.";
    } finally {
      await sock.sendPresenceUpdate("paused", remoteJid).catch(() => {});
    }

    await sock.sendMessage(remoteJid, { text: reply });

    // Remember our reply too, so future context includes both sides.
    try {
      await saveMessage({ jid: remoteJid, role: "assistant", content: reply });
    } catch (err) {
      console.error("Could not save outgoing message:", err.message);
    }
  }
}

/**
 * Pulls plain text out of the many shapes a WhatsApp message can take
 * (plain text, extended text, or a caption on media).
 */
function extractText(msg) {
  const m = msg.message;
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    ""
  ).trim();
}

// Expose the socket getter so other modules can send messages if needed.
export function getSocket() {
  return sock;
}
