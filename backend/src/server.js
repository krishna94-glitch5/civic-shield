import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import { pool } from "./db.js";
import complaintsRouter from "./routes/complaints.js";

const app = express();
const PORT = process.env.PORT || 5000;

app.set("trust proxy", 1);

const allowedOrigins = [
  "http://localhost:3000",
  ...(process.env.FRONTEND_URL
    ? process.env.FRONTEND_URL.split(",").map((url) => url.trim().replace(/\/$/, ""))
    : []),
];

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "x-admin-key"],
  })
);

app.use(express.json());

// Health check + wards/departments metadata for frontend dropdowns
app.get("/api/health", async (req, res) => {
  try {
    const [wardsRes, deptsRes] = await Promise.all([
      pool.query("SELECT id, name FROM wards ORDER BY name ASC"),
      pool.query("SELECT id, category, name FROM departments ORDER BY category ASC"),
    ]);

    res.json({
      status: "ok",
      wards: wardsRes.rows,
      departments: deptsRes.rows,
    });
  } catch (err) {
    console.error("GET /api/health error:", err);
    res.status(500).json({ status: "error", error: "Database connection failed" });
  }
});

app.use("/api/complaints", complaintsRouter);

// Multer & fallback error handler
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({ error: "Photo must be 5 MB or smaller." });
    }
    return res.status(400).json({ error: err.message });
  }
  if (err) {
    console.error("Server error:", err.message);
    return res.status(400).json({ error: err.message || "Request failed" });
  }
  next();
});

app.listen(PORT, () => {
  console.log(`Civic Shield API running on http://localhost:${PORT}`);
});