import { GoogleGenAI } from "@google/genai";
import { getConversationHistory } from "./memory.service.js";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

// Which Gemini model to use. 2.5 Flash is fast, cheap, and has a generous free
// tier — a good default for a support bot. Override with GEMINI_MODEL in .env.
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

// The bot's persona / instructions, pulled from .env (SYSTEM_PROMPT).
const SYSTEM_PROMPT =
  process.env.SYSTEM_PROMPT || "You are a helpful assistant.";

// How many past messages to feed the model as memory. Higher = more context
// (and more tokens); lower = cheaper and more forgetful.
const HISTORY_LIMIT = 15;

/**
 * Generate an AI reply for a chat, using its stored history as memory.
 *
 * The caller saves the incoming user message BEFORE calling this, so the
 * fetched history already ends with the exact message we're replying to —
 * no need to pass the text in separately.
 *
 * @param {string} jid the WhatsApp chat id
 * @returns {Promise<string>} the reply text
 */
export async function generateReply(jid) {
  const history = await getConversationHistory(jid, HISTORY_LIMIT);

  // Map our stored {role, content} into Gemini's format. Gemini labels the
  // assistant's turns "model" and the human's "user"; the text lives in parts.
  const contents = history.map(({ role, content }) => ({
    role: role === "assistant" ? "model" : "user",
    parts: [{ text: content }],
  }));

  const response = await ai.models.generateContent({
    model: MODEL,
    contents,
    config: {
      // The system prompt steers the bot's persona on every request without
      // being part of the stored conversation.
      systemInstruction: SYSTEM_PROMPT,
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error("Gemini returned an empty response.");
  }
  return text;
}