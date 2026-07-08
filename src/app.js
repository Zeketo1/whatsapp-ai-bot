import "dotenv/config";

import express from "express";
import cors from "cors";
import { connectDB } from "./config/db.js";
import { startWhatsApp } from "./services/whatsapp.service.js";

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Simple health-check route so you can confirm the server is up.
app.get("/health", (req, res) => {
  res.json({ status: "ok", service: "whatsapp-ai-bot" });
});

async function bootstrap() {
  // Connect to MongoDB first so conversation memory is available. This is
  // non-fatal: if the DB is unreachable the bot still runs and replies, it
  // just won't remember anything.
  try {
    await connectDB();
  } catch (err) {
    console.error(
      "⚠️  MongoDB connection failed — continuing without memory:",
      err.message
    );
  }

  app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);

    // Kick off the WhatsApp connection once the server is listening.
    startWhatsApp().catch((err) => {
      console.error("Failed to start WhatsApp:", err);
    });
  });
}

bootstrap();
