import "dotenv/config";

import express from "express";
import cors from "cors";
import { startWhatsApp } from "./services/whatsapp.js";

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Simple health-check route so you can confirm the server is up.
app.get("/health", (req, res) => {
  res.json({ status: "ok", service: "whatsapp-ai-bot" });
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);

  // Kick off the WhatsApp connection once the server is listening.
  startWhatsApp().catch((err) => {
    console.error("Failed to start WhatsApp:", err);
  });
});
