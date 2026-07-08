import mongoose from "mongoose";

/**
 * Connects to MongoDB using the MONGO_URI from the environment.
 *
 * Returns the mongoose connection on success. If MONGO_URI is missing we log
 * a warning and return null so the caller can decide whether to continue — the
 * bot can still run without a database, it just won't have any memory.
 */
export async function connectDB() {
  const uri = process.env.MONGO_URI;

  if (!uri) {
    console.warn("⚠️  MONGO_URI not set — running without a database (no memory).");
    return null;
  }

  // Surface connection lifecycle events so problems are visible in the logs.
  mongoose.connection.on("connected", () => {
    console.log(`✅ MongoDB connected (${mongoose.connection.name}).`);
  });
  mongoose.connection.on("error", (err) => {
    console.error("MongoDB error:", err.message);
  });
  mongoose.connection.on("disconnected", () => {
    console.warn("⚠️  MongoDB disconnected.");
  });

  // Fail fast instead of hanging for 30s if the server isn't reachable.
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });

  return mongoose.connection;
}
