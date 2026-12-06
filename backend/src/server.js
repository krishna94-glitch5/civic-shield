import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { pool } from "./db.js";
import complaintsRouter from "./routes/complaints.js";

dotenv.config();

const app = express();

const allowedOrigins = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  process.env.FRONTEND_URL,
].filter(Boolean);

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return cb(null, true);
      }
      cb(new Error("Not allowed by CORS"));
    },
    credentials: true,
  })
);
app.use(express.json());

app.get("/api/health", async (req, res) => {
  try {
    const depts = await pool.query("SELECT * FROM departments");
    const wards = await pool.query("SELECT id, name FROM wards");
    res.json({
      status: "Civic Shield backend is running",
      departments: depts.rows,
      wards: wards.rows,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Database connection failed", details: err.message });
  }
});

app.use("/api/complaints", complaintsRouter);

app.use((err, req, res, next) => {
  if (err) {
    return res.status(400).json({ error: err.message });
  }
  next();
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});