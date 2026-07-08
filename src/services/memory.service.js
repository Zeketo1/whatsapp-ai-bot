import { Message } from "../models/Message.js";

/**
 * The conversation "memory" layer. Everything the bot remembers about a chat
 * lives here, on top of the Message model. When the AI is wired in, it will
 * pull history from getConversationHistory() to stay context-aware.
 */

/**
 * Persist a single message to a chat's history.
 * Returns the created document.
 */
export async function saveMessage({ jid, role, content, name, waMessageId }) {
  return Message.create({ jid, role, content, name, waMessageId });
}

/**
 * Fetch the most recent messages for a chat, oldest-first, shaped for a
 * chat-completion API ({ role, content }). We query newest-first with a limit
 * (so the index does the work) then reverse into chronological order.
 *
 * @param {string} jid   the WhatsApp chat id
 * @param {number} limit how many recent messages to include (default 15)
 */
export async function getConversationHistory(jid, limit = 15) {
  const docs = await Message.find({ jid })
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  return docs
    .reverse()
    .map(({ role, content }) => ({ role, content }));
}

/**
 * How many messages we've stored for a chat. Useful for greeting logic
 * ("is this a brand-new contact?") and debugging.
 */
export async function countMessages(jid) {
  return Message.countDocuments({ jid });
}

/**
 * Wipe a chat's history — e.g. a "reset" command from the user later.
 */
export async function clearConversation(jid) {
  return Message.deleteMany({ jid });
}
