import mongoose from "mongoose";

/**
 * One document per message in a WhatsApp conversation.
 *
 * The shape mirrors what a chat-completion API expects (`role` + `content`),
 * so building the AI prompt later is just a matter of fetching recent rows.
 */
const messageSchema = new mongoose.Schema(
  {
    // The WhatsApp chat id this message belongs to, e.g. "234...@s.whatsapp.net".
    // This is how we group a conversation together.
    jid: { type: String, required: true, index: true },

    // Who authored the message. "user" = the contact, "assistant" = the bot,
    // "system" = instructions we inject (used once the AI is wired in).
    role: {
      type: String,
      enum: ["user", "assistant", "system"],
      required: true,
    },

    // The plain-text body of the message.
    content: { type: String, required: true },

    // The sender's WhatsApp display name (pushName), when available.
    name: { type: String },

    // WhatsApp's own message id — handy for de-duping and debugging.
    waMessageId: { type: String },
  },
  // Adds createdAt / updatedAt automatically; createdAt is our timeline.
  { timestamps: true }
);

// Compound index for the hot query: "most recent messages in this chat".
messageSchema.index({ jid: 1, createdAt: -1 });

export const Message = mongoose.model("Message", messageSchema);
